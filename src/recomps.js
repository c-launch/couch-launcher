'use strict';
// Game Store: free, open-source PC versions of console games ("recomps"), installed straight from
// each developer's own GitHub releases.
//  - The launcher bundles and downloads NO game files. Every one of these needs your own copy of
//    the original game, which the game itself asks for the first time you open it.
//  - Downloads come only from GitHub (github.com / githubusercontent.com), and are checked against
//    the size and, when GitHub gives one, the SHA-256 it lists for the file.
//  - Updating puts the new program files over the old ones; saves and settings in the folder stay.
//  - Never while that game is running (main.js checks).
//  - Windows only for now.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { pickAsset } = require('./emuupdate');

// id: also the folder name. repo: the developer's GitHub repo. exe: the program inside the download.
const G1 = 'Console games on PC', G2 = 'PC classics', G3 = 'Free games';
const CATALOG = [
  { id: 'zelda64recomp', group: G1, name: 'Zelda 64: Recompiled', game: 'The Legend of Zelda: Majora’s Mask', repo: 'Zelda64Recomp/Zelda64Recomp', exe: /zelda.?64.?recomp/i,
    blurb: 'Majora’s Mask on PC with widescreen, high frame rates and mod support.', needs: 'Your own copy of Majora’s Mask (US version)' },
  { id: 'shipofharkinian', group: G1, name: 'Ship of Harkinian', game: 'The Legend of Zelda: Ocarina of Time', repo: 'HarbourMasters/Shipwright', exe: /^soh\.exe$/i,
    blurb: 'Ocarina of Time on PC with controller support, widescreen and an enhancements menu.', needs: 'Your own copy of Ocarina of Time' },
  { id: '2ship2harkinian', group: G1, name: '2 Ship 2 Harkinian', game: 'The Legend of Zelda: Majora’s Mask', repo: 'HarbourMasters/2ship2harkinian', exe: /2ship/i,
    blurb: 'A second PC port of Majora’s Mask, from the Ship of Harkinian team.', needs: 'Your own copy of Majora’s Mask' },
  { id: 'spaghettikart', group: G1, name: 'Spaghetti Kart', game: 'Mario Kart 64', repo: 'HarbourMasters/SpaghettiKart', exe: /spaghetti/i,
    blurb: 'Mario Kart 64 on PC with widescreen and online-style extras.', needs: 'Your own copy of Mario Kart 64' },
  { id: 'starship', group: G1, name: 'Starship', game: 'Star Fox 64', repo: 'HarbourMasters/Starship', exe: /starship/i,
    blurb: 'Star Fox 64 on PC, from the same team as Ship of Harkinian.', needs: 'Your own copy of Star Fox 64 (US 1.0 or 1.1 ROM)' },
  { id: 'ghostship', group: G1, name: 'Ghostship', game: 'Super Mario 64', repo: 'HarbourMasters/Ghostship', exe: /ghostship|nautilus/i, pick: /win64/i,
    blurb: 'Super Mario 64 on PC, built on the same engine as Ship of Harkinian.', needs: 'Your own copy of Super Mario 64 (US or JP ROM)' },
  { id: 'openrct2', group: G2, name: 'OpenRCT2', game: 'RollerCoaster Tycoon 2', repo: 'OpenRCT2/OpenRCT2', exe: /^openrct2\.exe$/i, pick: /windows-portable-x64/i,
    blurb: 'RollerCoaster Tycoon 2 rebuilt with bug fixes, high resolutions and multiplayer.', needs: 'Your own copy of RollerCoaster Tycoon 2 (or Classic)' },
  { id: 'spacecadetpinball', group: G2, name: 'Space Cadet Pinball', game: '3D Pinball for Windows', repo: 'k4zmu2a/SpaceCadetPinball', exe: /spacecadetpinball/i, pick: /x64win\.zip/i,
    blurb: 'The Windows XP pinball game, running on modern PCs.', needs: 'The original game’s data files (from a copy of Windows XP Pinball)' },
  { id: 'cdda', group: G3, name: 'Cataclysm: Dark Days Ahead', game: 'Free turn-based survival roguelike', repo: 'CleverRaven/Cataclysm-DDA', exe: /cataclysm-tiles/i, pick: /with-graphics-and-sounds-x64/i,
    blurb: 'A deep post-apocalyptic survival game with crafting and a huge sandbox world.', needs: 'Nothing, it’s free' },
  { id: 'openra', group: G3, name: 'OpenRA', game: 'Command & Conquer, Red Alert and Dune 2000 style strategy', repo: 'OpenRA/OpenRA', exe: /^openra\.exe$/i, pick: /x64-winportable/i,
    blurb: 'Open-source real-time strategy engine recreating classic Command & Conquer games.', needs: 'Nothing, it’s free' }
];

const byId = (id) => CATALOG.find((c) => c.id === id) || null;
const okHost = (u) => { try { const h = new URL(u).hostname; return h === 'github.com' || h.endsWith('.github.com') || h.endsWith('.githubusercontent.com'); } catch (_) { return false; } };

