'use strict';
// Sound effects. Two are recorded files (sounds/*.mp3: a pop-up, an achievement); the menu sounds
// and the guide's swell are made here from plain tones, so there are no more files.
// Sfx.play('move' | 'select' | 'back' | 'error' | 'launch' | 'toggle' | 'guide' | 'notify' | 'achievement')
(function () {
  const FILES = { notify: ['sounds/notification.mp3', 0.8], achievement: ['sounds/achievement.mp3', 0.9] };
  // name: [[frequency Hz, start s, length s, loudness, wave], ...]
  const TONES = {
    move: [[1400, 0, 0.035, 0.05, 'sine']],
    select: [[700, 0, 0.07, 0.09, 'triangle'], [1050, 0.06, 0.11, 0.09, 'triangle']],
    back: [[760, 0, 0.07, 0.08, 'triangle'], [520, 0.06, 0.11, 0.08, 'triangle']],
    toggle: [[900, 0, 0.06, 0.07, 'sine']],
    error: [[200, 0, 0.12, 0.09, 'square'], [160, 0.11, 0.16, 0.09, 'square']],
    launch: [[392, 0, 0.12, 0.09, 'triangle'], [523, 0.1, 0.12, 0.09, 'triangle'], [659, 0.2, 0.12, 0.09, 'triangle'], [784, 0.3, 0.3, 0.09, 'triangle']]
  };
  let on = true, volume = 0.7, ctx = null, last = {};
  const files = {};
  function ensureCtx() {
    if (ctx) return ctx;
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    return ctx;
  }
  function tones(name) {
    const c = ensureCtx();
    if (!c) return;
    if (c.state === 'suspended') c.resume().catch(() => {});
    const t = c.currentTime;
    for (const [f, at, len, gain, wave] of TONES[name]) {
      const o = c.createOscillator(), g = c.createGain();
      o.type = wave; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + at);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * 2.2 * volume), t + at + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + at + len);
      o.connect(g); g.connect(c.destination); o.start(t + at); o.stop(t + at + len + 0.03);
    }
  }
  // The guide opening: a warm swell. Three soft low tones (G, D and G) rise and fade together in under half a
  // second. No pitch movement, no noise, nothing high.
  function swell() {
    const c = ensureCtx();
    if (!c) return;
    if (c.state === 'suspended') c.resume().catch(() => {});
    const t = c.currentTime, len = 0.4;
    for (const [f, peak] of [[196, 0.13], [294, 0.09], [392, 0.026]]) {
      const curve = new Float32Array(256);
      for (let i = 0; i < curve.length; i++) curve[i] = Math.pow(Math.sin(Math.PI * Math.pow(i / (curve.length - 1), 0.7)), 2) * peak * volume;
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueCurveAtTime(curve, t, len);
      o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + len + 0.03);
    }
  }
  function file(name) {
    const [src, level] = FILES[name];
    let a = files[name];
    if (!a) { a = files[name] = new Audio(src); a.preload = 'auto'; }
    a.volume = Math.min(1, level * volume);
    try { a.currentTime = 0; } catch (_) { /* not loaded yet */ }
    const p = a.play();
    if (p && p.catch) p.catch(() => {});
  }
  const Sfx = {
    configure(s) {
      s = s || {};
      on = s.uiSounds !== false;
      volume = typeof s.soundVolume === 'number' ? Math.max(0, Math.min(1, s.soundVolume)) : 0.7;
    },
    enabled: () => on,
    // 'move' is rate-limited so a held direction doesn't turn into a buzz.
    play(name, force) {
      try {
        if (!force && !on) return false;
        const now = Date.now();
        if (name === 'move' && now - (last.move || 0) < 45) return false;
        last[name] = now;
        if (FILES[name]) file(name); else if (name === 'guide') swell(); else if (TONES[name]) tones(name); else return false;
        return true;
      } catch (_) { return false; /* no sound device */ }
    },
    names: () => Object.keys(FILES).concat(Object.keys(TONES), ['guide'])
  };
  window.Sfx = Sfx;
})();
