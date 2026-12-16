import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { analyzeEnv, levenshteinDistance } from '../src/analyzer.js';
import { parseEnvContent } from '../src/envParser.js';

describe('analyzer: levenshteinDistance', () => {
  it('computes accurate edit distances', () => {
    assert.equal(levenshteinDistance('API_URL', 'API_URL'), 0);
    assert.equal(levenshteinDistance('API_URL', 'API_URLS'), 1);
    assert.equal(levenshteinDistance('DATABSE_URL', 'DATABASE_URL'), 1);
    assert.equal(levenshteinDistance('STRPE_KY', 'STRIPE_KEY'), 2);
    assert.equal(levenshteinDistance('', 'ABC'), 3);
    assert.equal(levenshteinDistance('COMPLETELY', 'DIFFERENT'), 8);
  });
});

describe('analyzer: analyzeEnv', () => {
  it('detects missing keys, typos, prefix mismatches, undocumented, empty, and unused keys', () => {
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
        '# Active environment',
        'API_URL="https://api.example.com" # inline comment',
        'export VITE_STRIPE_KEY=pk_test_123',
        'DATABASE_URL=',
        'VALID_KEY=ok',
        'LEGACY_UNUSED=true',
      ].join('\n')),
    };

    const exampleFile = {
      exists: true,
      ...parseEnvContent([
        'API_URL=',
        'DATABASE_URL=',
        'VALID_KEY=',
      ].join('\n')),
    };

    const analysis = analyzeEnv({ codeReferences, envFile, exampleFile });

    assert.equal(analysis.missingInEnv.length, 3);

    const apiUrlsItem = analysis.missingInEnv.find((m) => m.key === 'API_URLS');
    assert.equal(apiUrlsItem.suggestion, 'API_URL');
    assert.equal(apiUrlsItem.suggestionReason, 'edit-distance');
    assert.deepEqual(apiUrlsItem.references, [{ file: 'src/api.js', line: 4 }]);

    const stripeItem = analysis.missingInEnv.find(
      (m) => m.key === 'STRIPE_KEY'
    );
    assert.equal(stripeItem.suggestion, 'VITE_STRIPE_KEY');
    assert.equal(stripeItem.suggestionReason, 'prefix-suffix');

    const brandNewItem = analysis.missingInEnv.find(
      (m) => m.key === 'BRAND_NEW_SECRET'
    );
    assert.equal(brandNewItem.suggestion, null);

    assert.deepEqual(analysis.undocumentedInExample, [
      'API_URLS',
      'BRAND_NEW_SECRET',
      'LEGACY_UNUSED',
      'STRIPE_KEY',
      'VITE_STRIPE_KEY',
    ]);

    assert.deepEqual(analysis.emptyInEnv, [{ key: 'DATABASE_URL', line: 4 }]);

    assert.deepEqual(
      analysis.unusedInEnv.map((u) => u.key),
      ['API_URL', 'LEGACY_UNUSED', 'VITE_STRIPE_KEY']
    );

    assert.equal(analysis.typos.length, 2);
  });

  it('handles missing .env and .env.example files gracefully', () => {
    const codeReferences = new Map([
      ['APP_SECRET', [{ file: 'src/index.js', line: 1 }]],
    ]);

    const emptyParsed = {
      exists: false,
      entries: new Map(),
      keys: [],
      emptyKeys: [],
    };

    const analysis = analyzeEnv({
      codeReferences,
      envFile: emptyParsed,
      exampleFile: emptyParsed,
    });

    assert.equal(analysis.missingInEnv.length, 1);
    assert.equal(analysis.missingInEnv[0].key, 'APP_SECRET');
    assert.deepEqual(analysis.undocumentedInExample, ['APP_SECRET']);
    assert.deepEqual(analysis.unusedInEnv, []);
    assert.deepEqual(analysis.emptyInEnv, []);
  });
});
