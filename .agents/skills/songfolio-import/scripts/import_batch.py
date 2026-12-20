"""Run from the lyrics repository. Review and build never write to the database."""
import argparse
import csv
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import uuid
from concurrent.futures import ThreadPoolExecutor
from collections import Counter

from catalog_review import catalog, clean, key, matches, people, write_csv

HERE = Path(__file__).resolve().parent
GENRE = 'Ρεμπέτικο'
ACTIONS = {'new','homonym','append','bundle','present','duplicate','exclude','hold','enrich'}


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


def dump(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':'), allow_nan=False)


def read(path):
    return json.loads(path.read_text())


def refresh(folder):
    """Reuse only version-matched details. Fetch changed lyrics once across artists."""
    folder.mkdir(parents=True)
    def fetch(url, path):
        data = subprocess.check_output(['curl','-fsS','--retry','3','--max-time','30',
                                        'https://songfolio.live/api/v1/' + url])
        item = json.loads(data)
        path.write_bytes(data)
        return item

    with ThreadPoolExecutor(4) as pool:
        for kind, url in [('people','people?'),('page','songs?sort=title&')]:
            def page(n):
                return fetch(f'{url}limit=100&offset={100*n}', folder / f'{kind}{n}.json')
            total = page(0)['meta']['total']
            list(pool.map(page, range(1, (total + 99)//100)))
            catalog(folder, kind)

        songs = catalog(folder)
        cache = folder.parent.parent / 'lyrics-cache'
        cache.mkdir(exist_ok=True)
        def detail(song):
            uid = str(uuid.UUID(song['id']))
            path = folder / f'song-{uid}.json'
            cached = cache / path.name
            if cached.exists() and read(cached)['updated_at'] == song['updated_at']:
                path.write_bytes(cached.read_bytes())
            else:
                item = fetch(f'songs/{uid}', path)
                require(item['id']==uid and item['updated_at']==song['updated_at'], 'Catalog changed')
                tmp = cached.with_suffix(f'.{os.getpid()}.tmp')
                tmp.write_bytes(path.read_bytes())
                tmp.replace(cached)
        list(pool.map(detail, songs.values()))


def review(args, source):
    out = args.folder
    out.mkdir(parents=True, exist_ok=False)
    if args.snapshot:
        (out/'live').symlink_to(args.snapshot.resolve(), target_is_directory=True)
    else:
        refresh(out/'live')
    songs = catalog(out/'live')
    matches_by_id = matches(source.values(), songs)
    terms = [key(n) for n in args.artist]
    require(all(terms), 'Empty artist name')
    rows = []
    for i, r in source.items():
        fields = ['composer','composer_lyrics','singer','performance_metadata']
        if r['source_json'] not in args.source and not any(
                n in key(r[field]) for n in terms for field in fields):
            continue
        hits = matches_by_id[i]
        related = set().union(*hits.values())
        ids = sorted(related & songs.keys())
        writers = [role+' '+name for role, field in [('composer','composer'),('lyricist','composer_lyrics')]
                   for name in people(r[field]) if name != 'Άγνωστος']
        rows.append(dict(index=i,action='review',title=clean(r['name']),reason='',
                         proposed_title=clean(r['name']),group_with='',
                         proposed_year=r['year'] if (r['year'] or 0)>0 else '',
                         proposed_disc=clean(r['disc_number']),proposed_singers=clean(r['singer']),
                         proposed_writers=' | '.join(writers),
                         catalog_titles=' | '.join(songs[j]['title'] for j in ids),
                         catalog_ids=' | '.join(ids),source_matches=' '.join(sorted(related-set(ids))),
                         source=r['source_json'],lyrics_length=len(key(r['lyrics'])),
                         signals=' '.join(hits)))
    require(rows, 'No matching credits')
    write_csv(out/'review.csv', rows)
    (out/'selection.json').write_text(dump([r['index'] for r in rows]))
    print(len(rows), 'rows to review;', len(songs), 'catalog titles;',
          sum('lyrics' in s for s in songs.values()), 'catalog texts')


def recording(row):
    names = people(row['proposed_singers'])
    label = clean(row['proposed_disc'])
    year = int(row['proposed_year']) if row['proposed_year'] else None
    require(names and label and (year is None or 1000 <= year <= 2200), row['index']+' incomplete recording')
    require(len(set(map(key,names)))==len(names) and all(key(n) and ' and ' not in n for n in names),
            row['index']+' check performers')
    return dict(release_year=year,label=label,is_first=False,performers=[dict(name=n) for n in names])


def build(args, source):
    folder = args.folder
    songs = catalog(folder/'live')
    with (folder/'review.csv').open(encoding='utf-8-sig') as file:
        rows = list(csv.DictReader(file))
    ids = [int(r['index']) for r in rows]
    require(len(ids)==len(set(ids)) and set(ids)<=source.keys(), 'Unknown or repeated source')
    if (folder/'selection.json').exists():
        require(sorted(ids)==sorted(read(folder/'selection.json')), 'Missing reviewed rows')
    # Preserve previously reviewed lyric edits. Title, credit and recording data come from the review.
    texts = {}
    for filename in ['new.ndjson','same-title.ndjson']:
        if (folder/filename).exists():
            for line in (folder/filename).read_text().splitlines():
                item = json.loads(line)
                texts[item['source_id']] = item['lyrics']
    patches = read(folder/'lyrics.json') if (folder/'lyrics.json').exists() else {}
    new, adds, exceptions, bundles = {}, [], [], []
    for row in rows:
        i = row['index']
        raw = source[int(i)]
        action = row['action']
        require(action in ACTIONS and row['reason'].strip(), f'{i} unresolved decision')
        if action in ('hold','enrich','present','duplicate','exclude'):
            continue
        rec = recording(row)
        if action=='append':
            uid = row['catalog_ids']
            target = songs[uid]
            require(target['title']==row['catalog_titles'], f'{i} wrong target')
            adds.append(dict(source=int(i),song_id=uid,title=target['title'],
                             expected_updated_at=target['updated_at'],existing=target.get('recordings') or [],
                             proposed=rec))
        elif action=='bundle':
            bundles.append((row['group_with'],rec))
        else:
            title = clean(row['proposed_title'])
            sid = 'rebetiko:'+i
            lyrics = patches.get(i, texts.get(sid, '\n'.join(clean(x) for x in (raw['lyrics'] or '').strip().splitlines())))
            require(key(title) and key(lyrics) and key(raw['lyrics']), f'{i} needs title and source lyrics')
            credits = []
            for part in filter(None,row['proposed_writers'].split(' | ')):
                role, _, name = part.partition(' ')
                require(role in ('composer','lyricist') and key(name) and not re.search('[,|/]',name), f'{i} bad credit')
                credits.append(dict(name=clean(name),role=role))
            clashes = {j for j,s in songs.items() if key(title) in (key(s['title']),key(s.get('alt_title')))}
            if action=='homonym':
                require(clashes and clashes==set(row['catalog_ids'].split(' | ')), f'{i} check same-title IDs')
                for j in sorted(clashes):
                    require(key(songs[j].get('lyrics')) and key(lyrics)!=key(songs[j]['lyrics']), 'Check homonym lyrics')
                    exceptions.append(dict(title=title,id=j,stamp=songs[j]['updated_at']))
            else:
                require(not clashes, f'{i} existing title')
            new[i] = dict(source_id=sid,title=title,lyrics=lyrics,language='el',genres=[GENRE],
                          credits=credits,recordings=[rec])
    for parent, rec in bundles:
        new[parent]['recordings'].append(rec)
    batch = list(new.values())
    require(batch or adds, 'Empty batch')
    for field in ('lyrics','title'):
        require(len({key(s[field]) for s in batch})==len(batch), 'Repeated '+field)
    require(not any('is_first' in r and r['is_first'] for s in batch for r in s['recordings']), 'Unexpected first claim')
    total_songs = len(songs)
    total_recs = sum(len(s.get('recordings') or []) for s in songs.values())
    existing = sum(len(songs[j].get('recordings') or []) for j in {a['song_id'] for a in adds})
    fresh = len(batch)+len(bundles)
    count = fresh+len(adds)
    values = dict(SONGS=total_songs,RECS=total_recs,NEW=len(batch),TOTAL=count,ADDS=len(adds),
                  EXISTING=existing,MATCHED=sum(len(a['existing']) for a in adds),
                  AFTER=total_songs+len(batch),AFTER_RECS=total_recs+count,FRESH=fresh,TARGET_AFTER=existing+len(adds))
    data = dump([batch,adds,exceptions])
    require('$json$' not in data and '\x00' not in data, 'Invalid payload')
    sql = re.sub('@([A-Z_]+)@',lambda m: data if m[1]=='DATA' else str(values[m[1]]),
                 (HERE/'batch.sql').read_text())
    out = folder/'release'
    out.mkdir(exist_ok=True)
    ndjson = out/'songs.ndjson'
    ndjson.write_text(''.join(dump(s)+'\n' for s in batch))
    if batch:
        subprocess.run(['go','run','./cmd/import-songs','-dry-run','-file',str(ndjson.resolve())],
                       cwd='backend',check=True)
    (out/'recordings.json').write_text(dump(adds))
    digest = hashlib.sha256(sql.encode()).hexdigest()
    (out/(digest+'.sql')).write_text(sql)
    print(Counter(r['action'] for r in rows))
    print(dump(values), 'title exceptions', len(exceptions))
    print('SHA256', digest)


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=['review','build'])
    parser.add_argument('folder', type=Path)
    parser.add_argument('--corpus', type=Path, default=Path.home()/'Downloads/rebetiko_corpus.json')
    parser.add_argument('--artist', action='append',default=[])
    parser.add_argument('--source',action='append',default=[])
    parser.add_argument('--snapshot',type=Path)
    args = parser.parse_args()
    require(args.folder.resolve().is_relative_to(Path('backend/tmp').resolve()), 'Use backend/tmp/<artist>')
    records = read(args.corpus)['RECORDS']
    source = {r['index']:r for r in records}
    require(len(source)==len(records),'Duplicate source IDs')
    if args.mode=='review':
        review(args,source)
    else:
        build(args,source)
