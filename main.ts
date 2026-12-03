// AZURA BAY 3D's hand-in program (Node 22, standard library only). The game
// itself lives in game/ as plain static files — index.html plus ES modules
// on Three.js (vendored as game/vendor/three.min.js), drawn entirely in code
// with no network request — and this program hands those files in: it copies
// game/ and screenshots/ from beside this file into /output and writes
// /output/dossier.json, the summary the judge reads, using the vendored
// make.fun library. Outside the grader, the output directory is
// MAKEFUN_OUTPUT_DIR instead of /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// The screenshots are real renders of the game's own code, staged with the
// ?shot= parameter the game honours: 1-cover is a three-star chase at golden
// hour behind the Comet GT, 2 is a carjacking downtown on foot, 3 is the
// delivery run arriving at the marina at dusk, 4 is a five-star night chase
// with the helicopter overhead and a roadblock ahead.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The caps the sealed scorer enforces: the dossier text stays under 160 KiB,
// at most 4 screenshots of 256 KiB each, game/ under 993 files and 48 MiB,
// and every path under game/ under 1000 bytes. game/ and screenshots/ share
// /output's own 1000-entry, 64 MiB ceiling with dossier.json. The vendored
// Three.js build counts toward game/'s 48 MiB, not toward the transcript
// count — it is a minified library under vendor/, as the rules allow.
writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  }),
);
