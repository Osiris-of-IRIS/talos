/**
 * CI workflow contract (ADR-0048): ci.yml runs the whole gate on pull requests, non-main branch pushes
 * and as a reusable workflow; deploy.yml reuses it instead of repeating it. Text-level checks (no YAML
 * dependency): every gate command appears exactly where it should. Decision IDs: ADR-0048, ADR-0002,
 * ADR-0018, ADR-0039. Covers TEST-CI-01, TEST-CI-02.
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = join(__dirname, '..', '..');
const ci = readFileSync(join(root, '.github', 'workflows', 'ci.yml'), 'utf8');
const deploy = readFileSync(join(root, '.github', 'workflows', 'deploy.yml'), 'utf8');

/** The text of one top-level job block of a workflow (from `  <name>:` to the next job). */
function job(workflow: string, name: string): string {
  const lines = workflow.split('\n');
  const start = lines.findIndex((l) => l === `  ${name}:`);
  if (start < 0) return '';
  const end = lines.findIndex((l, i) => i > start && /^ {2}[a-z][\w-]*:\s*$/.test(l));
  return lines.slice(start, end < 0 ? undefined : end).join('\n');
}

const GATE = [
  ['static', 'npm run lint'],
  ['static', 'npm run typecheck'],
  ['static', 'python tests/test_harness/runner.py'],
  ['static', "python -m unittest discover -s tests/test_harness -p 'test_*.py'"],
  ['unit', 'npm test'],
  ['e2e', 'npx playwright install --with-deps chromium'],
  ['e2e', 'npm run test:e2e'],
  ['build', 'npm run build'],
  ['build', 'npm run check:size'],
] as const;

describe('ci.yml', () => {
  it('runs on pull requests, on non-main branch pushes and when called', () => {
    expect(ci).toMatch(/^on:\n {2}pull_request:/m);
    expect(ci).toMatch(/ {2}push:\n {4}branches-ignore: \[main\]/);
    expect(ci).toMatch(/ {2}workflow_call:\n {4}inputs:\n {6}pages-artifact:/);
  });

  it.each(GATE)('job %s runs `%s`', (name, command) => {
    expect(job(ci, name)).toContain(`run: ${command}`);
  });

  it('reads only the repository and cancels superseded runs', () => {
    expect(ci).toMatch(/^permissions:\n {2}contents: read/m);
    expect(ci).toMatch(/^concurrency:[\s\S]*cancel-in-progress: true/m);
  });

  it('every job has a timeout', () => {
    for (const name of ['static', 'unit', 'companion-systems', 'companion', 'e2e', 'build', 'audit']) {
      expect(job(ci, name), name).toMatch(/timeout-minutes: \d+/);
    }
  });

  it('the companion is tested on every system it is for (ADR-0092)', () => {
    const companion = job(ci, 'companion');
    const systems = job(ci, 'companion-systems');
    for (const system of ['ubuntu-latest', 'ubuntu-22.04', 'windows-latest', 'windows-11-arm', 'macos-15-intel']) expect(systems, system).toContain(`"${system}"`);
    expect(companion).toContain('debian');
    expect(companion).toContain('needs: companion-systems');
    expect(companion).toContain('os: ${{ fromJSON(needs.companion-systems.outputs.os) }}');
    expect(companion).toContain('run: npx vitest run tests/tools/companion.test.ts');
    expect(companion).toContain('fail-fast: false');
    // It is no part of the page: a system GitHub has no machine for must not hold up a deploy.
    expect(companion).toContain('if: ${{ !inputs.pages-artifact }}');
  });

  it('on Apple silicon only when the companion or this workflow has changed: GitHub often has no such machine (ADR-0048)', () => {
    const script = /run: \|\n([\s\S]*)$/.exec(job(ci, 'companion-systems'))![1]!;
    const files = ['tools/companion', 'tools/companionFile.mjs', 'tests/tools/companion.test.ts', '.github/workflows/ci.yml'];
    for (const file of files) {
      expect(script).toContain(file);
      expect(existsSync(join(root, file)), file).toBe(true);
    }
    // The script itself, with a git that says whether something changed.
    const systems = (differs: number) => {
      const home = mkdtempSync(join(tmpdir(), 'talos-ci-'));
      writeFileSync(join(home, 'git'), `#!/bin/sh\nexit ${differs}\n`, { mode: 0o755 });
      const output = join(home, 'output');
      execFileSync('bash', ['-e', '-c', script], { env: { PATH: `${home}:${process.env.PATH}`, GITHUB_OUTPUT: output }, stdio: 'pipe' });
      return JSON.parse(readFileSync(output, 'utf8').replace(/^os=/, '')) as string[];
    };
    expect(systems(0)).not.toContain('macos-latest');
    expect(systems(0)).toHaveLength(5);
    expect(systems(1)).toEqual([...systems(0), 'macos-latest']);
    // When git cannot tell, it is tested.
    expect(systems(128)).toContain('macos-latest');
  });

  it('the dependency audit only reports', () => {
    const audit = job(ci, 'audit');
    expect(audit).toContain('run: npm audit --audit-level=high');
    expect(audit).toContain('continue-on-error: true');
  });

  it('uploads the test reports and the Pages artifact only on request', () => {
    expect(job(ci, 'static')).toContain('test-results/harness-junit.xml');
    expect(job(ci, 'unit')).toContain('test-results/junit.xml');
    expect(job(ci, 'e2e')).toContain('playwright-report');
    const build = job(ci, 'build');
    expect(build).toContain('actions/upload-pages-artifact');
    expect(build).toContain('if: ${{ inputs.pages-artifact }}');
  });
});

describe('deploy.yml', () => {
  it('reuses ci.yml with the Pages artifact and deploys only after it', () => {
    expect(job(deploy, 'ci')).toContain('uses: ./.github/workflows/ci.yml');
    expect(job(deploy, 'ci')).toContain('pages-artifact: true');
    expect(job(deploy, 'deploy')).toMatch(/needs: ci/);
    expect(job(deploy, 'deploy')).toContain('actions/deploy-pages');
  });

  it('defines no gate step of its own', () => {
    for (const [, command] of GATE) expect(deploy).not.toContain(`run: ${command}`);
  });
});

describe('library-drift.yml (TEST-CI-02)', () => {
  const drift = readFileSync(join(root, '.github', 'workflows', 'library-drift.yml'), 'utf8');

  it('checks the BSI library every week and on demand, reads only the repository, and has a timeout', () => {
    expect(drift).toMatch(/^on:\n {2}schedule:\n {4}- cron: '\d+ \d+ \* \* [0-6]'\n {2}workflow_dispatch:/m);
    expect(drift).toMatch(/^permissions:\n {2}contents: read/m);
    expect(drift).toMatch(/timeout-minutes: \d+/);
    expect(drift).toContain('npm run -s check:library -- --json');
  });

  it('never blocks a merge or a deploy', () => {
    expect(drift).not.toMatch(/^ {2}(push|pull_request|workflow_call):/m);
    expect(ci + deploy).not.toMatch(/library-drift|check:library/);
  });
});
