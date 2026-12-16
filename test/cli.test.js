import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI_PATH = path.resolve(__dirname, '..', 'bin', 'cli.js');

async function runCli(args) {
  try {
    const { stdout, stderr } = await execFileAsync(
      process.execPath,
      [CLI_PATH, ...args],
      {
        env: { ...process.env, NO_COLOR: '1' },
      }
    );
    return { code: 0, stdout, stderr };
  } catch (error) {
    return {
      code: typeof error.code === 'number' ? error.code : 1,
      stdout: error.stdout ?? '',
      stderr: error.stderr ?? '',
    };
  }
}

describe('CLI end-to-end integration', () => {
  it('exits 0 on a healthy project', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'env-warden-healthy-'));
    try {
      await mkdir(path.join(dir, 'src'), { recursive: true });
      await writeFile(
        path.join(dir, 'src', 'app.js'),
        'export const url = process.env.API_URL;\n'
      );
      await writeFile(path.join(dir, '.env'), 'API_URL=https://api.test\n');
      await writeFile(path.join(dir, '.env.example'), 'API_URL=\n');

      const res = await runCli(['--dir', dir]);
      assert.equal(res.code, 0);
      assert.match(res.stdout, /All environment variables are configured/);
      assert.match(res.stdout, /Scanned 1 file/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('exits 1 when variables are missing and suggests likely typos', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'env-warden-typo-'));
    try {
      await mkdir(path.join(dir, 'src'), { recursive: true });
      await writeFile(
        path.join(dir, 'src', 'client.js'),
        [
          'const url = process.env.API_URLS;',
          'const key = process.env.MISSING_KEY;',
        ].join('\n')
      );
      await writeFile(path.join(dir, '.env'), 'API_URL=https://api.test\n');
      await writeFile(path.join(dir, '.env.example'), 'API_URL=\n');

      const res = await runCli(['--dir', dir]);
      assert.equal(res.code, 1);
      assert.match(res.stdout, /API_URLS/);
      assert.match(res.stdout, /Did you mean "API_URL"\?/);
      assert.match(res.stdout, /MISSING_KEY/);
      assert.match(res.stdout, /2 missing, 1 typo/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('respects --strict mode on warnings and --json output without leaking secrets', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'env-warden-strict-'));
    const secretValue = 'SUPER_SECRET_TOKEN_DO_NOT_LEAK';
    try {
      await mkdir(path.join(dir, 'src'), { recursive: true });
      await writeFile(
        path.join(dir, 'src', 'index.js'),
        'const token = process.env.AUTH_TOKEN;\n'
      );
      await writeFile(
        path.join(dir, '.env'),
        `AUTH_TOKEN=${secretValue}\nUNUSED_KEY=abc\n`
      );
      await writeFile(path.join(dir, '.env.example'), 'AUTH_TOKEN=\n');

      const nonStrict = await runCli(['--dir', dir]);
      assert.equal(nonStrict.code, 0);

      const strictRes = await runCli(['--dir', dir, '--strict', '--json']);
      assert.equal(strictRes.code, 1);
      assert.equal(strictRes.stdout.includes(secretValue), false);

      const parsed = JSON.parse(strictRes.stdout);
      assert.equal(parsed.exitCode, 1);
      assert.deepEqual(parsed.analysis.missingInEnv, []);
      assert.deepEqual(parsed.analysis.undocumentedInExample, ['UNUSED_KEY']);
      assert.equal(parsed.analysis.unusedInEnv[0].key, 'UNUSED_KEY');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('safely appends empty keys with --fix without ever copying secret values', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'env-warden-fix-'));
    const secretValue = 'LIVE_SECRET_99999';
    try {
      await mkdir(path.join(dir, 'src'), { recursive: true });
      await writeFile(
        path.join(dir, 'src', 'config.js'),
        'const { DB_URL, JWT_SECRET } = process.env;\n'
      );
      await writeFile(
        path.join(dir, '.env'),
        `DB_URL=postgres://user:${secretValue}@localhost/db\nJWT_SECRET=${secretValue}\n`
      );

      const res = await runCli(['--dir', dir, '--fix']);
      assert.equal(res.code, 0);

      const createdExample = await readFile(
        path.join(dir, '.env.example'),
        'utf8'
      );
      assert.equal(createdExample.includes(secretValue), false);
      assert.equal(
        createdExample,
        '# Added by env-warden\nDB_URL=\nJWT_SECRET=\n'
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('displays help, version, and exits 2 on invalid arguments or missing directory', async () => {
    const helpRes = await runCli(['--help']);
    assert.equal(helpRes.code, 0);
    assert.match(helpRes.stdout, /Usage:/);

    const versionRes = await runCli(['-v']);
    assert.equal(versionRes.code, 0);
    assert.match(versionRes.stdout.trim(), /^\d+\.\d+\.\d+$/);

    const badFlagRes = await runCli(['--unknown-flag']);
    assert.equal(badFlagRes.code, 2);
    assert.match(badFlagRes.stderr, /env-warden error:/);

    const missingDirRes = await runCli([
      '--dir',
      path.join(os.tmpdir(), 'env-warden-definitely-does-not-exist-99999'),
    ]);
    assert.equal(missingDirRes.code, 2);
    assert.match(missingDirRes.stderr, /does not exist/);
  });
});
