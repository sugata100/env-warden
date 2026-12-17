import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseEnvContent } from './envParser.js';

const HEADER = '# Added by env-warden';

export async function fixEnvExample(exampleFilePath, keysToAdd) {
  const requested = [...new Set(keysToAdd)].sort((a, b) => a.localeCompare(b));
  if (requested.length === 0) {
    return {
      modified: false,
      created: false,
      filePath: exampleFilePath,
      addedKeys: [],
    };
  }

  let existing = '';
  let exists = true;

  try {
    existing = await readFile(exampleFilePath, 'utf8');
  } catch (err) {
    if (err?.code === 'ENOENT') {
      exists = false;
    } else {
      throw new Error(`Could not read "${exampleFilePath}": ${err.message}`);
    }
  }

  const parsed = exists ? parseEnvContent(existing) : { entries: new Map() };
  const toAppend = requested.filter((key) => !parsed.entries.has(key));

  if (toAppend.length === 0) {
    return {
      modified: false,
      created: false,
      filePath: exampleFilePath,
      addedKeys: [],
    };
  }

  const block = [HEADER, ...toAppend.map((k) => `${k}=`)].join('\n');
  let next;

  if (!exists || !existing.trim()) {
    next = block + '\n';
  } else {
    const sep = existing.endsWith('\n') ? '\n' : '\n\n';
    next = existing + sep + block + '\n';
  }

  await mkdir(path.dirname(exampleFilePath), { recursive: true });
  await writeFile(exampleFilePath, next, 'utf8');

  return {
    modified: true,
    created: !exists,
    filePath: exampleFilePath,
    addedKeys: toAppend,
  };
}
