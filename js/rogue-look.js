// The look of Rogue Planeswalker: card backs and colour themes, and what you have to do to unlock them.
// Looks never change the rules. A card back shows on your own face-down cards; your opponent keeps the standard one.
(function () {
  const store = UI.store, $html = document.documentElement;
  // ---------------- card backs ----------------
  const svg = s => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 126 176' preserveAspectRatio='none'>${s}</svg>`)}") center / 100% 100% no-repeat`;
  const edge = (c, w = 2) => `<rect x='5' y='5' width='116' height='166' rx='7' fill='none' stroke='${c}' stroke-width='${w}'/><rect x='9.5' y='9.5' width='107' height='157' rx='4' fill='none' stroke='${c}' stroke-opacity='.45'/>` + [[14, 14, 0], [112, 14, 90], [112, 162, 180], [14, 162, 270]].map(([x, y, r]) => `<path transform='translate(${x} ${y}) rotate(${r})' d='M0 0h17q-3 5-9 5-3 0-3 3 0 6-5 9z' fill='${c}'/>`).join('');
  const bg = (a, b, id = 'g') => `<defs><radialGradient id='${id}' cx='.5' cy='.5' r='.75'><stop offset='0' stop-color='${a}'/><stop offset='1' stop-color='${b}'/></radialGradient></defs><rect width='126' height='176' fill='url(#${id})'/>`;
  const rays = (n, c, r1, r2, w = 3) => Array.from({ length: n }, (_, i) => `<path transform='translate(63 88) rotate(${i * 360 / n})' d='M${-w} ${-r1}L0 ${-r2}L${w} ${-r1}z' fill='${c}'/>`).join('');
  const ring = (r, c, w = 2, o = 1) => `<circle cx='63' cy='88' r='${r}' fill='none' stroke='${c}' stroke-width='${w}' stroke-opacity='${o}'/>`;
  const dots = (cols, r, s = 5) => cols.map((c, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / cols.length; return `<circle cx='${(63 + Math.cos(a) * r).toFixed(1)}' cy='${(88 + Math.sin(a) * r).toFixed(1)}' r='${s}' fill='${c}'/>`; }).join('');
  const at = (d, c, extra = '') => `<path transform='translate(63 88)' d='${d}' fill='${c}' ${extra}/>`;
  const FIVE = ['#fff3c4', '#4a9fe6', '#9a83bd', '#ef6543', '#45b86f'];
  const hexes = (c, o) => Array.from({ length: 63 }, (_, i) => { const x = (i % 7) * 21 + (Math.floor(i / 7) % 2 ? 10.5 : 0), y = Math.floor(i / 7) * 21 + 4; return `<path transform='translate(${x} ${y})' d='M0 12L10.5 6 21 12 10.5 24z' fill='none' stroke='${c}' stroke-opacity='${o}'/>`; }).join('');
  const stars = (c, n, seed) => Array.from({ length: n }, (_, i) => { const f = k => { const v = Math.sin((i + 1) * k + seed) * 43758.5; return v - Math.floor(v); }; return `<circle cx='${(8 + f(12.9) * 110).toFixed(1)}' cy='${(8 + f(78.2) * 160).toFixed(1)}' r='${(.4 + f(37.7) * 1.1).toFixed(1)}' fill='${c}' fill-opacity='${(.3 + f(5.1) * .7).toFixed(2)}'/>`; }).join('');
  const frame = c => svg(`<defs><linearGradient id='f' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-opacity='.35'/><stop offset='.3' stop-opacity='0'/><stop offset='.7' stop-opacity='0'/><stop offset='1' stop-opacity='.55'/></linearGradient></defs><rect width='126' height='176' fill='url(#f)'/>` + edge(c, 2.6));
  const photo = (u, c, size = 'cover', pos = '50% 30%') => `${frame(c)}, ${u} ${pos} / ${size} no-repeat, #1c1410`;

  // need: [what it counts, how many, text]. No need = open from the start.
  const BACKS = [
    { id: 'leather', name: 'Merchant\'s leather', css: svg(bg('#6b3f22', '#35200f') + edge('#d2a45a') + ring(37, '#593519', 10) + ring(30, '#d2a45a', 2.5) + at('M-28.8 0a28.8 28.8 0 1 0 57.6 0a28.8 28.8 0 1 0-57.6 0', '#17100b') + dots(FIVE, 18, 4.6)) },
    { id: 'night', name: 'Night sky', css: svg(bg('#24356e', '#080c20') + stars('#dfe8ff', 70, 3) + edge('#aebcf0') + rays(8, '#c9d4ff', 9, 40, 5) + rays(8, '#7387d8', 9, 24, 4).replace(/rotate\((\d+)/g, (m, a) => `rotate(${+a + 22.5}`) + `<circle cx='63' cy='88' r='9' fill='#f6f3dd'/>` + ring(45, '#aebcf0', 1, .7)) },
    { id: 'moss', name: 'Old grove', css: svg(bg('#2f6b4a', '#0d2a1d') + hexes('#9fe0ae', .13) + edge('#e0c276') + ring(34, '#e0c276', 1.6) + at('M0 34V6M0 20Q-4 8-16 4M0 14Q5 2 17-2', 'none', "stroke='#e0c276' stroke-width='3.4' stroke-linecap='round'") + at('M0-30C18-30 26-16 20-5 27 5 12 14 0 8-12 14-27 5-20-5-26-16-18-30 0-30z', '#7fcf7c')) },
    { id: 'sun', name: 'Dawn', css: svg(bg('#fff1c2', '#c49238') + edge('#8a5a14') + rays(16, '#fff8df', 20, 46, 4.4) + rays(16, '#a3691a', 20, 34, 2) + `<circle cx='63' cy='88' r='18' fill='#fffbe9' stroke='#a3691a' stroke-width='2'/>`), need: ['W', 5, 'Win 5 duels with a deck that has white cards'] },
    { id: 'tide', name: 'Deep tide', css: svg(bg('#3f93d8', '#0a2a52') + Array.from({ length: 8 }, (_, i) => `<path d='M-6 ${20 + i * 20}q11-13 23 0t23 0 23 0 23 0 23 0 23 0' fill='none' stroke='#bfe6ff' stroke-opacity='.22' stroke-width='2'/>`).join('') + edge('#bfe6ff') + at('M0-38C15-13 25-2 25 13a25 25 0 0 1-50 0C-25-2-15-13 0-38z', '#d7f1ff') + at('M-13 12q0 15 14 18', 'none', "stroke='#3f93d8' stroke-width='3.5' stroke-linecap='round'")), need: ['U', 5, 'Win 5 duels with a deck that has blue cards'] },
    { id: 'grave', name: 'Grave moon', css: svg(bg('#4b3a66', '#100a18') + stars('#cdb5ff', 34, 9) + edge('#b79be6') + `<circle cx='63' cy='88' r='36' fill='#d9c9f5' fill-opacity='.16'/>` + at('M-19 5C-24-22-9-30 0-30s24 8 19 35l-7 3v10h-6v-5h-4v5h-4v-5h-4v5h-6V8z', '#eae0fb') + at('M-13-6a5.5 6.5 0 1 0 11 0 5.5 6.5 0 1 0-11 0M2-6a5.5 6.5 0 1 0 11 0 5.5 6.5 0 1 0-11 0M0 3l-3 6h6z', '#1a1026')), need: ['B', 5, 'Win 5 duels with a deck that has black cards'] },
    { id: 'flame', name: 'Wildfire', css: svg(bg('#d8521f', '#3a0b08') + edge('#ffc069') + at('M2-44C8-26 28-18 26 8 25 28 12 38 0 38S-26 28-26 9C-26-5-16-9-14-22-6-18-5-12-5-7 2-16 5-28 2-44z', '#ffb02e') + at('M1-12C6-2 14 2 13 16 12 28 6 33 0 33s-13-6-13-16C-13 8-8 6-7-1-3 2-2 5-2 8 1 3 3-4 1-12z', '#fff0b0')), need: ['R', 5, 'Win 5 duels with a deck that has red cards'] },
    { id: 'leaf', name: 'Verdant', css: svg(bg('#6fbf4b', '#12401d') + edge('#e9ffc2') + [0, 72, 144, 216, 288].map(a => `<path transform='translate(63 88) rotate(${a})' d='M0-6C13-16 14-32 0-46-14-32-13-16 0-6z' fill='#d7f59a' stroke='#2f6b25' stroke-width='1.6'/><path transform='translate(63 88) rotate(${a})' d='M0-8V-38' stroke='#2f6b25'/>`).join('') + `<circle cx='63' cy='88' r='7' fill='#fff7c4'/>`), need: ['G', 5, 'Win 5 duels with a deck that has green cards'] },
    { id: 'eye', name: 'Curious eye', css: photo('var(--rg-garden)', '#e8cf7a', '330% auto', '24% 55%'), need: ['wins', 3, 'Win 3 duels'] },
    { id: 'coat', name: 'The merchant\'s coat', css: photo('var(--rg-merchant)', '#d8b068', '215% auto', '92% 44%'), need: ['buys', 15, 'Buy 15 things from the merchant'] },
    { id: 'gear', name: 'Clockwork', css: svg(bg('#8d99a6', '#2b323a') + hexes('#ffffff', .08) + edge('#f0b25c') + Array.from({ length: 10 }, (_, i) => `<rect transform='translate(63 88) rotate(${i * 36})' x='-5' y='-42' width='10' height='14' rx='2' fill='#f0b25c'/>`).join('') + `<circle cx='63' cy='88' r='32' fill='#f0b25c'/><circle cx='63' cy='88' r='21' fill='#3a434d'/>` + rays(4, '#f0b25c', 4, 20, 4)), need: ['relics', 20, 'Find 20 relics'] },
    { id: 'crystal', name: 'Fusion crystal', css: svg(bg('#156a7c', '#06222d') + rays(12, '#1f8ea3', 4, 110, 12) + edge('#9ff2ff') + at('M0-42L24-12 0 42-24-12z', '#7fe6ff') + at('M0-42L9-12 0 42-9-12z', '#d8fbff') + at('M-24-12H24L0-4z', '#3bb4d4')), need: ['fused', 1, 'Fuse a relic'] },
    { id: 'prism', name: 'Prism', css: svg(`<defs><linearGradient id='p' x1='0' y1='0' x2='1' y2='1'>${['#ff8fc7', '#ffd27a', '#b5ff9e', '#7ee7ff', '#b79bff', '#ff8fc7'].map((c, i) => `<stop offset='${i / 5}' stop-color='${c}'/>`).join('')}</linearGradient></defs><rect width='126' height='176' fill='url(#p)'/>` + hexes('#ffffff', .5) + edge('#ffffff') + rays(4, '#ffffff', 8, 46, 9) + `<circle cx='63' cy='88' r='11' fill='#fff'/>`), need: ['fulls', 1, 'Find a full-art foil'] },
    { id: 'eclipse', name: 'Eclipse', css: svg(bg('#5a2a12', '#0a0508') + rays(24, '#ffb34a', 30, 52, 4) + `<circle cx='63' cy='88' r='32' fill='#ffcf7d'/><circle cx='63' cy='88' r='29' fill='#0a0508'/>` + edge('#ff9a3c')), need: ['bosses', 3, 'Beat 3 bosses'] },
    { id: 'hoard', name: 'Dragon\'s hoard', css: svg(bg('#b5851f', '#3e2806') + Array.from({ length: 70 }, (_, i) => { const x = (i % 7) * 20 + (Math.floor(i / 7) % 2 ? 0 : 10), y = Math.floor(i / 7) * 19; return `<path transform='translate(${x} ${y})' d='M-10 0A10 14 0 0 0 10 0z' fill='#e9b949' fill-opacity='.55' stroke='#5b3a08'/>`; }).join('') + edge('#fff0b8') + `<circle cx='63' cy='88' r='27' fill='#3e2806' stroke='#fff0b8' stroke-width='2'/>` + at('M-22 0Q0-20 22 0 0 20-22 0z', '#ffd84f') + at('M0-13Q6 0 0 13-6 0 0-13z', '#2a1500')), need: ['maxCoins', 250, 'Hold 250 coins at once'] },
    { id: 'crown', name: 'Champion', css: svg(bg('#7a1f35', '#26060f') + rays(20, '#8f2a42', 4, 110, 8) + edge('#ffd76a') + at('M-32 18L-36-18-17-3 0-30 17-3 36-18 32 18z', '#ffd76a') + at('M-32 22h64v7h-64z', '#ffd76a')), need: ['champs', 1, 'Beat the Champion'] },
    { id: 'endless', name: 'Endless road', css: svg(bg('#333', '#050505') + Array.from({ length: 12 }, (_, i) => `<ellipse transform='translate(63 88) rotate(${i * 30})' cx='0' cy='-22' rx='9' ry='24' fill='none' stroke='${FIVE[i % 5]}' stroke-width='1.8'/>`).join('') + edge('#e8e8e8')), need: ['loops', 1, 'Beat the Champion and start the next loop'] }
  ];
  // ---------------- colour themes ----------------
  // wood: hue, colour strength and lightness of wood and leather. gold: the same for brass and headings. mat: hue of your half of the table.
  const THEMES = [
    { id: 'workshop', name: 'Workshop', sub: 'Wood, leather and brass', chips: ['#5b3b22', '#2c1f15', '#d8a955', '#343a47'] },
    { id: 'garden', name: 'Garden', sub: 'Deep green and gold', wood: [158, 1, .92], gold: [44, 1, 1], mat: 190, bg: [150, .45, .07], chips: ['#1f5a45', '#10291f', '#d8b255', '#274148'] },
    { id: 'harbor', name: 'Harbor', sub: 'Sea blue and bronze', wood: [212, 1, 1], gold: [36, .95, 1], mat: 260, bg: [215, .5, .07], chips: ['#22446b', '#12233a', '#d6a55c', '#3a3550'] },
    { id: 'ember', name: 'Ember', sub: 'Coal red and fire', wood: [6, 1.15, .86], gold: [28, 1.25, 1], mat: 20, bg: [8, .5, .06], chips: ['#5c211b', '#2a0f0c', '#f0953a', '#463a34'], need: ['wins', 10, 'Win 10 duels'] },
    { id: 'swamp', name: 'Moonlit swamp', sub: 'Violet dusk and pale gold', wood: [272, .9, .9], gold: [48, .7, 1.04], mat: 250, bg: [270, .4, .06], chips: ['#432f63', '#1e152e', '#d9c277', '#34324c'], need: ['bosses', 2, 'Beat 2 bosses'] },
    { id: 'frost', name: 'Frost', sub: 'Cold steel and silver', wood: [206, .42, 1.08], gold: [205, .5, 1.12], mat: 200, bg: [208, .3, .08], chips: ['#4a5a68', '#252e37', '#b9d3e4', '#34434d'], need: ['rank', 3, 'Reach rank 3'] },
    { id: 'rose', name: 'Rose court', sub: 'Wine red and rose gold', wood: [338, .85, .95], gold: [16, .85, 1.08], mat: 320, bg: [338, .45, .07], chips: ['#5e2740', '#2d131f', '#e6a98f', '#472f42'], need: ['relics', 30, 'Find 30 relics'] },
    { id: 'oil', name: 'Black oil', sub: 'Ink black and acid green', wood: [130, .28, .62], gold: [92, .95, 1], mat: 120, bg: [130, .25, .04], chips: ['#1e2620', '#0c100d', '#9ad24f', '#26302a'], need: ['champs', 1, 'Beat the Champion'] }
  ];
  let heroes = [], stats = () => ({});
  const artUrl = n => { const r = window.Cards && Cards.raw(n); return r && r.art || ''; };
  const heroBacks = () => heroes.map(h => ({ id: 'h-' + h.id, hero: h, name: h.name, get css() { return photo(`url("${artUrl(h.art)}")`, '#f0cd78'); }, need: ['hero:' + h.id, 1, `Beat the Champion with ${h.name}`] }));
  const allBacks = () => BACKS.concat(heroBacks()), all = () => allBacks().concat(THEMES.map(t => Object.assign(t, { theme: true })));
  const key = x => (x.theme ? 't:' : 'b:') + x.id;
  const have = (x, s) => s[x.need[0]] || 0;
  const open = (x, s = stats()) => !x.need || have(x, s) >= x.need[1];
  const saved = () => Object.assign({ back: 'leather', theme: 'workshop' }, store.get('rogue.look', {}));
  const back = () => { const b = allBacks().find(x => x.id === saved().back); return b && open(b) ? b : BACKS[0]; };
  const theme = () => { const t = THEMES.find(x => x.id === saved().theme); return t && open(t) ? t : THEMES[0]; };

  // ---------------- putting a theme on ----------------
  // A theme repaints the game's own style sheet: browns become the theme's wood, brass becomes its metal. Colours that mean
  // something (rarity, foils, coins, mana, life) are left alone.
  const KEEP = /\.rg-rar|\.q-|coin|fin-|\.fin\b|finbox|\.foil|rg-rank|\.pip|rg-owl|mcoach|rg-motes|rg-mote|\.fig\b|rg-pack|rg-flip|\.bk\b|rg-ts|rg-mi|rg-ml|rg-logo|fx-|\.bad|shadow\b|boss|champion|\.vial|\.life|rg-stat|\.btn\.red|\.btn\.blue|rg-lookcard|:root|rg-gems|%|\bfrom\b|\bto\b/;
  function hsl(r, g, b) { r /= 255; g /= 255; b /= 255; const a = Math.max(r, g, b), i = Math.min(r, g, b), l = (a + i) / 2, d = a - i; let h = 0, s = 0; if (d) { s = d / (1 - Math.abs(2 * l - 1)); h = a === r ? ((g - b) / d) % 6 : a === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; } return [h, s, l]; }
  function paint(r, g, b, t, mat) {
    let [h, s, l] = hsl(r, g, b);
    if (mat) { if (s < .02) return null; h = t.mat; s = Math.min(1, s * 1.5); }
    else if (h >= 10 && h <= 52 && s > .1) { const [H, S, L] = l < .46 && s < .62 ? t.wood : l < .84 ? t.gold : [t.gold[0], t.gold[1] * .6, 1]; h = H; s = Math.min(1, s * S); l = Math.min(.97, l * L); }
    else return null;
    return `${h.toFixed(0)} ${(s * 100).toFixed(1)}% ${(l * 100).toFixed(1)}%`;
  }
  function recolor(css, t) {
    return css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/([^{}]+)\{([^{}]*)\}/g, (m, sel, body) => {
      if (KEEP.test(sel)) return m;
      const mat = /\.mat\.me/.test(sel);
      return sel + '{' + body.split(/(url\((?:"[^"]*"|'[^']*'|[^)]*)\))/).map((p, i) => i % 2 ? p : p
        .replace(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi, (x, h) => { if (h.length === 3) h = h.replace(/./g, '$&$&'); const c = paint(parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4), 16), t, mat); return c ? `hsl(${c})` : x; })
        .replace(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)/g, (x, r, g, b, a) => { const c = paint(+r, +g, +b, t, mat); return c ? `hsl(${c} / ${a == null ? 1 : a})` : x; })
        .replace(/(--brass:\s*)\d+,\s*\d+,\s*\d+/, (x, a) => { const n = parseInt(t.chips[2].slice(1), 16); return `${a}${n >> 16}, ${n >> 8 & 255}, ${n & 255}`; })).join('') + '}';
    });
  }
  let source = null;
  async function sheet() { if (source == null) { const own = document.getElementById('rgcss'); source = own ? own.textContent : await fetch('css/rogue.css').then(r => r.ok ? r.text() : '').catch(() => ''); } return source; }
  async function apply() {
    const b = back(), t = theme(); $html.style.setProperty('--cardback', b.css); $html.dataset.look = t.id;
    let n = document.getElementById('rglook'); if (t.id === 'workshop') { if (n) n.remove(); return; }
    const css = recolor(await sheet(), t); if (theme() !== t) return;
    n = document.getElementById('rglook'); if (!n) { n = document.createElement('style'); n.id = 'rglook'; } const [h, s, l] = t.bg, c = a => `hsla(${h},${s * 100}%,${l * 100}%,${a})`;
    const grain = (css.match(/--tx-wood:[^;]*\.72'[^;]*;[^;]*;|--tx-wood:.*?"\);/) || [''])[0].replace(/values='0 0 0 0 \.05  0 0 0 0 \.02 /, "values='0 0 0 0 0  0 0 0 0 0 ").replace('2.1 0 0 0 -.72', '1.5 0 0 0 -.55');
    n.textContent = css + `\n:root { ${grain} }\nbody[data-screen="rogue"]:not([data-rg="title"]) { background: linear-gradient(180deg, ${c(.74)}, ${c(.92)}), var(--rg-${t.id === 'garden' ? 'garden' : 'workshop'}) center/cover no-repeat ${c(1)}; }\nbody:is([data-screen="rogue"], .rgduel) .topbar { background: linear-gradient(180deg, hsl(${h} ${s * 100}% 12%), hsl(${h} ${s * 100}% 8%)); }`;
    document.head.appendChild(n);
  }
  function choose(x) { const s = saved(); s[x.theme ? 'theme' : 'back'] = x.id; store.set('rogue.look', s); seen([key(x)]); return apply(); }
  // ---------------- unlocking ----------------
  // known: every look already announced. fresh: unlocked but not looked at yet.
  function check() {
    const s = stats(), had = store.get('rogue.looks', null), openNow = all().filter(x => x.need && open(x, s)).map(key);
    const st = had || { known: [], fresh: [] }, news = openNow.filter(k => !st.known.includes(k)); if (!news.length) { if (!had) store.set('rogue.looks', st); return []; }
    st.known = st.known.concat(news); st.fresh = st.fresh.concat(news); store.set('rogue.looks', st);
    return all().filter(x => news.includes(key(x)));
  }
  const fresh = () => store.get('rogue.looks', { fresh: [] }).fresh;
  function seen(keys) { const st = store.get('rogue.looks', null); if (st) { st.fresh = keys ? st.fresh.filter(k => !keys.includes(k)) : []; store.set('rogue.looks', st); } }
  window.RogueLook = { BACKS, THEMES, allBacks, all, key, open, have, back, theme, choose, apply, check, fresh, seen, get stats() { return stats(); }, init(h, f) { heroes = h; stats = f; apply(); } };
})();
