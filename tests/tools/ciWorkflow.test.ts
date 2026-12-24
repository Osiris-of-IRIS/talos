/**
 * CI workflow contract (ADR-0048): ci.yml runs the whole gate on pull requests, non-main branch pushes
 * and as a reusable workflow; deploy.yml reuses it instead of repeating it. Text-level checks (no YAML
 * dependency): every gate command appears exactly where it should. Decision IDs: ADR-0048, ADR-0002,
 * ADR-0018. Covers TEST-CI-01.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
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
    for (const name of ['static', 'unit', 'companion', 'e2e', 'build', 'audit']) {
      expect(job(ci, name), name).toMatch(/timeout-minutes: \d+/);
    }
  });

  it('the companion is tested on every system it is for (ADR-0092)', () => {
    const companion = job(ci, 'companion');
    for (const system of ['ubuntu-latest', 'ubuntu-22.04', 'windows-latest', 'windows-11-arm', 'macos-latest', 'macos-15-intel', 'debian']) expect(companion, system).toContain(system);
    expect(companion).toContain('run: npx vitest run tests/tools/companion.test.ts');
    expect(companion).toContain('fail-fast: false');
    // It is no part of the page: a system GitHub has no machine for must not hold up a deploy.
    expect(companion).toContain('if: ${{ !inputs.pages-artifact }}');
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
