import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  extractEnvReferences,
  scanDirectory,
  stripCommentsPreservingLines,
} from '../src/scanner.js';

describe('extractEnvReferences', () => {
  it('finds dot notation on process.env and import.meta.env', () => {
    const code = [
      'const api = process.env.API_KEY;',
      'const url = import.meta.env.VITE_API_URL;',
      'const ignored = myprocess.env.NOT_REAL;',
    ].join('\n');

    assert.deepEqual(extractEnvReferences(code, 'src/config.js'), [
      { key: 'API_KEY', file: 'src/config.js', line: 1 },
      { key: 'VITE_API_URL', file: 'src/config.js', line: 2 },
    ]);
  });

  it('finds bracket notation with single and double quotes', () => {
    const code = [
      "const a = process.env['STRIPE_SECRET'];",
      'const b = process.env["DATABASE_URL"];',
      "const c = import.meta.env[ 'VITE_PUBLIC_KEY' ];",
    ].join('\n');

    assert.deepEqual(extractEnvReferences(code, 'src/payments.ts'), [
      { key: 'STRIPE_SECRET', file: 'src/payments.ts', line: 1 },
      { key: 'DATABASE_URL', file: 'src/payments.ts', line: 2 },
      { key: 'VITE_PUBLIC_KEY', file: 'src/payments.ts', line: 3 },
    ]);
  });

  it('handles destructuring with aliases, defaults, and rest', () => {
    const code = [
      'const {',
      '  API_KEY,',
      "  DB_URL: db = 'postgres://localhost/app',",
      '  REDIS_URL: redis,',
      '  ...rest',
      '} = process.env;',
      '',
      'const { VITE_APP_NAME } = import.meta.env;',
    ].join('\n');

    assert.deepEqual(extractEnvReferences(code, 'src/env.mjs'), [
      { key: 'API_KEY', file: 'src/env.mjs', line: 2 },
      { key: 'DB_URL', file: 'src/env.mjs', line: 3 },
      { key: 'REDIS_URL', file: 'src/env.mjs', line: 4 },
      { key: 'VITE_APP_NAME', file: 'src/env.mjs', line: 8 },
    ]);
  });

  it('skips JS and HTML comments without shifting line numbers', () => {
    const code = [
      '// const fake1 = process.env.COMMENTED_LINE;',
      'const real1 = "https://example.com"; // process.env.TRAILING_COMMENT',
      '/*',
      ' * const fake2 = process.env.BLOCK_COMMENT;',
      ' */',
      'const real2 = `Bearer ${process.env.AUTH_TOKEN}`;',
    ].join('\n');

    assert.deepEqual(extractEnvReferences(code, 'src/auth.js'), [
      { key: 'AUTH_TOKEN', file: 'src/auth.js', line: 6 },
    ]);

    const vue = [
      '<template>',
      '  <!-- {{ import.meta.env.VITE_COMMENTED_HTML }} -->',
      '  <div>{{ import.meta.env.VITE_REAL_TITLE }}</div>',
      '</template>',
    ].join('\n');

    assert.deepEqual(extractEnvReferences(vue, 'src/App.vue'), [
      { key: 'VITE_REAL_TITLE', file: 'src/App.vue', line: 3 },
    ]);
  });

  it('keeps the same line count after stripping comments', () => {
    const src = 'line1\n/*\nline3\nline4\n*/\nline6';
    assert.equal(stripCommentsPreservingLines(src).split('\n').length, 6);
  });

  it('ignores common built-in env keys by default', () => {
    const code = [
      'process.env.NODE_ENV',
      'import.meta.env.MODE',
      'import.meta.env.DEV',
      'import.meta.env.PROD',
      'import.meta.env.SSR',
      'import.meta.env.BASE_URL',
      'process.env.CI',
      'process.env.TZ',
      'process.env.PORT',
      'process.env.CUSTOM_SECRET',
    ].join('\n');

    assert.deepEqual(extractEnvReferences(code, 'src/server.js'), [
      { key: 'CUSTOM_SECRET', file: 'src/server.js', line: 10 },
    ]);
  });
});

describe('scanDirectory', () => {
  it('walks nested files and skips ignored folders', async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'env-warden-scan-'));

    try {
      await mkdir(path.join(tmp, 'src', 'nested'), { recursive: true });
      await mkdir(path.join(tmp, 'node_modules', 'pkg'), { recursive: true });
      await mkdir(path.join(tmp, 'dist'), { recursive: true });
      await mkdir(path.join(tmp, 'generated'), { recursive: true });

      await writeFile(path.join(tmp, 'src', 'index.ts'), 'export const k = process.env.PRIMARY_KEY;\n');
      await writeFile(
        path.join(tmp, 'src', 'nested', 'Widget.svelte'),
        '<script>const u = import.meta.env.VITE_WIDGET_URL;</script>\n'
      );
      await writeFile(path.join(tmp, 'src', 'notes.md'), 'process.env.IGNORED_MD\n');
      await writeFile(path.join(tmp, 'node_modules', 'pkg', 'index.js'), 'process.env.FROM_NM\n');
      await writeFile(path.join(tmp, 'dist', 'bundle.js'), 'process.env.FROM_DIST\n');
      await writeFile(path.join(tmp, 'generated', 'gen.js'), 'process.env.FROM_GEN\n');

      const res = await scanDirectory(tmp, { ignoreDirs: ['generated'] });

      assert.equal(res.filesScanned, 2);
      assert.deepEqual([...res.references.keys()].sort(), ['PRIMARY_KEY', 'VITE_WIDGET_URL']);
      assert.deepEqual(res.references.get('PRIMARY_KEY'), [
        { file: path.join('src', 'index.ts'), line: 1 },
      ]);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});
