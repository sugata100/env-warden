import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseEnvContent } from './envParser.js';

const HEADER = '# Added by env-warden';

export async function fixEnvExample(exampleFilePath, keysToAdd) {
  const wanted = [...new Set(keysToAdd)].sort((a, b) => a.localeCompare(b));
  if (!wanted.length) {
    return { modified: false, created: false, filePath: exampleFilePath, addedKeys: [] };
  }

  let existing = '';
  let exists = true;

  try {
    existing = await readFile(exampleFilePath, 'utf8');
  } catch (err) {
    if (err?.code === 'ENOENT') exists = false;
    else throw new Error(`Could not read "${exampleFilePath}": ${err.message}`);
  }

  const parsed = exists ? parseEnvContent(existing) : { entries: new Map() };
  const addedKeys = wanted.filter((k) => !parsed.entries.has(k));

  if (!addedKeys.length) {
    return { modified: false, created: false, filePath: exampleFilePath, addedKeys: [] };
  }

  const block = [HEADER, ...addedKeys.map((k) => `${k}=`)].join('\n');
  let next;
  if (!exists || !existing.trim()) {
    next = block + '\n';
  } else {
    next = existing + (existing.endsWith('\n') ? '\n' : '\n\n') + block + '\n';
  }

  await mkdir(path.dirname(exampleFilePath), { recursive: true });
  await writeFile(exampleFilePath, next, 'utf8');

  return { modified: true, created: !exists, filePath: exampleFilePath, addedKeys };
}
