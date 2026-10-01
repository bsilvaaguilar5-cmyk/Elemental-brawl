// Builds the universal (Apple Silicon + Intel) macOS .dmg into ./release.
//
// On macOS this simply runs electron-builder (native hdiutil, ad-hoc signing).
// On Linux it cross-builds: electron-builder makes the x64 and arm64 .app
// bundles, @electron/universal merges them with lipo, rcodesign ad-hoc signs the
// result, and xorriso + libdmg-hfsplus produce a compressed UDIF .dmg.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync, readFileSync, statSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const PRODUCT = pkg.productName;
const VERSION = pkg.version;
const RELEASE = join(ROOT, 'release');
const DMG_NAME = `Elemental-Brawl-${VERSION}-universal.dmg`;
const BUILDER = join(ROOT, 'node_modules', '.bin', 'electron-builder');

function run(cmd, args, opts = {}) {
  console.log(`\n$ ${cmd} ${args.join(' ')}`);
  const r = spawnSync(cmd, args, { stdio: 'inherit', cwd: ROOT, ...opts });
  if (r.status !== 0) throw new Error(`${cmd} failed with exit code ${r.status}`);
}

function which(bin) {
  const r = spawnSync('sh', ['-c', `command -v ${bin}`], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

function need(bin, hint) {
  const p = which(bin);
  if (!p) throw new Error(`Required tool "${bin}" not found. ${hint}`);
  return p;
}

if (process.platform === 'darwin') {
  // Native path: electron-builder handles universal merge, ad-hoc signing and the DMG.
  run(BUILDER, ['--mac', 'dmg', '--universal', '--publish', 'never']);
  console.log(`\nDone. DMG is in ${RELEASE}`);
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Linux cross-build
// ---------------------------------------------------------------------------
const WORK = join(RELEASE, '.build');
rmSync(WORK, { recursive: true, force: true });
mkdirSync(WORK, { recursive: true });

// 1) Per-architecture app bundles (signing is skipped off-macOS).
run(BUILDER, ['--mac', 'dir', '--x64', '--arm64', '--publish', 'never', `-c.directories.output=${WORK}`, '-c.mac.identity=null']);
const x64App = join(WORK, 'mac', `${PRODUCT}.app`);
const armApp = join(WORK, 'mac-arm64', `${PRODUCT}.app`);
if (!existsSync(x64App) || !existsSync(armApp)) throw new Error('electron-builder did not produce both architectures');

// 2) Merge into a universal binary. @electron/universal shells out to `lipo`.
let lipo = which('lipo');
const env = { ...process.env };
if (!lipo) {
  const llvm = which('llvm-lipo') || which('llvm-lipo-18') || which('llvm-lipo-17') || which('llvm-lipo-16');
  if (!llvm) throw new Error('Need `lipo` (or llvm-lipo) to merge architectures. On Ubuntu: apt-get install llvm');
  const shim = join(tmpdir(), 'eb-lipo-shim');
  mkdirSync(shim, { recursive: true });
  rmSync(join(shim, 'lipo'), { force: true });
  symlinkSync(llvm, join(shim, 'lipo'));
  env.PATH = `${shim}:${env.PATH}`;
  process.env.PATH = env.PATH;
}
const uniApp = join(WORK, 'mac-universal', `${PRODUCT}.app`);
{
  const { makeUniversalApp } = require('@electron/universal');
  const realPlatform = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { value: 'darwin' });
  try {
    console.log('\nMerging x64 + arm64 into a universal app…');
    await makeUniversalApp({ x64AppPath: x64App, arm64AppPath: armApp, outAppPath: uniApp, force: true });
  } finally {
    Object.defineProperty(process, 'platform', realPlatform);
  }
}

// 3) Ad-hoc code signature (required for Apple Silicon). Uses rcodesign.
const rcodesign = which('rcodesign');
if (rcodesign) {
  run(rcodesign, ['sign', uniApp]);
} else {
  console.warn('\nWARNING: rcodesign not found; the app will not be re-signed. Install apple-codesign (rcodesign) for a valid ad-hoc signature.');
}

// 4) Stage the DMG contents: the app, an /Applications shortcut and a help note.
const stage = join(WORK, 'dmg');
mkdirSync(stage, { recursive: true });
run('cp', ['-a', uniApp, stage]);
symlinkSync('/Applications', join(stage, 'Applications'));
writeFileSync(
  join(stage, 'How to open.txt'),
  [
    'ELEMENTAL BRAWL',
    '',
    '1. Drag "Elemental Brawl" onto the Applications folder.',
    '2. The app is not notarized by Apple, so the first time you open it:',
    '   right-click (or Control-click) the app in Applications and choose "Open",',
    '   then click "Open" in the dialog.',
    '   On macOS 15+, if there is no "Open" button: open System Settings > Privacy & Security,',
    '   scroll down and click "Open Anyway" next to Elemental Brawl.',
    '',
    'Controls: WASD move, Space jump, Left click M1, Q dash, F block, 1-4 skills, R special,',
    'G awaken / ultimate, Tab or middle click lock-on, Esc pause, F11 or Ctrl+Cmd+F fullscreen.',
    '',
  ].join('\n'),
);

// 5) ISO9660 + Rock Ridge image (keeps symlinks & permissions), then compress to UDIF.
need('xorrisofs', 'On Ubuntu: apt-get install xorriso');
const dmgTool = need('dmg', 'Build libdmg-hfsplus (https://github.com/fanquake/libdmg-hfsplus) and put its `dmg` binary on PATH.');
const iso = join(WORK, 'uncompressed.iso');
run('xorrisofs', ['-quiet', '-D', '-l', '-V', PRODUCT, '-no-pad', '-r', '-dir-mode', '0755', '-o', iso, stage]);
const out = join(RELEASE, DMG_NAME);
rmSync(out, { force: true });
run(dmgTool, [iso, out]);

// 6) Clean up intermediates but keep the universal .app for inspection.
rmSync(iso, { force: true });
rmSync(stage, { recursive: true, force: true });
rmSync(join(WORK, 'mac'), { recursive: true, force: true });
rmSync(join(WORK, 'mac-arm64'), { recursive: true, force: true });
const mb = (statSync(out).size / 1048576).toFixed(1);
console.log(`\nDone: ${out} (${mb} MB)`);
console.log('Contents of release/:', readdirSync(RELEASE).join(', '));
void execFileSync;
