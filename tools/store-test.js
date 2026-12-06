'use strict';
// Game Store: picks the Windows download, checks it, installs and updates in place, and refuses
// anything damaged or not from GitHub. Uses a fake GitHub and a real .zip built here.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { createStore, CATALOG, byId, okHost } = require('../src/recomps');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'store-test-'));
const mk = (rel, text) => { const f = path.join(TMP, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };

// A download like the real ones: one folder, the program, a helper, some data.
function buildZip(name, files) {
  const src = path.join(TMP, 'src-' + name); fs.rmSync(src, { recursive: true, force: true });
  for (const [rel, text] of Object.entries(files)) mk(path.join('src-' + name, rel), text);
  const zip = path.join(TMP, name);
  execFileSync('zip', ['-qr', zip, '.'], { cwd: src });
  return fs.readFileSync(zip);
}
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
// "powershell Expand-Archive <zip> <dir>" → unzip here
const exec = async (cmd, args) => { if (cmd === 'powershell.exe') execFileSync('unzip', ['-qo', args[args.length - 2], '-d', args[args.length - 1]]); else throw new Error('no ' + cmd); };

(async () => {
  assert.ok(CATALOG.length >= 4 && CATALOG.every((c) => c.id && c.repo && c.needs && c.exe instanceof RegExp), 'catalog is complete');
  assert.strictEqual(new Set(CATALOG.map((c) => c.id)).size, CATALOG.length, 'ids are unique');
  assert.ok(okHost('https://github.com/a/b/releases/download/1/x.zip') && okHost('https://objects.githubusercontent.com/x') && !okHost('https://evil.example/x.zip') && !okHost('https://github.com.evil.example/x') && !okHost('nonsense'), 'only GitHub hosts');

  const v1 = buildZip('v1.zip', { 'SoH-Win64/soh.exe': 'EXE-V1-' + 'x'.repeat(500), 'SoH-Win64/crashpad_handler.exe': 'y'.repeat(2000), 'SoH-Win64/assets/a.otr': 'data1' });
  const v2 = buildZip('v2.zip', { 'SoH-Win64/soh.exe': 'EXE-V2-' + 'x'.repeat(500), 'SoH-Win64/assets/a.otr': 'data2' });
  let world;
  const release = (tag, zip, extra) => ({ tag_name: tag, assets: [
    { name: 'SoH-Linux.zip', browser_download_url: 'https://github.com/x/linux.zip', size: 1 },
    { name: 'SoH-Mac.zip', browser_download_url: 'https://github.com/x/mac.zip', size: 1 },
    Object.assign({ name: 'SoH-Win64.zip', browser_download_url: 'https://github.com/x/win.zip', size: zip.length, digest: 'sha256:' + sha(zip) }, extra || {})] });
  const fakeFetch = async (url) => {
    world.calls.push(url);
    if (/api\.github\.com/.test(url)) return { ok: true, json: async () => world.release };
    return { ok: true, arrayBuffer: async () => world.body };
  };
  const make = () => createStore({ fetch: fakeFetch, exec, installRoot: path.join(TMP, 'apps'), tmpDir: path.join(TMP, 'dl') });

  // 1) newest Windows download only
  world = { calls: [], release: release('9.3.1', v1), body: v1 };
  let s = make();
  const l = await s.latest('shipofharkinian');
  assert.strictEqual(l.tag, '9.3.1'); assert.strictEqual(l.name, 'SoH-Win64.zip'); assert.strictEqual(l.digest, sha(v1), '1 checksum read from GitHub');

  // 2) install: checked, unpacked, program found (not the helper), files put in the game's own folder
  const steps = [];
  const r1 = await s.install('shipofharkinian', (m) => steps.push(m));
  assert.strictEqual(r1.tag, '9.3.1');
  assert.strictEqual(r1.exe, path.join(TMP, 'apps', 'shipofharkinian', 'soh.exe'), '2 program: ' + r1.exe);
  assert.ok(fs.readFileSync(r1.exe, 'utf8').startsWith('EXE-V1-') && fs.readFileSync(path.join(TMP, 'apps', 'shipofharkinian', 'assets', 'a.otr'), 'utf8') === 'data1', '2 files in place');
  assert.ok(steps.some((x) => /Download/.test(x)) && steps.some((x) => /Unpack/.test(x)) && steps.some((x) => /Install/.test(x)), '2 progress: ' + steps);
  assert.ok(!fs.readdirSync(path.join(TMP, 'dl')).length, '2 download folder cleaned up');

  // 3) update in place: new files over the old, saves and settings stay
  mk('apps/shipofharkinian/Save/file1.sav', 'MY SAVE'); mk('apps/shipofharkinian/shipofharkinian.json', '{"mine":true}');
  world = { calls: [], release: release('9.4.0', v2), body: v2 }; s = make();
  const r2 = await s.install('shipofharkinian');
  assert.strictEqual(r2.tag, '9.4.0');
  assert.ok(fs.readFileSync(r2.exe, 'utf8').startsWith('EXE-V2-') && fs.readFileSync(path.join(TMP, 'apps', 'shipofharkinian', 'assets', 'a.otr'), 'utf8') === 'data2', '3 updated');
  assert.strictEqual(fs.readFileSync(path.join(TMP, 'apps', 'shipofharkinian', 'Save', 'file1.sav'), 'utf8'), 'MY SAVE', '3 save kept');
  assert.strictEqual(fs.readFileSync(path.join(TMP, 'apps', 'shipofharkinian', 'shipofharkinian.json'), 'utf8'), '{"mine":true}', '3 settings kept');

  // 4) damaged: wrong size, wrong checksum → nothing installed, nothing changed
  world = { calls: [], release: release('9.5.0', v2, { size: v2.length + 5 }), body: v2 }; s = make();
  await assert.rejects(() => s.install('2ship2harkinian'), /damaged/, '4 wrong size');
  assert.ok(!fs.existsSync(path.join(TMP, 'apps', '2ship2harkinian')), '4 nothing installed');
  world = { calls: [], release: release('9.5.0', v2, { digest: 'sha256:' + '0'.repeat(64) }), body: v2 }; s = make();
  await assert.rejects(() => s.install('2ship2harkinian'), /checksum/, '4 wrong checksum');
  assert.ok(!fs.existsSync(path.join(TMP, 'apps', '2ship2harkinian')), '4 still nothing installed');

  // 5) a download that isn't on GitHub is never fetched
  world = { calls: [], release: release('1', v2, { browser_download_url: 'https://evil.example/win.zip' }), body: v2 }; s = make();
  await assert.rejects(() => s.install('spaghettikart'), /isn’t on GitHub/, '5 refused');
  assert.ok(!world.calls.some((u) => /evil/.test(u)), '5 never fetched');

  // 6) no Windows download / GitHub trouble → a plain message, nothing changed
  world = { calls: [], release: { tag_name: '1', assets: [{ name: 'x-linux.zip', browser_download_url: 'https://github.com/x', size: 1 }] }, body: v2 }; s = make();
  await assert.rejects(() => s.latest('zelda64recomp'), /No Windows download/, '6 no windows build');
  await assert.rejects(() => s.install('nope'), /Unknown game/, '6 unknown game');
  const bad = createStore({ fetch: async () => ({ ok: false, status: 403 }), exec, installRoot: path.join(TMP, 'apps'), tmpDir: path.join(TMP, 'dl') });
  await assert.rejects(() => bad.latest('zelda64recomp'), /HTTP 403/, '6 GitHub refused');

  // 7) program choice: the named one beats a bigger helper; an unnamed download takes the largest real program
  mk('p1/zelda64recompiled.exe', 'a'.repeat(100)); mk('p1/big_helper.exe', 'b'.repeat(900)); mk('p1/uninstall.exe', 'c'.repeat(5000));
  assert.strictEqual(path.basename(s.findProgram(path.join(TMP, 'p1'), byId('zelda64recomp')).full), 'zelda64recompiled.exe', '7 named');
  assert.strictEqual(path.basename(s.findProgram(path.join(TMP, 'p1'), byId('spaghettikart')).full), 'big_helper.exe', '7 largest, never the uninstaller');
  assert.strictEqual(s.findProgram(path.join(TMP, 'empty'), byId('spaghettikart')), null, '7 nothing');

  // 8) remove: the game's own folder goes (saves too), other games and the install folder stay; unknown ids do nothing
  mk('apps/spaghettikart/keep-me.txt', 'other game'); mk('apps/shipofharkinian/Save/file2.sav', 'x');
  const rm = make();
  await assert.rejects(() => rm.remove('../apps'), /Unknown game/, '8 can\'t point outside');
  await assert.rejects(() => rm.remove('nope'), /Unknown game/, '8 unknown id');
  assert.ok(fs.existsSync(path.join(TMP, 'apps', 'shipofharkinian', 'Save', 'file1.sav')), '8 nothing removed yet');
  await rm.remove('shipofharkinian');
  assert.ok(!fs.existsSync(path.join(TMP, 'apps', 'shipofharkinian')), '8 game folder gone');
  assert.ok(fs.existsSync(path.join(TMP, 'apps', 'spaghettikart', 'keep-me.txt')) && fs.existsSync(path.join(TMP, 'apps')), '8 other games and the install folder stay');
  await rm.remove('shipofharkinian'); // already gone: fine

  // 9) each catalog game picks the right Windows download out of its real release's file list (names copied from the real releases pages)
  const { pickAsset } = require('../src/recomps');
  const pick = (id, names) => (pickAsset(names.map((n) => ({ name: n })), byId(id).pick) || {}).name;
  assert.strictEqual(pick('starship', ['Starship-Barnard-Alfa-Windows.zip', 'Starship-Barnard-Alfa-Linux.zip', 'Starship-Barnard-Alfa-Switch.zip']), 'Starship-Barnard-Alfa-Windows.zip', '9 starship');
  assert.strictEqual(pick('ghostship', ['Nautilus-Alfa-Win64.zip', 'Nautilus-Alfa-Linux.zip', 'Nautilus-Alfa-Mac.zip', 'Nautilus-Alfa-Android.zip', 'Nautilus-Alfa-iOS.zip']), 'Nautilus-Alfa-Win64.zip', '9 ghostship');
  assert.strictEqual(pick('openrct2', ['OpenRCT2-v0.5.6-windows-portable-x64.zip', 'OpenRCT2-v0.5.6-windows-portable-win32.zip', 'OpenRCT2-v0.5.6-windows-portable-arm64.zip', 'OpenRCT2-v0.5.6-windows-installer-x64.exe', 'OpenRCT2-v0.5.6-windows-symbols-win32.zip']), 'OpenRCT2-v0.5.6-windows-portable-x64.zip', '9 openrct2');
  assert.strictEqual(pick('spacecadetpinball', ['SpaceCadetPinballx64Win.zip', 'SpaceCadetPinballx86Win.zip', 'SpaceCadetPinballx86WinXP.zip', 'SpaceCadetPinballMac.zip']), 'SpaceCadetPinballx64Win.zip', '9 pinball');
  assert.strictEqual(pick('cdda', ['cdda-windows-with-graphics-and-sounds-x64-2026-09-19-2324.zip', 'cdda-windows-with-graphics-x64-2026-09-19-2324.zip', 'cdda-linux-tiles-x64.tar.gz']), 'cdda-windows-with-graphics-and-sounds-x64-2026-09-19-2324.zip', '9 cdda');
  assert.strictEqual(pick('openra', ['OpenRA-release-20250330-x64-winportable.zip', 'OpenRA-release-20250330-x86-winportable.zip', 'OpenRA-release-20250330-x64.exe']), 'OpenRA-release-20250330-x64-winportable.zip', '9 openra');
  assert.ok(CATALOG.every((c) => c.group), '9 every game has a row');

  fs.rmSync(TMP, { recursive: true, force: true });
  console.log('game store ok');
})().catch((e) => { console.error(e); try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) { /* ignore */ } process.exit(1); });
