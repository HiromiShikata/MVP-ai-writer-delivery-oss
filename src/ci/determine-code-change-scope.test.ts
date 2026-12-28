import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

const scriptPath = resolve('scripts', 'determine-code-change-scope.sh');

const cases = [
  { name: 'no changed files', input: '', expected: 'code=false' },
  { name: 'README.md', input: 'README.md\n', expected: 'code=false' },
  { name: 'docs/guide.md', input: 'docs/guide.md\n', expected: 'code=false' },
  { name: '.gitleaks.toml', input: '.gitleaks.toml\n', expected: 'code=false' },
  {
    name: 'scripts/pull-request-gitleaks.sh',
    input: 'scripts/pull-request-gitleaks.sh\n',
    expected: 'code=false',
  },
  {
    name: '.github/workflows/ci.yml',
    input: '.github/workflows/ci.yml\n',
    expected: 'code=true',
  },
  { name: 'src/index.ts', input: 'src/index.ts\n', expected: 'code=true' },
  {
    name: 'README.md and src/index.ts',
    input: 'README.md\nsrc/index.ts\n',
    expected: 'code=true',
  },
];

it.each(cases)(
  '$name determines whether the change is code',
  ({ input, expected }) => {
    const output = execFileSync('bash', [scriptPath], {
      input,
      encoding: 'utf8',
    });

    expect(output.trim()).toBe(expected);
  },
);
