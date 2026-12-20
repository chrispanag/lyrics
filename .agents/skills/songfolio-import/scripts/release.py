"""Run an immutable reviewed batch through psql or DigitalOcean's authenticated CLI."""
import argparse
import base64
import gzip
import hashlib
import os
from pathlib import Path
import pty
import re
import secrets
import select
import subprocess
import time
import tty

APP = '73a07e31-e9ec-4960-ba85-2e1b43db88ce'
# Current API image is unprivileged Alpine. No changes to the image or system packages.
SETUP = """umask 077
work=$(mktemp -d) || exit 1
trap 'rm -rf -- "$work"' EXIT
cd "$work" || exit 1
test -n "$DATABASE_URL" || exit 1
if command -v psql >/dev/null; then pg=psql; else
apk fetch --no-cache -R postgresql-client >fetch.log 2>&1 || exit 1
apk verify *.apk >verify.log || exit 1
mkdir client || exit 1
for pkg in *.apk; do tar -xzf "$pkg" -C client 2>>unpack.log || exit 1; done
pg=$(find client -name psql -type f | head -1)
test -x "$pg" || exit 1
fi"""


def console(sql, digest, apply, context):
    master, slave = pty.openpty()
    tty.setraw(slave)
    command = ['doctl','apps','console',APP,'api','--context',context]
    marker = secrets.token_hex(12)
    proc = subprocess.Popen(command, stdin=slave, stdout=slave, stderr=slave)
    os.close(slave)
    def send(s):
        data = (s+'\r').encode()
        while data:
            data = data[os.write(master,data):]

    def wait(pattern, timeout=90):
        deadline = time.monotonic()+timeout
        buf = b''
        while not re.search(pattern,buf):
            remaining = deadline-time.monotonic()
            if remaining<=0 or not select.select([master],[],[],remaining)[0]:
                raise TimeoutError('Console timed out. Check state before retrying.')
            block = os.read(master,65536)
            if not block:
                raise RuntimeError('Console closed. Check doctl authentication and app status.')
            buf += block
        return buf.decode(errors='replace').replace('\r','')

    def ack(stage):
        # Split the marker so an echoed command cannot impersonate completion.
        send(f"printf '\\n%s%s\\n' {marker} {stage}")
        return wait((marker+stage).encode())

    try:
        wait(rb'[$#] ?',30)
        send('stty -echo')
        ack('connected')
        for line in SETUP.splitlines():
            send(line)
        ack('ready')
        compressed = base64.b64encode(gzip.compress(sql,mtime=0)).decode()
        for start in range(0,len(compressed),700):
            send("printf '%s' '"+compressed[start:start+700]+"' >>batch.b64")
            ack('part'+str(start))
        send('base64 -d <batch.b64 | gzip -dc >batch.sql || exit 1')
        send(f"echo '{digest}  batch.sql' | sha256sum -c - || exit 1")
        ack('verified')
        for mode in (['false','true'] if apply else ['false']):
            # Never grant a live write until this same session's preflight succeeds.
            send('LD_LIBRARY_PATH="$work/client/usr/lib:$work/client/lib" "$pg" -X -w -q -A -P pager=off "$DATABASE_URL" -v apply='+mode+' -f batch.sql >results 2>&1; rc=$?')
            send('cat results')
            send('printf "\\n%s%s%s\\n" '+marker+' status "$rc"')
            output = wait((marker+r'status[0-9]+\r?\n').encode(),180)
            body, status = output.rsplit(marker+'status',1)
            print(body.strip(),flush=True)
            if status.splitlines()[0]!='0':
                raise RuntimeError('Database check failed. Inspect output before retrying.')
        send('exit')
        proc.wait(timeout=10)
    finally:
        os.close(master)
        if proc.poll() is None:
            proc.terminate()
            proc.wait(timeout=10)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('file',type=Path)
    route = parser.add_mutually_exclusive_group(required=True)
    route.add_argument('--service',help='Explicit libpq service from pg_service.conf')
    route.add_argument('--doctl',metavar='CONTEXT',help='Authenticated doctl context for Songfolio')
    parser.add_argument('--apply',metavar='SHA256',help='Apply after a successful check, after authorization')
    args = parser.parse_args()
    sql = args.file.read_bytes()
    digest = hashlib.sha256(sql).hexdigest()
    if args.file.name!=digest+'.sql' or (args.apply is not None and args.apply!=digest):
        parser.error('Digest mismatch. Rebuild and review the exact batch.')
    print('Checking',digest,flush=True)
    if args.doctl:
        console(sql,digest,args.apply is not None,args.doctl)
    else:
        if not re.fullmatch('[a-zA-Z0-9_-]+',args.service):
            parser.error('Invalid service name')
        for mode in (['false','true'] if args.apply else ['false']):
            subprocess.run(['psql','-X','-q','-w','-P','pager=off','-d','service='+args.service,
                            '-v','apply='+mode,'-f','-'],input=sql,check=True)


if __name__=='__main__':
    main()
