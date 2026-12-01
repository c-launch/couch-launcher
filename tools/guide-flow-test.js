// The launcher's real main.js on a pretend Windows: pretend windows, a pretend "who is in front"
// and a pretend pauser, with a real child process as the game. Follows the guide through the
// GTA case and a hand-back that Windows refuses.
'use strict';
const path = require('path'), fs = require('fs'), os = require('os'), Module = require('module'), EventEmitter = require('events'), assert = require('assert');
const ROOT = path.resolve(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'couch-winflow-'));
Object.defineProperty(process, 'platform', { value: 'win32' });
const UD = path.join(TMP, 'userData');
const GDIR = 'C:\\Games\\GTA V';
const handlers = {}, shortcuts = {}, wins = [];
const world = { fg: null, allowFocus: true, calls: [], paused: new Set(), minimized: new Set(), opened: [], paths: [], gone: new Set(), padRoute: true, newWin: 0 };
let nextH = 1000;

const app = new EventEmitter();
Object.assign(app, { getPath: (n) => (n === 'userData' ? UD : path.join(UD, n)), getVersion: () => '1.0.0', isPackaged: true, whenReady: () => Promise.resolve(), requestSingleInstanceLock: () => true,
  setLoginItemSettings() {}, getLoginItemSettings: () => ({}), disableHardwareAcceleration() {}, commandLine: { appendSwitch() {} }, quit() {}, exit() {}, relaunch() {}, setAppUserModelId() {},
  focus() {}, hide() {}, show() {}, isHidden: () => false, getApplicationNameForProtocol: () => '', dock: { show() {}, hide() {} } });
class BW extends EventEmitter {
  constructor(o) { super(); this.h = nextH++; this.o = o || {}; this.visible = false; this.min = false; wins.push(this);
    this.webContents = Object.assign(new EventEmitter(), { send: (ch) => { this.sent = (this.sent || []).concat(ch); }, setWindowOpenHandler() {}, isLoading: () => false, getURL: () => 'file://x/index.html', executeJavaScript: async () => '{}', capturePage: async () => ({ toPNG: () => Buffer.alloc(0) }) });
    setTimeout(() => this.emit('ready-to-show'), 5); }
  loadFile(f) { this.file = String(f); setTimeout(() => this.webContents.emit('did-finish-load'), 5); return Promise.resolve(); } loadURL() { return Promise.resolve(); }
  showInactive() { this.visible = true; } setFocusable(v) { this.focusable = v; }
  show() { this.visible = true; this.min = false; } hide() { this.visible = false; if (world.fg && world.fg.hwnd === this.h) world.fg = wins[0].visible && !wins[0].min && wins[0] !== this ? { hwnd: wins[0].h, pid: process.pid } : world.under; }
  focus() {} isFocused() { return !!world.fg && world.fg.hwnd === this.h; }
  isMinimized() { return this.min; } isDestroyed() { return false; } setBounds() {} setAlwaysOnTop() {} setFullScreen() {} isFullScreen() { return true; }
  restore() { this.min = false; } minimize() { this.min = true; world.calls.push('win.minimize'); if (world.fg && world.fg.hwnd === this.h) world.fg = world.under; }
  getNativeWindowHandle() { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(this.h)); return b; } setMenu() {} setIgnoreMouseEvents() {} setSkipTaskbar() {} isVisible() { return this.visible; }
  destroy() { this.visible = false; } setSimpleFullScreen() {} isSimpleFullScreen() { return true; } moveTop() {} setVisibleOnAllWorkspaces() {} setFullScreenable() {} setHiddenInMissionControl() {} getBounds() { return display.bounds; }
}
const display = { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 }, scaleFactor: 1 };
const electron = { app, BrowserWindow: BW,
  ipcMain: { handle(ch, fn) { handlers[ch] = (...a) => fn({}, ...a); }, on() {} },
  shell: { openExternal: async (u) => { world.opened.push(String(u)); }, openPath: async (f) => { world.paths.push(String(f)); return ''; } }, globalShortcut: { register: (k, fn) => { shortcuts[k] = fn; return true; }, unregisterAll() {} },
  Menu: { setApplicationMenu() {}, buildFromTemplate: (t) => t }, safeStorage: { isEncryptionAvailable: () => false }, dialog: {},
  screen: Object.assign(new EventEmitter(), { getAllDisplays: () => [display], getPrimaryDisplay: () => display, getDisplayMatching: () => display, dipToScreenRect: (w, r) => r, screenToDipRect: (w, r) => r }),
  nativeTheme: {}, Notification: class { static isSupported() { return false; } show() {} }, clipboard: { readText: () => '', writeText() {} }, powerSaveBlocker: { start() {} } };
