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

describe('scanner: extractEnvReferences', () => {
  it('extracts dot notation from process.env and import.meta.env', () => {
    const code = [
      'const api = process.env.API_KEY;',
      'const url = import.meta.env.VITE_API_URL;',
      'const ignored = myprocess.env.NOT_REAL;',
    ].join('\n');

    const refs = extractEnvReferences(code, 'src/config.js');
    assert.deepEqual(refs, [
      { key: 'API_KEY', file: 'src/config.js', line: 1 },
      { key: 'VITE_API_URL', file: 'src/config.js', line: 2 },
    ]);
  });

  it('extracts bracket notation with single and double quotes', () => {
    const code = [
      "const a = process.env['STRIPE_SECRET'];",
      'const b = process.env["DATABASE_URL"];',
      "const c = import.meta.env[ 'VITE_PUBLIC_KEY' ];",
    ].join('\n');

    const refs = extractEnvReferences(code, 'src/payments.ts');
    assert.deepEqual(refs, [
      { key: 'STRIPE_SECRET', file: 'src/payments.ts', line: 1 },
      { key: 'DATABASE_URL', file: 'src/payments.ts', line: 2 },
      { key: 'VITE_PUBLIC_KEY', file: 'src/payments.ts', line: 3 },
    ]);
  });

  it('extracts destructured variables with aliases, defaults, and exact line numbers', () => {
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

    const refs = extractEnvReferences(code, 'src/env.mjs');
    assert.deepEqual(refs, [
      { key: 'API_KEY', file: 'src/env.mjs', line: 2 },
      { key: 'DB_URL', file: 'src/env.mjs', line: 3 },
      { key: 'REDIS_URL', file: 'src/env.mjs', line: 4 },
      { key: 'VITE_APP_NAME', file: 'src/env.mjs', line: 8 },
    ]);
  });

  it('ignores single-line, multi-line, and Vue/Svelte HTML comments without shifting lines', () => {
    const code = [
      '// const fake1 = process.env.COMMENTED_LINE;',
      'const real1 = "https://example.com"; // process.env.TRAILING_COMMENT',
      '/*',
      ' * const fake2 = process.env.BLOCK_COMMENT;',
      ' */',
      'const real2 = `Bearer ${process.env.AUTH_TOKEN}`;',
    ].join('\n');

    const refs = extractEnvReferences(code, 'src/auth.js');
    assert.deepEqual(refs, [
      { key: 'AUTH_TOKEN', file: 'src/auth.js', line: 6 },
    ]);

    const vueCode = [
      '<template>',
      '  <!-- {{ import.meta.env.VITE_COMMENTED_HTML }} -->',
      '  <div>{{ import.meta.env.VITE_REAL_TITLE }}</div>',
      '</template>',
    ].join('\n');

    const vueRefs = extractEnvReferences(vueCode, 'src/App.vue');
    assert.deepEqual(vueRefs, [
      { key: 'VITE_REAL_TITLE', file: 'src/App.vue', line: 3 },
    ]);
  });

  it('preserves line count when stripping comments', () => {
    const source = 'line1\n/*\nline3\nline4\n*/\nline6';
    const stripped = stripCommentsPreservingLines(source);
    assert.equal(stripped.split('\n').length, source.split('\n').length);
  });

  it('ignores built-in framework and runtime keys by default', () => {
    const code = [
      'const a = process.env.NODE_ENV;',
      'const b = import.meta.env.MODE;',
      'const c = import.meta.env.DEV;',
      'const d = import.meta.env.PROD;',
      'const e = import.meta.env.SSR;',
      'const f = import.meta.env.BASE_URL;',
      'const g = process.env.CI;',
      'const h = process.env.TZ;',
      'const i = process.env.PORT;',
      'const j = process.env.CUSTOM_SECRET;',
    ].join('\n');

    const refs = extractEnvReferences(code, 'src/server.js');
    assert.deepEqual(refs, [
      { key: 'CUSTOM_SECRET', file: 'src/server.js', line: 10 },
    ]);
  });
});

describe('scanner: scanDirectory', () => {
  it('recursively scans supported extensions and skips ignored directories', async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'env-warden-scan-'));

    try {
      await mkdir(path.join(tempDir, 'src', 'nested'), { recursive: true });
      await mkdir(path.join(tempDir, 'node_modules', 'pkg'), { recursive: true });
      await mkdir(path.join(tempDir, 'dist'), { recursive: true });
      await mkdir(path.join(tempDir, 'custom-ignored'), { recursive: true });

      await writeFile(
        path.join(tempDir, 'src', 'index.ts'),
        'export const key = process.env.PRIMARY_KEY;\n'
      );
      await writeFile(
        path.join(tempDir, 'src', 'nested', 'Widget.svelte'),
        '<script>const url = import.meta.env.VITE_WIDGET_URL;</script>\n'
      );
      await writeFile(
        path.join(tempDir, 'src', 'notes.md'),
        'process.env.MARKDOWN_IGNORED\n'
      );
      await writeFile(
        path.join(tempDir, 'node_modules', 'pkg', 'index.js'),
        'process.env.FROM_NODE_MODULES\n'
      );
      await writeFile(
        path.join(tempDir, 'dist', 'bundle.js'),
        'process.env.FROM_DIST\n'
      );
      await writeFile(
        path.join(tempDir, 'custom-ignored', 'gen.js'),
        'process.env.FROM_CUSTOM_IGNORE\n'
      );

      const result = await scanDirectory(tempDir, {
        ignoreDirs: ['custom-ignored'],
      });

      assert.equal(result.filesScanned, 2);
      assert.deepEqual(Array.from(result.references.keys()).sort(), [
        'PRIMARY_KEY',
        'VITE_WIDGET_URL',
      ]);
      assert.deepEqual(result.references.get('PRIMARY_KEY'), [
        { file: path.join('src', 'index.ts'), line: 1 },
      ]);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
