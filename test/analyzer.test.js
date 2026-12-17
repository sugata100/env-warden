import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { analyzeEnv, levenshteinDistance } from '../src/analyzer.js';
import { parseEnvContent } from '../src/envParser.js';

describe('analyzer', () => {
  it('levenshtein distance', () => {
    assert.equal(levenshteinDistance('API_URL', 'API_URL'), 0);
    assert.equal(levenshteinDistance('API_URL', 'API_URLS'), 1);
    assert.equal(levenshteinDistance('DATABSE_URL', 'DATABASE_URL'), 1);
    assert.equal(levenshteinDistance('STRPE_KY', 'STRIPE_KEY'), 2);
    assert.equal(levenshteinDistance('', 'ABC'), 3);
    assert.equal(levenshteinDistance('COMPLETELY', 'DIFFERENT'), 8);
  });

  it('strips UTF-8 BOM from .env', () => {
    const parsed = parseEnvContent('\uFEFFAPI_URL=https://api.test\n');
    assert.deepEqual(parsed.keys, ['API_URL']);
  });

  it('catches missing, typos, prefix mismatch, empty, unused, undocumented', () => {
    const codeReferences = new Map([
      ['API_URLS', [{ file: 'src/api.js', line: 4 }]],
      ['STRIPE_KEY', [{ file: 'src/pay.js', line: 10 }]],
      ['BRAND_NEW_SECRET', [{ file: 'src/auth.js', line: 2 }]],
      ['DATABASE_URL', [{ file: 'src/db.js', line: 7 }]],
      ['VALID_KEY', [{ file: 'src/app.js', line: 1 }]],
    ]);

    const envFile = {
      exists: true,
      ...parseEnvContent([
        '# local env',
        'API_URL="https://api.example.com" # inline',
        'export VITE_STRIPE_KEY=pk_test_123',
        'DATABASE_URL=',
        'VALID_KEY=ok',
        'LEGACY_UNUSED=true',
      ].join('\n')),
    };

    const exampleFile = {
      exists: true,
      ...parseEnvContent(['API_URL=', 'DATABASE_URL=', 'VALID_KEY='].join('\n')),
    };

    const out = analyzeEnv({ codeReferences, envFile, exampleFile });

    assert.equal(out.missingInEnv.length, 3);
    assert.equal(out.missingInEnv.find((m) => m.key === 'API_URLS').suggestion, 'API_URL');
    assert.equal(out.missingInEnv.find((m) => m.key === 'STRIPE_KEY').suggestion, 'VITE_STRIPE_KEY');
    assert.equal(out.missingInEnv.find((m) => m.key === 'BRAND_NEW_SECRET').suggestion, null);

    assert.deepEqual(out.undocumentedInExample, [
      'API_URLS',
      'BRAND_NEW_SECRET',
      'LEGACY_UNUSED',
      'STRIPE_KEY',
      'VITE_STRIPE_KEY',
    ]);
    assert.deepEqual(out.emptyInEnv, [{ key: 'DATABASE_URL', line: 4 }]);
    assert.deepEqual(
      out.unusedInEnv.map((u) => u.key),
      ['API_URL', 'LEGACY_UNUSED', 'VITE_STRIPE_KEY']
    );
    assert.equal(out.typos.length, 2);
  });

  it('handles missing .env and .env.example', () => {
    const codeReferences = new Map([['APP_SECRET', [{ file: 'src/index.js', line: 1 }]]]);
    const empty = { exists: false, entries: new Map(), keys: [], emptyKeys: [] };

    const out = analyzeEnv({ codeReferences, envFile: empty, exampleFile: empty });
    assert.equal(out.missingInEnv.length, 1);
    assert.deepEqual(out.undocumentedInExample, ['APP_SECRET']);
    assert.deepEqual(out.unusedInEnv, []);
    assert.deepEqual(out.emptyInEnv, []);
  });
});