const orig = Module._resolveFilename;
Module._resolveFilename = function (req, ...rest) { return req === 'electron' ? 'electron-stub' : orig.call(this, req, ...rest); };
require.cache['electron-stub'] = { id: 'electron-stub', filename: 'electron-stub', loaded: true, exports: electron };
const errors = [];
process.on('unhandledRejection', (e) => errors.push(e && e.stack || e));
process.on('uncaughtException', (e) => { errors.push(e && e.stack || e); if (!global.__flowStarted) { console.error(e); process.exit(1); } }); // (a mistake while setting up must not pass silently)

const APP = path.join(TMP, 'app');
fs.mkdirSync(path.join(APP, 'src'), { recursive: true });
fs.writeFileSync(path.join(APP, 'package.json'), JSON.stringify({ version: '1.0.0' }));
fs.copyFileSync(path.join(ROOT, 'src', 'boot.js'), path.join(APP, 'src', 'boot.js'));
fs.writeFileSync(path.join(APP, 'src', 'main.js'), 'global.__fellBack = true;');
const SRC = path.join(UD, 'update', 'src');
fs.mkdirSync(path.join(UD, 'update'), { recursive: true });
fs.cpSync(path.join(ROOT, 'src'), SRC, { recursive: true });
fs.writeFileSync(path.join(UD, 'update', 'version.json'), JSON.stringify({ version: '999.0.0' }));
fs.writeFileSync(path.join(TMP, 'shortcut.lnk'), 'x');
fs.writeFileSync(path.join(UD, 'library.json'), JSON.stringify({ games: [{ id: 'g1', title: 'Grand Theft Auto V', source: 'custom', launch: { type: 'exe', exe: '/bin/sleep' }, args: '120' },
  { id: 'g2', title: 'Gone Game', source: 'custom', launch: { type: 'exe', exe: '/nowhere/gone.exe' } },
  { id: 'g3', title: 'Quits At Once', source: 'custom', launch: { type: 'exe', exe: '/bin/true' } },
  { id: 'g4', title: 'GTA V (Steam)', source: 'steam', launch: { type: 'url', url: 'steam://rungameid/271590', dir: GDIR } },
  { id: 'g5', title: 'Shortcut Game', source: 'custom', launch: { type: 'open', path: path.join(TMP, 'shortcut.lnk') } }], settings: { firstRun: false, guideQuiet: true } }));

// the pretend Windows
const GAME_H = 500;
const w32 = new Proxy({
  foreground: () => world.fg, hwndOf: (bw) => bw.h, exists: (h) => !!h && !world.gone.has(h), exclusiveFullScreen: () => false, isIconic: (h) => world.minimized.has(h), isZoomed: () => false,
  minimize: (h) => { world.calls.push('minimize ' + h); world.minimized.add(h); if (world.fg && world.fg.hwnd === h) world.fg = null; },
  restore: (h) => { world.calls.push('restore ' + h); world.minimized.delete(h); },
  focus: (h) => { world.calls.push('focus ' + h); },
  forceForeground(h) {
    world.calls.push('force ' + h);
    assert.ok(!(world.fg && world.paused.has(world.fg.pid) && !this.isFrozen(world.fg.pid)), 'isFrozen must know paused programs');
    const own = wins.find((x) => x.h === h);
    if (own ? world.allowFocus : world.allowGame) world.fg = { hwnd: h, pid: own ? process.pid : world.gamePid };
  },
  placeBelow: () => true, rect: () => ({ x: 0, y: 0, width: 1920, height: 1080 }), windowOfPids: () => world.newWin || GAME_H, findAppWindow: () => null, frontInfo: () => null, dpiScale: () => 1
}, { get: (t, k) => (k in t ? t[k] : (k === 'isGentle' || k === 'isFrozen' ? undefined : () => null)), set: (t, k, v) => { t[k] = v; return true; } });
require.cache[path.join(SRC, 'win32.js')] = { id: 'w', filename: path.join(SRC, 'win32.js'), loaded: true, exports: { createWin32: () => w32 } };
// the controller reader: the test presses the buttons
require.cache[path.join(SRC, 'hotkey.js')] = { id: 'h', filename: path.join(SRC, 'hotkey.js'), loaded: true, exports: {
  createControllerWatcher: (o) => { world.ctl = o; return { start() {}, stop() {}, setGameRunning() {}, setJoin() {}, get available() { return world.padRoute !== false; }, guide: true, xboxShareReadable: false, shareDebug: () => ({ xbox: [] }), learnShare: () => false, macDebug: () => ({}) }; },
  loadXInput: () => { throw new Error('no XInput here'); }, readPads: () => [], padType: () => 'xbox' } };
