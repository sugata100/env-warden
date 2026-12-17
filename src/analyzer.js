const PREFIXES = [
  'VITE_',
  'NEXT_PUBLIC_',
  'REACT_APP_',
  'NUXT_PUBLIC_',
  'PUBLIC_',
  'SVELTE_PUBLIC_',
  'GATSBY_',
  'EXPO_PUBLIC_',
  'APP_',
];

export function levenshteinDistance(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  let prev = new Array(short.length + 1);
  let curr = new Array(short.length + 1);

  for (let i = 0; i <= short.length; i++) prev[i] = i;

  for (let j = 1; j <= long.length; j++) {
    curr[0] = j;
    const ch = long[j - 1];

    for (let i = 1; i <= short.length; i++) {
      const cost = short[i - 1] === ch ? 0 : 1;
      curr[i] = Math.min(prev[i] + 1, curr[i - 1] + 1, prev[i - 1] + cost);
    }

    [prev, curr] = [curr, prev];
  }

  return prev[short.length];
}

function stripPrefix(key) {
  for (const p of PREFIXES) {
    if (key.startsWith(p) && key.length > p.length) {
      return key.slice(p.length);
    }
  }
  return key;
}

function isPrefixMismatch(missingKey, existingKey) {
  if (missingKey.length < 3 || existingKey.length < 3) return false;
  if (stripPrefix(missingKey) === stripPrefix(existingKey)) return true;

  return (
    existingKey.endsWith(`_${missingKey}`) ||
    missingKey.endsWith(`_${existingKey}`) ||
    existingKey.startsWith(`${missingKey}_`) ||
    missingKey.startsWith(`${existingKey}_`)
  );
}

export function findBestTypoSuggestion(missingKey, existingKeys) {
  let best = null;
  const maxDist = missingKey.length <= 3 ? 1 : 2;
  const upperMissing = missingKey.toUpperCase();

  for (const candidate of existingKeys) {
    if (candidate === missingKey) continue;

    const distance = levenshteinDistance(upperMissing, candidate.toUpperCase());
    if (distance <= maxDist) {
      if (!best || distance < best.distance) {
        best = { suggestion: candidate, distance, reason: 'edit-distance' };
      }
      continue;
    }

    if (isPrefixMismatch(missingKey, candidate)) {
      if (!best || (best.reason === 'prefix-suffix' && distance < best.distance)) {
        best = { suggestion: candidate, distance, reason: 'prefix-suffix' };
      }
    }
  }

  return best;
}

export function analyzeEnv({ codeReferences, envFile, exampleFile }) {
  const missingInEnv = [];
  const typos = [];
  const undocumented = new Set();
  const unusedInEnv = [];

  for (const [key, refs] of codeReferences) {
    if (!envFile.entries.has(key)) {
      const match = findBestTypoSuggestion(key, envFile.keys);
      if (match) {
        typos.push({
          key,
          suggestion: match.suggestion,
          distance: match.distance,
          reason: match.reason,
        });
      }

      missingInEnv.push({
        key,
        references: refs,
        suggestion: match?.suggestion ?? null,
        suggestionReason: match?.reason ?? null,
      });
    }

    if (!exampleFile.entries.has(key)) {
      undocumented.add(key);
    }
  }

  for (const [key, meta] of envFile.entries) {
    if (!codeReferences.has(key)) {
      unusedInEnv.push({ key, line: meta.line });
    }
    if (!exampleFile.entries.has(key)) {
      undocumented.add(key);
    }
  }

  const byKey = (a, b) => a.key.localeCompare(b.key);

  return {
    missingInEnv: missingInEnv.sort(byKey),
    undocumentedInExample: [...undocumented].sort((a, b) => a.localeCompare(b)),
    unusedInEnv: unusedInEnv.sort(byKey),
    emptyInEnv: [...envFile.emptyKeys].sort(byKey),
    typos: typos.sort(byKey),
  };
}
