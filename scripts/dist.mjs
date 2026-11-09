// Builds the universal (Apple Silicon + Intel) macOS app into ./release.
//
// On macOS this simply runs electron-builder (native hdiutil .dmg, ad-hoc signing).
// On Linux it cross-builds: electron-builder makes the x64 and arm64 .app
// bundles, @electron/universal merges them with lipo, rcodesign ad-hoc signs the
// result, and the app is packed into a .zip (symlinks and permissions kept).
//
// Linux does not build a .dmg: the only way to make one there is an ISO 9660
// image wrapped as UDIF (xorriso + libdmg-hfsplus), and recent macOS fails to
// copy the app out of such images (Finder error -36). A zip is what Electron
// itself ships for macOS, and macOS unpacks it with Archive Utility.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, symlinkSync, readFileSync, statSync, readdirSync } from 'node:fs';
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
const ZIP_NAME = `Elemental-Brawl-${VERSION}-mac-universal.zip`;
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

// 4) Zip the signed app. -y stores symlinks as links (the framework's Versions/Current
//    layout and the code signature depend on them); unix permissions are kept.
need('zip', 'On Ubuntu: apt-get install zip');
const out = join(RELEASE, ZIP_NAME);
rmSync(out, { force: true });
run('zip', ['-q', '-r', '-y', '-9', out, `${PRODUCT}.app`], { cwd: dirname(uniApp) });

// 5) Clean up intermediates but keep the universal .app for inspection.
rmSync(join(WORK, 'mac'), { recursive: true, force: true });
rmSync(join(WORK, 'mac-arm64'), { recursive: true, force: true });
const mb = (statSync(out).size / 1048576).toFixed(1);
console.log(`\nDone: ${out} (${mb} MB)`);
console.log('Contents of release/:', readdirSync(RELEASE).join(', '));
void execFileSync;
