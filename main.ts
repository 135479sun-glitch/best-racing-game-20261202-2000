import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

/** The entry's own directory: the folder this file sits in. */
const entryDir = dirname(fileURLToPath(import.meta.url));

/** Where the built entry goes: the scorer's output dir, or /output when unset. */
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** The scorer's caps for this bounty. */
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: GAME_PATH_MAX_BYTES,
};

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_MAGIC = [0xff, 0xd8, 0xff];

function startsWith(bytes: Buffer, magic: readonly number[]): boolean {
  return magic.every((b, i) => bytes[i] === b);
}

function utf8Bytes(s: string): number {
  return Buffer.byteLength(s, 'utf8');
}

/** Call `visit` for every entry below `root` (files and directories, root itself excluded). */
function walkTree(root: string, visit: (full: string, rel: string) => void): void {
  const pending: string[] = [root];
  while (pending.length > 0) {
    const dir = pending.pop()!;
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      visit(full, relative(root, full));
      if (lstatSync(full).isDirectory()) pending.push(full);
    }
  }
}

/**
 * Every way this entry breaks the caps, found by walking the copied game/ and
 * screenshots/ trees. Used only to explain a refusal; the dossier builder
 * itself is the authority on whether the entry is accepted.
 */
function findRefusals(dir: string): string[] {
  const problems: string[] = [];
  const gameDir = join(dir, 'game');
  const shotsDir = join(dir, 'screenshots');
  const shotMax = caps.screenshots?.max ?? DOSSIER_MAX_IMAGES;
  const shotMaxBytes = caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES;

  let gameStat;
  try {
    gameStat = lstatSync(gameDir);
  } catch {
    problems.push('game/ is missing');
  }
  if (gameStat !== undefined) {
    if (!gameStat.isDirectory()) {
      problems.push('game/ is not a directory');
    } else {
      let files = 0;
      let dirs = 0;
      let bytes = 0;
      walkTree(gameDir, (full, rel) => {
        const st = lstatSync(full);
        if (st.isSymbolicLink()) problems.push(`game/${rel} is a symlink`);
        if (st.isDirectory()) dirs += 1;
        if (st.isFile()) {
          files += 1;
          bytes += st.size;
        }
        if (utf8Bytes(rel) > (caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES)) {
          problems.push(
            `game/${rel} is ${utf8Bytes(rel)} bytes long, over the ${caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES} path cap`,
          );
        }
      });
      const entries = files + dirs;
      if (caps.game_max_files !== undefined && entries > caps.game_max_files) {
        problems.push(`game/ holds ${entries} files and directories, over the ${caps.game_max_files} allowed`);
      }
      if (caps.game_max_bytes !== undefined && bytes > caps.game_max_bytes) {
        problems.push(`game/ holds ${bytes} bytes, over the ${caps.game_max_bytes} allowed`);
      }
      let indexStat;
      try {
        indexStat = statSync(join(gameDir, 'index.html'));
      } catch {
        problems.push('game/index.html is missing');
      }
      if (indexStat !== undefined && indexStat.size > INDEX_HTML_MAX_BYTES) {
        problems.push(`game/index.html is ${indexStat.size} bytes, over the ${INDEX_HTML_MAX_BYTES} allowed`);
      }
    }
  }

  let shotsStat;
  try {
    shotsStat = lstatSync(shotsDir);
  } catch {
    problems.push('screenshots/ is missing');
  }
  if (shotsStat !== undefined) {
    if (!shotsStat.isDirectory()) {
      problems.push('screenshots/ is not a directory');
    } else {
      const names = readdirSync(shotsDir)
        .filter((n) => !n.startsWith('.'))
        .sort();
      if (names.length === 0) problems.push('screenshots/ holds no image');
      if (names.length > shotMax) {
        problems.push(`screenshots/ holds ${names.length} files, over the ${shotMax} allowed`);
      }
      for (const name of names) {
        const full = join(shotsDir, name);
        const st = lstatSync(full);
        if (st.isSymbolicLink()) {
          problems.push(`screenshots/${name} is a symlink`);
          continue;
        }
        if (!st.isFile()) continue;
        if (st.size > shotMaxBytes) {
          problems.push(`screenshots/${name} is ${st.size} bytes, over the ${shotMaxBytes} allowed`);
        }
        const head = readFileSync(full);
        if (!startsWith(head, PNG_MAGIC) && !startsWith(head, JPEG_MAGIC)) {
          problems.push(`screenshots/${name} is neither a PNG nor a JPEG`);
        }
      }
    }
  }

  return problems;
}

function main(): void {
  mkdirSync(outDir, { recursive: true });
  cpSync(join(entryDir, 'game'), join(outDir, 'game'), { recursive: true });
  const shots = join(entryDir, 'screenshots');
  if (existsSync(shots)) cpSync(shots, join(outDir, 'screenshots'), { recursive: true });

  let dossier: Uint8Array;
  try {
    dossier = buildDossier(outDir, caps);
  } catch (err) {
    if (err instanceof DossierError) {
      console.error('entry refused:');
      for (const problem of findRefusals(outDir)) console.error(`  - ${problem}`);
      console.error(err.message);
      process.exitCode = 1;
      return;
    }
    throw err;
  }
  writeFileSync(join(outDir, 'dossier.json'), dossier);
}

main();
