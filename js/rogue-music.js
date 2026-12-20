// Rogue Planeswalker music: one looping theme per place, with soft crossfades.
// The tracks live in js/data/rogue-music.js as text, so the game also plays them from a single shared file.
// All tracks are CC0 (public domain); see CREDITS below.
(function () {
  const { store } = UI;
  const CREDITS = [
    ['A Legend Will Rise', 'CodeManu', 'menu and Champion victory'], ['Medieval: The Old Tower Inn', 'RandomMind', 'map, deck and boosters'], ['Medieval: Market Day', 'RandomMind', 'the merchant'],
    ['Battle Theme A', 'cynicmusic', 'duels'], ['Battle Theme B', 'cynicmusic', 'duels'], ['Epic Boss Battle', 'Juhani Junkala (SubspaceAudio)', 'bosses'], ['Determined Pursuit', 'Emma_MA', 'the Champion'],
    ['Victory Theme', 'cynicmusic', 'rewards'], ['Lament of the War', 'Cethiel', 'run over']
  ];
  const set = Object.assign({ on: true, vol: 0.5 }, store.get('rogue.music', {}));
  let ctx = null, master = null, want = null, now = null, loading = null, job = 0;
  const ready = new Map(); // decoded tracks; only the last few are kept, they are big
  const level = () => set.on ? set.vol * set.vol * 0.9 : 0;

  function data() {
    if (window.ROGUE_MUSIC) return Promise.resolve();
    return loading || (loading = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'js/data/rogue-music.js'; s.onload = res; s.onerror = () => { loading = null; rej(new Error('no music')); }; document.head.appendChild(s); }));
  }
  async function track(name) {
    if (ready.has(name)) { const b = ready.get(name); ready.delete(name); ready.set(name, b); return b; }
    let raw;
    if (window.ROGUE_MUSIC_DIR) { const r = await fetch(window.ROGUE_MUSIC_DIR + name + '.mp3'); if (!r.ok) return null; raw = await r.arrayBuffer(); } // the online version has the tracks as files
    else {
      await data();
      const t = window.ROGUE_MUSIC[name]; if (!t) return null;
      const bin = atob(t), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); raw = bytes.buffer;
    }
    const buf = await new Promise((res, rej) => ctx.decodeAudioData(raw, res, rej));
    ready.set(name, buf); if (ready.size > 3) ready.delete(ready.keys().next().value);
    return buf;
  }
  // MP3s can carry a sliver of silence at both ends: loop only what sounds, so the theme never hiccups
  function edges(buf) {
    const d = buf.getChannelData(0), lim = Math.min(d.length >> 2, buf.sampleRate / 5 | 0); let a = 0, b = d.length - 1;
    while (a < lim && Math.abs(d[a]) < .0006) a++; while (b > d.length - lim && Math.abs(d[b]) < .0006) b--;
    return [a / buf.sampleRate, (b + 1) / buf.sampleRate];
  }
  function fadeOut(p, sec) { if (!p) return; const t = ctx.currentTime; p.gain.gain.cancelScheduledValues(t); p.gain.gain.setTargetAtTime(0, t, sec / 4); try { p.src.stop(t + sec * 1.5); } catch (e) { } }
  async function sync() {
    if (!ctx) return;
    const awake = set.on && set.vol > 0 && want && !document.hidden;
    if (!awake) { if (ctx.state === 'running') ctx.suspend(); return; }
    if (ctx.state !== 'running') ctx.resume().catch(() => { });
    if (now && now.name === want) return;
    const id = ++job, name = want;
    let buf; try { buf = await track(name); } catch (e) { return; } // no music file: the game simply stays quiet
    if (id !== job || !buf || want !== name) return;
    fadeOut(now, 1.2);
    const src = ctx.createBufferSource(), gain = ctx.createGain(), [a, b] = edges(buf);
    src.buffer = buf; src.loop = true; src.loopStart = a; src.loopEnd = b; src.connect(gain); gain.connect(master);
    const t = ctx.currentTime; gain.gain.setValueAtTime(0.0001, t); gain.gain.linearRampToValueAtTime(1, t + (name === 'victory' ? .15 : .9));
    src.start(t, a); now = { name, src, gain };
  }
  function play(name) { want = name || null; if (!want && now && ctx) { fadeOut(now, .8); now = null; job++; } sync(); }
  // browsers only allow sound after the first click or key press
  function unlock() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC(); master = ctx.createGain(); master.gain.value = level(); master.connect(ctx.destination); sync();
  }
  ['pointerdown', 'keydown', 'touchend'].forEach(e => document.addEventListener(e, () => { unlock(); if (ctx && ctx.state === 'suspended') sync(); }, { capture: true, passive: true }));
  document.addEventListener('visibilitychange', sync);

  function change(o) { Object.assign(set, o); store.set('rogue.music', set); if (master) master.gain.setTargetAtTime(level(), ctx.currentTime, .08); paint(); sync(); }
  function paint() { document.querySelectorAll('.musicbtn').forEach(b => { b.classList.toggle('off', !set.on); b.setAttribute('aria-pressed', set.on); b.title = set.on ? 'Music is on. Click to turn it off.' : 'Music is off. Click to turn it on.'; b.setAttribute('aria-label', 'Music'); }); }
  const toggle = () => change(set.on ? { on: false } : { on: true, vol: set.vol || .5 });

  // which theme belongs where
  const SCENE = { packs: 'travel', deck: 'travel', map: 'travel', shop: 'market', reward: 'victory', shadow: 'victory', over: 'lament', won: 'title' };
  const scene = phase => play(SCENE[phase] || 'title');
  const duel = (kind, stage) => play(kind === 'boss' ? 'boss' : kind === 'champion' ? 'champion' : (stage || 0) % 2 ? 'battleB' : 'battleA');
  // outside Rogue Planeswalker it is quiet
  new MutationObserver(() => { paint(); const s = document.body.dataset.screen, rogue = s === 'rogue' || (s === 'battle' && document.body.classList.contains('rgduel')); if (!rogue && want && !document.querySelector('.fx-vs')) play(null); }).observe(document.body, { attributes: true, attributeFilter: ['data-screen', 'class'] });
  window.RogueMusic = { play, scene, duel, change, toggle, paint, settings: set, CREDITS, get state() { return { want, now: now && now.name, ctx: ctx && ctx.state, level: master && master.gain.value }; } };
})();