function createStore(opts) {
  opts = opts || {};
  const doFetch = opts.fetch || ((...a) => fetch(...a));
  const run = opts.exec || ((cmd, args) => new Promise((resolve, reject) => execFile(cmd, args, { windowsHide: true, timeout: 10 * 60e3, maxBuffer: 16 * 1024 * 1024 }, (err, out) => (err ? reject(err) : resolve(out)))));
  const installRoot = opts.installRoot, tmpDir = opts.tmpDir;
  const cache = new Map();

  // { tag, name, url, size, digest, date } of the newest Windows download.
  async function latest(id) {
    const entry = byId(id);
    if (!entry) throw new Error('Unknown game');
    const c = cache.get(id);
    if (c && Date.now() - c.at < 30 * 60e3) return c.value;
    const res = await doFetch('https://api.github.com/repos/' + entry.repo + '/releases/latest', { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'CouchLauncher' }, signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error('GitHub: HTTP ' + res.status);
    const rel = await res.json();
    const asset = pickAsset(rel.assets, entry.pick);
    if (!asset) throw new Error('No Windows download found for ' + entry.name);
    const value = { tag: rel.tag_name || rel.name || '', name: asset.name, url: asset.browser_download_url, size: Number(asset.size) || 0,
      digest: /^sha256:[0-9a-f]{64}$/i.test(asset.digest || '') ? asset.digest.slice(7).toLowerCase() : '', date: Date.parse(asset.updated_at || rel.published_at) || 0 };
    cache.set(id, { at: Date.now(), value });
    return value;
  }

  async function extract(archive, to) {
    await fs.promises.mkdir(to, { recursive: true });
    if (/\.zip$/i.test(archive)) { await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Expand-Archive -LiteralPath $args[0] -DestinationPath $args[1] -Force', archive, to]); return; }
    try { await run('tar.exe', ['-xf', archive, '-C', to]); return; } catch (_) { /* try 7-Zip */ }
    for (const z of ['C:\\Program Files\\7-Zip\\7z.exe', 'C:\\Program Files (x86)\\7-Zip\\7z.exe']) if (fs.existsSync(z)) { await run(z, ['x', '-y', '-o' + to, archive]); return; }
    throw new Error('This download is a .7z file. Install 7-Zip (7-zip.org), then try again.');
  }

  // The program among the unpacked files: the one the catalog names, else the largest .exe that isn't a helper.
  function findProgram(dir, entry) {
    const all = [];
    (function go(d, depth) {
      if (depth > 3) return;
      let ents = [];
      try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
      for (const e of ents) {
        const full = path.join(d, e.name);
        if (e.isDirectory()) go(full, depth + 1);
        else if (/\.exe$/i.test(e.name) && !/unins|crash|updater|vc_redist|vcredist|dxsetup|setup/i.test(e.name)) { let size = 0; try { size = fs.statSync(full).size; } catch (_) { /* ignore */ } all.push({ full, name: e.name, size }); }
      }
    })(dir, 0);
    const named = all.filter((x) => entry.exe.test(x.name)).sort((a, b) => b.size - a.size)[0];
    return named || all.sort((a, b) => b.size - a.size)[0] || null;
  }

  // Install, or update an install in place. Returns { tag, exe }.
  async function install(id, onStep) {
    const step = onStep || (() => {});
    const entry = byId(id);
    if (!entry) throw new Error('Unknown game');
    const l = await latest(id);
    if (!okHost(l.url)) throw new Error('The download isn’t on GitHub, so it was not used');
    const work = path.join(tmpDir, 'store-' + id + '-' + Date.now());
    await fs.promises.mkdir(work, { recursive: true });
    try {
      step('Downloading ' + l.name + '…');
      const res = await doFetch(l.url, { headers: { 'User-Agent': 'CouchLauncher' }, signal: AbortSignal.timeout(15 * 60e3) });
      if (!res.ok) throw new Error('Download failed: HTTP ' + res.status);
      const buf = Buffer.from(await res.arrayBuffer());
      if (l.size && buf.length !== l.size) throw new Error('The download came through damaged (wrong size), nothing was installed. Try again.');
      if (l.digest && crypto.createHash('sha256').update(buf).digest('hex') !== l.digest) throw new Error('The download didn’t match GitHub’s checksum, so nothing was installed. Try again.');
      const archive = path.join(work, path.basename(l.name));
      await fs.promises.writeFile(archive, buf);
      step('Unpacking…');
      const out = path.join(work, 'files');
      await extract(archive, out);
      const prog = findProgram(out, entry);
      if (!prog) throw new Error('The download has no program in it, so nothing was changed');
      step('Installing…');
      const root = path.dirname(prog.full);
      const to = path.join(installRoot, id);
      await fs.promises.mkdir(to, { recursive: true });
      await fs.promises.cp(root, to, { recursive: true, force: true });
      return { tag: l.tag, exe: path.join(to, prog.name) };
    } finally {
      await fs.promises.rm(work, { recursive: true, force: true }).catch(() => {});
    }
  }

  // Deletes the game's own folder (program, saves, settings: everything the store put there). Only ever
  // a folder directly inside the store's install folder, named after a catalog game.
  async function remove(id) {
    if (!byId(id)) throw new Error('Unknown game');
    const root = path.resolve(installRoot), dir = path.resolve(root, id);
    if (path.dirname(dir) !== root || path.basename(dir) !== id) throw new Error('Not removed');
    try { await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); }
    catch (_) { throw new Error('Couldn’t remove it. Close the game if it’s open, then try again.'); }
    cache.delete(id);
  }

  return { latest, install, remove, findProgram, CATALOG };
}

module.exports = { createStore, CATALOG, byId, okHost, pickAsset };
