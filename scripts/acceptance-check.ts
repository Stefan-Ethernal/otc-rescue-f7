/**
 * Checks that `docs/acceptance.md` proves the whole specification: each sentence, rule, table row and
 * shape of `spec/` is quoted there, and each cited test or command exists.
 *
 * Usage: `pnpm check:acceptance [matrix]`; `--list` prints what has to be quoted.
 */
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const SPEC_FILES = ['spec/product.md', 'spec/api.md'];
const TEST_FILES = [
  'apps/api/src/**/*.spec.ts',
  'apps/api/test/**/*.e2e-spec.ts',
  'apps/web/src/**/*.test.{ts,tsx}',
  'e2e/tests/**/*.spec.ts',
];
const NO_REQUIREMENT = 'no requirement';

const read = (path: string) => readFileSync(join(root, path), 'utf8');

/** Only the words count: no markup, no line breaks, no borders of a table. */
function plain(markdown: string): string {
  return markdown
    .replaceAll(/\*\*|`|\\?\|/g, ' ')
    .replaceAll(/\s+/g, ' ')
    .trim();
}

function sentencesOf(paragraph: string): string[] {
  return paragraph.split(/(?<=[.:?!]\)?)\s+(?=[A-Z"`*])/);
}

/** Every part of a specification that needs a row. */
function partsOf(markdown: string): string[] {
  const pieces = markdown.split(/^```\w*$/m); // prose and code take turns
  const prose = pieces.filter((_, index) => index % 2 === 0).join('\n\n');
  const shapes = pieces.filter((_, index) => index % 2 === 1).join('\n\n');
  const blocks = prose
    .split(/\n\s*\n|\n(?=\s*(?:- |\d+\. |\|))/)
    .map((block) => block.trim())
    .filter((block) => block !== '' && !block.startsWith('#') && !/^\|[\s|-]+$/.test(block));
  return [
    ...blocks.flatMap((block) =>
      block.startsWith('|') ? [block] : sentencesOf(block.replace(/^(?:- |\d+\. )/, '')),
    ),
    ...shapes.split(/\n\s*\n/),
  ]
    .map(plain)
    .filter((part) => part !== '');
}

interface Row {
  readonly line: number;
  readonly quotes: readonly string[];
  readonly proofs: readonly string[];
}

/** The rows `| quote<br>quote | proof<br>proof |`, without the two lines of the header. */
function rowsOf(matrix: string): Row[] {
  const cells = (cell = '') =>
    cell
      .split('<br>')
      .map((text) => text.trim())
      .filter((text) => text !== '');
  return matrix
    .split('\n')
    .map((text, index) => ({ text, line: index + 1 }))
    .filter(({ text }) => text.startsWith('| ') && !/^\| (?:Specification|---)/.test(text))
    .map(({ text, line }) => {
      const [, quotes, proofs] = text.split(/(?<!\\)\|/);
      return { line, quotes: cells(quotes).map(plain), proofs: cells(proofs) };
    });
}

const tests = TEST_FILES.flatMap((pattern) => globSync(pattern, { cwd: root }))
  .map(read)
  .join('\n')
  .replaceAll(/^\s*\/\/.*$/gm, '');
/** A test that does not run proves nothing. */
const idleTests = tests.match(/\.(?:skip|only|fixme|todo|fails)\b\s*[.(]/g) ?? [];
const commands = new Set(
  [...read('package.json').matchAll(/^ {4}"([\w:]+)": /gm)].map(([, name]) => `pnpm ${name}`),
);

/** A proof is `` `pnpm <script>` `` or the exact title of a test, as it is written in its file. */
function exists(proof: string): boolean {
  const command = /^`(pnpm [\w:]+)`$/.exec(proof)?.[1];
  if (command !== undefined) return commands.has(command);
  const title = RegExp.escape(proof.replaceAll("'", String.raw`\'`));
  return new RegExp(
    String.raw`(?:\b(?:test|it|describe)|\))(?:\.describe)?\(\s*(['"\x60])(?:${title}|${RegExp.escape(proof)})\1,`,
  ).test(tests);
}

const parts = SPEC_FILES.flatMap((path) => partsOf(read(path)));

function problemsOf(rows: readonly Row[]): string[] {
  const quoted = new Set<string>();
  const problems = idleTests.map((call) => `a test is marked ${call}…)`);
  for (const { line, quotes, proofs } of rows) {
    if (quotes.length === 0) problems.push(`line ${line}: quotes nothing`);
    if (proofs.length === 0) problems.push(`line ${line}: has no proof`);
    for (const quote of quotes) {
      const found = parts.filter((part) => part.includes(quote));
      if (found.length !== 1)
        problems.push(`line ${line}: "${quote}" is in ${found.length} parts of spec/, not in one`);
      for (const part of found) quoted.add(part);
    }
    for (const proof of proofs) {
      if (proof !== NO_REQUIREMENT && !exists(proof))
        problems.push(`line ${line}: there is no test or command ${proof}`);
    }
  }
  const missing = parts.filter((part) => !quoted.has(part)).map((part) => `not quoted: ${part}`);
  return [...problems, ...missing];
}

const [argument] = process.argv.slice(2);
if (argument === '--list') {
  console.log(parts.join('\n'));
} else {
  const rows = rowsOf(readFileSync(argument ?? join(root, 'docs/acceptance.md'), 'utf8'));
  const problems = problemsOf(rows);
  if (problems.length > 0) {
    console.error(`acceptance: ${problems.length} problems\n${problems.join('\n')}`);
    process.exitCode = 1;
  } else {
    console.log(
      `acceptance: ok, ${parts.length} parts of the specification in ${rows.length} rows`,
    );
  }
}
