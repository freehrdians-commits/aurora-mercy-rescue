// Aurora Mercy — entry program (Node 22, standard library only).
// Hands the static flight game in game/ plus its screenshots/ to the grader:
// both trees are copied into the output directory and dossier.json is written
// there with the vendored make.fun library. Outside the grader container the
// MAKEFUN_OUTPUT_DIR environment variable stands in for /output, e.g.
//   MAKEFUN_OUTPUT_DIR=out node main.ts
// The run is deterministic: same repository bytes in, same output bytes out,
// and a preflight pass refuses a broken tree before anything is copied.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Caps mirror the scorer's gate so a local run refuses exactly what the
// sealed gate would refuse, instead of handing in an invalid entry quietly.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

interface TreeReport {
  files: number;
  bytes: number;
  names: string[];
}

// Walk a tree in sorted order, counting files and bytes. Sorting keeps the
// report (and any refusal built from it) identical between the two runs.
function inspectTree(root: string, relative: string): TreeReport {
  const report: TreeReport = { files: 0, bytes: 0, names: [] };
  const absolute = join(root, relative);
  if (!existsSync(absolute)) return report;
  for (const entry of readdirSync(absolute, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const childRelative = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      const nested = inspectTree(root, childRelative);
      report.files += nested.files;
      report.bytes += nested.bytes;
      report.names.push(...nested.names);
    } else if (entry.isFile()) {
      report.files += 1;
      report.bytes += statSync(join(root, childRelative)).size;
      report.names.push(childRelative);
    }
  }
  return report;
}

// The handful of facts the gate will certainly check, verified up front so a
// local run names the problem instead of producing a half-written output.
function preflight(): string[] {
  const problems: string[] = [];
  if (!existsSync(join(repoRoot, 'game', 'index.html'))) {
    problems.push('game/index.html is missing');
  }
  if (!existsSync(join(repoRoot, 'vendor', 'makefun-game.ts'))) {
    problems.push('vendor/makefun-game.ts is missing');
  }
  const shots = inspectTree(repoRoot, 'screenshots');
  if (shots.files < 3 || shots.files > 4) {
    problems.push(`screenshots/ holds ${shots.files} files, the gate wants 3 or 4`);
  }
  for (const name of shots.names) {
    const size = statSync(join(repoRoot, name)).size;
    if (size > caps.screenshots.max_bytes) {
      problems.push(`${name} is ${size} bytes, over the ${caps.screenshots.max_bytes} cap`);
    }
  }
  const game = inspectTree(repoRoot, 'game');
  if (game.files > caps.game_max_files) {
    problems.push(`game/ holds ${game.files} files, over the ${caps.game_max_files} cap`);
  }
  if (game.bytes > caps.game_max_bytes) {
    problems.push(`game/ is ${game.bytes} bytes, over the ${caps.game_max_bytes} cap`);
  }
  return problems;
}

const problems = preflight();
if (problems.length > 0) {
  for (const problem of problems) console.error(`aurora-mercy: preflight: ${problem}`);
  process.exit(1);
}

mkdirSync(outputDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
cpSync(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });

try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  const game = inspectTree(outputDir, 'game');
  const shots = inspectTree(outputDir, 'screenshots');
  console.log(
    `aurora-mercy: game files=${game.files} bytes=${game.bytes} ` +
    `screenshots=${shots.files} dossier bytes=${Buffer.byteLength(dossier)}`,
  );
} catch (err) {
  console.error(`aurora-mercy: dossier refused: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
}