const padExt = () => (wins[0].sent || []).filter((ch) => ch === 'pad:ext').length;
const press = async (n) => { for (let i = 0; i < (n || 5); i++) { world.ctl.onButtons(0x1000, 0, 0); await wait(20); world.ctl.onButtons(0, 0, 0); await wait(20); } };
// a pretend Discord connection: the test plays the call and the messages
const dc = { configured: false, lives: [], stops: 0 };
require.cache[path.join(SRC, 'discordrpc.js')] = { id: 'd', filename: path.join(SRC, 'discordrpc.js'), loaded: true, exports: { createDiscordRpc: () => ({
  configured: () => dc.configured, connected: () => dc.configured, messagesAllowed: () => dc.configured, close() {}, disconnect() {},
  state: async () => { throw new Error('not in this test'); },
  live(onVoice, onMessage) { const l = { onVoice, onMessage, stopped: false }; dc.lives.push(l); return { stop() { l.stopped = true; dc.stops++; } }; } }) } };
// pretend running programs (Windows' own list) and a pretend PowerShell that knows the truth
const ptable = new Map([[process.pid, { pid: process.pid, ppid: 4, name: 'Couch Launcher.exe', file: 'C:\\Apps\\Couch Launcher.exe', readable: true }], [4, { pid: 4, ppid: 0, name: 'System', file: '', readable: false }]]);
const psh = { calls: 0, lists: 0 };
{ const cp = require('child_process'), realExec = cp.execFile;
  cp.execFile = function (cmd, args, opts, cb) {
    if (cmd === 'powershell.exe' && /Win32_Process \| Where-Object/.test(String(args[args.length - 1]))) {
      psh.calls++;
      const out = Array.from(ptable.values()).filter((p) => p.file.toLowerCase().startsWith(GDIR.toLowerCase() + '\\')).map((p) => p.pid).join('\r\n');
      setTimeout(() => (typeof opts === 'function' ? opts : cb)(null, out), 30);
      return { on() {}, kill() {} };
    }
    return realExec.apply(this, arguments);
  };
  const real = require(path.join(SRC, 'procs.js'));
  require.cache[path.join(SRC, 'procs.js')] = { id: 'pr', filename: path.join(SRC, 'procs.js'), loaded: true, exports: Object.assign({}, real, { createProcs: () => real.createProcs({ self: process.pid, exe: 'C:\\Apps\\Couch Launcher.exe', api: {
    list: () => { psh.lists++; return Array.from(ptable.values()).map((p) => ({ pid: p.pid, ppid: p.ppid, name: p.name })); },
    pathOf: (pid) => { const p = ptable.get(pid); return p && p.readable ? p.file : null; } } }) }) }; }
// pretend virtual controllers (the real rule for when they must go)
const vpad = { running: false, starts: 0, stops: 0 };
{ const real = require(path.join(SRC, 'vpads.js'));
  require.cache[path.join(SRC, 'vpads.js')] = { id: 'v', filename: path.join(SRC, 'vpads.js'), loaded: true, exports: Object.assign({}, real, { createVPads: () => ({
    get running() { return vpad.running; }, start: async (l) => { vpad.running = true; vpad.starts++; return { ok: true, players: l.length }; }, stop() { if (vpad.running) vpad.stops++; vpad.running = false; }, status: () => ({}) }) }) }; }
const pauser = { available: true, isPaused: () => world.paused.size > 0, has: (p) => world.paused.has(p),
  pause(pids, still) { world.calls.push('pause'); return new Promise((res) => setTimeout(() => { if (!still || still()) for (const p of pids) world.paused.add(p); res(); }, 300)); },
  resumeAll() { if (world.paused.size) world.calls.push('resume'); world.paused.clear(); }, resumeAfterPending() { this.resumeAll(); return Promise.resolve(); } };
require.cache[path.join(SRC, 'pause.js')] = { id: 'p', filename: path.join(SRC, 'pause.js'), loaded: true, exports: { createPauser: () => pauser } };

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let verdict = false;
process.on('exit', (code) => { if (!verdict && code === 0) { console.error('The guide flow test ended without finishing'); process.exitCode = 1; } });
// a frozen game must never be the window in front for longer than a blink
let frozenFront = 0;
setInterval(() => { if (world.fg && world.paused.has(world.fg.pid)) { if (++frozenFront > 8) { console.error('FROZEN GAME LEFT IN FRONT', world.calls); process.exit(1); } } else frozenFront = 0; }, 50);

