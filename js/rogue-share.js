// Sharing a run in Rogue Planeswalker: a text code a friend can open in their own copy, or one picture of the whole run.
// Nothing is uploaded anywhere. A code from someone else is treated as untrusted: only known cards and relics are kept.
(function () {
  const MAX_CODE = 20000, MAX_JSON = 200000;
  const b64 = u => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  async function squeeze(bytes, Stream, max) {
    const r = new Blob([bytes]).stream().pipeThrough(new Stream('deflate-raw')).getReader(), out = []; let n = 0;
    for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > max) { r.cancel(); throw new Error('too big'); } out.push(value); }
    const u = new Uint8Array(n); let i = 0; for (const p of out) { u.set(p, i); i += p.length; } return u;
  }
  async function encode(snap) {
    const raw = new TextEncoder().encode(JSON.stringify(snap));
    return window.CompressionStream ? 'RP1.' + b64(await squeeze(raw, CompressionStream, MAX_JSON)) : 'RP0.' + b64(raw);
  }
  async function decode(text) {
    const m = String(text).slice(0, MAX_CODE * 2).replace(/\s+/g, '').match(/RP([01])\.([\w-]+)/);
    if (!m || m[2].length > MAX_CODE) throw new Error('no code');
    const u = un64(m[2]);
    return clean(JSON.parse(new TextDecoder().decode(m[1] === '1' ? await squeeze(u, DecompressionStream, MAX_JSON) : u)));
  }
  const int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(+v) || 0)), str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
  const known = n => { try { const d = typeof n === 'string' && n.length < 90 && Cards.def(n); return !!(d && d.types && Cards.raw(n)); } catch (e) { return false; } };
  const counts = o => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).slice(0, 250).filter(([n]) => known(n)).map(([n, k]) => [n, int(k, 1, 99)]));
  function clean(s) {
    if (!s || typeof s !== 'object') throw new Error('not a run');
    const deck = counts(s.d), lands = counts(s.b);
    if (!Object.keys(deck).length) throw new Error('no deck');
    return { v: 1, hero: str(s.hero, 60) || 'Planeswalker', cmd: known(s.cmd) ? s.cmd : '', won: !!s.won, over: !!s.over, level: int(s.level, 0, 9), loop: int(s.loop, 0, 99), stage: int(s.stage, 0, 9), wins: int(s.wins, 0, 999), life: int(s.life, 0, 999), coins: int(s.coins, 0, 99999), d: deck, b: lands,
      r: (Array.isArray(s.r) ? s.r : []).filter(id => typeof id === 'string' && Rogue.RELIC(id)).slice(0, 40),
      log: (Array.isArray(s.log) ? s.log : []).slice(-60).filter(Array.isArray).map(l => [str(l[0], 80), l[1] ? 1 : 0, int(l[2], 0, 999)]) };
  }

  // ---- the picture ----
  const load = src => new Promise(res => { if (!src) return res(null); const i = new Image(), t = setTimeout(() => res(null), 9000); i.crossOrigin = 'anonymous'; i.onload = () => { clearTimeout(t); res(i); }; i.onerror = () => { clearTimeout(t); res(null); }; i.src = src; });
  const rr = (c, x, y, w, h, r) => { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); };
  function cover(c, img, x, y, w, h) { const k = Math.max(w / img.width, h / img.height), sw = w / k, sh = h / k; c.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 3, sw, sh, x, y, w, h); }
  function fit(c, t, w) { if (c.measureText(t).width <= w) return t; while (t && c.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…'; }
  // a text on at most two lines
  function two(c, t, x, y, w, lh) { const ws = t.split(' '); let a = ''; while (ws.length && c.measureText(a + ws[0]).width <= w) a += ws.shift() + ' '; c.fillText(a, x, y); if (ws.length) c.fillText(fit(c, ws.join(' '), w), x, y + lh); }
  async function picture(s, line) {
    const BON = window.RogueBonus, W = 1200, P = 40, COLS = 8, gap = 12, cw = (W - 2 * P - gap * (COLS - 1)) / COLS, ch = cw * 1.395, rowH = ch + 32;
    const worth = n => ({ full: 2, foil: 1 }[BON.finish(n)] || 0);
    const names = (s.cmd ? [s.cmd] : []).concat(Object.keys(s.d).sort((a, b) => worth(b) - worth(a) || Cards.def(a).cmc - Cards.def(b).cmc || a.localeCompare(b)));
    const rel = s.r.map(Rogue.RELIC), rcol = 3, rw = (W - 2 * P) / rcol, rh = 88, relH = rel.length ? 56 + Math.ceil(rel.length / rcol) * rh : 0;
    const top = 190, H = Math.round(top + relH + 56 + Math.ceil(names.length / COLS) * rowH + 96);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
    const [cards, arts] = await Promise.all([Promise.all(names.map(n => { const r = Cards.raw(n) || {}; return load(BON.finish(n) === 'full' ? r.art : r.img); })), Promise.all(rel.map(r => load(Rogue.artOf(r))))]);
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#3b2c21'); g.addColorStop(1, '#17100b'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.strokeStyle = '#a67d42'; c.lineWidth = 3; c.strokeRect(12, 12, W - 24, H - 24);
    const serif = 'Cinzel, Georgia, serif', sans = 'Inter, Arial, sans-serif';
    c.fillStyle = '#c9b184'; c.font = `600 22px ${serif}`; c.fillText('Rogue Planeswalker', P, 62);
    c.fillStyle = '#ffe3a1'; c.font = `800 46px ${serif}`; c.fillText(fit(c, s.hero, W - 2 * P), P, 114);
    c.fillStyle = '#f3ead2'; c.font = `500 23px ${sans}`; c.fillText(fit(c, line, W - 2 * P), P, 154);
    let y = top;
    const head = t => { c.fillStyle = '#ffd67c'; c.font = `700 26px ${serif}`; c.fillText(t, P, y + 22); y += 44; };
    if (rel.length) {
      head('Relics');
      rel.forEach((r, i) => {
        const x = P + (i % rcol) * rw, yy = y + Math.floor(i / rcol) * rh;
        c.save(); c.beginPath(); c.arc(x + 32, yy + 34, 31, 0, 7); c.fillStyle = '#2a2530'; c.fill(); c.clip(); if (arts[i]) cover(c, arts[i], x + 1, yy + 3, 62, 62); c.restore();
        c.beginPath(); c.arc(x + 32, yy + 34, 31, 0, 7); c.strokeStyle = r.bad ? '#a65bd6' : r.pieces ? '#7fe0ff' : '#d6aa64'; c.lineWidth = 3; c.stroke();
        c.fillStyle = '#fff3d6'; c.font = `700 18px ${sans}`; c.fillText(fit(c, r.name, rw - 90), x + 76, yy + 20); c.fillStyle = '#d3c4a6'; c.font = `400 15px ${sans}`; two(c, r.text, x + 76, yy + 42, rw - 90, 19);
      });
      y += Math.ceil(rel.length / rcol) * rh + 12;
    }
    head(`Deck: ${Object.values(s.d).concat(Object.values(s.b)).reduce((a, b) => a + b, 0)} cards`);
    names.forEach((n, i) => {
      const x = P + (i % COLS) * (cw + gap), yy = y + Math.floor(i / COLS) * rowH, d = Cards.def(n), f = BON.finish(n), k = s.cmd && !i ? 0 : s.d[n];
      c.save(); if (f) { c.shadowColor = f === 'full' ? '#ff6ad0' : '#a8e4ff'; c.shadowBlur = 20; } rr(c, x, yy, cw, ch, 8); c.fillStyle = '#2a2530'; c.fill(); c.restore();
      c.save(); rr(c, x, yy, cw, ch, 8); c.clip(); if (cards[i]) cover(c, cards[i], x, yy, cw, ch);
      if (!cards[i] || f === 'full') { c.fillStyle = 'rgba(14,11,16,.8)'; c.fillRect(x, yy + ch - 28, cw, 28); c.fillStyle = '#fff'; c.font = `700 12px ${sans}`; c.fillText(fit(c, d.name, cw - 12), x + 6, yy + ch - 10); }
      c.restore();
      if (f) {
        c.strokeStyle = f === 'full' ? '#ffcf6b' : '#cfeaff'; c.lineWidth = 3; rr(c, x, yy, cw, ch, 8); c.stroke();
        c.font = `800 13px ${sans}`; const t = fit(c, '✦ ' + d.bonus.tag, cw - 12); c.fillStyle = f === 'full' ? '#a0268a' : '#d9efff'; rr(c, x, yy + ch + 5, cw, 21, 6); c.fill();
        c.fillStyle = f === 'full' ? '#fff' : '#10222e'; c.textAlign = 'center'; c.fillText(t, x + cw / 2, yy + ch + 20); c.textAlign = 'left';
      }
      const tag = k ? (k > 1 ? '×' + k : '') : 'Commander';
      if (tag) { c.font = `800 15px ${sans}`; const w = c.measureText(tag).width + 14; c.fillStyle = '#111'; rr(c, x + cw - w - 4, yy + 4, w, 24, 12); c.fill(); c.fillStyle = '#ffd978'; c.fillText(tag, x + cw - w + 3, yy + 21); }
    });
    const ls = Object.entries(s.b).map(([n, k]) => `${k} ${n}`).join(', ');
    if (ls) { c.fillStyle = '#f3ead2'; c.font = `500 18px ${sans}`; c.fillText(fit(c, 'Basic lands: ' + ls, W - 2 * P), P, H - 58); }
    c.fillStyle = '#a3947a'; c.font = `400 13px ${sans}`; c.fillText('Unofficial fan content. Cards and art © Wizards of the Coast, images from Scryfall.', P, H - 30);
    return new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error('picture')), 'image/jpeg', .9));
  }
  window.RogueShare = { encode, decode, clean, picture };
})();
