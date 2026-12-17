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
const CLI = path.resolve(__dirname, '..', 'bin', 'cli.js');

async function runCli(args) {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [CLI, ...args], {
      env: { ...process.env, NO_COLOR: '1' },
    });
    return { code: 0, stdout, stderr };
  } catch (err) {
    return {
      code: typeof err.code === 'number' ? err.code : 1,
      stdout: err.stdout ?? '',
      stderr: err.stderr ?? '',
    };
  }
}

describe('CLI integration', () => {
  it('exits 0 when everything is configured', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'env-warden-ok-'));
    try {
      await mkdir(path.join(dir, 'src'), { recursive: true });
      await writeFile(path.join(dir, 'src', 'app.js'), 'export const url = process.env.API_URL;\n');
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

  it('exits 1 on missing keys and prints typo hints', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'env-warden-typo-'));
    try {
      await mkdir(path.join(dir, 'src'), { recursive: true });
      await writeFile(
        path.join(dir, 'src', 'client.js'),
        'const url = process.env.API_URLS;\nconst key = process.env.MISSING_KEY;\n'
      );
      await writeFile(path.join(dir, '.env'), 'API_URL=https://api.test\n');
      await writeFile(path.join(dir, '.env.example'), 'API_URL=\n');

      const res = await runCli(['--dir', dir]);
      assert.equal(res.code, 1);
      assert.match(res.stdout, /Did you mean "API_URL"\?/);
      assert.match(res.stdout, /MISSING_KEY/);
      assert.match(res.stdout, /2 missing, 1 typo/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('handles --strict and --json without leaking values', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'env-warden-strict-'));
    const secret = 'SUPER_SECRET_DO_NOT_LEAK';
    try {
      await mkdir(path.join(dir, 'src'), { recursive: true });
      await writeFile(path.join(dir, 'src', 'index.js'), 'const t = process.env.AUTH_TOKEN;\n');
      await writeFile(path.join(dir, '.env'), `AUTH_TOKEN=${secret}\nUNUSED_KEY=abc\n`);
      await writeFile(path.join(dir, '.env.example'), 'AUTH_TOKEN=\n');

      assert.equal((await runCli(['--dir', dir])).code, 0);

      const strict = await runCli(['--dir', dir, '--strict', '--json']);
      assert.equal(strict.code, 1);
      assert.equal(strict.stdout.includes(secret), false);

      const data = JSON.parse(strict.stdout);
      assert.equal(data.exitCode, 1);
      assert.deepEqual(data.analysis.missingInEnv, []);
      assert.deepEqual(data.analysis.undocumentedInExample, ['UNUSED_KEY']);
      assert.equal(data.analysis.unusedInEnv[0].key, 'UNUSED_KEY');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('writes empty keys with --fix and never copies values', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'env-warden-fix-'));
    const secret = 'LIVE_SECRET_99999';
    try {
      await mkdir(path.join(dir, 'src'), { recursive: true });
      await writeFile(path.join(dir, 'src', 'config.js'), 'const { DB_URL, JWT_SECRET } = process.env;\n');
      await writeFile(
        path.join(dir, '.env'),
        `DB_URL=postgres://user:${secret}@localhost/db\nJWT_SECRET=${secret}\n`
      );

      const res = await runCli(['--dir', dir, '--fix']);
      assert.equal(res.code, 0);

      const example = await readFile(path.join(dir, '.env.example'), 'utf8');
      assert.equal(example.includes(secret), false);
      assert.equal(example, '# Added by env-warden\nDB_URL=\nJWT_SECRET=\n');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('handles --help, -v, bad flags, and missing directories', async () => {
    const help = await runCli(['--help']);
    assert.equal(help.code, 0);
    assert.match(help.stdout, /Usage:/);

    const ver = await runCli(['-v']);
    assert.equal(ver.code, 0);
    assert.match(ver.stdout.trim(), /^\d+\.\d+\.\d+$/);

    const bad = await runCli(['--unknown-flag']);
    assert.equal(bad.code, 2);
    assert.match(bad.stderr, /env-warden error:/);

    const missing = await runCli([
      '--dir',
      path.join(os.tmpdir(), 'env-warden-missing-dir-99999'),
    ]);
    assert.equal(missing.code, 2);
    assert.match(missing.stderr, /Directory not found/);
  });
});
