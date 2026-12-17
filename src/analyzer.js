const FRAMEWORK_PREFIXES = [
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

  const [s, t] = a.length <= b.length ? [a, b] : [b, a];
  let prev = Array.from({ length: s.length + 1 }, (_, i) => i);
  let curr = new Array(s.length + 1);

  for (let j = 1; j <= t.length; j++) {
    curr[0] = j;
    const ch = t[j - 1];
    for (let i = 1; i <= s.length; i++) {
      const cost = s[i - 1] === ch ? 0 : 1;
      curr[i] = Math.min(prev[i] + 1, curr[i - 1] + 1, prev[i - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }

  return prev[s.length];
}

function stripPrefix(key) {
  for (const p of FRAMEWORK_PREFIXES) {
    if (key.startsWith(p) && key.length > p.length) {
      return key.slice(p.length);
    }
  }
  return key;
}

function hasPrefixMismatch(a, b) {
  if (a.length < 3 || b.length < 3) return false;
  if (stripPrefix(a) === stripPrefix(b)) return true;

  return (
    b.endsWith(`_${a}`) ||
    a.endsWith(`_${b}`) ||
    b.startsWith(`${a}_`) ||
    a.startsWith(`${b}_`)
  );
}

export function findBestTypoSuggestion(missingKey, existingKeys) {
  let best = null;
  const maxDist = missingKey.length <= 3 ? 1 : 2;
  const target = missingKey.toUpperCase();

  for (const cand of existingKeys) {
    if (cand === missingKey) continue;

    const dist = levenshteinDistance(target, cand.toUpperCase());
    if (dist <= maxDist) {
      if (!best || dist < best.distance) {
        best = { suggestion: cand, distance: dist, reason: 'edit-distance' };
      }
      continue;
    }

    if (hasPrefixMismatch(missingKey, cand)) {
      if (!best || (best.reason === 'prefix-suffix' && dist < best.distance)) {
        best = { suggestion: cand, distance: dist, reason: 'prefix-suffix' };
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

    if (!exampleFile.entries.has(key)) undocumented.add(key);
  }

  for (const [key, meta] of envFile.entries) {
    if (!codeReferences.has(key)) {
      unusedInEnv.push({ key, line: meta.line });
    }
    if (!exampleFile.entries.has(key)) undocumented.add(key);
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
