// Floodlight Pitch — the Make.fun Best Soccer Game submission program
// (Node 22, standard library only). It copies game/ and screenshots/ from
// beside this file into /output (or MAKEFUN_OUTPUT_DIR outside the grader)
// and writes /output/dossier.json with the vendored make.fun library.
//
// Hard-won safety rule from a rejected run: /output is a mount owned by the
// platform, so this program NEVER removes, renames, or chmods /output
// itself. It only clears the entries INSIDE it, then copies fresh files in
// with deterministic 0644 files / 0755 directories.

import { chmodSync, cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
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

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Empty the entries inside a directory, never the directory itself.
function emptyDirectoryChildren(base: string): void {
  mkdirSync(base, { recursive: true });
  for (const entry of readdirSync(base)) {
    rmSync(join(base, entry), { recursive: true, force: true });
  }
}

// Best-effort POSIX modes: cpSync leaves files at the umask default, so walk
// the tree and pin 0644 on files and 0755 on directories (the root included).
function pinModes(rootDir: string): void {
  const apply = (path: string, mode: number): void => {
    try {
      chmodSync(path, mode);
    } catch {
      // Platforms without POSIX modes simply skip this.
    }
  };
  apply(rootDir, 0o755);
  const pending = [rootDir];
  while (pending.length > 0) {
    const base = pending.pop()!;
    for (const entry of readdirSync(base, { withFileTypes: true })) {
      const full = join(base, entry.name);
      if (entry.isDirectory()) {
        apply(full, 0o755);
        pending.push(full);
      } else if (entry.isFile()) {
        apply(full, 0o644);
      }
    }
  }
}

function stageSubmission(): void {
  emptyDirectoryChildren(outputDir);
  if (!existsSync(join(repoRoot, 'game'))) {
    console.error('main.ts: game/ is missing beside main.ts — nothing to hand in.');
    process.exit(1);
  }
  cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });
  mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
  if (existsSync(join(repoRoot, 'screenshots'))) {
    cpSync(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
  }
  pinModes(join(outputDir, 'game'));
  pinModes(join(outputDir, 'screenshots'));
}

stageSubmission();

// The scorer's own limits: only text_max_bytes shapes the bytes; the rest
// refuse an entry the scorer would refuse anyway (too many or too large
// screenshots, game/ over 993 entries or 48 MiB, a path over 1000 bytes).
const limits: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossierPath = join(outputDir, 'dossier.json');
  writeFileSync(dossierPath, buildDossier(outputDir, limits));
  try {
    chmodSync(dossierPath, 0o644);
  } catch {}
} catch (failure) {
  if (!(failure instanceof DossierError)) throw failure;
  // buildDossier stops at its first refusal; print every one so a local run
  // shows the whole picture before submission.
  console.error(buildRefusalReport(outputDir, 'game', limits, failure));
  process.exitCode = 1;
}

// ---- dossier refusals (same shape as the kit's starter main.ts) ----

function fmtNum(v: number): string {
  return v.toLocaleString('en-US');
}

