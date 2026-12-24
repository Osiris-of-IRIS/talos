/** Vite plugin: `version.json` with the version of the build, which open tabs compare with their own (ADR-0090). */
export function releaseFilePlugin(version) {
  const source = JSON.stringify({ version });
  return {
    name: 'talos-release-file',
    configureServer(server) {
      server.middlewares.use('/talos/version.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(source);
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source });
    },
  };
}
