#!/usr/bin/env node
/**
 * Regenerate src/data/library-index.json and src/data/library-remarks.json from the BSI
 * Stand-der-Technik-Bibliothek (ADR-0039, ADR-0005, ADR-0065). Maintenance tool — NOT part of CI or the
 * test suite (needs network or a local clone). Layout knowledge lives in tools/libraryLayout.mjs
 * (TEST-LIB-04), the ranking in tools/libraryRank.ts (TEST-LIB-09, loaded through Vite).
 *
 * Two sources, same output:
 *
 *   # from a local clone (exact git blob shas/sizes via `git ls-tree`)
 *   node tools/gen-library-index.mjs --clone ../Stand-der-Technik-Bibliothek
 *
 *   # from GitHub (Git Trees API, one request; documents fetched from raw.githubusercontent.com).
 *   # Unauthenticated limit is 60 req/h; pass GITHUB_TOKEN to raise it.
 *   node tools/gen-library-index.mjs
 *
 * Files in the OSCAL layer folders whose suffix is not recognised are reported on stderr and
 * listed under `skipped` (never silently dropped). Then run `npm run check:library` to confirm
 * every indexed path and namespace CSV resolves on live `main`.
 *
 * Decision IDs: ADR-0005, ADR-0039, ADR-0065, ADR-0080.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { buildLibraryIndex, classifyLibraryFile, documentDetailsFromOscal, documentMetaFromOscal, documentRemarksFromOscal, encodeRepoPath, findNamespacePaths } from './libraryLayout.mjs';

const OWNER = 'BSI-Bund';
const REPO = 'Stand-der-Technik-Bibliothek';
const REF = 'main';
const SOURCE = `https://github.com/${OWNER}/${REPO}`;
const RAW = `https://raw.githubusercontent.com/${OWNER}/${REPO}/${REF}/`;
const API = `https://api.github.com/repos/${OWNER}/${REPO}`;

/** Everything the index records of a document's content. */
const describe = (doc) => ({ ...documentMetaFromOscal(doc), ...documentDetailsFromOscal(doc) });

function git(dir, ...args) {
  return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 });
}

function fromClone(dir) {
  const root = resolve(dir);
  const commit = git(root, 'rev-parse', 'HEAD').trim();
  // "<mode> blob <sha> <size>\t<path>" — `-z` keeps paths with spaces/non-ASCII verbatim.
  const files = git(root, 'ls-tree', '-r', '-l', '-z', 'HEAD')
    .split('\0')
    .filter(Boolean)
    .map((line) => {
      const [meta, path] = line.split('\t');
      const [, type, sha, size] = meta.trim().split(/\s+/);
      return type === 'blob' ? { path, sha, size: Number(size) } : null;
    })
    .filter(Boolean);
  const docs = new Map(
    files.filter((f) => classifyLibraryFile(f.path)).map((f) => [f.path, readJsonOrNull(join(root, f.path))]),
  );
  const practices = readFileSync(join(root, findNamespacePaths(files).practices), 'utf-8');
  return { files, docs, commit, practices };
}

function readJsonOrNull(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf-8'));
  } catch (e) {
    process.stderr.write(`\x1b[33mwarning: cannot read ${file}: ${e.message}\x1b[0m\n`);
    return null;
  }
}

async function ghJson(url) {
  const headers = { Accept: 'application/vnd.github+json' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`GitHub API ${res.status} for ${url}`);
  return res.json();
}

async function fromGitHub() {
  const commit = (await ghJson(`${API}/commits/${REF}`)).sha;
  const tree = await ghJson(`${API}/git/trees/${commit}?recursive=1`);
  if (tree.truncated) throw new Error('GitHub tree listing truncated — use --clone instead.');
  const files = tree.tree.filter((e) => e.type === 'blob').map((e) => ({ path: e.path, sha: e.sha, size: e.size }));
  const docs = new Map();
  for (const f of files) {
    if (!classifyLibraryFile(f.path)) continue;
    const res = await fetch(RAW.replace(`/${REF}/`, `/${commit}/`) + encodeRepoPath(f.path));
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${f.path}`);
    docs.set(f.path, await res.json());
  }
  const res = await fetch(RAW.replace(`/${REF}/`, `/${commit}/`) + encodeRepoPath(findNamespacePaths(files).practices));
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching the practices`);
  return { files, docs, commit, practices: await res.text() };
}

const cloneIdx = process.argv.indexOf('--clone');
const { files, docs, commit, practices } = cloneIdx >= 0 ? fromClone(process.argv[cloneIdx + 1] ?? '.') : await fromGitHub();

const index = buildLibraryIndex({
  files,
  profiles: new Map([...docs].filter(([path]) => classifyLibraryFile(path)?.artifactType === 'profile')),
  documentMeta: new Map([...docs].map(([path, doc]) => [path, describe(doc)])),
  source: SOURCE,
  ref: REF,
  commit,
  generatedAt: new Date().toISOString(),
});
// The ranking uses the app's own reference resolver (ADR-0064), so it runs through Vite.
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const { rankLibrary } = await server.ssrLoadModule('/tools/libraryRank.ts');
  index.entries = rankLibrary(index.entries, docs);
  const { parsePractices } = await server.ssrLoadModule('/src/models/practice.ts');
  index.practices = parsePractices(practices);
} finally {
  await server.close();
}
const remarks = Object.fromEntries(
  index.entries.map((e) => [e.path, documentRemarksFromOscal(docs.get(e.path))]).filter(([, text]) => text),
);
for (const p of index.skipped ?? []) {
  process.stderr.write(`\x1b[33mwarning: unrecognised OSCAL-layer file, not indexed: ${p}\x1b[0m\n`);
}
process.stderr.write(
  `indexed ${index.entries.length} artifacts @ ${commit.slice(0, 7)} (${index.entries.filter((e) => e.language).length} with a language, ` +
    `${index.entries.filter((e) => e.keywords).length} with keywords); namespaces: ${Object.values(index.namespaces).join(', ')}\n`,
);
writeFileSync('src/data/library-index.json', JSON.stringify(index, null, 2) + '\n');
writeFileSync('src/data/library-remarks.json', JSON.stringify(remarks, null, 2) + '\n');