function isDir(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

type TreeWalk = {
  files: { path: string; bytes: number }[];
  directories: string[];
  overlong: string[];
  perTop: Map<string, number>;
  entries: number;
};

/**
 * Every refusal buildDossier would make of `base` under `limits`, one line each.
 * A cap line names the path over it and what was measured; a plain `dossier:`
 * line names another rule a file breaks. Reads only directory listings and
 * each screenshot's first 8 bytes.
 */
function collectRefusals(base: string, tree: 'game' | 'app', limits: DossierCaps): string[] {
  const issues: string[] = [];
  const capValue = (k: 'max_files' | 'max_bytes' | 'path_max_bytes'): number | undefined =>
    (limits as unknown as Record<string, number | undefined>)[`${tree}_${k}`];
  const readDir = (path: string, shown: string) => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      issues.push('dossier: ' + shown + ' cannot be read');
      return [];
    }
  };

  const treeDir = join(base, tree);
  const maxEntries = capValue('max_files') ?? Infinity;
  const maxTreeBytes = capValue('max_bytes') ?? Infinity;
  const maxPathBytes = capValue('path_max_bytes') ?? GAME_PATH_MAX_BYTES;

  if (!isDir(treeDir)) {
    issues.push(
      'dossier: ' + tree + '/ is missing or not a directory '
      + '(it is a directory of static files, its index.html at its root)',
    );
  } else {
    const walk: TreeWalk = { files: [], directories: [], overlong: [], perTop: new Map(), entries: 0 };
    const visit = (rel: string): void => {
      const shown = rel === '' ? tree + '/' : tree + '/' + rel + '/';
      const here = rel === '' ? treeDir : join(treeDir, rel);
      for (const e of readDir(here, shown)) {
        const path = rel === '' ? e.name : rel + '/' + e.name;
        const pathBytes = Buffer.byteLength(path);
        if (pathBytes > maxPathBytes) {
          walk.overlong.push(
            'dossier cap: ' + tree + '/' + path + ' is a path of ' + fmtNum(pathBytes)
            + ' bytes (max ' + fmtNum(maxPathBytes) + ')',
          );
        }
        walk.entries += 1;
        const top = path.split('/')[0]!;
        const st = lstatSync(join(treeDir, path));
        if (st.isDirectory()) {
          walk.directories.push(path);
          visit(path);
        } else if (st.isFile()) {
          walk.files.push({ path, bytes: st.size });
        } else {
          issues.push(
            'dossier: ' + tree + '/' + path + ' is a symbolic link or special file '
            + '(' + tree + '/ holds plain files and directories only)',
          );
        }
        if (rel !== '') walk.perTop.set(top, (walk.perTop.get(top) ?? 0) + 1);
      }
    };
    visit('');

    issues.push(...walk.overlong.slice(0, 5));
    if (walk.overlong.length > 5) {
      issues.push(
        'dossier cap: ... and ' + fmtNum(walk.overlong.length - 5)
        + ' more paths under ' + tree + '/ over ' + fmtNum(maxPathBytes) + ' bytes',
      );
    }
    if (walk.entries > maxEntries) {
      const most = [...walk.perTop]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([top, count]) => tree + '/' + top + '/ (' + fmtNum(count) + ')');
      const tail = most.length > 0 ? '; the most in ' + most.join(', ') : '';
      issues.push(
        'dossier cap: ' + tree + '/ has ' + fmtNum(walk.entries)
        + ' files and directories (max ' + fmtNum(maxEntries) + ')' + tail,
      );
    }
    const total = walk.files.reduce((sum, f) => sum + f.bytes, 0);
    if (total > maxTreeBytes) {
      const largest = [...walk.files]
        .sort((a, b) => b.bytes - a.bytes)
        .slice(0, 3)
        .map((f) => tree + '/' + f.path + ' (' + fmtNum(f.bytes) + ' bytes)');
      issues.push(
        'dossier cap: ' + tree + "/'s files come to " + fmtNum(total)
        + ' bytes (max ' + fmtNum(maxTreeBytes) + '); the largest: ' + largest.join(', '),
      );
    }
    const index = walk.files.find((f) => f.path === 'index.html');
    if (walk.directories.includes('index.html')) {
      issues.push('dossier: ' + tree + '/index.html is a directory, not the page');
    } else if (index === undefined) {
      issues.push(
        'dossier: ' + tree + '/index.html is missing '
        + "(the page a browser opens, at " + tree + "/'s root)",
      );
    } else if (index.bytes > INDEX_HTML_MAX_BYTES) {
      issues.push(
        'dossier cap: ' + tree + '/index.html is ' + fmtNum(index.bytes)
        + ' bytes (max ' + fmtNum(INDEX_HTML_MAX_BYTES) + ')',
      );
    }
  }

  // screenshots/: plain files whose names do not start with '.', in name order.
  const shotsDir = join(base, 'screenshots');
  const maxShots = Math.min(limits.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(limits.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDir(shotsDir)) {
    issues.push(
      'dossier: screenshots/ is missing or not a directory '
      + '(it holds your PNG or JPEG screenshots, the first by name the cover)',
    );
  } else {
    const shots = readDir(shotsDir, 'screenshots/')
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) {
      issues.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    }
    if (shots.length > maxShots) {
      issues.push(
        'dossier cap: screenshots/ has ' + fmtNum(shots.length)
        + ' files (max ' + fmtNum(maxShots) + '): ' + shots.join(', '),
      );
    }
    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const path = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        issues.push(
          'dossier: screenshots/' + name + ': a name is letters, digits and . _ -, '
          + '1 to 128 characters, not starting with . or -',
        );
      }
      const bytes = lstatSync(path).size;
      if (bytes > maxShotBytes) {
        issues.push(
          'dossier cap: screenshots/' + name + ' is ' + fmtNum(bytes)
          + ' bytes (max ' + fmtNum(maxShotBytes) + ')',
        );
      }
      const head = Buffer.alloc(8);
      const fd = openSync(path, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      const isPng = head.equals(pngMagic);
      const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpeg) {
        issues.push(
          'dossier: screenshots/' + name + ' is neither a PNG nor a JPEG '
          + '(screenshots/ holds only the images: keep a file such as shots.json beside it)',
        );
      }
    }
  }
  return issues;
}

/** What main.ts prints on stderr when buildDossier refuses: every refusal, then buildDossier's own words. */
function buildRefusalReport(base: string, tree: 'game' | 'app', limits: DossierCaps, failure: Error): string {
  let issues: string[] = [];
  try {
    issues = collectRefusals(base, tree, limits);
  } catch {
    // A file that went away mid-walk: buildDossier's own words below still name what it refused.
  }
  if (issues.length === 0) return 'main.ts: no dossier.json written: ' + failure.message;
  const header = 'main.ts: no dossier.json written: buildDossier refuses this entry ('
    + (issues.length === 1 ? '1 reason' : issues.length + ' reasons') + '):';
  const lines = [header, ...issues.map((line) => '  ' + line)];
  lines.push('(buildDossier stopped at the first it met: ' + failure.message + ')');
  return lines.join('\n');
}
