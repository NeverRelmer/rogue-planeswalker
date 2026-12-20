// Rogue Planeswalker animations: planeswalk transition, versus intro, flying coins and goods, landings and finales.
// Everything draws on its own layer and never blocks the game: calls always finish, also in a hidden tab.
// Players who ask their device for reduced motion get the plain version.
(function () {
  const { el, esc } = UI;
  const COL = { W: '#fff0b8', U: '#55b2ff', B: '#a67be2', R: '#ff6a48', G: '#59d985', gold: '#ffd67c' };
  const FIVE = [COL.W, COL.U, COL.B, COL.R, COL.G];
  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const speed = () => Math.max(.4, +UI.settings.speed || 1);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const mid = n => { const r = n.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; };
  function layer() { let l = document.getElementById('rgfx'); if (!l) { l = el('div'); l.id = 'rgfx'; l.setAttribute('aria-hidden', 'true'); document.body.appendChild(l); } return l; }
  function put(cls, ms, css) {
    const n = el('div', cls);
    for (const [k, v] of Object.entries(css || {})) n.style.setProperty(k, v);
    layer().appendChild(n); if (ms) setTimeout(() => n.remove(), ms); return n;
  }

  // ---- planeswalk: a swirl of the five colours opens, the screen changes behind it, and it fades
  let walking = false;
  async function portal(fn) {
    if (calm() || walking) return fn();
    walking = true;
    const p = put('fx-portal', 0); p.innerHTML = '<i></i><b></b>';
    try { await wait(330); fn(); await wait(60); p.classList.add('out'); await wait(380); } finally { p.remove(); walking = false; }
  }

  // ---- versus intro: both portraits slide in and clash. Click to skip.
  // Resolves to a function that parts the two halves and shows what is behind.
  async function versus(me, foes, kind) {
    const label = { boss: 'Boss duel', champion: 'The Champion' }[kind] || '';
    const n = el('div', 'fx-vs ' + (kind || ''));
    const side = (c, who) => `<div class="vhalf ${c}">${who.map(x => `<div class="pic" style="background-image:url('${esc(x.art || '')}')"></div>`).join('')}<div class="nm">${who.map(x => esc(x.name)).join(' <small>&amp;</small> ')}</div></div>`;
    n.innerHTML = side('foe', foes) + side('me', [me]) + `<div class="vs">VS</div>${label ? `<div class="lab">${label}</div>` : ''}`;
    document.body.appendChild(n);
    const skip = new Promise(r => { n.onclick = r; });
    await Promise.race([wait(calm() ? 900 : label ? 2300 : 1800), skip]);
    return async () => { n.classList.add('out'); await wait(calm() ? 10 : 420); n.remove(); };
  }

  // ---- little helpers for the shop and rewards
  function burst(at, color = COL.gold, count = 14, spread = 90) {
    if (calm() || !at) return;
    for (let i = 0; i < count; i++) {
      const a = Math.PI * 2 * i / count + Math.random() * .5, d = spread * (.5 + Math.random() * .7);
      const s = put('fx-spark', 900, { left: at.x + 'px', top: at.y + 'px', '--c': Array.isArray(color) ? color[i % color.length] : color });
      s.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d}px) scale(.2)`, opacity: 0 }], { duration: 500 + Math.random() * 350, easing: 'cubic-bezier(.1,.7,.3,1)', fill: 'forwards' });
    }
  }
  function coins(from, to, count = 8) {
    if (calm() || !from || !to) return;
    for (let i = 0; i < count; i++) {
      const c = put('fx-coin', 1400, { left: from.x + 'px', top: from.y + 'px' });
      const dx = to.x - from.x, dy = to.y - from.y, sx = (Math.random() - .5) * 90, sy = -30 - Math.random() * 60;
      c.animate([{ transform: 'translate(0,0) rotateY(0)', opacity: 0 }, { transform: `translate(${sx}px,${sy}px) rotateY(360deg)`, opacity: 1, offset: .3 }, { transform: `translate(${dx}px,${dy}px) rotateY(1080deg) scale(.7)`, opacity: 1, offset: .95 }, { transform: `translate(${dx}px,${dy}px) scale(.3)`, opacity: 0 }], { duration: 760, delay: i * 45, easing: 'cubic-bezier(.4,0,.5,1)', fill: 'both' });
    }
  }
  // a copy of something you bought flies to where it is kept
  function ghost(node) { return { r: node.getBoundingClientRect(), c: node.cloneNode(true) }; }
  function fly(g, to) {
    if (calm() || !g || !to) return;
    const b = put('fx-ghost', 900, { left: g.r.left + 'px', top: g.r.top + 'px', width: g.r.width + 'px', height: g.r.height + 'px' }); b.appendChild(g.c);
    const dx = to.x - g.r.left - g.r.width / 2, dy = to.y - g.r.top - g.r.height / 2;
    b.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-26px) scale(1.12)', opacity: 1, offset: .28 }, { transform: `translate(${dx}px,${dy}px) scale(.12) rotate(14deg)`, opacity: .4 }], { duration: 720, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' });
    setTimeout(() => burst(to, COL.gold, 8, 40), 660);
  }
  function count(node, from, to, ms = 700) {
    if (!node) return;
    if (calm() || from === to) { node.textContent = to; return; }
    const t0 = performance.now(); node.textContent = from;
    const tick = () => { const k = Math.min(1, (performance.now() - t0) / ms); node.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))); if (k < 1 && node.isConnected) setTimeout(tick, 30); };
    tick();
  }
  function bump(node, good) { if (node && !calm()) node.animate([{ scale: 1, filter: 'none' }, { scale: 1.28, filter: `brightness(1.5) drop-shadow(0 0 10px ${good ? COL.G : '#ff4a5a'})`, offset: .3 }, { scale: 1, filter: 'none' }], { duration: 480, easing: 'ease-out' }); }
  function rise(node, text, color) { if (!node || calm()) return; const m = mid(node), t = put('fx-rise', 1100, { left: m.x + 'px', top: m.y + 'px', color }); t.textContent = text; }

  // the merchant's lines are spoken letter by letter (the full text is in place from the start, so nothing jumps)
  let typing = 0;
  function type(node, text) {
    const id = ++typing; if (!node) return;
    if (calm()) { node.textContent = text; return; }
    node.innerHTML = '<span></span><span style="opacity:0"></span>';
    const [a, b] = node.children; let i = 0; b.textContent = text;
    const step = () => { if (id !== typing || !node.isConnected) return; i = Math.min(text.length, i + 1); a.textContent = text.slice(0, i); b.textContent = text.slice(i); if (i < text.length) setTimeout(step, /[.,?!]/.test(text[i - 1]) ? 110 : 20); };
    step();
  }
  function quiet(node, text) { typing++; if (node) node.textContent = text; }

  // ---- duel: a heavy or legendary creature slams onto the table
  function slam(node, colors, legendary) {
    if (calm() || !node) return 0;
    const ms = 620 * speed(), cs = (colors && colors.length ? colors : ['gold']).map(c => COL[c] || COL.gold);
    node.animate([{ translate: '0 -130px', scale: 1.9, opacity: 0, filter: 'brightness(2)' }, { translate: '0 0', scale: 1, opacity: 1, filter: 'brightness(1.6)', offset: .42 }, { translate: '0 -7px', scale: 1.04, offset: .6 }, { translate: '0 0', scale: 1, filter: 'none' }], { duration: ms, easing: 'cubic-bezier(.5,0,.7,1)' });
    setTimeout(() => {
      if (!node.isConnected) return;
      const m = mid(node);
      put('fx-wave', 800, { left: m.x + 'px', top: m.y + m.h * .3 + 'px', '--c': cs[0] });
      if (legendary) put('fx-rays', 1300, { left: m.x + 'px', top: m.y + 'px', '--c': cs[0], '--d': cs[1] || COL.gold });
      burst(m, cs, legendary ? 22 : 12, 110);
      const b = document.querySelector('#battle .board'); if (b) b.animate([{ translate: '0 0' }, { translate: '0 7px' }, { translate: '0 -4px' }, { translate: '0 2px' }, { translate: '0 0' }], { duration: 260 });
    }, ms * .42);
    return ms;
  }
  function finale(won) {
    if (calm()) return;
    if (!won) { put('fx-fall', 2600); return; }
    put('fx-sun', 2600);
    for (let i = 0; i < 60; i++) {
      const s = put('fx-leaf', 3200, { left: Math.random() * 100 + 'vw', top: '-20px', '--c': FIVE[i % 5] });
      s.animate([{ transform: 'translate(0,0) rotate(0)', opacity: 1 }, { transform: `translate(${(Math.random() - .5) * 240}px,108vh) rotate(${600 + Math.random() * 600}deg)`, opacity: .9 }], { duration: 1700 + Math.random() * 1200, delay: Math.random() * 350, easing: 'cubic-bezier(.3,.1,.7,1)', fill: 'both' });
    }
  }
  window.RogueFX = { portal, versus, burst, coins, ghost, fly, count, bump, rise, type, quiet, slam, finale, mid, wait, calm, COL, FIVE };
})();
