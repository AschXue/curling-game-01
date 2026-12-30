// HAMMER HOUSE — Championship Curling (10 ends, 160 stones, 6 rinks, 12 drills, 8 skips).
// Entry builder for the make.fun bounty "Make the best curling game":
// copies game/ and screenshots/ into the output directory and writes
// dossier.json with make.fun's vendored library
// (vendor/makefun-game.ts, copied unchanged).
// Run with Node 22+: `node main.ts` (output: $MAKEFUN_OUTPUT_DIR or /output).
// Self-tests for the physics/rules engine: `node tests.mjs`.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR || '/output';

mkdirSync(out, { recursive: true });
for (const part of ['game', 'screenshots']) {
  rmSync(join(out, part), { recursive: true, force: true });
  cpSync(join(here, part), join(out, part), { recursive: true });
}

const dossier = buildDossier(out, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});
writeFileSync(join(out, 'dossier.json'), dossier);
console.log(`dossier.json: ${Buffer.byteLength(dossier)} bytes -> ${out}`);
