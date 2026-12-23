/** The companion as users get it (ADR-0092): one file, with the list of operations and the version of the release in it. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const read = (name) => readFileSync(new URL(`./companion/${name}`, import.meta.url), 'utf8');

function replaceOnce(text, from, to) {
  if (text.split(from).length !== 2) throw new Error(`The companion no longer has exactly one "${from}".`);
  return text.replace(from, () => to);
}

export function bundleCompanion(version) {
  let source = read('talos-companion.mjs');
  source = replaceOnce(source, "JSON.parse(readFileSync(new URL('./operations.json', import.meta.url), 'utf8'))", JSON.stringify(JSON.parse(read('operations.json'))));
  source = replaceOnce(source, "const VERSION = 'dev'", `const VERSION = ${JSON.stringify(version)}`);
  return { source, sha256: createHash('sha256').update(source).digest('hex') };
}

/** Offers it next to the app. */
export function companionFilePlugin({ source }) {
  return {
    name: 'talos-companion-file',
    configureServer(server) {
      server.middlewares.use('/talos/talos-companion.mjs', (_req, res) => {
        res.setHeader('Content-Type', 'text/javascript');
        res.end(source);
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'talos-companion.mjs', source });
    },
  };
}
