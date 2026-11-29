// TOPPLEWORKS hand-in program. The game itself is plain static files under game/
// (index.html plus ES modules, canvas art, WebAudio synth — no build step, no network).
// This script packages that directory for make.fun: it copies game/ and screenshots/
// into the output directory and writes dossier.json there, using the vendored
// makefun-game.ts library so the dossier matches what the scorer will rebuild.
//
//   MAKEFUN_OUTPUT_DIR=/output node main.ts
//
// The output directory defaults to /output when MAKEFUN_OUTPUT_DIR is unset.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(out, { recursive: true });

cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
const shots = join(here, 'screenshots');
if (existsSync(shots)) {
  cpSync(shots, join(out, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(out, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  });
  writeFileSync(join(out, 'dossier.json'), dossier);
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
