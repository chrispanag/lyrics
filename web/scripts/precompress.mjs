// Build immutable variants once. Keep the originals for gzip and identity clients.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { brotliCompressSync } from "node:zlib";

const chunks = ".next/static/chunks";
const output = ".next/precompressed";
await mkdir(output, { recursive: true });
for (const name of await readdir(chunks)) {
  if (!/^[\w.-]+\.(js|css)$/.test(name)) continue;
  const file = join(chunks, name);
  const bytes = await readFile(file);
  if (bytes.length >= 1024) await writeFile(join(output, name), brotliCompressSync(bytes));
}
