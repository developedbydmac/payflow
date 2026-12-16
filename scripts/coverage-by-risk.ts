/**
 * Coverage by risk: reads Playwright's JSON report and prints, for every risk in
 * framework/risks.ts, how many tests cover it, at which layers (api, db, ui), and whether they
 * passed. It flags any high-impact risk with fewer than 3 tests, or with only one layer unless the
 * register gives a reason.
 *
 *   npm test                       # writes reports/results.json (local runs)
 *   npm run coverage:risk          # or: npm run coverage:risk -- path/to/results.json
 *
 * Exits 1 if the report is missing, or if a test carries a @risk tag that isn't in the register.
 * Flags are warnings, not failures: they tell you where to add tests.
 * In GitHub Actions it also writes the table to the job summary.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { extname, relative, resolve } from 'node:path';
import { RISKS, type Risk } from '../framework/risks';

const MIN_TESTS_HIGH = 3;
const MIN_LAYERS_HIGH = 2;

// --- The parts of Playwright's JSON report this script reads ---------------------------------
interface JsonTest {
  projectName: string;
  status: 'expected' | 'unexpected' | 'flaky' | 'skipped';
}
interface JsonSpec {
  title: string;
  file: string;
  tags: string[]; // without the '@': 'risk:R1-double-charge'
  tests: JsonTest[];
}
interface JsonSuite {
  specs?: JsonSpec[];
  suites?: JsonSuite[];
}
interface JsonReport {
  suites: JsonSuite[];
}

interface TestRun {
  title: string;
  file: string;
  layer: string;
  status: JsonTest['status'];
  riskTags: string[];
}

interface RiskRow {
  risk: Risk;
  tests: TestRun[];
  layers: string[];
  status: string;
  flags: string[];
}

main();

function main() {
  const path = reportPath(process.argv[2] ?? 'reports/results.json');
  if (!existsSync(path)) {
    console.error(`No report at ${path}. Run the tests first (npm test), or pass the path.`);
    process.exit(1);
  }
  const report = JSON.parse(readFileSync(path, 'utf8')) as Partial<JsonReport>;
  if (!Array.isArray(report.suites)) {
    console.error(`${path} isn't a Playwright JSON report (no "suites").`);
    process.exit(1);
  }
  const runs = collectRuns(report.suites).filter((r) => r.layer !== 'setup');

  const known = new Set<string>(Object.values(RISKS).map((r) => r.tag));
  const unknown = runs.flatMap((r) =>
    r.riskTags.filter((t) => !known.has(t)).map((t) => `${t} on "${r.title}"`),
  );

  const rows = Object.values(RISKS).map((risk) => toRow(risk, runs));
  const untagged = runs.filter((r) => r.riskTags.length === 0);

  printTable(rows, runs.length, untagged);
  writeJobSummary(rows);

  if (unknown.length > 0) {
    console.error(`\nUnknown @risk tags (not in framework/risks.ts):\n  ${unknown.join('\n  ')}`);
    process.exit(1);
  }
}

/** Only a .json file inside the project folder: the script never reads anywhere else. */
function reportPath(arg: string): string {
  const path = resolve(arg);
  const inside = relative(process.cwd(), path);
  if (inside.startsWith('..') || resolve(inside) !== path || extname(path) !== '.json') {
    console.error(`The report must be a .json file inside this project, not ${arg}.`);
    process.exit(1);
  }
  return path;
}

/** Flattens nested suites into one entry per test per project. */
function collectRuns(suites: JsonSuite[]): TestRun[] {
  return suites.flatMap((suite) => [
    ...(suite.specs ?? []).flatMap((spec) =>
      spec.tests.map((t) => ({
        title: spec.title,
        file: spec.file,
        layer: t.projectName,
        status: t.status,
        riskTags: spec.tags.filter((tag) => tag.startsWith('risk:')).map((tag) => `@${tag}`),
      })),
    ),
    ...collectRuns(suite.suites ?? []),
  ]);
}

function toRow(risk: Risk, runs: TestRun[]): RiskRow {
  const tests = runs.filter((r) => r.riskTags.includes(risk.tag));
  const layers = [...new Set(tests.map((t) => t.layer))].sort((a, b) => a.localeCompare(b));
  const status = statusOf(tests);

  const flags: string[] = [];
  if (tests.length === 0) flags.push('no tests');
  if (risk.impact === 'H' && tests.length > 0 && tests.length < MIN_TESTS_HIGH) {
    flags.push(`under ${MIN_TESTS_HIGH} tests`);
  }
  if (risk.impact === 'H' && layers.length > 0 && layers.length < MIN_LAYERS_HIGH) {
    flags.push(risk.oneLayerReason ? `1 layer, accepted: ${risk.oneLayerReason}` : '1 layer');
  }
  return { risk, tests, layers, status, flags };
}

/** The worst outcome wins: failed, then flaky, then all skipped, then passed. */
function statusOf(tests: TestRun[]): string {
  const count = (status: TestRun['status']) => tests.filter((t) => t.status === status).length;
  if (tests.length === 0) return '—';
  if (count('unexpected') > 0) return `❌ ${count('unexpected')} failed`;
  if (count('flaky') > 0) return `⚠ ${count('flaky')} flaky`;
  if (count('skipped') === tests.length) return '⏭ skipped';
  return '✅';
}

function printTable(rows: RiskRow[], total: number, untagged: TestRun[]) {
  console.log(`\nCoverage by risk (${total} tests)\n`);
  const idWidth = Math.max(...rows.map((r) => r.risk.tag.length)) - '@risk:'.length;
  for (const row of rows) {
    const id = row.risk.tag.replace('@risk:', '').padEnd(idWidth);
    const count = `${row.tests.length} tests`.padEnd(9);
    const layers = (row.layers.join(', ') || '—').padEnd(12);
    const flags = row.flags.length ? `  ⚠ ${row.flags.join('; ')}` : '';
    console.log(`${id}  ${row.risk.impact}  ${count} ${layers} ${row.status}${flags}`);
  }
  if (untagged.length > 0) {
    console.log(`\n${untagged.length} test(s) carry no @risk tag:`);
    for (const t of untagged) console.log(`  [${t.layer}] ${t.file} › ${t.title}`);
  }
}

/** In GitHub Actions, the same table as Markdown on the run's Summary page. */
function writeJobSummary(rows: RiskRow[]) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file) return;
  const lines = [
    '## Coverage by risk',
    '',
    '| Risk | Impact | Tests | Layers | Status | Flags |',
    '| --- | --- | --- | --- | --- | --- |',
    ...rows.map(
      (r) =>
        `| ${r.risk.tag.replace('@risk:', '')}: ${r.risk.title} | ${r.risk.impact} | ${r.tests.length} | ${r.layers.join(', ') || '—'} | ${r.status} | ${r.flags.join('; ') || ''} |`,
    ),
    '',
  ];
  appendFileSync(file, lines.join('\n'));
}
