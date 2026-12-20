// Deck helpers: preset expansion, basic land filling, generated decks, saving/loading.
(function () {
  const BASIC = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' };
  const KEY = 'mtgda.decks';

  function pipCounts(names) {
    const c = { W: 0, U: 0, B: 0, R: 0, G: 0 };
    names.forEach(n => { const d = Cards.def(n); if (d && !d.isLand) for (const k in c) c[k] += (d.cost[k] || 0) + d.cost.hybrid.filter(h => h.includes(k)).length * 0.5; });
    return c;
  }
  function basicsFor(names, count, colorsHint) {
    const pc = pipCounts(names);
    let cols = Object.keys(pc).filter(k => pc[k] > 0);
    if (!cols.length && colorsHint) cols = colorsHint.split('');
    if (!cols.length) return Array(count).fill('Wastes');
    const total = cols.reduce((s, k) => s + pc[k], 0) || 1;
    const out = [];
    const alloc = cols.map(k => ({ k, n: Math.floor(count * (pc[k] || 1) / total), r: (count * (pc[k] || 1) / total) % 1 }));
    let used = alloc.reduce((s, a) => s + a.n, 0);
    alloc.sort((a, b) => b.r - a.r);
    for (let i = 0; used < count; i = (i + 1) % alloc.length) { alloc[i].n++; used++; }
    alloc.forEach(a => { for (let i = 0; i < a.n; i++) out.push(BASIC[a.k]); });
    return out;
  }
  function expand(list) { const out = []; list.forEach(([n, name]) => { for (let i = 0; i < n; i++) out.push(name); }); return out; }

  function fromPreset(id) {
    const p = PRESET_DECKS.find(d => d.id === id);
    if (!p) return null;
    let cards = expand(p.cards);
    if (p.format === 'standard' && !p.exact) { // 'exact' decks already list their basic lands
      const nb = expand(p.nonbasic || []);
      const basics = basicsFor(cards, (p.lands || 24) - nb.length, p.colors);
      cards = cards.concat(nb, basics);
    }
    return { id: 'preset:' + p.id, name: p.name, format: p.format, commander: p.commander || null, cards, preset: true, blurb: p.blurb, ygo: p.ygo, colors: p.colors, level: p.level, swaps: p.swaps || null, home: !!p.home };
  }

  // Official precon decks (window.PRECONS from MTGJSON, loaded with the card library)
  function fromPrecon(id) {
    const p = (window.PRECONS || []).find(x => x.id === id);
    if (!p) return null;
    return { id: 'precon:' + id, name: p.n, format: p.fmt, commander: p.cmd[0] || null, partner: p.cmd[1] || null, cards: expand(p.cards), preset: true, official: true,
      blurb: `${p.type} · ${p.set} · ${(p.date || '').slice(0, 4)}`, level: 'Official' };
  }
  function identity(deck) {
    const s = new Set();
    [deck.commander, deck.partner].filter(Boolean).forEach(n => { const d = Cards.def(n); if (d) d.identity.forEach(c => s.add(c)); });
    return ['W', 'U', 'B', 'R', 'G'].filter(c => s.has(c));
  }

  function poolNames() {
    return Object.keys(window.CARD_DB);
  }

  // Build a 100-card commander deck around any commander from the card pool.
  function generateCommander(cmdName, quality = 0.7) {
    const cmd = Cards.def(cmdName);
    const id = new Set(cmd.identity);
    const fits = n => { const d = Cards.def(n); return d && d.identity.every(c => id.has(c)) && n !== cmdName && !d.basic; };
    const all = poolNames().filter(fits);
    const lands = all.filter(n => Cards.def(n).isLand && Cards.def(n).landColors.length && (Cards.def(n).landColors.some(c => id.has(c)) || n === 'Command Tower'));
    const spells = all.filter(n => !Cards.def(n).isLand);
    const tribe = cmd.subtypes.find(s => ['Goblin', 'Angel', 'Dragon', 'Elf', 'Zombie', 'Vampire', 'Wizard', 'Merfolk'].includes(s));
    const score = n => {
      const d = Cards.def(n);
      let s = Cards.rate(n) * quality + Math.random() * (10 * (1 - quality));
      if (tribe && d.subtypes.includes(tribe)) s += 3;
      if (d.colors.length && d.colors.every(c => id.has(c)) && d.colors.length === id.size) s += 0.5;
      if (['Sol Ring', 'Arcane Signet', "Commander's Sphere", 'Mind Stone', 'Swiftfoot Boots', 'Lightning Greaves'].includes(n)) s += 6;
      if (d.support === 'partial') s -= 1.5;
      return s;
    };
    const picks = spells.sort((a, b) => score(b) - score(a)).slice(0, 62);
    const landPicks = ['Command Tower', ...lands.filter(n => n !== 'Command Tower').sort((a, b) => Cards.rate(b) - Cards.rate(a)).slice(0, 10)];
    const basics = basicsFor(picks.concat([cmdName]), 99 - picks.length - landPicks.length, cmd.identity.join(''));
    return { id: 'gen:' + cmdName, name: cmdName.split(',')[0] + ' — ' + (GENERATED_COMMANDERS.find(c => c.name === cmdName) || { theme: 'Generated' }).theme, format: 'commander', commander: cmdName, cards: picks.concat(landPicks, basics), generated: true };
  }

  // A random two-colour 60-card mix from the whole pool
  function randomMix(colors) {
    const cols = colors || ['W', 'U', 'B', 'R', 'G'].sort(() => Math.random() - 0.5).slice(0, 2);
    const set = new Set(cols);
    const ok = poolNames().filter(n => { const d = Cards.def(n); return d && !d.isLand && !d.legendary && d.identity.length && d.identity.every(c => set.has(c)) && d.support !== 'partial' && d.cmc <= 6; });
    const pick = ok.sort(() => Math.random() - 0.5).sort((a, b) => (Cards.rate(b) + Math.random() * 3) - (Cards.rate(a) + Math.random() * 3)).slice(0, 18);
    const cards = expand(pick.map(n => [2, n]));
    return { id: 'mix:' + cols.join(''), name: 'Chaos Mix (' + cols.join('') + ')', format: 'standard', cards: cards.concat(basicsFor(cards, 24, cols.join(''))), generated: true };
  }

  function loadSaved() { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } }
  function saveAll(list) { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { } }
  function save(deck) {
    const list = loadSaved();
    if (!deck.id || /^(preset|gen|mix|precon):/.test(deck.id)) deck.id = 'user:' + Date.now();
    deck.updated = Date.now();
    const i = list.findIndex(d => d.id === deck.id);
    const clean = { id: deck.id, name: deck.name, format: deck.format, commander: deck.commander || null, partner: deck.partner || null, cards: deck.cards.slice(), updated: deck.updated };
    if (i >= 0) list[i] = clean; else list.push(clean);
    saveAll(list);
    return clean;
  }
  function remove(id) { saveAll(loadSaved().filter(d => d.id !== id)); }
  function allDecks(format) {
    const presets = PRESET_DECKS.filter(p => !format || p.format === format).map(p => fromPreset(p.id));
    const saved = loadSaved().filter(d => !format || d.format === format);
    return { presets, saved };
  }
  function get(id) {
    if (!id) return null;
    if (id.startsWith('preset:')) return fromPreset(id.slice(7));
    if (id.startsWith('precon:')) return fromPrecon(id.slice(7));
    if (id.startsWith('gen:')) return generateCommander(id.slice(4));
    if (id.startsWith('mix:')) return randomMix(id.slice(4).split(''));
    return loadSaved().find(d => d.id === id) || null;
  }

  // Parse a pasted decklist ("1 Sol Ring", "4x Lightning Bolt", "Commander: X")
  function parseList(text) {
    const out = []; const cmds = []; let section = '';
    text.split(/\r?\n/).forEach(line => {
      line = line.trim();
      if (!line) return;
      if (/^(commander|sideboard|deck|mainboard|creatures?|lands?|instants?|sorcer(y|ies)|artifacts?|enchantments?|planeswalkers?)\b:?\s*(\(\d+\))?$/i.test(line)) { section = line.toLowerCase(); return; }
      let m = line.match(/^commander:\s*(.+)$/i);
      if (m) { cmds.push(m[1].trim()); return; }
      m = line.match(/^(\d+)\s*x?\s+(.+?)(\s+\([A-Z0-9]+\).*)?(\s+\*CMDR\*)?$/i);
      let qty = 1, name = line;
      if (m) { qty = +m[1]; name = m[2]; if (m[4]) { cmds.push(name.replace(/\s+\([A-Z0-9]+\).*$/, '').trim()); return; } }
      name = name.replace(/\s+\([A-Z0-9]+\)\s*\d*\w*$/, '').replace(/\s*\*.*\*$/, '').trim();
      if (section.startsWith('commander')) { cmds.push(name); return; }
      if (section.startsWith('sideboard')) return;
      out.push([qty, name]);
    });
    return { cards: out, commander: cmds[0] || null, partner: cmds[1] || null };
  }

  // ---------- deck styles + random real opponents ----------
  const STYLES = {
    aggro: { name: 'Aggro', icon: '🔥', desc: 'plays lots of cheap creatures that attack early. Block well, trade early, and don’t fall too low on life.' },
    tokens: { name: 'Tokens / Go-wide', icon: '🐜', desc: 'floods the board with small creatures and pumps them all. Sweepers and good blockers are your friends.' },
    control: { name: 'Control', icon: '🛡', desc: 'relies on counterspells, removal and card draw, and wins late. Pressure them early and bait answers with lesser threats.' },
    spells: { name: 'Spellslinger', icon: '⚡', desc: 'casts lots of instants and sorceries. Watch their open mana and expect tricks at instant speed.' },
    graveyard: { name: 'Graveyard', icon: '⚰', desc: 'fills its graveyard and brings creatures back. Removing the same threat twice is normal: exile is best.' },
    ramp: { name: 'Ramp / Big threats', icon: '🦖', desc: 'makes extra mana early, then drops huge creatures. Attack before the giants arrive and save removal for them.' },
    voltron: { name: 'Equipment & Auras', icon: '⚔', desc: 'builds one creature into a giant with gear. Removal on the carrier (in response to equipping) is a big swing.' },
    midrange: { name: 'Midrange', icon: '⚖', desc: 'plays solid creatures backed by some removal. Win by making better trades and card-for-card value.' }
  };
  const styleCache = new Map();
  function deckStyle(deck) {
    const key = deck.id || null;
    if (key && styleCache.has(key)) return styleCache.get(key);
    const cnt = {}; let n = 0, cre = 0, cheap = 0, spells = 0, cmc = 0, full = 0, missing = 0;
    for (const name of deck.cards) {
      const d = Cards.def(name); if (!d) { missing++; continue; }
      if (d.isLand) continue;
      n++; cmc += d.cmc || 0; if (d.support === 'full') full++;
      if (d.isCreature) { cre++; if ((d.cmc || 0) <= 2) cheap++; }
      if (!d.isPermanent) spells++;
      Cards.roles(d).forEach(r => cnt[r] = (cnt[r] || 0) + 1);
    }
    n = Math.max(1, n);
    const c = k => (cnt[k] || 0) / n, avg = cmc / n;
    const score = {
      aggro: (cre / n >= .5 && avg <= 3 ? 1.2 : 0) + cheap / n * 4 - avg * .3,
      tokens: c('tokens') * 7 + c('pump') * 2,
      control: (c('counter') * 7 + (c('removal') + c('sweeper')) * 2 + c('draw') * 2) * (cre / n < .35 ? 1.4 : .8),
      spells: spells / n * 3.2 - .4,
      graveyard: (c('recursion') + c('self-mill')) * 6,
      ramp: c('ramp') * 4 + (avg >= 3.6 ? 1 : 0) + c('threat') * 1.5,
      voltron: c('equipment') * 6,
      midrange: 1.35
    };
    const style = Object.entries(score).sort((a, b) => b[1] - a[1])[0][0];
    const r = Object.assign({ style, coverage: full / n, missing, size: deck.cards.length + (deck.commander ? 1 : 0) + (deck.partner ? 1 : 0) }, STYLES[style]);
    if (key) styleCache.set(key, r);
    return r;
  }
  // A real, playable opponent: picks a style first (so every style comes up), then an official precon of that style,
  // avoiding the decks and styles you faced most recently. Needs the card library (UI.ensureLibrary).
  const oppPool = {};
  function opponentPool(format) {
    if (oppPool[format]) return oppPool[format];
    const want = format === 'commander' ? [99, 100] : [60, 61];
    const rated = (window.PRECONS || []).filter(p => p.fmt === format).map(p => fromPrecon(p.id))
      .filter(d => d && (format !== 'commander' || d.commander)).map(d => ({ d, s: deckStyle(d) }))
      .filter(x => !x.s.missing && x.s.size >= want[0] && x.s.size <= want[1]);
    // keep the decks the rules engine understands best (top ~60%)
    const cov = rated.map(x => x.s.coverage).sort((a, b) => a - b), cut = cov[Math.floor(cov.length * .4)] || 0;
    return (oppPool[format] = rated.filter(x => x.s.coverage >= cut));
  }
  function randomOpponent(format, avoid = []) {
    const pool = opponentPool(format).filter(x => !avoid.includes(x.d.id) && !avoid.includes(x.d.commander));
    if (!pool.length) return null;
    let recent = []; try { recent = JSON.parse(localStorage.getItem('mtgacad.recentOpp') || '[]'); } catch (e) { }
    const styles = [...new Set(pool.map(x => x.s.style))];
    const fresh = styles.filter(s => !recent.slice(-3).some(r => r.style === s));
    const from = fresh.length ? fresh : styles;
    const style = from[Math.floor(Math.random() * from.length)];
    let cands = pool.filter(x => x.s.style === style && !recent.some(r => r.id === x.d.id));
    if (!cands.length) cands = pool.filter(x => x.s.style === style);
    const pick = cands[Math.floor(Math.random() * cands.length)];
    recent.push({ id: pick.d.id, style }); try { localStorage.setItem('mtgacad.recentOpp', JSON.stringify(recent.slice(-12))); } catch (e) { }
    return Object.assign({}, pick.d, { styleInfo: pick.s });
  }

  window.Decks = { deckStyle, randomOpponent, opponentPool, STYLES, fromPrecon, identity, fromPreset, generateCommander, randomMix, loadSaved, save, remove, allDecks, get, parseList, basicsFor, expand, BASIC };
})();
