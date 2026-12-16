const COMMON_ENV_PREFIXES = [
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
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  let short = a;
  let long = b;
  if (short.length > long.length) {
    short = b;
    long = a;
  }

  let prev = new Array(short.length + 1);
  let curr = new Array(short.length + 1);

  for (let i = 0; i <= short.length; i += 1) {
    prev[i] = i;
  }

  for (let j = 1; j <= long.length; j += 1) {
    curr[0] = j;
    const longChar = long[j - 1];

    for (let i = 1; i <= short.length; i += 1) {
      const cost = short[i - 1] === longChar ? 0 : 1;
      curr[i] = Math.min(prev[i] + 1, curr[i - 1] + 1, prev[i - 1] + cost);
    }

    const temp = prev;
    prev = curr;
    curr = temp;
  }

  return prev[short.length];
}

function stripFrameworkPrefix(key) {
  for (const prefix of COMMON_ENV_PREFIXES) {
    if (key.startsWith(prefix) && key.length > prefix.length) {
      return key.slice(prefix.length);
    }
  }
  return key;
}

function isPrefixOrSuffixMismatch(missingKey, existingKey) {
  if (missingKey.length < 3 || existingKey.length < 3) {
    return false;
  }

  if (stripFrameworkPrefix(missingKey) === stripFrameworkPrefix(existingKey)) {
    return true;
  }

  if (
    existingKey.endsWith(`_${missingKey}`) ||
    missingKey.endsWith(`_${existingKey}`) ||
    existingKey.startsWith(`${missingKey}_`) ||
    missingKey.startsWith(`${existingKey}_`)
  ) {
    return true;
  }

  return false;
}

export function findBestTypoSuggestion(missingKey, existingKeys) {
  let best = null;
  const maxDistance = missingKey.length <= 3 ? 1 : 2;

  for (const candidate of existingKeys) {
    if (candidate === missingKey) {
      continue;
    }

    const distance = levenshteinDistance(
      missingKey.toUpperCase(),
      candidate.toUpperCase()
    );

    if (distance <= maxDistance) {
      if (!best || distance < best.distance) {
        best = { suggestion: candidate, distance, reason: 'edit-distance' };
      }
      continue;
    }

    if (isPrefixOrSuffixMismatch(missingKey, candidate)) {
      if (
        !best ||
        (best.reason === 'prefix-suffix' && distance < best.distance)
      ) {
        best = { suggestion: candidate, distance, reason: 'prefix-suffix' };
      }
    }
  }

  return best;
}

export function analyzeEnv({ codeReferences, envFile, exampleFile }) {
  const missingInEnv = [];
  const typos = [];
  const undocumentedSet = new Set();
  const unusedInEnv = [];

  for (const [key, refs] of codeReferences.entries()) {
    if (!envFile.entries.has(key)) {
      const typoMatch = findBestTypoSuggestion(key, envFile.keys);
      if (typoMatch) {
        typos.push({
          key,
          suggestion: typoMatch.suggestion,
          distance: typoMatch.distance,
          reason: typoMatch.reason,
        });
      }

      missingInEnv.push({
        key,
        references: refs,
        suggestion: typoMatch ? typoMatch.suggestion : null,
        suggestionReason: typoMatch ? typoMatch.reason : null,
      });
    }

    if (!exampleFile.entries.has(key)) {
      undocumentedSet.add(key);
    }
  }

  for (const [key, meta] of envFile.entries.entries()) {
    if (!codeReferences.has(key)) {
      unusedInEnv.push({ key, line: meta.line });
    }
    if (!exampleFile.entries.has(key)) {
      undocumentedSet.add(key);
    }
  }

  const emptyInEnv = [...envFile.emptyKeys].sort((a, b) =>
    a.key.localeCompare(b.key)
  );

  missingInEnv.sort((a, b) => a.key.localeCompare(b.key));
  typos.sort((a, b) => a.key.localeCompare(b.key));
  unusedInEnv.sort((a, b) => a.key.localeCompare(b.key));
  const undocumentedInExample = Array.from(undocumentedSet).sort((a, b) =>
    a.localeCompare(b)
  );

  return {
    missingInEnv,
    undocumentedInExample,
    unusedInEnv,
    emptyInEnv,
    typos,
  };
}
