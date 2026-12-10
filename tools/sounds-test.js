'use strict';
// Sound effects: the recorded files are there and the screens load the player; every sound plays
// (without a sound device here), moving is rate-limited, "off" really is off, and an achievement
// pop-up carries its kind to the pop-up window.
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const R = path.join(__dirname, '..', 'src', 'renderer');
let n = 0; const ok = (m) => { n++; console.log('ok - ' + m); };

for (const f of ['notification', 'achievement']) {
  const p = path.join(R, 'sounds', f + '.mp3');
  assert(fs.existsSync(p) && fs.statSync(p).size > 2000, f + '.mp3 missing');
  assert(fs.readFileSync(p).slice(0, 3).toString() === 'ID3' || fs.readFileSync(p)[0] === 0xff, f + ' isn’t an mp3');
}
ok('the two recorded sounds are in the app');
assert(!fs.existsSync(path.join(R, 'sounds', 'guide_open.mp3'))); ok('the guide’s swell is made in code, no file');
for (const [html, js] of [['index.html', 'app.js'], ['pops.html', 'pops.js']]) {
  const h = fs.readFileSync(path.join(R, html), 'utf8');
  assert(h.indexOf('sounds.js') > 0 && h.indexOf('sounds.js') < h.indexOf(js), html + ' loads sounds.js before ' + js);
}
ok('the launcher and the pop-ups load the player first');

const calls = { audio: [], osc: 0, ctx: 0, noise: 0 };
function Audio(src) { this.src = src; this.play = () => { calls.audio.push([src, this.volume]); return Promise.resolve(); }; }
function AudioContext() {
  calls.ctx++; this.currentTime = 0; this.state = 'running'; this.destination = {};
  this.createOscillator = () => { calls.osc++; return { frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, start() {}, stop() {} }; };
  this.sampleRate = 44100; this.createBuffer = (ch, len) => ({ getChannelData: () => new Float32Array(len) });
  this.createBufferSource = () => { calls.noise++; return { connect() {}, start() {}, stop() {} }; };
  this.createBiquadFilter = () => ({ Q: {}, frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} });
  this.createGain = () => ({ gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {}, setValueCurveAtTime(c) { assert(c.every((v) => v >= 0 && v < 0.5), 'whoosh stays gentle'); assert(c[0] === 0 && c[c.length - 1] < 0.001, 'starts and ends at silence'); } }, connect() {} });
}
const win = { Audio, AudioContext };
vm.runInNewContext(fs.readFileSync(path.join(R, 'sounds.js'), 'utf8'), { window: win, Audio, Date });
const S = win.Sfx;
for (const name of S.names()) assert.strictEqual(S.play(name), true, name + ' should play');
assert.strictEqual(calls.audio.length, 2); assert(calls.osc > 6); assert.strictEqual(calls.noise, 0, 'no noise anywhere: all smooth tones'); ok('every sound plays: 2 recorded, the rest made from tones (' + S.names().join(', ') + ')');
assert(calls.audio.every(([src]) => /^sounds\/[a-z_]+\.mp3$/.test(src))); ok('recorded sounds load from the app’s own folder');
const before = calls.osc; S.play('move'); assert.strictEqual(calls.osc, before, 'a second move within 45 ms is skipped'); ok('moving is rate-limited');
S.configure({ uiSounds: false }); const c2 = calls.osc; assert.strictEqual(S.play('select'), false); assert.strictEqual(calls.osc, c2); ok('menu sounds off means silence');
assert.strictEqual(S.play('notify', true), true); ok('pop-up sounds ignore that switch (they have their own)');
assert.strictEqual(S.play('nonsense', true), false); ok('unknown names do nothing');
S.configure({ uiSounds: true, soundVolume: 0 }); const v = calls.audio.length; S.play('notify'); assert.strictEqual(calls.audio[v][1], 0); ok('volume 0 is silent');

// an achievement pop-up carries its kind from the app core to the pop-up window, which picks the sound
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'pops.js'), 'utf8');
assert(/kind: t && t\.kind === 'achievement' \? 'achievement' : ''/.test(src) && /sound: t\.sound, kind: t\.kind/.test(src)); ok('the pop-up queue keeps an achievement’s kind');
const pj = fs.readFileSync(path.join(R, 'pops.js'), 'utf8');
assert(/t\.kind === 'achievement'[^\n]*'achievement' : 'notify'/.test(pj) && /Sfx\.play\(sound, true\)/.test(pj)); ok('the pop-up window plays the achievement sound for it, the notification sound for the rest');
console.log('\n' + n + ' checks passed');
