#!/usr/bin/env node
/**
 * examples/render.js — render every message in messages.json across its locales,
 * straight from the same engine the browser app uses. No dependencies.
 *
 *   node examples/render.js
 *   node examples/render.js path/to/other-catalog.json
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { format, parse, ICUError } from '../src/icu.js';

const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] ? resolve(process.cwd(), process.argv[2]) : resolve(here, 'messages.json');

const catalog = JSON.parse(readFileSync(file, 'utf8'));

let failures = 0;
for (const [key, entry] of Object.entries(catalog)) {
  console.log(`\n# ${key}`);
  console.log(`  pattern: ${entry.message.replace(/\n/g, ' ')}`);
  let ast;
  try {
    ast = parse(entry.message);
  } catch (e) {
    failures++;
    console.log(`  SYNTAX ERROR: ${e.message}`);
    continue;
  }
  for (const locale of entry.locales) {
    try {
      console.log(`  ${locale.padEnd(4)} → ${format(ast, entry.args, locale)}`);
    } catch (e) {
      failures++;
      const msg = e instanceof ICUError ? e.message : String(e);
      console.log(`  ${locale.padEnd(4)} → ERROR: ${msg}`);
    }
  }
}

console.log('');
process.exit(failures > 0 ? 1 : 0);