require(path.join(APP, 'src', 'boot.js'));
global.__flowStarted = true;
(async () => {
  await wait(2500);
  assert.ok(!global.__fellBack, 'the launcher started: ' + global.couchUpdateFailed);
  const win = wins[0];
  world.fg = { hwnd: win.h, pid: process.pid };
  const r = await handlers.launch('g1');
  assert.ok(r.ok, JSON.stringify(r));
  const st = (await handlers['game:status']()).value;
  assert.ok(st && st.gameId === 'g1');
  const ps = require('child_process').execFileSync('pgrep', ['-n', '-f', 'sleep 120']).toString().trim();
  world.gamePid = Number(ps); world.under = { hwnd: GAME_H, pid: world.gamePid }; world.allowGame = true;
  // the game takes the screen
  world.fg = world.under; win.emit('blur'); await wait(700);
  assert.ok(world.calls.includes('focus ' + GAME_H), 'handed over: ' + world.calls);
  await wait(1200); assert.ok(!world.paused.size && !world.calls.includes('pause'), 'not paused while playing');
  // playing with the controller: the launcher behind the game neither reads it nor pulls the screen back
  world.calls.length = 0; let n0 = padExt();
  await press(10);
  assert.ok(padExt() === n0 && !world.calls.some((x) => x === 'force ' + win.h) && world.fg.hwnd === GAME_H, 'hands off the controller in a game: ' + world.calls);

  // a notification during the game: the launcher's pop-up, which never takes the screen
  world.calls.length = 0;
  assert.ok((await handlers['pops:test']()).ok); await wait(120);
  const popWins = () => wins.filter((w) => /pops\.html$/.test(w.file || ''));
  const tw = popWins()[0];
  assert.ok(tw && tw.o.focusable === false && tw.visible && (tw.sent || []).includes('pops'), 'pop-up shown in its own click-through window');
  assert.ok(world.fg.hwnd === GAME_H && !world.paused.size && !world.calls.some((x) => /^(force|focus|minimize|pause)/.test(x)) && !(win.sent || []).includes('notice'), 'the game keeps the screen: ' + world.calls);
  // pop-ups turned off: the system's notifications and the launcher's own toast, as before
  const lib0 = (await handlers['lib:load']()).value;
  let n1 = (tw.sent || []).length;
  await handlers['lib:save'](Object.assign({}, lib0, { settings: Object.assign({}, lib0.settings, { ownPopups: false }) }));
  await handlers['pops:test'](); await wait(60);
  assert.ok((tw.sent || []).length === n1 && (win.sent || []).includes('notice'), 'off: the old way');
  await handlers['lib:save'](lib0);
  // Discord, live: nothing listens until Discord calls are connected
  assert.strictEqual(dc.lives.length, 0);
  dc.configured = true; await handlers['lib:save'](lib0);
  assert.strictEqual(dc.lives.length, 1, 'listening once connected'); await handlers['lib:save'](lib0); assert.strictEqual(dc.lives.length, 1, 'only once');
  const person = (id, name, sp) => ({ id, name, pic: null, muted: false, deaf: false, speaking: !!sp });
  dc.lives[0].onVoice({ id: '77', name: 'Squad', people: [person('1', 'Me'), person('2', 'Ana', true)] }); await wait(120);
  const vw = popWins()[1];
  assert.ok(vw && vw.visible && vw.o.focusable === false && (vw.sent || []).includes('pops') && world.fg.hwnd === GAME_H, 'the call on screen, game still in front');
  n1 = (tw.sent || []).length;
  dc.lives[0].onMessage({ title: 'Ana (#general)', body: 'get on', icon: null }); await wait(60);
  assert.ok((tw.sent || []).length > n1, 'a Discord message as a pop-up');
  // the call turned off in Settings: gone, but messages still listened for
  await handlers['lib:save'](Object.assign({}, lib0, { settings: Object.assign({}, lib0.settings, { callOverlay: false }) }));
  assert.ok(!vw.visible && dc.stops === 0, 'call hidden, still listening for messages');
  dc.lives[0].onVoice({ id: '77', name: 'Squad', people: [person('1', 'Me')] }); assert.ok(!vw.visible, 'stays hidden');
  // both off: stops listening; back on: listens again and the call comes back with the next change
  await handlers['lib:save'](Object.assign({}, lib0, { settings: Object.assign({}, lib0.settings, { callOverlay: false, dcMessages: false }) }));
  assert.strictEqual(dc.stops, 1, 'stopped listening');
  await handlers['lib:save'](lib0); assert.strictEqual(dc.lives.length, 2);
  dc.lives[1].onVoice({ id: '77', name: 'Squad', people: [person('1', 'Me')] }); assert.ok(vw.visible, 'call back on screen');
  dc.lives[1].onVoice(null); assert.ok(!vw.visible, 'call ended: gone');
  assert.ok(world.fg.hwnd === GAME_H && !world.paused.size, 'none of it touched the game');

  // 1) guide: it gets the screen, the game is paused
  //    (steps 1-4: a PC where the app core can't read the controller for the guide, so the guide can't be
  //    shown without the screen: the older, safe path. The quiet guide is tested further down.)
  world.padRoute = false;
  world.calls.length = 0;
  shortcuts['Control+Alt+Home'](); await wait(1300);
  const ov = wins[1];
  assert.ok(ov && ov.visible && world.fg.hwnd === ov.h, 'guide open and in front');
  assert.ok(world.paused.has(world.gamePid), 'game paused: ' + world.calls);
  // 2) GTA takes the screen back, frozen
  world.calls.length = 0; world.fg = world.under;
  await wait(250); assert.ok(!world.paused.size, 'woken at once: ' + world.calls);
  await wait(900);
  assert.ok(!ov.visible && world.calls.includes('minimize ' + GAME_H), 'game stepped aside, guide on the launcher screen: ' + world.calls);
  assert.ok(world.calls.indexOf('resume') < world.calls.indexOf('minimize ' + GAME_H), 'woken before it is asked to step aside');
  assert.ok(world.fg && world.fg.hwnd === win.h, 'launcher in front');
  assert.ok((win.sent || []).includes('overlay'), 'guide shown on the launcher screen');
  await wait(1200); assert.ok(world.paused.has(world.gamePid), 'paused behind the launcher');
  // 3) Resume, and Windows refuses to hand the screen to the game: asked again, then the launcher minimizes
  world.calls.length = 0; world.allowGame = false;
  assert.ok((await handlers['game:resume']()).ok);
  await wait(200); assert.ok(!world.paused.size && world.calls.includes('restore ' + GAME_H), 'woken and restored: ' + world.calls);
  await wait(2200);
  assert.ok(world.calls.filter((c) => c === 'force ' + GAME_H).length >= 3 && world.calls.includes('win.minimize'), 'retried, then minimized: ' + world.calls);
  assert.ok(world.fg.hwnd === GAME_H && !world.paused.size, 'game in front and awake');
  await wait(2500); assert.ok(!world.paused.size && !world.calls.includes('pause'), 'left alone while playing');
  // the launcher asked for the front earlier (guide on its own screen) and the game has the screen
  // again: still hands off, however the game got it back
  win.min = false; world.calls.length = 0; n0 = padExt();
  await press(10); await wait(3200); await press(10);
  assert.ok(padExt() === n0 && !world.calls.some((x) => x === 'force ' + win.h) && world.fg.hwnd === GAME_H, 'hands off after the guide too: ' + world.calls + ' ' + (padExt() - n0));
  // 4) guide again: this game now uses the launcher's own screen straight away
  world.calls.length = 0; world.allowGame = true;
  shortcuts['Control+Alt+Home'](); await wait(900);
  assert.ok(world.calls.includes('minimize ' + GAME_H) && world.fg.hwnd === win.h && !win.min, 'second guide press: ' + world.calls);
  // guide button again = back to the game? at least nothing is fought over
  await wait(1500); assert.ok(world.paused.has(world.gamePid));
  await handlers['game:resume'](); await wait(800);
  assert.ok(world.fg.hwnd === GAME_H && !world.paused.size);
  // 5) the game closes: nothing left frozen, launcher back
  world.calls.length = 0;
  process.kill(world.gamePid); await wait(900);
  assert.strictEqual((await handlers['game:status']()).value, null);
  assert.ok(!world.paused.size);
  // 6) games that can't start or quit at once: said plainly, nothing left running or frozen,
  //    and the launcher is usable straight away
  world.fg = { hwnd: win.h, pid: process.pid };
  let bad = await handlers.launch('g2');
  assert.ok(bad.ok === false && bad.error && (await handlers['game:status']()).value === null, 'missing game: an error, nothing running: ' + JSON.stringify(bad));
  bad = await handlers.launch('nope');
  assert.ok(bad.ok === false && (await handlers['game:status']()).value === null, 'unknown game: ' + JSON.stringify(bad));
  const quick = await handlers.launch('g3'); await wait(1200);
  assert.ok((await handlers['game:status']()).value === null && !world.paused.size, 'a game that quits at once leaves nothing behind: ' + JSON.stringify(quick));
  const again = await handlers.launch('g1'); assert.ok(again.ok, 'and the next game still starts: ' + JSON.stringify(again));
  const dup = await handlers.launch('g1');
  assert.ok((await handlers['game:status']()).value.gameId === 'g1', 'starting it twice keeps one: ' + JSON.stringify(dup));
  require('child_process').execFileSync('pkill', ['-f', 'sleep 120']); await wait(900);
  assert.strictEqual((await handlers['game:status']()).value, null);
  // 8) a store game (started by Steam, followed by its folder): found, handed the screen, and
  //    its end noticed, with PowerShell asked a handful of times instead of every 3 seconds
  world.fg = { hwnd: win.h, pid: process.pid }; psh.calls = 0; psh.lists = 0; world.calls.length = 0;
  assert.ok((await handlers.launch('g4')).ok); await wait(3400);
  assert.ok((await handlers['game:status']()).value.gameId === 'g4' && psh.calls === 1, 'waiting for the game: asked once: ' + psh.calls);
  await wait(6200); assert.strictEqual(psh.calls, 1, 'still waiting, nothing changed: not asked again');
  ptable.set(7000, { pid: 7000, ppid: 4, name: 'GTA5.exe', file: GDIR + '\\GTA5.exe', readable: true });
  ptable.set(7004, { pid: 7004, ppid: 7000, name: 'CrashHandler.exe', file: GDIR + '\\CrashHandler.exe', readable: true });
  world.gamePid = 7000; world.under = { hwnd: 700, pid: 7000 }; world.fg = world.under;
  await wait(3600);
  assert.ok(world.calls.includes('focus 700'), 'the game was found and handed the screen: ' + world.calls);
  const c8 = psh.calls; await wait(9200);
  assert.ok(psh.calls - c8 <= 1 && psh.lists >= 5, 'nine seconds of play: PowerShell ' + (psh.calls - c8) + ' times, Windows’ own list ' + psh.lists + ' times');
  assert.ok((await handlers['game:status']()).value.gameId === 'g4', 'still running');
  // the guide pauses the whole family, found without PowerShell
  shortcuts['Control+Alt+Home'](); await wait(1300);
  assert.ok(world.paused.has(7000), 'paused through the guide: ' + [...world.paused]);
  await handlers['game:resume'](); await wait(800); assert.ok(!world.paused.size && world.fg.hwnd === 700);
  // it closes (the crash handler lingers, as they do): noticed within a few seconds
  ptable.delete(7000); const tEnd = Date.now(); let ended = false;
  while (Date.now() - tEnd < 12000) { await wait(500); if ((await handlers['game:status']()).value === null) { ended = true; break; } }
  assert.ok(ended && Date.now() - tEnd < 9500, 'the end was noticed in ' + (Date.now() - tEnd) + ' ms');
  ptable.delete(7004);
  // 9) the quiet guide: when the game keeps the screen from the guide, the guide stays over it, without
  //    the screen (nothing minimized, no focus or display change), and the controller reaches it through the
  //    app core. Needs a controller route; without one, steps 1-4 above are what happens.
  const sleepCount = () => { try { return require('child_process').execFileSync('pgrep', ['-f', 'sleep 120']).toString().trim().split('\n').filter(Boolean).length; } catch (_) { return 0; } };
  const cnt = (w, ch) => (w.sent || []).filter((c) => c === ch).length;
  const startG1 = async () => {
    world.fg = { hwnd: win.h, pid: process.pid }; world.allowGame = true; world.gone.clear(); world.newWin = 0; world.minimized.clear(); world.paused.clear(); world.calls.length = 0;
    const r = await handlers.launch('g1'); assert.ok(r.ok && !(r.value && r.value.resumed), 'started: ' + JSON.stringify(r));
    const pid = Number(require('child_process').execFileSync('pgrep', ['-n', '-f', 'sleep 120']).toString().trim());
    world.gamePid = pid; world.under = { hwnd: GAME_H, pid }; world.fg = world.under; win.emit('blur'); await wait(700);
    assert.ok(world.calls.includes('focus ' + GAME_H), 'handed the screen: ' + world.calls);
    return pid;
  };
  const stopG1 = async () => { try { require('child_process').execFileSync('pkill', ['-f', 'sleep 120']); } catch (_) { /* gone already */ } await wait(900); world.paused.clear(); world.minimized.clear(); };
  world.padRoute = true;
  let pid = await startG1();
  const ov9 = wins[1];
  // 9a) the guide first takes the screen (and the game is paused); the game takes it back: the guide stays, quiet
  shortcuts['Control+Alt+Home'](); await wait(1300);
  assert.ok(ov9.visible && world.fg.hwnd === ov9.h && world.paused.has(pid), '9a guide first has the screen, game paused: ' + world.calls);
  world.calls.length = 0; world.fg = world.under; const launcherShown0 = cnt(win, 'overlay');
  await wait(250); assert.ok(!world.paused.size, '9a woken at once');
  await wait(1100);
  assert.ok(ov9.visible && ov9.focusable === false, '9a the guide stays over the game, without taking the screen');
  assert.ok(!world.calls.some((c) => /^(minimize|win\.minimize|restore)/.test(c)) && world.fg.hwnd === GAME_H && !world.paused.size && cnt(win, 'overlay') === launcherShown0,
    '9a nothing minimized, the launcher not shown, the game in front and awake: ' + world.calls);
  // the controller reaches the guide through the app core, not the launcher behind the game, and nothing is pulled to the front
  world.calls.length = 0; const o0 = cnt(ov9, 'pad:ext'), l0 = padExt();
  await press(6);
  assert.ok(cnt(ov9, 'pad:ext') > o0 && padExt() === l0 && !world.calls.some((c) => c === 'force ' + win.h || c === 'force ' + ov9.h) && world.fg.hwnd === GAME_H,
    '9a controller reaches the guide: ' + (cnt(ov9, 'pad:ext') - o0) + ' ' + world.calls);
  // closing it (B): nothing is handed over or touched, the game never lost the screen
  world.calls.length = 0;
  await handlers['overlay:hide'](); await wait(500);
  assert.ok(!ov9.visible && world.fg.hwnd === GAME_H && !world.paused.size && !world.calls.some((c) => /^(force|minimize|win\.minimize|restore|pause)/.test(c)), '9a closing touches nothing: ' + world.calls);
  assert.ok(ov9.focusable !== false, '9a the next guide that does take the screen can have it again');
  // 9b) the next time, for this game, it opens quiet at once: no trading the screen first; the same button closes it
  world.calls.length = 0;
  shortcuts['Control+Alt+Home'](); await wait(900);
  assert.ok(ov9.visible && ov9.focusable === false && world.fg.hwnd === GAME_H && !world.paused.size && !world.calls.some((c) => /^(force|minimize|win\.minimize|restore|pause)/.test(c)), '9b opens quiet at once: ' + world.calls);
  shortcuts['Control+Alt+Home'](); await wait(600);
  assert.ok(!ov9.visible && world.fg.hwnd === GAME_H && !world.calls.some((c) => /^(minimize|win\.minimize|restore)/.test(c)), '9b the same button closes it: ' + world.calls);
  // 9c) the quiet guide, and the launcher (not the game) ends up with the screen: the guide moves to the launcher's
  //     own screen, and this game keeps using that from now on (as for exclusive full screen)
  shortcuts['Control+Alt+Home'](); await wait(500); assert.ok(ov9.visible && ov9.focusable === false);
  world.calls.length = 0; world.fg = { hwnd: win.h, pid: process.pid };
  await wait(1700);
  assert.ok(!ov9.visible && world.calls.includes('minimize ' + GAME_H) && cnt(win, 'overlay') > launcherShown0, '9c fell back to the launcher guide: ' + world.calls);
  await handlers['game:resume'](); await wait(800);
  assert.ok(world.fg.hwnd === GAME_H && !world.paused.size && world.calls.includes('restore ' + GAME_H), '9c Resume returns to the same game: ' + world.calls);
  world.calls.length = 0; shortcuts['Control+Alt+Home'](); await wait(900);
  assert.ok(world.calls.includes('minimize ' + GAME_H) && !ov9.visible, '9c remembered: the launcher guide from now on: ' + world.calls);
  await handlers['game:resume'](); await wait(800); assert.ok(world.fg.hwnd === GAME_H);
  await stopG1();

  // 10) the guide opened while ANOTHER program is in front: that program is never taken for the game
  pid = await startG1();
  world.fg = { hwnd: 900, pid: 9999 };
  shortcuts['Control+Alt+Home'](); await wait(700);
  assert.ok(ov9.visible && ov9.focusable !== false, '10 a guide over another program takes the screen (nothing to be quiet about)');
  world.calls.length = 0;
  await handlers['overlay:hide'](); await wait(600);
  assert.ok(world.calls.includes('force ' + GAME_H) && !world.calls.includes('force 900') && world.fg.hwnd === GAME_H, '10 closing returns to the game, not the other program: ' + world.calls);
  world.fg = { hwnd: 900, pid: 9999 }; world.calls.length = 0;
  shortcuts['Control+Alt+Home'](); await wait(300); world.fg = { hwnd: 900, pid: 9999 }; // it keeps the screen
  await wait(1300);
  assert.ok(!world.calls.includes('minimize 900') && !ov9.visible && world.calls.includes('minimize ' + GAME_H), '10 only the game is ever minimized: ' + world.calls);
  await handlers['game:resume'](); await wait(800); assert.ok(world.fg.hwnd === GAME_H);
  await stopG1();

  // 11) Resume reuses a live game: asking to play the game that is running brings it back; never a second copy
  pid = await startG1(); const copies = sleepCount(); assert.strictEqual(copies, 1);
  world.fg = { hwnd: win.h, pid: process.pid }; world.minimized.add(GAME_H); world.calls.length = 0;
  const dup1 = await handlers.launch('g1'); await wait(600);
  const st1 = (await handlers['game:status']()).value;
  assert.ok(dup1.ok && dup1.value.resumed === true && sleepCount() === copies && st1.gameId === 'g1' && st1.alive === true, '11a no second copy: ' + JSON.stringify(dup1) + ' ' + sleepCount());
  assert.ok(world.calls.includes('restore ' + GAME_H) && world.fg.hwnd === GAME_H, '11a brought back to the front: ' + world.calls);
  // the game made a new window (they do when the display mode changes): found again through its program
  world.gone.add(GAME_H); world.newWin = 777; world.fg = { hwnd: win.h, pid: process.pid }; world.calls.length = 0;
  assert.ok((await handlers['game:resume']()).ok); await wait(600);
  assert.ok(world.calls.includes('force 777') && !world.calls.includes('win.minimize') && !world.calls.includes('force ' + GAME_H), '11b its new window: ' + world.calls);
  await stopG1(); world.gone.clear(); world.newWin = 0;
  // a store game that is still starting (its programs not found yet): Steam is not asked a second time
  world.fg = { hwnd: win.h, pid: process.pid }; world.opened.length = 0;
  assert.ok((await handlers.launch('g4')).ok); assert.strictEqual(world.opened.length, 1);
  const st4 = (await handlers['game:status']()).value;
  assert.ok(st4.alive === true && st4.canClose === false, '11c still starting counts as running: ' + JSON.stringify(st4));
  const dup4 = await handlers.launch('g4');
  assert.ok(dup4.ok && dup4.value.resumed === true && world.opened.length === 1, '11c not started twice: ' + JSON.stringify(dup4) + ' ' + world.opened);
  // a shortcut the launcher can't follow has no sign of life once started: it can be started again
  world.paths.length = 0;
  const first5 = await handlers.launch('g5'); assert.ok(first5.ok, '11d first start: ' + JSON.stringify(first5));
  const dup5 = await handlers.launch('g5');
  assert.ok(dup5.ok && !(dup5.value && dup5.value.resumed) && world.paths.length === 2 && (await handlers['game:status']()).value.alive === false, '11d a shortcut can be started again: ' + JSON.stringify(dup5));
  await handlers['launch:cancel'](); assert.strictEqual((await handlers['game:status']()).value, null, 'nothing left running after the section');

  // 12) the quiet guide is off unless turned on (it can't be seen over every full-screen game): the game that keeps
  //     the screen never leaves a hidden guide and a D-pad that goes to the game; the guide steps aside instead
  { const cur = JSON.parse(JSON.stringify((await handlers['lib:load']()).value)); cur.settings.guideQuiet = false; await handlers['lib:save'](cur);
    assert.strictEqual((await handlers['lib:load']()).value.settings.guideQuiet, false, '12 setting is off'); }
  pid = await startG1();
  for (let i = 0; i < 3; i++) {
    world.calls.length = 0; world.fg = world.under; const shown = cnt(win, 'overlay');
    shortcuts['Control+Alt+Home'](); await wait(1300);
    if (i === 0) {
      assert.ok(ov9.visible && ov9.focusable !== false, '12 round 0: the guide takes the screen, never a hidden one: ' + world.calls);
      world.fg = world.under; // the game takes it back
      await wait(1900);
      assert.ok(!ov9.visible && world.calls.includes('minimize ' + GAME_H), '12 round 0: a game that keeps the screen -> launcher guide: ' + world.calls);
    } else { // remembered for this game: the launcher's own guide at once, which has the screen
      assert.ok(!ov9.visible && cnt(win, 'overlay') > shown && world.fg.hwnd === win.h && world.calls.includes('minimize ' + GAME_H), '12 round ' + i + ': launcher guide at once, with the screen: ' + world.calls);
    }
    await handlers['game:resume'](); await wait(800);
    assert.ok(world.fg.hwnd === GAME_H && !world.paused.size, '12 round ' + i + ': Resume returns to the same game: ' + world.calls);
  }
  await stopG1();
  { const cur = JSON.parse(JSON.stringify((await handlers['lib:load']()).value)); cur.settings.guideQuiet = true; await handlers['lib:save'](cur); }

  // 7) virtual controllers only exist for the test in Settings or their emulator game
  assert.ok(await handlers['vpads:test']([0]) && vpad.running, 'the Settings test plugs them in');
  await wait(4600); assert.ok(vpad.running, 'and they stay while the test is open');
  assert.ok((await handlers.launch('g1')).ok && !vpad.running, 'starting any other game removes them at once');
  require('child_process').execFileSync('pkill', ['-f', 'sleep 120']); await wait(900);
  vpad.running = true; // left behind with no test and no game (should never happen)
  await wait(4600); assert.ok(!vpad.running, 'left-behind ones are removed within seconds');
  await handlers['vpads:test']([0]); await handlers['vpads:stop'](); assert.ok(!vpad.running, 'closing the test removes them');
  await handlers['vpads:test']([0]); app.emit('will-quit'); assert.ok(!vpad.running, 'and so does quitting the launcher');
  assert.deepStrictEqual(errors, [], 'no errors: ' + errors.join('\n'));
  fs.rmSync(TMP, { recursive: true, force: true });
  verdict = true;
  console.log('windows guide flow ok');
  process.exit(0);
})().catch((e) => { console.error(e, '\ncalls:', world.calls, '\nerrors:', errors); try { process.kill(world.gamePid); } catch (_) {} process.exit(1); });
