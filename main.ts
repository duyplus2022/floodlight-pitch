// Floodlight Pitch — the Make.fun Best Soccer Game submission program
// (Node 22, standard library only). It copies game/ and screenshots/ from
// beside this file into /output (or MAKEFUN_OUTPUT_DIR outside the grader)
// and writes /output/dossier.json with the vendored make.fun library.
//
// Hard-won safety rule from a rejected run: /output is a mount owned by
// the platform, so this program NEVER removes, renames, or chmods /output
// itself. It only clears the entries INSIDE it, then copies fresh files
// in with deterministic 0644 files / 0755 directories.

import {
  chmodSync, closeSync, cpSync, existsSync, lstatSync, mkdirSync,
  openSync, readdirSync, readSync, rmSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import {
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Empty the entries inside a directory, never the directory itself.
function emptyDir(base: string): void {
  mkdirSync(base, { recursive: true });
  for (const entry of readdirSync(base)) {
    rmSync(join(base, entry), { recursive: true, force: true });
  }
}

// Best-effort POSIX modes: cpSync leaves files at the umask default, so walk
// the tree and pin 0644 on files and 0755 on directories (the root included).
function fixModes(rootDir: string): void {
  const chmodOne = (path: string, mode: number): void => {
    try {
      chmodSync(path, mode);
    } catch {
      // Platforms without POSIX modes simply skip this.
    }
  };
  chmodOne(rootDir, 0o755);
  const pending = [rootDir];
  while (pending.length > 0) {
    const base = pending.pop()!;
    for (const entry of readdirSync(base, { withFileTypes: true })) {
      const full = join(base, entry.name);
      if (entry.isDirectory()) {
        chmodOne(full, 0o755);
        pending.push(full);
      } else if (entry.isFile()) {
        chmodOne(full, 0o644);
      }
    }
  }
}

function stageFiles(): void {
  emptyDir(outDir);
  const gameSrc = join(root, 'game');
  const gameDst = join(outDir, 'game');
  const shotsSrc = join(root, 'screenshots');
  const shotsDst = join(outDir, 'screenshots');
  if (!existsSync(gameSrc)) {
    console.error('main.ts: game/ is missing beside main.ts — nothing to hand in.');
    process.exit(1);
  }
  cpSync(gameSrc, gameDst, { recursive: true });
  mkdirSync(shotsDst, { recursive: true });
  if (existsSync(shotsSrc)) {
    cpSync(shotsSrc, shotsDst, { recursive: true });
  }
  fixModes(gameDst);
  fixModes(shotsDst);
}

stageFiles();

// The scorer's own limits: only text_max_bytes shapes the bytes; the rest
// refuse an entry the scorer would refuse anyway (too many or too large
// screenshots, game/ over 993 entries or 48 MiB, a path over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840, // dossier text budget
  screenshots: { max: 4, max_bytes: 262144 }, // at most 4 shots, 256 KiB each
  game_max_files: 993, // entry count cap for game/
  game_max_bytes: 50331648, // 48 MiB of game files
  game_path_max_bytes: 1000, // longest relative path inside game/
};

try {
  const dossierOut = join(outDir, 'dossier.json');
  writeFileSync(dossierOut, buildDossier(outDir, caps));
  try {
    chmodSync(dossierOut, 0o644);
  } catch {}
} catch (thrown) {
  if (!(thrown instanceof DossierError)) throw thrown;
  // buildDossier stops at its first refusal; print every one so a local run
  // shows the whole picture before submission.
  console.error(refusalReport(outDir, 'game', caps, thrown));
  process.exitCode = 1;
}

// ---- dossier refusals (same shape as the kit's starter main.ts) ----

function fmt(n: number): string {
  const s = n.toLocaleString('en-US');
  return s;
}

function isDirectory(p: string): boolean {
  try {
    return lstatSync(p).isDirectory();
  } catch {
    return false;
  }
}

type Walk = {
  entries: number;
  files: { path: string; bytes: number }[];
  directories: string[];
  overlong: string[];
  perTop: Map<string, number>;
};

/**
 * Every refusal buildDossier would make of `base` under `caps`, one line
 * each. A cap line names the path that broke the cap and what was measured;
 * a plain `dossier:` line names another rule a file breaks. It reads only
 * directory listings and each screenshot's first 8 bytes.
 */
function collectIssues(base: string, tree: 'game' | 'app', caps: DossierCaps): string[] {
  const problems = [] as string[];
  const capFor = (k: 'max_files' | 'max_bytes' | 'path_max_bytes'): number | undefined => {
    const key = `${tree}_${k}`;
    return (caps as unknown as Record<string, number | undefined>)[key];
  };
  const readEntries = (dirPath: string, shown: string) => {
    try {
      return readdirSync(dirPath, { withFileTypes: true });
    } catch {
      problems.push(`dossier: ${shown} cannot be read`);
      return [];
    }
  };

  const treePath = join(base, tree);
  const maxEntries = capFor('max_files') ?? Infinity;
  const maxBytes = capFor('max_bytes') ?? Infinity;
  const maxPath = capFor('path_max_bytes') ?? GAME_PATH_MAX_BYTES;

  if (!isDirectory(treePath)) {
    const msg = `dossier: ${tree}/ is missing or not a directory (it is a directory of static files, its index.html at its root)`;
    problems.push(msg);
  } else {
    const scan: Walk = { files: [], directories: [], overlong: [], perTop: new Map(), entries: 0 };
    const walk = (rel: string): void => {
      const label = rel === '' ? tree + '/' : tree + '/' + rel + '/';
      const at = rel === '' ? treePath : join(treePath, rel);
      for (const e of readEntries(at, label)) {
        const path = rel === '' ? e.name : rel + '/' + e.name;
        const pathBytes = Buffer.byteLength(path);
        if (pathBytes > maxPath) {
          const msg = `dossier cap: ${tree}/${path} is a path of ${fmt(pathBytes)} bytes (max ${fmt(maxPath)})`;
          scan.overlong.push(msg);
        }
        scan.entries += 1;
        const top = path.split('/')[0]!;
        const info = lstatSync(join(treePath, path));
        if (info.isDirectory()) {
          scan.directories.push(path);
          walk(path);
        } else if (info.isFile()) {
          scan.files.push({ path, bytes: info.size });
        } else {
          problems.push(
            'dossier: ' + tree + '/' + path + ' is a symbolic link or special file '
            + '(' + tree + '/ holds plain files and directories only)',
          );
        }
        if (rel !== '') scan.perTop.set(top, (scan.perTop.get(top) ?? 0) + 1);
      }
    };
    walk('');

    for (const line of scan.overlong.slice(0, 5)) problems.push(line);
    if (scan.overlong.length > 5) {
      const extra = scan.overlong.length - 5;
      const msg = `dossier cap: ... and ${fmt(extra)} more paths under ${tree}/ over ${fmt(maxPath)} bytes`;
      problems.push(msg);
    }
    if (scan.entries > maxEntries) {
      const most = [...scan.perTop]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([top, count]) => `${tree}/${top}/ (${fmt(count)})`);
      const tail = most.length > 0 ? '; the most in ' + most.join(', ') : '';
      const msg = `dossier cap: ${tree}/ has ${fmt(scan.entries)} files and directories (max ${fmt(maxEntries)})${tail}`;
      problems.push(msg);
    }
    const total = scan.files.reduce((sum, f) => sum + f.bytes, 0);
    if (total > maxBytes) {
      const largest = [...scan.files]
        .sort((a, b) => b.bytes - a.bytes)
        .slice(0, 3)
        .map((f) => `${tree}/${f.path} (${fmt(f.bytes)} bytes)`);
      const msg = `dossier cap: ${tree}/'s files come to ${fmt(total)} bytes (max ${fmt(maxBytes)}); the largest: ${largest.join(', ')}`;
      problems.push(msg);
    }
    const index = scan.files.find((f) => f.path === 'index.html');
    if (scan.directories.includes('index.html')) {
      problems.push('dossier: ' + tree + '/index.html is a directory, not the page');
    } else if (index === undefined) {
      const msg = `dossier: ${tree}/index.html is missing (the page a browser opens, at ${tree}/'s root)`;
      problems.push(msg);
    } else if (index.bytes > INDEX_HTML_MAX_BYTES) {
      const msg = `dossier cap: ${tree}/index.html is ${fmt(index.bytes)} bytes (max ${fmt(INDEX_HTML_MAX_BYTES)})`;
      problems.push(msg);
    }
  }

  // screenshots/: plain files whose names do not start with '.', in name order.
  const shots = join(base, 'screenshots');
  const shotCap = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const shotByteCap = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDirectory(shots)) {
    problems.push(
      'dossier: screenshots/ is missing or not a directory '
      + '(it holds your PNG or JPEG screenshots, the first by name the cover)',
    );
  } else {
    const entries = readEntries(shots, 'screenshots/');
    const names = entries
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (names.length === 0) {
      problems.push(`dossier: screenshots/ holds no image (the first by name is the cover)`);
    }
    if (names.length > shotCap) {
      const msg = `dossier cap: screenshots/ has ${fmt(names.length)} files (max ${fmt(shotCap)}): ${names.join(', ')}`;
      problems.push(msg);
    }
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of names) {
      const path = join(shots, name);
      const nameOk = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name);
      if (!nameOk) {
        problems.push(
          'dossier: screenshots/' + name + ': a name is letters, digits and . _ -, '
          + '1 to 128 characters, not starting with . or -',
        );
      }
      const bytes = lstatSync(path).size;
      if (bytes > shotByteCap) {
        const msg = `dossier cap: screenshots/${name} is ${fmt(bytes)} bytes (max ${fmt(shotByteCap)})`;
        problems.push(msg);
      }
      const head = Buffer.alloc(8);
      const fd = openSync(path, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      const pngOk = head.equals(pngSig);
      const jpgOk = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!pngOk && !jpgOk) {
        problems.push(
          'dossier: screenshots/' + name + ' is neither a PNG nor a JPEG '
          + '(screenshots/ holds only the images: keep a file such as shots.json beside it)',
        );
      }
    }
  }
  return problems;
}

/** What main.ts prints on stderr when buildDossier refuses: every refusal, then buildDossier's own words. */
function refusalReport(base: string, tree: 'game' | 'app', caps: DossierCaps, cause: Error): string {
  let problems: string[] = [];
  try {
    problems = collectIssues(base, tree, caps);
  } catch {
    // A file that went away mid-walk: buildDossier's own words below still name what it refused.
  }
  if (problems.length === 0) return 'main.ts: no dossier.json written: ' + cause.message;
  const title = 'main.ts: no dossier.json written: buildDossier refuses this entry ('
    + (problems.length === 1 ? '1 reason' : problems.length + ' reasons') + '):';
  const body = problems.map((p) => '  ' + p);
  const tail = '(buildDossier stopped at the first it met: ' + cause.message + ')';
  return [title, ...body, tail].join('\n');
}
