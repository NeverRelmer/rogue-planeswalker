// Card definitions: turns Scryfall oracle text into game abilities the engine can run.
// Cards whose text can't be fully understood still play (as their body + keywords)
// and are flagged as "partially simulated" so you always know.
(function () {
  const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, x: 'X' };
  const num = s => { if (s == null) return 1; s = String(s).toLowerCase().trim(); if (NUM[s] != null) return NUM[s]; const n = parseInt(s, 10); return isNaN(n) ? 1 : n; };
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const KW = ['flying', 'reach', 'trample', 'deathtouch', 'lifelink', 'first strike', 'double strike', 'vigilance', 'haste', 'menace', 'defender', 'hexproof', 'indestructible', 'flash', 'prowess', 'shroud', 'ward', 'fear', 'intimidate', 'unblockable', 'melee', 'battle cry', 'exalted', 'shadow', 'horsemanship', 'improvise', 'convoke', 'delve', 'cascade', 'infect', 'wither'];
  const KW_RE = new RegExp('^(' + KW.join('|') + '|islandwalk|mountainwalk|forestwalk|swampwalk|plainswalk|protection from .+|persist|undying|unleash|devoid|partner|affinity for artifacts|ward \\{\\d\\}|ward—.*|equip \\{\\d+\\}|enchant creature)$');
  const COLORS = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };

  const userCache = (() => { try { return JSON.parse(localStorage.getItem('mtgda.cardcache') || '{}'); } catch (e) { return {}; } })();

  // Full card library (window.LIBRARY_RAW, loaded on demand): compact rows turned into card records when needed.
  let LIB = null, LIBL = null; const libCache = {};
  function libIndex() {
    if (LIB || !window.LIBRARY_RAW) return LIB;
    LIB = new Map(); LIBL = new Map();
    window.LIBRARY_RAW.forEach((r, i) => { LIB.set(r[0], i); LIBL.set(r[0].toLowerCase(), i); });
    return LIB;
  }
  function fromLib(i) {
    if (libCache[i]) return libCache[i];
    const r = window.LIBRARY_RAW[i]; const id = r[13]; const web = id && !window.ARTIFACT_MODE;
    const o = {
      n: r[0], mc: r[1], cmc: r[2], t: r[3], o: r[4], p: r[5], tg: r[6], l: r[7], c: r[8] ? r[8].split('') : [], ci: r[9] ? r[9].split('') : [], k: r[10] ? r[10].split('|') : [],
      edh: r[11] || null, r: r[14], lib: true,
      leg: { standard: r[12] & 1 ? 'legal' : r[12] & 8 ? 'banned' : 'not_legal', commander: r[12] & 2 ? 'legal' : r[12] & 4 ? 'banned' : 'not_legal' },
      img: web ? 'https://cards.scryfall.io/normal/front/' + id + '.jpg' : '', art: web ? 'https://cards.scryfall.io/art_crop/front/' + id + '.jpg' : ''
    };
    const own = window.BUNDLED_ART && window.BUNDLED_ART[r[0]]; // online copy: pictures shipped with the page
    if (own) o.img = o.art = own;
    if (window.BUNDLED_CROP && window.BUNDLED_CROP[r[0]]) o.art = window.BUNDLED_CROP[r[0]]; // only the painting
    libCache[i] = o; return o;
  }
  function libLookup(name) {
    const idx = libIndex(); if (!idx) return null;
    let i = idx.get(name);
    if (i == null && window.LIBRARY_ALIAS && window.LIBRARY_ALIAS[name]) i = idx.get(window.LIBRARY_ALIAS[name]);
    if (i == null) i = LIBL.get(name.toLowerCase());
    if (i == null && name.includes(' // ')) i = idx.get(name.split(' // ')[0]);
    return i == null ? null : fromLib(i);
  }

  function raw(name) {
    if (!name) return null;
    const db = window.CARD_DB;
    if (db[name]) return db[name];
    if (window.CARD_ALIAS && window.CARD_ALIAS[name]) return db[window.CARD_ALIAS[name]];
    if (userCache[name]) return userCache[name];
    const lr = libLookup(name); if (lr) return lr;
    const low = name.toLowerCase();
    for (const k in db) if (k.toLowerCase() === low) return db[k];
    for (const k in userCache) if (k.toLowerCase() === low) return userCache[k];
    return null;
  }

  function addToCache(r) {
    if (!r || !r.n) return;
    if (window.CARD_DB[r.n]) return;
    userCache[r.n] = r;
    try { localStorage.setItem('mtgda.cardcache', JSON.stringify(userCache)); } catch (e) { }
  }

  function parseCost(mc) {
    const c = { generic: 0, W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, x: 0, hybrid: [] };
    (mc || '').replace(/\{([^}]+)\}/g, (m, s) => {
      if (/^\d+$/.test(s)) c.generic += +s;
      else if (s === 'X') c.x++;
      else if (/^[WUBRGC]$/.test(s)) c[s]++;
      else if (s.includes('/')) {
        const parts = s.split('/').filter(p => p !== 'P');
        if (parts.length === 1) c[parts[0]]++; // phyrexian -> treat as colored
        else if (/^\d$/.test(parts[0])) c[parts[1]]++; // {2/W} -> colored
        else c.hybrid.push(parts);
      }
      return '';
    });
    return c;
  }

  // ---------- target parsing ----------
  const CARD_TYPES = ['creature', 'artifact', 'enchantment', 'land', 'planeswalker', 'permanent', 'battle', 'instant', 'sorcery'];
  // words in a target description the engine can't check are remembered, so the card is labelled honestly
  function parseTarget(t) {
    t = t.trim().replace(/^up to one /, '');
    const { spec, left } = parseTarget0(t.replace(/attacking or blocking /, '')); if (/attacking or blocking /.test(t)) { spec.combat = true; spec.raw = t; }
    if (left) spec.unread = left;
    return spec;
  }
  function parseTarget0(t) {
    const spec = parseTargetCore(t), k = spec.kind; let left = '';
    if (k === 'spell') {
      const at = t.match(/ that targets (you or a creature you control|you or a permanent you control|you or (?:a|another) [a-z ]+? you control|a creature you control|a permanent you control|you)\b/);
      if (at) spec.atYours = { you: /^you/.test(at[1]), creature: /creature/.test(at[1]) };
      const rest = t.replace(at ? at[0] : /$^/, '').replace(/ unless its controller pays .*$/, '').replace(/ with mana value \d+( or (?:less|greater))?/, '').replace(/^target [a-z, ]*?spell/, '').replace(/ or [a-z ]*ability$/, '').trim();
      if (rest) left = rest;
      if (/ability/.test(t)) left = left || 'abilities';
    } else if (k === 'permanent') {
      left = t.replace(/^(?:an)?other /, '').replace(/^target /, '')
        .replace(/ (?:with|without) (?:flying|defender|reach|trample|deathtouch|lifelink|first strike|vigilance|haste|menace|hexproof|indestructible|fear|shadow)\b/, '')
        .replace(/ (?:with|and) (?:power|toughness|mana value) (?:\d+|x)(?: or (?:less|greater))?/g, '')
        .replace(/ (?:you control|an opponent controls|you don't control|your opponents control)\b/, '').replace(/ that was dealt damage this turn/, '')
        .replace(/ until ~ leaves the battlefield/, '').trim();
      left = (left.match(/ (with|without|that|whose|blocking|blocked|attacking you|other than|if|unless|named|and|of|the|card|in|from|for|equal|until|among|but|this|its|when|before|at|onto|you|an)\b.*$/) || [''])[0].trim();
      if (spec.odd && !left) left = spec.odd;
    } else if (k === 'gycard') {
      const m = t.match(/ card(s?)\b(.*)$/), r = (m ? m[2] : '').replace(/ (?:with|and) (?:power|mana value) \d+ or less/g, '').replace(/ from (?:a|your|an opponent's|target player's|target opponent's|that player's) graveyard/, '').trim();
      left = r;
    }
    delete spec.odd;
    return { spec, left };
  }
  function parseTargetCore(t) {
    const spec = { raw: t };
    if (/^any target/.test(t)) { spec.kind = 'any'; return spec; }
    if (/^target spell(?! with mana value)/.test(t)) { spec.kind = 'spell'; return spec; }
    if (/^target creature spell/.test(t)) { spec.kind = 'spell'; spec.types = ['creature']; return spec; }
    if (/^target noncreature spell/.test(t)) { spec.kind = 'spell'; spec.nonTypes = ['creature']; return spec; }
    if (/^target (instant or sorcery|instant|sorcery) spell/.test(t)) { spec.kind = 'spell'; spec.types = ['instant', 'sorcery']; return spec; }
    { // "target artifact or creature spell", "target spell with mana value 4 or greater", "target white or black spell"
      const ms = t.match(/^target ([a-z ]+?) spell\b(?! or )/) || t.match(/^target (spell) with mana value/);
      const words = ms && ms[1] !== 'spell' ? ms[1].split(/ or /) : [];
      const CT = ['artifact', 'creature', 'enchantment', 'planeswalker', 'instant', 'sorcery'];
      if (ms && words.every(x => CT.includes(x) || COLORS[x])) {
        spec.kind = 'spell';
        const ty = words.filter(x => CT.includes(x)), co = words.filter(x => COLORS[x]).map(x => COLORS[x]);
        if (ty.length) spec.types = ty; if (co.length) spec.colors = co;
        const mv = t.match(/mana value (\d+)( or greater| or less)?/);
        if (mv) { if (mv[2] !== ' or less') spec.mvMin = +mv[1]; if (mv[2] !== ' or greater') spec.mvMax = +mv[1]; }
        return spec;
      }
    }
    if (/^target (opponent|player) or planeswalker/.test(t)) { spec.kind = 'player'; spec.opp = /opponent/.test(t); spec.orPW = true; return spec; }
    if (/^target opponent/.test(t)) { spec.kind = 'player'; spec.opp = true; return spec; }
    if (/^target player/.test(t)) { spec.kind = 'player'; return spec; }
    if (/card/.test(t) && /graveyard/.test(t)) {
      spec.kind = 'gycard';
      spec.anyGY = /from a graveyard/.test(t);
      const m = t.match(/target ([a-z ,-]+?) card/);
      if (m) {
        const ty = m[1].replace(/,/g, '').split(/ or | /).filter(x => x && x !== 'or').filter(x => { if (x === 'nonland' || !/^non/.test(x)) return true; (spec.nonTypes = spec.nonTypes || []).push(x.replace(/^non-?/, '')); return false; });
        spec.types = ty.filter(x => ['creature', 'artifact', 'enchantment', 'instant', 'sorcery', 'land', 'planeswalker', 'permanent', 'nonland'].includes(x));
        if (spec.types.includes('permanent')) { spec.permanent = true; spec.types = spec.types.filter(x => x !== 'permanent'); }
        if (spec.types.includes('nonland')) { spec.nonland = true; spec.types = spec.types.filter(x => x !== 'nonland'); }
        if (ty.includes('legendary')) spec.legendary = true;
        if (ty.includes('historic')) spec.historic = true;
        const subs = ty.filter(x => !['creature', 'artifact', 'enchantment', 'instant', 'sorcery', 'land', 'planeswalker', 'permanent', 'nonland', 'legendary', 'historic', 'another', 'other', 'a', 'an', 'basic', 'noncreature', 'nonartifact'].includes(x));
        if (subs.length) spec.subtypes = subs.map(x => x.charAt(0).toUpperCase() + x.slice(1));
      }
      let mm;
      if ((mm = t.match(/mana value (\d+) or less/))) spec.mvMax = +mm[1];
      if ((mm = t.match(/power (\d+) or less/))) spec.powerMax = +mm[1];
      return spec;
    }
    spec.kind = 'permanent';
    const m = t.match(/^target ((?:non-?[a-z]+ )*)([a-z ,]+?)(?: you control| an opponent controls| you don't control| your opponents control| with(?:out)? .+| until .+| that .+| blocking .+| attacking .+|$)/);
    let types = [];
    if (m) {
      (m[1] || '').trim().split(' ').filter(Boolean).forEach(nt => {
        const w = nt.replace(/^non-?/, '');
        if (COLORS[w]) spec.nonColor = COLORS[w];
        else if (w === 'token') spec.nonToken = true;
        else if (w === 'basic') spec.nonBasic = true;
        else (spec.nonTypes = spec.nonTypes || []).push(w);
      });
      types = m[2].replace(/,/g, ' ').split(/\s+or\s+|\s+/).filter(x => x && x !== 'or' && x !== 'and');
    }
    if (/attacking or blocking/.test(t)) spec.combat = true;
    else if (types.includes('attacking')) spec.attacking = true;
    else if (types.includes('blocking')) spec.blocking = true;
    if (types.includes('tapped')) spec.tapped = true;
    if (types.includes('untapped')) spec.untapped = true;
    if (m) { // adjectives: "target red or green creature", "target artifact creature", "target legendary creature", "target goblin creature"
      const MOD = ['attacking', 'blocking', 'tapped', 'untapped', 'other', 'another'];
      const segs = m[2].replace(/^attacking or blocking /, '').split(/,? or |, (?:or )?/).map(x => x.split(/\s+/).filter(w => w && !MOD.includes(w) && w !== 'and')).filter(x => x.length);
      const last = segs[segs.length - 1] || [];
      const colorSegs = segs.slice(0, -1).every(x => x.length === 1 && COLORS[x[0]]);
      if (last.length > 1 && colorSegs && (segs.length === 1 || COLORS[last[0]])) {
        const cols = segs.slice(0, -1).map(x => COLORS[x[0]]), need = [];
        last.slice(0, -1).forEach(w => { if (COLORS[w]) cols.push(COLORS[w]); else if (w === 'legendary') spec.legendary = true; else if (w === 'basic') spec.basicOnly = true; else if (/^(historic|snow|enchanted|equipped|modified|suspected|face-down|multicolored|monocolored|colorless|commander)$/.test(w)) spec.odd = w; else if (/^(?:defending|player|to|attached|activated|all|you|a|an|aura|auras|of|ability|from|its|the|if|by|controlled|different|card|source|put|on|controller|your|equal|mana)$/.test(w)) spec.odd = w; else if (/^non-?[a-z]/.test(w) && COLORS[w.replace(/^non-?/, '')]) spec.nonColor = COLORS[w.replace(/^non-?/, '')]; else if (/^non-?[a-z]/.test(w)) (spec.nonTypes = spec.nonTypes || []).push(w.replace(/^non-?/, '')); else need.push(w); });
        if (cols.length) spec.colors = cols; if (need.length) spec.allTypes = need;
        types = [last[last.length - 1]];
        if (types[0] === 'token') { spec.token = true; types = []; }
      } else {
        types = segs.flatMap(x => { if (x.length === 1) return x; if (x.length === 2 && x[0] === 'nonland') return ['nonland']; spec.odd = x.join(' '); return [x[x.length - 1]]; });
        if (types.length > 1 && / with |without /.test(t) && !spec.odd && types.includes('creature') && types[types.length - 1] !== 'creature') spec.odd = 'which part the condition describes';
      }
      if (types.some(x => COLORS[x])) spec.odd = 'colors';
    } else spec.odd = t;
    types = types.filter(x => !['attacking', 'blocking', 'tapped', 'untapped', 'other'].includes(x));
    spec.types = types.filter(x => x !== 'permanent');
    if (/^(?:an)?other target|target (?:an)?other /.test(t)) spec.other = true;
    if (/without flying/.test(t)) spec.noFlying = true;
    { const mk = t.match(/ with (defender|reach|trample|deathtouch|lifelink|first strike|vigilance|haste|menace|hexproof|indestructible|fear|shadow)\b/); if (mk) spec.kwNeed = mk[1]; }
    { const mq = t.match(/toughness (\d+) or (less|greater)/); if (mq) spec[mq[2] === 'less' ? 'toughMax' : 'toughMin'] = +mq[1]; }
    { const mq = t.match(/mana value (\d+|x)( or greater| or less)?/); if (mq) { if (mq[1] === 'x') spec.mvX = mq[2] === ' or less' ? 'max' : mq[2] ? null : 'eq'; else { if (mq[2] !== ' or less') spec.mvMin = +mq[1]; if (!mq[2]) spec.mvMax = +mq[1]; } if (mq[1] === 'x' && !spec.mvX) spec.odd = 'mana value X or greater'; } }
    if (/ you control/.test(t)) spec.you = true;
    if (/ an opponent controls| you don't control| your opponents control/.test(t)) spec.opp = true;
    if (/with flying/.test(t)) spec.flying = true;
    if (/dealt damage this turn/.test(t)) spec.damaged = true;
    let mm;
    if ((mm = t.match(/with power (\d+) or greater/))) spec.powerMin = +mm[1];
    if ((mm = t.match(/with power (\d+) or less/))) spec.powerMax = +mm[1];
    if ((mm = t.match(/mana value (\d+) or less/))) spec.mvMax = +mm[1];
    return spec;
  }

  const TGT_PHRASE = '(any target|target [^.]+?)';

  // ---------- effect clause parsing ----------
  const PLURAL = w => w.replace(/\bcreatures\b/g, 'creature').replace(/\bartifacts\b/g, 'artifact').replace(/\benchantments\b/g, 'enchantment').replace(/\blands\b/g, 'land').replace(/\bpermanents\b/g, 'permanent').replace(/\bplaneswalkers\b/g, 'planeswalker').replace(/\bcards\b/g, 'card').replace(/\bspells\b/g, 'spell').replace(/\bplayers\b/g, 'player').replace(/\bopponents\b(?! control)/g, 'opponent').replace(/\btokens\b/g, 'token');
  function parseClause(s) {
    let m;
    if (/^the ring tempts you$/.test(s)) return { ok: true, effects: [{ e: 'ringTempts' }] };
    if (/^recruit$/.test(s)) return { ok: true, effects: [{ e: 'recruit' }] };
    if ((m = s.match(/^empower jace (\w+)$/))) return { ok: true, effects: [{ e: 'empowerJace', n: num(m[1]) }] };
    if (/^(?:~|it) becomes prepared$/.test(s)) return { ok: true, effects: [{ e: 'prepare' }] };
    if (/^transform ~$/.test(s)) return { ok: true, effects: [{ e: 'transformSelf' }] };
    if (/^exile this saga, then return it to the battlefield transformed under your control$/.test(s)) return { ok: true, effects: [{ e: 'sagaFlip' }] };
    if (/^(?:then )?(?:it|~) explores$/.test(s)) return { ok: true, effects: [{ e: 'explore' }] };
    if (/^(?:then )?(?:it|~) connives$/.test(s)) return { ok: true, effects: [{ e: 'connive' }] };
    if ((m = s.match(/^bolster (\w+)$/))) return { ok: true, effects: [{ e: 'bolster', n: num(m[1]) }] };
    if ((m = s.match(/^adapt (\w+)$/))) return { ok: true, effects: [{ e: 'adapt', n: num(m[1]) }] };
    if ((m = s.match(/^amass ([a-z]+) (\w+)$/))) return { ok: true, effects: [{ e: 'amass', n: num(m[2]), sub: cap(m[1].replace(/s$/, '')) }] };
    if (/^~ can't be blocked this turn$/.test(s)) return { ok: true, effects: [{ e: 'pump', p: 0, t: 0, kw: ['unblockable'], tgt: 'self' }] };
    if (/^return (?:it|~) to its owner's hand$/.test(s)) return { ok: true, effects: [{ e: 'selfToHand' }] };
    if ((m = s.match(/^target creature an opponent controls gets ([+-]\d+)\/([+-]\d+) until end of turn$/))) return { ok: true, effects: [{ e: 'pump', p: +m[1], t: +m[2], kw: [], tgt: 'T' }], target: parseTarget('target creature an opponent controls') };
    // "... divided as you choose among one, two, or three targets"
    if ((m = s.match(/^(?:then )?(?:it|~) deals (\w+) damage divided (as you choose|evenly, rounded down,) among (?:up to )?(one or two|one, two, or three|any number of|two|three|four|five) (target[^.]*?)(?: and you gain (\w+) life)?\.?$/))) {
      const what = m[4] === 'targets' ? 'any target' : PLURAL(m[4]);
      const target = Object.assign(parseTarget(what), { count: /^any/.test(m[3]) ? 99 : /three/.test(m[3]) ? 3 : /two/.test(m[3]) ? 2 : num(m[3]) });
      return { ok: true, effects: [Object.assign({ e: 'damageSplit', n: num(m[1]), tgt: 'T' }, /^evenly/.test(m[2]) ? { even: true } : {})].concat(m[5] ? [{ e: 'gain', n: num(m[5]) }] : []), target };
    }
    // "up to two target creatures", "two target creatures", "any number of target ..."
    if ((m = s.match(/\b(up to )?(two|three|four|five|any number of) (other )?target ([^.]*)/)) && !/divided|untap (?:up to )?two target lands/.test(s)) {
      const before = s.slice(0, m.index), rest = PLURAL(m[4]).replace(/ from a single graveyard/, ' from a graveyard').replace(/\b(?:each of them|them)\b/g, 'it').replace(/ each (get|gain)\b/g, (x, v) => ' ' + v + 's').replace(/^((?:(?!until).)*?) (get|gain) /, '$1 $2s ').replace(/ and (gain) /, ' and $1s ').replace(/\b(?:those|that) creature\b/g, 'it').replace(/their owners' hands?/g, "its owner's hand").replace(/those card\b/g, 'it').replace(/under their owners?' control/g, "under its owner's control");
      const r = parseClause(before + 'target ' + rest);
      if (!r.ok || !r.target || !r.effects.some(e => e.tgt === 'T')) return { ok: false };
      if (r.target.kind === 'player' && r.effects.some(e => !['damage', 'lose', 'gain', 'draw', 'mill', 'discard'].includes(e.e))) return { ok: false };
      if (r.effects.some(e => e.who === 'T' || ['stpGain', 'pathLand', 'tgtControllerLose', 'tgtControllerToken', 'bite', 'fight', 'chooseDiscard', 'threaten'].includes(e.e))) return { ok: false };
      r.effects = r.effects.map(e => e.tgt === 'T' ? Object.assign({}, e, { tgt: 'ALL' }) : e);
      r.target = Object.assign({}, r.target, { count: /^any/.test(m[2]) ? 99 : num(m[2]) }, m[1] || /^any/.test(m[2]) ? {} : { exact: true }, m[3] ? { other: true } : {}, /single graveyard/.test(m[4]) ? { sameOwner: true } : {});
      return r;
    }
    // "another target creature"
    if (/\b(?:another|other) target /.test(s)) { const r = parseClause(s.replace(/\b(?:another|other) target /, 'target ')); if (r.ok && r.target) r.target = Object.assign({}, r.target, { other: true }); return r; }
    // exile, then return it
    if ((m = s.match(/^(?:you may )?exile (target [^.]+?), then return (?:it|that card|those cards) to the battlefield( tapped)? under (your|its owner's|their owners?'s?) control$/))) return { ok: true, effects: [{ e: 'flicker', tgt: 'T', yours: m[3] === 'your', tapped: !!m[2] }], target: parseTarget(m[1]) };
    s = s.trim().replace(/^then /, '').replace(/^you may /, '').replace(/\.$/, '').trim();
    s = s.replace(/^it deals /, '~ deals ').replace(/up to one target/g, 'target').replace(/ and\/or /g, ' or ')
      .replace(/target (artifact|enchantment|creature)s or (artifact|enchantment|creature)s/, 'target $1 or $2')
      .replace(/divided as you choose among (?:one|two|one or two|one, two, or three|any number of) targets/, 'to any target');
    if (!s) return { ok: true, effects: [] };
    const E = (e, target) => ({ ok: true, effects: [e], target });
    // ---- general clauses (modal spells and many others) ----
    const NX = w => w === 'x' ? 'X' : num(w);
    const CAP = w => w[0].toUpperCase() + w.slice(1);
    const PT = t => { const sp = parseTarget(t); return sp && sp.kind === 'permanent' && (sp.types || []).every(x => CARD_TYPES.includes(x)) ? sp : null; };
    if ((m = s.match(/^(target [a-z0-9 ,'-]+?) can't be blocked this turn$/)) && PT(m[1])) return E({ e: 'pump', p: 0, t: 0, kw: ['unblockable'], tgt: 'T' }, parseTarget(m[1]));
    if ((m = s.match(/^(target [a-z0-9 ,'-]+?) gets ([+-]\d+)\/([+-]\d+) until end of turn and can't be blocked this turn$/)) && PT(m[1])) return E({ e: 'pump', p: +m[2], t: +m[3], kw: ['unblockable'], tgt: 'T' }, parseTarget(m[1]));
    if ((m = s.match(/^target player creates (a|one|two|three|four) (tapped )?(.+ tokens?)$/))) { const r = parseClause('create ' + m[1] + ' ' + (m[2] || '') + m[3]); if (r && r.ok && r.effects.length === 1 && ['token', 'treasure'].includes(r.effects[0].e)) { r.effects[0].who = 'T'; r.target = { kind: 'player' }; return r; } }
    if ((m = s.match(/^attacking creatures get \+(\d+)\/\+(\d+) until end of turn$/))) return E({ e: 'teamPump', p: +m[1], t: +m[2], kw: [], attackingOnly: true });
    if ((m = s.match(/^(destroy|exile) all (non-)?([a-z]+) creatures$/)) && !/^(other|attacking|blocking|tapped|untapped)$/.test(m[3])) return E({ e: 'wrath', kind: m[1], what: 'creatures', sub: CAP(m[3]), notSub: !!m[2] });
    if ((m = s.match(/^(destroy|exile) (?:each|all) creatures? with power (\d+) or (less|greater)$/))) return E({ e: 'wrath', kind: m[1], what: 'creatures', pow: +m[2], powDir: m[3] });
    if ((m = s.match(/^return all (creature tokens|nontoken creatures|creatures|nonland permanents|other creatures) to their owners' hands$/))) return E({ e: 'massBounce', what: m[1] });
    if ((m = s.match(/^creatures target player controls (?:get ([+-]\d+)\/([+-]\d+)(?: and gain ([a-z ,]+?))?|gain ([a-z ,]+?)) until end of turn$/))) return E({ e: 'massPump', p: m[1] ? +m[1] : 0, t: m[2] ? +m[2] : 0, kw: (m[3] || m[4] || '').split(/, | and /).filter(Boolean), f: { ctl: 'T' } }, { kind: 'player' });
    if (/^creatures target player controls attack this turn if able$/.test(s)) return E({ e: 'massPump', p: 0, t: 0, kw: ['mustattack'], f: { ctl: 'T' } }, { kind: 'player', opp: true });
    if (/^untap all lands you control$/.test(s)) return E({ e: 'untapLands', n: 99 });
    if ((m = s.match(/^(?:you may )?play up to (one|two|three) additional lands? this turn$/))) return E({ e: 'extraLandTurn', n: num(m[1]) });
    if ((m = s.match(/^double (target [^.]+?)'s power and toughness until end of turn$/))) return E({ e: 'doublePT', tgt: 'T' }, parseTarget(m[1]));
    if ((m = s.match(/^~ deals damage equal to the greatest power among creatures you control to (any target|target [^.]+?)$/))) return E({ e: 'damage', n: 'MAXPOWER', tgt: 'T' }, m[1] === 'any target' ? { kind: 'any' } : parseTarget(m[1]));
    if (/^draw cards equal to the greatest power among creatures you control$/.test(s)) return E({ e: 'draw', n: 'MAXPOWER', who: 'you' });
    if ((m = s.match(/^regenerate (target [a-z ]+?)$/)) && PT(m[1])) return E({ e: 'regen', tgt: 'T' }, parseTarget(m[1]));
    if ((m = s.match(/^(target player|each player) creates (a|one|two|three) treasure tokens?$/))) return E({ e: 'treasure', n: num(m[2]), who: m[1] === 'target player' ? 'T' : 'each' }, m[1] === 'target player' ? { kind: 'player' } : undefined);
    if ((m = s.match(/^create a token that's a copy of (target [^,.]+?)$/)) && parseTarget(m[1])) return E({ e: 'copyToken', tgt: 'T' }, parseTarget(m[1]));
    if ((m = s.match(/^(?:then )?you may put a land card from your hand onto the battlefield( tapped)?$/))) return E({ e: 'herbieLand', untapped: !m[1] });
    if ((m = s.match(/^creatures with power (\d+) or less can't block this turn$/))) return E({ e: 'massPump', p: 0, t: 0, kw: ['cantblock'], f: { ctl: 'any', maxPow: +m[1] } });
    if (/^creatures (?:you control )?can't be blocked this turn$/.test(s)) return E({ e: 'massPump', p: 0, t: 0, kw: ['unblockable'], f: { ctl: /you control/.test(s) ? 'you' : 'any' } });
    if ((m = s.match(/^(target opponent|each opponent) exiles (a|one|two|three) cards? from their hand$/))) return E({ e: 'handExile', n: num(m[2]), who: m[1] === 'target opponent' ? 'T' : 'eachOpp' }, m[1] === 'target opponent' ? { kind: 'player', opp: true } : undefined);
    if ((m = s.match(/^sacrifice (a|an) (creature|permanent|artifact), then draw (a|one|two|three) cards?$/))) return E({ e: 'sacThenDraw', what: m[2], n: num(m[3]) });
    if ((m = s.match(/^target creature you control explores$/))) return E({ e: 'explore', tgt: 'T' }, parseTarget('target creature you control'));
    if ((m = s.match(/^target player gains (\w+) life$/))) return E({ e: 'gain', n: NX(m[1]), who: 'T' }, { kind: 'player' });
    if ((m = s.match(/^(?:you )?draw (a|one|two|three) cards? and (?:you )?gain (\w+) life$/))) return { ok: true, effects: [{ e: 'draw', n: num(m[1]), who: 'you' }, { e: 'gain', n: NX(m[2]) }] };
    if ((m = s.match(/^you gain (\w+) life and scry (\w+)$/))) return { ok: true, effects: [{ e: 'gain', n: NX(m[1]) }, { e: 'scry', n: num(m[2]) }] };
    if ((m = s.match(/^prevent the next (\w+) damage that would be dealt to (any target|target [^.]+?) this turn$/))) return E({ e: 'prevent', n: NX(m[1]), tgt: 'T' }, m[2] === 'any target' ? { kind: 'any' } : parseTarget(m[2]));
    if (/^if (?:that creature|that creature or planeswalker|that permanent|it|a creature dealt damage this way) would die this turn, exile it instead$/.test(s)) return E({ e: 'exileIfDies', tgt: 'T' });
    if ((m = s.match(/^untap (target [^.]+?)$/)) && !/ and /.test(m[1])) return E({ e: 'untap', tgt: 'T' }, parseTarget(m[1]));
    if ((m = s.match(/^put (target [^.]+?) on (top|the bottom) of its owner's library$/))) return E({ e: 'tuck', top: m[2] === 'top', tgt: 'T' }, parseTarget(m[1]));
    if ((m = s.match(/^the owner of (target [^.]+?) puts it (?:on their choice of the top or bottom of their library|on the top or bottom of their library)$/))) return E({ e: 'tuck', choice: true, tgt: 'T' }, parseTarget(m[1]));
    if ((m = s.match(/^(?:until end of turn, )?(target [^.]+?) (?:has|becomes a [a-z ]+? with) base power and toughness (\d+)\/(\d+)(?: until end of turn)?$/))) return E({ e: 'setBase', p: +m[2], t: +m[3], tgt: 'T' }, parseTarget(m[1]));
    if ((m = s.match(/^goad (target [^.]+?)$/))) return E({ e: 'goad', tgt: 'T' }, parseTarget(m[1]));
    if ((m = s.match(/^(target [^.]+?) phases out$/))) return E({ e: 'phaseOut' }, parseTarget(m[1]));
    if (/^exile all graveyards$/.test(s)) return E({ e: 'exileAllGY' });
    if (/^regenerate each creature you control$/.test(s)) return E({ e: 'regen', tgt: 'team' });
    if ((m = s.match(/^(destroy|exile) all (planeswalkers|battles|tapped creatures|untapped creatures|creature tokens|tokens)$/))) return E({ e: 'wrath', kind: m[1], what: m[2] });
    if ((m = s.match(/^~ deals (\w+) damage to each (creature and each planeswalker|creature and planeswalker|creature your opponents control|creature you don't control|creature and planeswalker your opponents control|creature and each planeswalker your opponents control|creature and planeswalker you don't control|opponent and each creature and planeswalker they control|creature target player controls)$/))) {
      const w = m[2], opp = /opponent|don't control/.test(w);
      return E({ e: 'damageAll', n: NX(m[1]), who: 'each creature' + (/planeswalker/.test(w) ? ' and planeswalker' : '') + (opp ? ' oppsOnly' : '') + (/target player/.test(w) ? ' ofT' : '') + (/^opponent/.test(w) ? ' each opponent' : '') }, /target player/.test(w) ? { kind: 'player' } : undefined);
    }
    if ((m = s.match(/^~ deals damage equal to (the number of (?:creatures|lands|artifacts) you control|the number of cards in your hand) to (any target|target [^.]+?)$/))) {
      const k = /creatures/.test(m[1]) ? 'CREATURES' : /lands/.test(m[1]) ? 'LANDS' : /artifacts/.test(m[1]) ? 'ARTIFACTS' : 'HAND';
      return E({ e: 'damage', n: k, tgt: 'T' }, m[2] === 'any target' ? { kind: 'any' } : parseTarget(m[2]));
    }
    if ((m = s.match(/^(target player|target opponent|each opponent|each player) (sacrifices|exiles) (a|an|one|two) (enchantment|artifact|planeswalker|nontoken creature|creature token|creature|artifact or creature|creature or planeswalker|land)s?(?: of their choice| they control)*$/))) {
      const who = /^target/.test(m[1]) ? 'T' : m[1] === 'each player' ? 'each' : 'eachOpp';
      const what = m[4];
      return E({ e: 'edict', who, n: num(m[3]), ptypes: what.replace(/nontoken |creature token/, x => x === 'creature token' ? 'creature' : '').split(' or '), nontoken: /nontoken/.test(what), tokenOnly: /token$/.test(what) && !/nontoken/.test(what), exile: m[2] === 'exiles' }, who === 'T' ? { kind: 'player', opp: m[1] === 'target opponent' } : undefined);
    }
    if ((m = s.match(/^(creatures target player controls|creature tokens|creatures your opponents control|all creatures|creatures without flying|non-([a-z]+) creatures you control) (?:get ([+-]\d+)\/([+-]\d+)|can't block)(?: this turn| until end of turn)?$/))) {
      const w = m[1], f = { ctl: /target player/.test(w) ? 'T' : /opponents/.test(w) ? 'opp' : /you control/.test(w) ? 'you' : 'any', token: /tokens/.test(w), noFlying: /without flying/.test(w), notSub: m[2] ? CAP(m[2]) : null };
      return E({ e: 'massPump', p: m[3] ? +m[3] : 0, t: m[4] ? +m[4] : 0, kw: m[3] ? [] : ['cantblock'], f }, f.ctl === 'T' ? { kind: 'player' } : undefined);
    }
    if ((m = s.match(/^tap all creatures (target player|your opponents) controls?$/))) return m[1] === 'target player' ? E({ e: 'tapAll', who: 'T' }, { kind: 'player', opp: true }) : E({ e: 'tapOpps' });
    if ((m = s.match(/^target player shuffles their graveyard into their library$/))) return E({ e: 'gyShuffle' }, { kind: 'player' });
    if ((m = s.match(/^search your library for a basic (plains|island|swamp|mountain|forest) card, reveal it, put it into your hand, then shuffle$/))) return E({ e: 'searchLand', n: 1, dest: 'hand', tapped: false, type: m[1] });
    if (/^discard your hand, then draw (?:that many cards|cards equal to the number of cards discarded this way)$/.test(s)) return E({ e: 'rummageHand' });
    if (/^(?:target player|target opponent|each opponent) reveals their hand$/.test(s)) return E({ e: 'noop' }, /^target/.test(s) ? { kind: 'player', opp: true } : undefined);
    if ((m = s.match(/^earthbend (\w+)$/))) return E({ e: 'earthbend', n: NX(m[1]), tgt: 'T' }, { raw: 'target land you control', kind: 'permanent', types: ['land'], you: true });
    if ((m = s.match(/^manifest dread(?: twice)?$/))) return E({ e: 'manifestDread', n: /twice/.test(s) ? 2 : 1 });
    if (/^(?:until your next turn, )?your opponents can't gain life(?: this turn)?$/.test(s)) return E({ e: 'noGain' });
    if (/^(then )?shuffle/.test(s)) return { ok: true, effects: [] };
    if (/^this spell can't be countered/.test(s)) return { ok: true, effects: [] };
    if (/(it|they) can't be regenerated|can't be regenerated this turn/.test(s)) return { ok: true, effects: [] };
    if (/^that player discards that card$/.test(s)) return { ok: true, effects: [] };
    if (/^you may look at the top card of your library any time/.test(s)) return { ok: true, effects: [] };
    if (/^its controller gains life equal to its power$/.test(s)) return E({ e: 'stpGain' });
    if ((m = s.match(/^its controller loses (\w+) life$/))) return E({ e: 'tgtControllerLose', n: num(m[1]) });
    if (/^its controller (?:may )?search(?:es)? their library for a basic land card/.test(s)) return E(Object.assign({ e: 'pathLand' }, / tapped/.test(s) ? {} : { untapped: true }, /stun counter/.test(s) ? { stun: 1 } : {}));
    if (/^its controller creates a 3\/3 green beast creature token$/.test(s)) return E({ e: 'tgtControllerToken' });
    if (/^you become the monarch$/.test(s)) return E({ e: 'monarch' });
    if (/^return a land you control to its owner's hand$/.test(s)) return E({ e: 'bounceOwnLand' });
    if ((m = s.match(/^target opponent reveals their hand$/))) return E({ e: 'noop' }, { kind: 'player', opp: true });
    if ((m = s.match(/^you choose an? ([a-z, ]+) card from it$/))) return E({ e: 'chooseDiscard', filter: m[1] });
    if ((m = s.match(/^tap enchanted creature$/))) return E({ e: 'tapAttached' });
    if ((m = s.match(/^(?:up to one )?target creature can't be blocked this turn$/))) return E({ e: 'pump', p: 0, t: 0, kw: ['unblockable'], tgt: 'T' }, parseTarget('target creature'));
    if ((m = s.match(/^put a \+1\/\+1 counter on ~ for each creature you control$/))) return E({ e: 'counters', n: 'CREATURES', tgt: 'self' });
    if ((m = s.match(/^that player discards a card at random$/))) return E({ e: 'discard', n: 1, who: 'eachOpp', random: true });
    if ((m = s.match(/^that player discards (a|one|two|three) cards?$/))) return E({ e: 'discard', n: num(m[1]), who: 'hit' });
    if ((m = s.match(/^put (a|one|two|three) \+1\/\+1 counters? on each (other )?([a-z]+) creature you control$/)) && m[3] !== 'other') return E({ e: 'counters', n: num(m[1]), tgt: 'team', other: !!m[2], sub: m[3][0].toUpperCase() + m[3].slice(1) });
    if ((m = s.match(/^([a-z]+) creatures you control get \+(\d+)\/\+(\d+) until end of turn$/)) && !/^(other|all|attacking|the)$/.test(m[1])) return E({ e: 'teamPump', p: +m[2], t: +m[3], kw: [], other: false, sub: m[1][0].toUpperCase() + m[1].slice(1) });
    if ((m = s.match(/^create (a|one|two|three) tapped (.+ tokens?)$/))) { const r = parseClause('create ' + m[1] + ' ' + m[2]); if (r && r.ok && r.effects.length === 1 && r.effects[0].e === 'token') { r.effects[0].tapped = true; return r; } }
    if ((m = s.match(/^each player may discard their hand and draw seven cards$/))) return E({ e: 'wheel' });
    if ((m = s.match(/^put (\w+) cards? from your hand on top of your library(?: in any order)?$/))) return E({ e: 'putBack', n: num(m[1]) });
    if ((m = s.match(/^draw (\w+) cards, then put (\w+) cards from your hand on top of your library in any order$/))) return { ok: true, effects: [{ e: 'draw', n: num(m[1]), who: 'you' }, { e: 'putBack', n: num(m[2]) }] };

    if ((m = s.match(/^~ deals (\w+) damage(?: divided [^.]*?)? (?:to|among) (each opponent|each creature and each player|each other creature|each creature without flying|each creature with flying|each creature|each player|you|any number of targets|any target|target [^,]+?)(?: and (.+))?$/))) {
      const n = num(m[1]);
      const who = m[2];
      let res;
      if (/^each/.test(who) || who === 'you') {
        const e = { e: 'damageAll', n, who };
        res = { ok: true, effects: [e] };
      } else {
        const spec = who === 'any number of targets' ? { kind: 'any' } : parseTarget(who);
        res = { ok: true, effects: [{ e: 'damage', n, tgt: 'T' }], target: spec };
      }
      if (m[3]) { const r2 = parseClause(m[3]); if (!r2.ok) return r2; res.effects.push(...r2.effects); res.target = res.target || r2.target; }
      return res;
    }
    if ((m = s.match(/^(?:you )?draws? (\w+) cards?(?: and (?:you )?lose (\w+) life)?$/))) {
      const effs = [{ e: 'draw', n: num(m[1]), who: 'you' }];
      if (m[2]) effs.push({ e: 'lose', n: num(m[2]), who: 'you' });
      return { ok: true, effects: effs };
    }
    if ((m = s.match(/^draw (\w+) cards?, then discard (\w+) cards?$/))) return { ok: true, effects: [{ e: 'draw', n: num(m[1]), who: 'you' }, { e: 'discard', n: num(m[2]), who: 'you' }] };
    if ((m = s.match(/^target player draws (\w+) cards?/))) return E({ e: 'draw', n: num(m[1]), who: 'T' }, { kind: 'player' });
    if ((m = s.match(/^each player draws (\w+) cards?/))) return E({ e: 'draw', n: num(m[1]), who: 'each' });
    if ((m = s.match(/^you gain (\w+) life(?: and draw (\w+) cards?)?$/))) {
      const effs = [{ e: 'gain', n: num(m[1]) }];
      if (m[2]) effs.push({ e: 'draw', n: num(m[2]), who: 'you' });
      return { ok: true, effects: effs };
    }
    if ((m = s.match(/^(each opponent|target opponent|target player|you|each player) loses? (\w+) life(?: and you gain (\w+) life)?$/))) {
      const effs = [{ e: 'lose', n: num(m[2]), who: m[1].startsWith('target') ? 'T' : m[1] === 'you' ? 'you' : m[1] === 'each player' ? 'each' : 'eachOpp' }];
      if (m[3]) effs.push({ e: 'gain', n: num(m[3]) });
      return { ok: true, effects: effs, target: m[1].startsWith('target') ? { kind: 'player', opp: /opponent/.test(m[1]) } : undefined };
    }
    if ((m = s.match(/^you lose life equal to (?:that card's|its) mana value/))) return E({ e: 'loseMV' });
    if ((m = s.match(/^destroy all (creatures|nonland permanents your opponents control|nonland permanents|artifacts|enchantments|creatures your opponents control|other creatures)/))) return E({ e: 'wrath', kind: 'destroy', what: m[1] });
    if ((m = s.match(/^exile all (creatures|nonland permanents|artifacts|enchantments)/))) return E({ e: 'wrath', kind: 'exile', what: m[1] });
    if ((m = s.match(/^all creatures get -(\d+)\/-(\d+) until end of turn/))) return E({ e: 'wrath', kind: 'minus', n: +m[1], what: 'creatures' });
    if ((m = s.match(/^creatures your opponents control get -(\d+)\/-(\d+) until end of turn/))) return E({ e: 'wrath', kind: 'minus', n: +m[1], what: 'creatures your opponents control' });
    if ((m = s.match(/^destroy (target .+?)(?:\. it can't be regenerated)?$/))) {
      const sameName = / and all other permanents with the same name/.test(m[1]);
      m[1] = m[1].replace(/ and all other permanents with the same name.*$/, '');
      if (/ and /.test(m[1]) && !/ or /.test(m[1])) return { ok: false };
      return E(sameName ? { e: 'destroy', tgt: 'T', sameName: true } : { e: 'destroy', tgt: 'T' }, parseTarget(m[1]));
    }
    if ((m = s.match(/^exile (target (?:player|opponent))'s graveyard$/))) return E({ e: 'exileTgtGY' }, { kind: 'player', opp: /opponent/.test(m[1]) });
    if ((m = s.match(/^exile (target [^.]+?)(?:\. its controller gains life equal to its power| and all tokens.*)?$/))) {
      const effs = [{ e: 'exile', tgt: 'T' }];
      if (/gains life equal to its power/.test(s)) effs.unshift({ e: 'stpGain' });
      return { ok: true, effects: effs, target: parseTarget(m[1]) };
    }
    if ((m = s.match(/^return (target [^.]+?) to (?:its owner's|their owners'?) hands?(?: and draw (\w+) cards?)?$/))) {
      const effs = [{ e: 'bounce', tgt: 'T' }];
      if (m[2]) effs.push({ e: 'draw', n: num(m[2]), who: 'you' });
      return { ok: true, effects: effs, target: parseTarget(m[1]) };
    }
    if ((m = s.match(/^counter (target [^.]+?)(?: and you gain (\w+) life)?(?:\. if that spell is countered this way, .*)?$/))) {
      const effs = [{ e: 'counter', tgt: 'T' }];
      const up = m[1].match(/unless its controller pays ((?:\{[^}]+\})+)$/); if (up) effs[0].unlessPay = up[1].toUpperCase();
      if (m[2]) effs.push({ e: 'gain', n: num(m[2]) });
      return { ok: true, effects: effs, target: parseTarget(m[1]) };
    }
    if ((m = s.match(/^counter (target [^.]+?)\. draw a card$/))) return { ok: true, effects: [{ e: 'counter', tgt: 'T' }, { e: 'draw', n: 1, who: 'you' }], target: parseTarget(m[1]) };
    if ((m = s.match(/^(target [a-z0-9 ,'-]+?|~|it) gets ([+-]\w+)\/([+-]\w+)(?: and gains ([a-z ,]+?))? until end of turn$/)) && (m[1] === '~' || m[1] === 'it' || PT(m[1]))) {
      const p = m[2].replace('+', ''), t = m[3].replace('+', '');
      const e = { e: 'pump', p: p.toLowerCase().includes('x') ? 'X' : +p, t: t.toLowerCase().includes('x') ? 'X' : +t, kw: m[4] ? m[4].split(/, | and /) : [], tgt: m[1] === '~' ? 'self' : m[1] === 'it' ? 'IT' : 'T' };
      return { ok: true, effects: [e], target: e.tgt === 'T' ? parseTarget(m[1]) : undefined };
    }
    if ((m = s.match(/^(target [a-z0-9 ,'-]+?|~|it) gains ([a-z ,]+?) until end of turn$/)) && (m[1] === '~' || m[1] === 'it' || PT(m[1]))) {
      const e = { e: 'pump', p: 0, t: 0, kw: m[2].split(/, | and /), tgt: m[1] === '~' ? 'self' : m[1] === 'it' ? 'IT' : 'T' };
      return { ok: true, effects: [e], target: e.tgt === 'T' ? parseTarget(m[1]) : undefined };
    }
    if ((m = s.match(/^(?:other )?creatures you control get \+(\w+)\/\+(\w+)(?: and gain ([a-z ,]+?))? until end of turn$/))) return E({ e: 'teamPump', p: num(m[1]), t: num(m[2]), kw: m[3] ? m[3].split(/, | and /) : [], other: /^other/.test(s) });
    if ((m = s.match(/^(?:attacking )?creatures you control gain ([a-z ,]+?) until end of turn$/))) return E({ e: 'teamPump', p: 0, t: 0, kw: m[1].split(/, | and /) });
    if ((m = s.match(/^permanents you control gain indestructible until end of turn$/))) return E({ e: 'teamPump', p: 0, t: 0, kw: ['indestructible'] });
    if ((m = s.match(/^attacking creatures you control get \+(\d+)\/\+(\d+) until end of turn/))) return E({ e: 'teamPump', p: +m[1], t: +m[2], kw: [], attackingOnly: true });
    if ((m = s.match(/^put (\w+) \+1\/\+1 counters? on (target [a-z0-9 ,'-]+?|~|it|each creature you control|each other creature you control)$/)) && (!/^target/.test(m[2]) || PT(m[2]))) {
      const tg = m[2];
      const e = { e: 'counters', n: num(m[1]), tgt: tg === '~' || tg === 'it' ? 'self' : tg.startsWith('each') ? 'team' : 'T' };
      if (/^each other/.test(tg)) e.other = true;
      return { ok: true, effects: [e], target: e.tgt === 'T' ? parseTarget(tg) : undefined };
    }
    if ((m = s.match(/^create (\w+) (\d+)\/(\d+) ([a-z ]+?) creature tokens?(?: with ([a-z ,]+?))?(?: named [^.]+)?$/))) {
      const words = m[4].split(' ');
      const colors = words.filter(w => COLORS[w]).map(w => COLORS[w]);
      const sub = words.filter(w => !COLORS[w] && w !== 'and' && w !== 'colorless' && w !== 'artifact');
      const kw = m[5] ? m[5].split(/, | and /).map(x => x.replace(/^"|"$/g, '')) : [];
      return E({ e: 'token', n: num(m[1]), p: +m[2], t: +m[3], colors, sub: sub.map(w => w[0].toUpperCase() + w.slice(1)), kw, artifact: words.includes('artifact') });
    }
    if ((m = s.match(/^create (\w+) (treasure|clue|food) tokens?$/))) return E({ e: 'treasure', kind: m[2], n: num(m[1]) });
    if ((m = s.match(/^return (target [^.]+?) from (?:your|a) graveyard to the battlefield( tapped)?(?: under your control)?(?: with .*)?$/))) {
      const spec = parseTarget(m[1] + (/from a graveyard/.test(s) ? ' from a graveyard' : ' from your graveyard'));
      const plus = s.match(/ with (\w+)(?: additional)? \+1\/\+1 counters? on it/);
      return E(Object.assign({ e: 'reanimate', tgt: 'T', tapped: !!m[2] }, plus ? { plus: num(plus[1]) } : {}, / with a finality counter/.test(s) ? { finality: true } : {}), spec);
    }
    if ((m = s.match(/^put (target [^.]+?) from a graveyard onto the battlefield under your control$/))) return E({ e: 'reanimate', tgt: 'T' }, parseTarget(m[1] + ' from a graveyard'));
    if ((m = s.match(/^return (target [^.]+?) from your graveyard to your hand$/))) return E({ e: 'regrow', tgt: 'T' }, parseTarget(m[1] + ' from your graveyard'));
    if ((m = s.match(/^(?:you )?mill (\w+) cards?$/))) return E({ e: 'mill', n: num(m[1]), who: 'you' });
    if ((m = s.match(/^(target player|target opponent|each opponent|each player) mills (\w+) cards?$/))) return { ok: true, effects: [{ e: 'mill', n: num(m[2]), who: m[1].startsWith('target') ? 'T' : m[1] === 'each player' ? 'each' : 'eachOpp' }], target: m[1].startsWith('target') ? { kind: 'player', opp: /opponent/.test(m[1]) } : undefined };
    if ((m = s.match(/^(target player|target opponent|each opponent|each player) discards (\w+) cards?(?: at random)?$/))) return { ok: true, effects: [{ e: 'discard', n: num(m[2]), who: m[1].startsWith('target') ? 'T' : m[1] === 'each player' ? 'each' : 'eachOpp', random: / at random$/.test(s) }], target: m[1].startsWith('target') ? { kind: 'player', opp: /opponent/.test(m[1]) } : undefined };
    if ((m = s.match(/^discards? (\w+) cards? at random$/))) return E({ e: 'discard', n: num(m[1]), who: 'you', random: true });
    if (/^discard your hand$/.test(s)) return E({ e: 'discard', n: 'HAND', who: 'you' });
    if ((m = s.match(/^discard (\w+) cards?$/))) return E({ e: 'discard', n: num(m[1]), who: 'you' });
    if ((m = s.match(/^search your library for (a|up to (\w+)) (?:basic )?land cards?(?: or [^,]+)?, (?:reveal (?:it|them|those cards), )?put (?:it|them|that card) (onto the battlefield( tapped)?|into your hand)/))) {
      return E({ e: 'searchLand', n: m[2] ? num(m[2]) : 1, dest: m[3].startsWith('onto') ? 'battlefield' : 'hand', tapped: !!m[4] });
    }
    if ((m = s.match(/^search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand/))) return E({ e: 'cultivate' });
    if ((m = s.match(/^search your library for an? (card|creature card|[a-z]+ card), (?:reveal (?:it|that card), )?put (?:it|that card) (into your hand|onto the battlefield)/))) return E({ e: 'tutor', what: m[1], dest: m[2].startsWith('into') ? 'hand' : 'battlefield' });
    if ((m = s.match(/^scry (\w+)$/))) return E({ e: 'scry', n: num(m[1]) });
    if ((m = s.match(/^surveil (\w+)$/))) return E({ e: 'surveil', n: num(m[1]) });
    if ((m = s.match(/^tap (target [^.]+?)(?:,? then|,? and) put (\w+) stun counters? on it$/))) return E({ e: 'tap', tgt: 'T', stun: num(m[2]) }, parseTarget(m[1]));
    if ((m = s.match(/^tap (target [^.]+?)(\. (?:it|that \w+) doesn't untap .*)?$/))) return E(Object.assign({ e: 'tap', tgt: 'T' }, m[2] ? { freeze: true } : {}), parseTarget(m[1]));
    if (/^(?:it|that (?:creature|permanent|artifact|land)) doesn't untap during its controller's next untap step$/.test(s)) return E({ e: 'freeze', tgt: 'T' });
    if ((m = s.match(/^tap or untap target permanent$/))) return E({ e: 'tap', tgt: 'T' }, parseTarget('target permanent'));
    if ((m = s.match(/^untap (two|up to two) target lands$/))) return E({ e: 'untapLands', n: 2 });
    if ((m = s.match(/^(target player|each player|each opponent|target opponent) sacrifices (?:a|an) (creature|nonland permanent)(?: of their choice)?(?: with the greatest power.*)?$/))) return { ok: true, effects: [{ e: 'edict', who: m[1].startsWith('target') ? 'T' : m[1] === 'each player' ? 'each' : 'eachOpp' }], target: m[1].startsWith('target') ? { kind: 'player', opp: true } : undefined };
    if ((m = s.match(/^(?:~|target creature you control) fights (target creature[^.]*)$/))) return E({ e: 'fight', tgt: 'T', selfFight: s.startsWith('~') }, parseTarget(m[1]));
    if ((m = s.match(/^target creature you control deals damage equal to its power to (target [^.]+)$/))) return E({ e: 'bite', tgt: 'T' }, parseTarget(m[1]));
    if ((m = s.match(/^prevent all combat damage that would be dealt this turn/))) return E({ e: 'fog' });
    if ((m = s.match(/^add ((?:\{[wubrgc]\})+)$/))) return E({ e: 'addMana', mana: m[1].match(/[wubrgc]/g).map(x => x.toUpperCase()) });
    if ((m = s.match(/^(target creature) can't block this turn$/))) return E({ e: 'pump', p: 0, t: 0, kw: ['cantblock'], tgt: 'T' }, parseTarget(m[1]));
    if ((m = s.match(/^gain control of (target [^.]+?) until end of turn/))) return E({ e: 'threaten', tgt: 'T' }, parseTarget(m[1]));
    if ((m = s.match(/^untap (that creature|it)$/)) || (m = s.match(/^(?:it|that creature) gains haste until end of turn$/))) return { ok: true, effects: [] };
    if ((m = s.match(/^~ deals damage equal to its power to (target [^.]+)$/))) return E({ e: 'selfBite', tgt: 'T' }, parseTarget(m[1]));
    if ((m = s.match(/^each player discards their hand(?:,)? then draws seven cards$/))) return E({ e: 'wheel' });
    if ((m = s.match(/^regenerate (~|target creature(?: you control)?)$/))) return m[1] === '~' ? E({ e: 'regen', tgt: 'self' }) : E({ e: 'regen', tgt: 'T' }, parseTarget(m[1]));
    if (/^proliferate$/.test(s)) return E({ e: 'proliferate' });
    if (/^investigate$/.test(s)) return E({ e: 'investigate', n: 1 });
    if ((m = s.match(/^investigate (\w+) times$/))) return E({ e: 'investigate', n: num(m[1]) });
    if ((m = s.match(/^monstrosity (\w+)$/))) return E({ e: 'monstrosity', n: num(m[1]) });
    if ((m = s.match(/^you and target opponent each draw (\w+) cards?$/))) return E({ e: 'bothDraw', n: num(m[1]) }, { kind: 'player', opp: true });
    if ((m = s.match(/^put a \+1\/\+1 counter on (~|it|target creature(?: you control)?)$/))) return m[1] === '~' || m[1] === 'it' ? E({ e: 'counters', n: 1, tgt: 'self' }) : E({ e: 'counters', n: 1, tgt: 'T' }, parseTarget(m[1]));
    if ((m = s.match(/^create a (treasure|clue|food) token$/))) return E({ e: 'treasure', kind: m[1], n: 1 });
    if ((m = s.match(/^you may draw a card$/))) return E({ e: 'draw', n: 1, who: 'you' });
    if ((m = s.match(/^each opponent loses (\w+) life and you gain (\w+) life$/))) return { ok: true, effects: [{ e: 'lose', n: num(m[1]), who: 'eachOpp' }, { e: 'gain', n: num(m[2]) }] };
    return { ok: false };
  }

  // Parse a chain of sentences into effects. A sentence may be multiple clauses.
  // "if ..." conditions the engine can check (Engine.condMet)
  function parseCond(c) {
    c = c.trim().replace(/^then /, ''); let m;
    if (/^no spells were cast last turn$/.test(c)) return { k: 'noSpellsLastTurn' };
    if (/^you have an enduring story$/.test(c)) return { k: 'enduringStory' };
    if (/^~ isn't prepared$/.test(c)) return { k: 'notPrepared' };
    if (/^a player cast two or more spells last turn$/.test(c)) return { k: 'twoSpellsLastTurn' };
    if ((m = c.match(/^you control an? (?:[a-z]+ )?(?:creature )?with power (\w+) or greater$/))) return { k: 'ctrlPower', n: num(m[1]) };
    if (/^you gained life this turn$/.test(c)) return { k: 'gainedLife', n: 1 };
    if ((m = c.match(/^you gained (\w+) or more life this turn$/))) return { k: 'gainedLife', n: num(m[1]) };
    if ((m = c.match(/^you control (\w+) or more ([a-z]+?)s$/))) return { k: 'ctrlCount', n: num(m[1]), t: m[2] };
    if ((m = c.match(/^you control (?:an?|another) ([a-z]+)$/))) return { k: 'ctrlCount', n: 1, t: m[1], other: /another/.test(c) };
    if ((m = c.match(/^you control no ([a-z]+?)s$/))) return { k: 'ctrlNone', t: m[1] };
    if ((m = c.match(/^you have (\w+) or more life$/))) return { k: 'lifeAtLeast', n: num(m[1]) };
    if ((m = c.match(/^you have (\w+) or less life$/))) return { k: 'lifeAtMost', n: num(m[1]) };
    if (/^you have at least \w+ life more than your starting life total$/.test(c)) return { k: 'lifeMoreThanStart' };
    if (/^you have no cards in hand$/.test(c)) return { k: 'handEmpty' };
    if ((m = c.match(/^you have (\w+) or fewer cards in hand$/))) return { k: 'handAtMost', n: num(m[1]) };
    if ((m = c.match(/^you have (\w+) or more cards in hand$/))) return { k: 'handAtLeast', n: num(m[1]) };
    if (/^an opponent controls more lands than you$/.test(c)) return { k: 'oppMoreLands' };
    if (/^an opponent controls more creatures than you$/.test(c)) return { k: 'oppMoreCreatures' };
    if (/^an opponent has more life than you$/.test(c)) return { k: 'oppMoreLife' };
    if ((m = c.match(/^there are (\w+) or more cards in your graveyard$/))) return { k: 'gyAtLeast', n: num(m[1]) };
    if ((m = c.match(/^(?:there are )?(\w+) or more creature cards (?:are )?in your graveyard$/))) return { k: 'gyCreatures', n: num(m[1]) };
    if (/^you attacked this turn$/.test(c)) return { k: 'attackedThisTurn' };
    if (/^you don't control /.test(c)) { const r = parseCond(c.replace("you don't control", 'you control')); return r && { k: 'not', c: r }; }
    if ((m = c.match(/^(~ entered this turn) or (?:if )?(you control a basic land)$/))) return { k: 'any', list: [{ k: 'enteredThisTurn' }, { k: 'ctrlBasic' }] };
    if (/^you control a basic land$/.test(c)) return { k: 'ctrlBasic' };
    if (/^you played a land this turn$/.test(c)) return { k: 'playedLand' };
    if ((m = c.match(/^you control an urza's ([a-z-]+) and an urza's ([a-z-]+)$/))) return { k: 'all', list: [{ k: 'ctrlCount', n: 1, t: m[1] }, { k: 'ctrlCount', n: 1, t: m[2] }] };
    if ((m = c.match(/^you control an? ([a-z]+) (?:or|and) an? ([a-z]+)$/))) return { k: / and /.test(c) ? 'all' : 'any', list: [{ k: 'ctrlCount', n: 1, t: m[1] }, { k: 'ctrlCount', n: 1, t: m[2] }] };
    if ((m = c.match(/^creatures you control have total power (\w+) or greater$/))) return { k: 'totalPower', n: num(m[1]) };
    if ((m = c.match(/^an opponent has (\w+) or more poison counters$/))) return { k: 'oppPoison', n: num(m[1]) };
    if ((m = c.match(/^you control (\w+) or more lands with the same name$/))) return { k: 'sameNameLands', n: num(m[1]) };
    if ((m = c.match(/^you control a legendary (white|blue|black|red|green) creature$/))) return { k: 'legendColor', c: COLORS[m[1]] };
    if (/^~ is a creature$/.test(c)) return { k: 'selfCreature' };
    if (/^you control a commander$/.test(c)) return { k: 'ctrlCommander' };
    if (/^you control three or more artifacts$/.test(c)) return { k: 'metalcraft' };
    if (/^it's your turn$/.test(c)) return { k: 'yourTurn' };
    if (/^it's not your turn$/.test(c)) return { k: 'notYourTurn' };
    if (/^(?:it|~|this spell) was kicked$/.test(c)) return { k: 'kicked' };
    if (/^(?:this spell|~) was cast from exile$/.test(c)) return { k: 'fromExile' };
    if ((m = c.match(/^~ has power (\w+) or greater$/))) return { k: 'selfPower', n: num(m[1]) };
    if (/^~ is untapped$/.test(c)) return { k: 'selfUntapped' };
    if (/^~ is tapped$/.test(c)) return { k: 'selfTapped' };
    if (/^~ is equipped$/.test(c)) return { k: 'equipped' };
    if (/^you're the monarch$/.test(c)) return { k: 'monarch' };
    if (/^a creature died this turn$/.test(c)) return { k: 'creatureDied' };
    if ((m = c.match(/^you control (\w+) or more artifacts$/))) return { k: 'ctrlCount', n: num(m[1]), t: 'artifact' };
    return null;
  }
  // whole-ability patterns that span several sentences
  function parseWhole(text) {
    let m;
    if ((m = text.match(/^look at the top (\w+) cards of your library\. (?:you may reveal an? ([a-z ]+?) card from among them and put (?:it|that card) into your hand|put (one|two) of them into your hand)(?: and the rest|\. put the rest) on the bottom of your library(?: in (?:any|a random) order)?\.?$/))) {
      const types = m[2] ? m[2].split(/ or | /).filter(x => x && !['a', 'an'].includes(x)) : null;
      return { ok: true, effects: [{ e: 'lookTopPick', n: num(m[1]), k: m[3] ? num(m[3]) : 1, types: types && types.length ? types : null }] };
    }
    return null;
  }
  function parseEffects(text) {
    { const mi = text.trim().match(/^exile the top card of your library\. (until the end of your next turn, you may play that card|you may play that card this turn|until end of turn, you may play that card)\.?$/); if (mi) return { ok: true, effects: [{ e: 'impulse', until: /next turn/.test(mi[1]) ? 'nextEnd' : 'turn' }], target: undefined }; }
    { const mi = text.trim().match(/^exile the top (two|three) cards of your library\. (until the end of your next turn, you may play those cards|you may play those cards this turn|until end of turn, you may play those cards|you may play those cards until your next end step|you may play them this turn|until the end of your next turn, you may play them)\.?$/); if (mi) return { ok: true, effects: [{ e: 'impulse', n: num(mi[1]), until: /next/.test(mi[2]) ? 'nextEnd' : 'turn' }], target: undefined }; }
    { const ml = text.trim().match(/^look at the top (\w+) cards of your library\. put (one|two) of them into your hand and the rest into your graveyard\.?$/); if (ml) return { ok: true, effects: [{ e: 'lookTopPick', n: num(ml[1]), k: num(ml[2]), types: null, restGY: true }], target: undefined }; }
    { const mo = text.trim().match(/^(?:you may )?discard a card\. if you do, draw (a card|two cards)\.?$/); if (mo) return { ok: true, effects: [{ e: 'optLoot', n: mo[1] === 'a card' ? 1 : 2 }], target: undefined }; }
    const whole = parseWhole(text.trim()); if (whole) return Object.assign({ target: undefined }, whole);
    const out = { ok: true, effects: [], target: undefined };
    const sentences = text.split(/\.\s+|\.$/).map(x => x.trim()).filter(Boolean);
    for (const sen of sentences) {
      let r = parseClause(sen);
      // "if <condition>, <effect>" / "then if ..." in the middle of an ability
      if (!r.ok) { const mi = sen.match(/^(?:then )?if ([^,]+), (.+?)(?: instead)?$/); const cnd = mi && !/ instead$/.test(sen) && parseCond(mi[1]); if (cnd) { const r2 = parseClause(mi[2]); if (r2.ok) { r = r2; r.effects = r.effects.map(e => Object.assign({}, e, { ifCond: cnd })); } } }
      if (!r.ok) {
        // try splitting on ", then " / " and " / ", "
        const parts = sen.split(/, then | and then |, and | then /);
        if (parts.length > 1) {
          const rs = parts.map(parseClause);
          if (rs.every(x => x.ok)) r = { ok: true, effects: rs.flatMap(x => x.effects), target: (rs.find(x => x.target) || {}).target };
        }
      }
      if (!r.ok) { out.ok = false; out.failed = (out.failed || []).concat(sen); continue; }
      out.effects.push(...r.effects);
      if (r.target && !out.target) out.target = r.target;
      else if (r.target && out.target) {
        // second target in same ability: only support "it"/same; otherwise partial
        out.effects.forEach(e => { if (e.tgt === 'T' && r.effects.includes(e)) e.tgt = 'T2'; });
        out.target2 = r.target;
      }
    }
    return out;
  }

  // "Spend this mana only to cast an Equipment spell or activate an equip ability." -> what it may pay for (null = not understood)
  function parseSpend(t) {
    const out = { cast: [], act: [] };
    const kinds = w => {
      const l = w.replace(/^an? /, '').split(/,? (?:and\/or|and|or) (?:an? )?|, (?:an? )?/).map(x => x.trim()).filter(Boolean), r = [];
      for (let x of l) {
        x = x.replace(/ spells?$/, '').replace(/^spells?$/, 'any');
        if (/^(?:creature spell of the chosen type|creature of the chosen type)$/.test(x)) { r.push('chosen'); continue; }
        if (/^your commander$/.test(x)) { r.push('commander'); continue; }
        const ws = x.split(' '); if (!ws.every(q => /^[a-z'-]+$/.test(q)) || ws.length > 2 || /^(kicked|face-down|foretold|that|with|omen|lesson|noncreature|you|own|from|devoid|any)$/.test(ws[0])) return null;
        const one = ws.map(q => COLORS[q] || q); r.push(one.length > 1 ? one : one[0]);
      }
      return r;
    };
    t = t.replace(/, and that spell can't be countered$/, '');
    for (const part of t.split(/,? or (?:to )?(?=activate |cast )/)) {
      let m;
      if (/^activate (?:an )?abilit(?:y|ies)$/.test(part)) out.act = true;
      else if (/^activate an equip ability$/.test(part)) out.act.push('equip');
      else if ((m = part.match(/^activate (?:an )?abilit(?:y|ies) of (.+?)(?: sources?)?$/))) { const k = kinds(m[1].replace(/s$/, '').replace(/ sources?,/g, ',')); if (!k || /chosen|permanent|and|eldrazi/.test(m[1])) return null; if (out.act !== true) out.act.push(...k); }
      else if ((m = part.match(/^cast (.+)$/))) {
        let w = m[1].replace(/ spells? of the chosen type$/, ' of the chosen type').replace(/^creature spells of/, 'creature of');
        if (/ from |devoid|own|with |costs?/.test(w)) return null;
        w = w.replace(/ spells?(?=,| and| or|$)/g, ''); const k = kinds(w); if (!k) return null; out.cast.push(...k);
      } else return null;
    }
    return out;
  }
  function parseManaAbility(eff) {
    // eff: text after "add"
    let m;
    // filter lands: "add {w}{w}, {w}{b}, or {b}{b}" = two mana, each one of the two colours
    if ((m = eff.match(/^add \{([wubrgc])\}\{\1\}, \{\1\}\{([wubrgc])\}, or \{\2\}\{\2\}/))) return { choice: [m[1].toUpperCase(), m[2].toUpperCase()], amount: 2 };
    if ((m = eff.match(/^add one mana of any color that a land an opponent controls could produce/))) return { any: true, exotic: true, amount: 1 };
    if ((m = eff.match(/^add ((?:\{[wubrgc]\})+)(?:\.|$)/))) {
      const syms = m[1].match(/[wubrgc]/g).map(x => x.toUpperCase());
      return { produce: syms, amount: syms.length, combo: true };
    }
    if ((m = eff.match(/^add \{([wubrgc])\} or \{([wubrgc])\}/))) return { choice: [m[1].toUpperCase(), m[2].toUpperCase()], amount: 1 };
    if ((m = eff.match(/^add \{([wubrgc])\}, \{([wubrgc])\}, or \{([wubrgc])\}/))) return { choice: [m[1], m[2], m[3]].map(x => x.toUpperCase()), amount: 1 };
    if ((m = eff.match(/^add one mana of any color in your commander's color identity/))) return { any: true, amount: 1, identity: true };
    if ((m = eff.match(/^add (one|two|three) mana of any (?:one )?color/))) return { any: true, amount: num(m[1]) };
    if ((m = eff.match(/^add \{([wubrgc])\} for each ([a-z]+) you control/))) return { choice: [m[1].toUpperCase()], amount: 'count', countType: m[2] };
    if ((m = eff.match(/^add one mana of any type that a land/))) return { any: true, amount: 1 };
    if ((m = eff.match(/^add \{([wubrgc])\}\{([wubrgc])\} or \{([wubrgc])\}\{([wubrgc])\}/))) return { choice: [m[1].toUpperCase(), m[3].toUpperCase()], amount: 2 };
    return null;
  }

  function parseActCost(c) {
    const cost = { mana: '', tap: false };
    for (let part of c.split(/,\s*/)) {
      part = part.trim();
      if (/^(\{[^}]+\})+$/.test(part)) {
        const syms = part.match(/\{[^}]+\}/g);
        for (const s of syms) { if (s === '{t}') cost.tap = true; else if (s === '{q}') return null; else cost.mana += s.toUpperCase(); }
      } else if (part === 'sacrifice ~') cost.sacSelf = true;
      else if (part === 'exile ~') cost.exileSelf = true;
      else if (/^sacrifice (?:a|another) creature$/.test(part)) cost.sacCreature = /another/.test(part) ? 'other' : 'any';
      else if (/^sacrifice a goblin$/.test(part)) cost.sacCreature = 'any';
      else if (/^sacrifice an? ([a-z]+)$/.test(part)) cost.sacPerm = [part.match(/^sacrifice an? ([a-z]+)$/)[1]];
      else if (/^mill a card$/.test(part)) cost.mill = 1;
      else if (/^pay (\d+) life$/.test(part)) cost.life = +part.match(/\d+/)[0];
      else if (/^discard a card$/.test(part)) cost.discard = 1;
      else if (/^remove an? (\+1\/\+1|[a-z]+) counter from ~$/.test(part)) { const k = part.match(/^remove an? (\+1\/\+1|[a-z]+) counter/)[1]; cost.rmCounter = k === '+1/+1' ? 'p1' : k; }
      else return null;
    }
    return cost;
  }

  const TRIGGERS = [
    [/^when(?:ever)? ~ enters(?: the battlefield)? or attacks, (.+)$/, ['etb', 'attacks']],
    [/^when(?:ever)? ~ enters(?: the battlefield)? or dies, (.+)$/, ['etb', 'dies']],
    [/^when(?:ever)? ~ enters(?: the battlefield)?, (.+)$/, ['etb']],
    [/^when you cast this spell, (.+)$/, ['cast']],
    [/^when(?:ever)? ~ dies, (.+)$/, ['dies']],
    [/^when(?:ever)? ~ dies or is put into exile from the battlefield, (.+)$/, ['dies']],
    [/^when(?:ever)? ~ leaves the battlefield, (.+)$/, ['leaves']],
    [/^when(?:ever)? ~ enters(?: the battlefield)? or leaves the battlefield, (.+)$/, ['etb', 'leaves']],
    [/^whenever a creature dealt damage by ~ this turn dies, (.+)$/, ['victimDies']],
    [/^whenever ~ attacks, (.+)$/, ['attacks']],
    [/^whenever equipped creature attacks, (.+)$/, ['equippedAttacks']],
    [/^whenever ~ attacks or blocks, (.+)$/, ['attacks', 'blocks']],
    [/^whenever ~ blocks, (.+)$/, ['blocks']],
    [/^whenever ~ deals combat damage to a player, (.+)$/, ['combatDamagePlayer']],
    [/^whenever ~ deals combat damage to a player or planeswalker, (.+)$/, ['combatDamagePlayer']],
    [/^at the beginning of your upkeep, (.+)$/, ['upkeep']],
    [/^at the beginning of your end step, (.+)$/, ['endStep']],
    [/^at the beginning of each end step, (.+)$/, ['endStepAny']],
    [/^at the beginning of combat on your turn, (.+)$/, ['beginCombat']],
    [/^whenever another creature you control dies, (.+)$/, ['allyDies']],
    [/^whenever (?:a|another) (?:nontoken )?creature you control dies, (.+)$/, ['allyDies']],
    [/^whenever (?:a|another) creature dies, (.+)$/, ['creatureDies']],
    [/^whenever one or more other creatures die, (.+?)(?:\. this ability triggers only once each turn)?$/, ['creatureDiesOnce']],
    [/^whenever ~ deals damage to an opponent, (.+)$/, ['combatDamagePlayer']],
    [/^whenever ~ or another creature enters from your graveyard, (.+)$/, ['allyEtbFromGY']],
    [/^whenever ~ or another creature dies, (.+)$/, ['creatureDies']],
    [/^whenever ~ or another creature you control dies, (.+)$/, ['allyDies']],
    [/^whenever another creature (?:you control )?enters(?: the battlefield)?(?: under your control)?, (.+)$/, ['allyEtb']],
    [/^whenever ~ or another creature (?:you control )?enters(?: the battlefield)?(?: under your control)?, (.+)$/, ['allyEtb', 'etb']],
    [/^whenever you gain life, (.+)$/, ['gainLife']],
    [/^whenever you cast a noncreature spell, (.+)$/, ['castNoncreature']],
    [/^whenever you cast an instant or sorcery spell, (.+)$/, ['castInstSorc']],
    [/^whenever a player casts an instant or sorcery spell, (.+)$/, ['anyCastInstSorc']],
    [/^whenever you draw a card, (.+)$/, ['youDraw']],
    [/^whenever you draw your second card each turn, (.+)$/, ['secondDraw']],
    [/^whenever an opponent draws a card, they lose (\w+) life$/, ['oppDrawLose']],
    [/^whenever a land (?:you control )?enters(?: the battlefield)?(?: under your control)?, (.+)$/, ['landfall']],
    [/^landfall — whenever a land you control enters, (.+)$/, ['landfall']],
    [/^whenever one or more creatures you control deal combat damage to a player, (.+?)(?:\. this ability triggers only once each turn)?$/, ['alliesDamagePlayer']],
    [/^whenever a creature you control deals combat damage to a player, (.+)$/, ['allyDamagePlayer']],
    [/^whenever equipped creature deals combat damage to a player, (.+)$/, ['equippedDamagePlayer']],
    [/^whenever equipped creature dies, (.+)$/, ['equippedDies']],
    [/^whenever an equipment (?:you control )?enters(?: the battlefield)?(?: under your control)?, (.+)$/, ['equipEtb']],
    [/^whenever you cast a spell, (.+)$/, ['castSpell'], { spellFilter: 'any' }],
    [/^whenever you cast a creature spell, (.+)$/, ['castSpell'], { spellFilter: 'creature' }],
    [/^whenever you cast a historic spell, (.+)$/, ['castSpell'], { spellFilter: 'historic' }],
    [/^whenever you cast an artifact spell, (.+)$/, ['castSpell'], { spellFilter: 'artifact' }],
    [/^whenever you cast an enchantment spell, (.+)$/, ['castSpell'], { spellFilter: 'enchantment' }],
    [/^whenever you cast a colorless spell, (.+)$/, ['castSpell'], { spellFilter: 'colorless' }],
    [/^whenever you cast a multicolored spell, (.+)$/, ['castSpell'], { spellFilter: 'multicolored' }],
    [/^whenever you cast a white spell, (.+)$/, ['castSpell'], { spellFilter: 'W' }],
    [/^whenever you cast a blue spell, (.+)$/, ['castSpell'], { spellFilter: 'U' }],
    [/^whenever you cast a black spell, (.+)$/, ['castSpell'], { spellFilter: 'B' }],
    [/^whenever you cast a red spell, (.+)$/, ['castSpell'], { spellFilter: 'R' }],
    [/^whenever you cast a green spell, (.+)$/, ['castSpell'], { spellFilter: 'G' }],
    [/^whenever you cast your second spell each turn, (.+)$/, ['secondSpell']],
    [/^whenever an opponent casts a spell, (.+)$/, ['oppCastSpell']],
    [/^at the beginning of (?:each upkeep|each player's upkeep), (.+)$/, ['upkeepAny']],
    [/^at the beginning of each opponent's upkeep, (.+)$/, ['oppUpkeep']],
    [/^at the beginning of (?:the end step|each player's end step), (.+)$/, ['endStepAny']],
    [/^whenever you attack, (.+)$/, ['youAttack']],
    [/^whenever a creature you control attacks, (.+)$/, ['allyAttacks']],
    [/^whenever (?:a|another) nontoken creature you control enters(?: the battlefield)?, (.+)$/, ['allyEtb'], { nontoken: true }],
    [/^whenever a legendary creature you control enters(?: the battlefield)?, (.+)$/, ['allyEtb'], { legendary: true }],
    [/^whenever a creature you control enters(?: the battlefield)?, (.+)$/, ['allyEtb', 'etb']],
    [/^whenever (?:an|another) enchantment (?:you control )?enters(?: the battlefield)?(?: under your control)?, (.+)$/, ['enchEtb'], { other: true }],
    [/^whenever ~ or another enchantment (?:you control )?enters(?: the battlefield)?(?: under your control)?, (.+)$/, ['enchEtb']],
    [/^whenever (?:an|another) artifact (?:you control )?enters(?: the battlefield)?(?: under your control)?, (.+)$/, ['artifactEtb'], { other: true }],
    [/^whenever a creature an opponent controls dies, (.+)$/, ['creatureDies'], { oppCreature: true }],
    [/^whenever ~ is dealt damage, (.+)$/, ['dealtDamage']],
    [/^when ~ becomes monstrous, (.+)$/, ['monstrous']],
    [/^when(?:ever)? ~ exploits a creature, (.+)$/, ['exploits']],
    [/^when ~ is turned face up, (.+)$/, ['turnedUp']],
    [/^whenever the ring tempts you, (.+)$/, ['ringTempts']],
    [/^whenever ~ or another ally (?:creature )?you control enters(?: the battlefield)?, (.+)$/, ['allyEtb', 'etb'], { subtype: 'Ally' }]
  ];

  // Hand-written fixes for cards whose wording the parser can't fully understand.
  const OVERRIDES = {
    // ----- FINAL FANTASY: Sephiroth -----
    'Sephiroth, Fabled SOLDIER': d => {
      d.kw = new Set(); // flying is on the back face only
      d.abilities = [
        { trig: 'etb', effects: [{ e: 'sacDraw' }], text: 'Whenever Sephiroth enters or attacks, you may sacrifice another creature. If you do, draw a card.' },
        { trig: 'attacks', effects: [{ e: 'sacDraw' }], text: 'Whenever Sephiroth enters or attacks, you may sacrifice another creature. If you do, draw a card.' },
        { trig: 'creatureDies', other: true, effects: [{ e: 'drainOpp', n: 1, countTransform: true }], text: 'Whenever another creature dies, target opponent loses 1 life and you gain 1 life. The fourth time this resolves in a turn, transform Sephiroth.' }];
      d.notes = [];
      const backText = 'Flying\nSuper Nova — As this creature transforms into Sephiroth, One-Winged Angel, you get an emblem with "Whenever a creature dies, target opponent loses 1 life and you gain 1 life."\nWhenever Sephiroth attacks, you may sacrifice any number of other creatures. If you do, draw that many cards.';
      d.back = Object.assign({}, d, {
        name: 'Sephiroth, One-Winged Angel', power: 5, toughness: 5, kw: new Set(['flying']), onTransform: 'supernova', notes: [], support: 'full', text: backText,
        subtypes: ['Avatar', 'Angel', 'Nightmare'],
        raw: Object.assign({}, d.raw, { n: 'Sephiroth, One-Winged Angel', o: backText, p: '5', tg: '5', t: 'Legendary Creature — Avatar Angel Nightmare',
          img: d.raw.img && d.raw.img.replace('/front/', '/back/'), art: d.raw.art && d.raw.art.replace('/front/', '/back/') }),
        abilities: [{ trig: 'attacks', effects: [{ e: 'sacDraw', any: true }], text: 'Whenever Sephiroth attacks, you may sacrifice any number of other creatures. If you do, draw that many cards.' }] });
      delete d.back.back;
    },
    "Sephiroth, Planet's Heir": d => {
      d.abilities = [
        { trig: 'etb', effects: [{ e: 'oppTeamPump', p: -2, t: -2 }], text: 'When Sephiroth enters, creatures your opponents control get -2/-2 until end of turn.' },
        { trig: 'creatureDies', oppCreature: true, effects: [{ e: 'counters', n: 1, tgt: 'self' }], text: 'Whenever a creature an opponent controls dies, put a +1/+1 counter on Sephiroth.' }];
      d.notes = [];
    },
    'Sephiroth, Fallen Hero': d => {
      d.abilities = [{ trig: 'attacks', optional: true, effects: [{ e: 'jenova' }], target: { kind: 'permanent', types: ['creature'] }, text: 'Jenova Cells — Whenever Sephiroth attacks, you may put a cell counter on target creature. Until end of turn, each modified creature you control has base power and toughness 7/5.' }];
      d.gyAbility = { cost: '{3}', sacModified: true, effects: [{ e: 'reunion' }], text: 'The Reunion — {3}, Sacrifice a modified creature: Return Sephiroth from your graveyard to the battlefield tapped.' };
      d.notes = [];
    },
    // ----- FINAL FANTASY Commander: "Limit Break" (Cloud, Ex-SOLDIER) -----
    'Cloud, Ex-SOLDIER': d => {
      d.abilities = [
        { trig: 'etb', effects: [{ e: 'attachTo' }], target: { kind: 'permanent', types: ['equipment'], you: true, upTo: true }, text: 'When Cloud enters, attach up to one target Equipment you control to it.' },
        { trig: 'attacks', effects: [{ e: 'cloudAttack' }], text: 'Whenever Cloud attacks, draw a card for each equipped attacking creature you control. Then if Cloud has power 7 or greater, create two Treasure tokens.' }];
      d.notes = [];
    },
    'Tifa, Martial Artist': d => {
      d.kw.add('melee');
      d.abilities = [{ trig: 'alliesDamagePlayer', minPower: 7, batch: true, effects: [{ e: 'tifa' }], text: "Whenever one or more creatures you control with power 7 or greater deal combat damage to a player, untap all creatures you control. If it's the first combat phase of your turn, there is an additional combat phase after this phase." }];
      d.notes = [];
    },
    'Cid, Freeflier Pilot': d => {
      d.spellDiscount = { subtypes: ['Equipment', 'Vehicle'], n: 1 };
      d.abilities = d.abilities.filter(a => !a.act).concat([{ static: 'selfKwMyTurn', kw: ['flying'] },
        { act: true, cost: { mana: '{2}', tap: true }, effects: [{ e: 'regrow', tgt: 'T' }], target: { kind: 'gycard', types: [], subtypes: ['Equipment', 'Vehicle'] }, text: '{2}, {T}: Return target Equipment or Vehicle card from your graveyard to your hand.' }]);
      d.abilities = d.abilities.filter((a, i, arr) => !(a.static === 'selfKwMyTurn' && arr.findIndex(b => b.static === 'selfKwMyTurn') !== i));
      d.notes = [];
    },
    "Cloud's Limit Break": d => {
      const tapped = { kind: 'permanent', types: ['creature'], tapped: true };
      d.spell = { tiered: true, modes: [
        { text: 'Cross-Slash — {0} — Destroy target tapped creature.', addCost: '', effects: [{ e: 'destroy', tgt: 'T' }], target: tapped },
        { text: 'Blade Beam — {1} — Destroy any number of target tapped creatures with different controllers.', addCost: '{1}', effects: [{ e: 'destroyEach' }], target: Object.assign({ count: 8 }, tapped) },
        { text: 'Omnislash — {3}{W} — Destroy all tapped creatures.', addCost: '{3}{W}', effects: [{ e: 'destroyAll', tapped: true, types: ['creature'], desc: 'tapped creatures', ai: 5 }] }] };
      d.notes = [];
    },
    'Elena, Turk Recruit': d => {
      d.abilities = [
        { trig: 'etb', effects: [{ e: 'regrow', tgt: 'T' }], target: { kind: 'gycard', types: [], historic: true, nonSubtype: 'Assassin' }, text: 'When Elena enters, return target non-Assassin historic card from your graveyard to your hand.' },
        { trig: 'castSpell', spellFilter: 'historic', effects: [{ e: 'counters', n: 1, tgt: 'self' }], text: 'Whenever you cast a historic spell, put a +1/+1 counter on Elena.' }];
      d.notes = [];
    },
    'Heidegger, Shinra Executive': d => {
      d.abilities = [
        { trig: 'beginCombat', effects: [{ e: 'pump', p: 'SOLDIERS', t: 0, kw: [], tgt: 'T' }], target: { kind: 'permanent', types: ['creature'], you: true }, text: 'At the beginning of combat on your turn, target creature you control gets +X/+0 until end of turn, where X is the number of Soldiers you control.' },
        { trig: 'endStep', effects: [{ e: 'heideggerTokens' }], text: 'At the beginning of your end step, create a 1/1 white Soldier token for each opponent who controls more creatures than you.' }];
      d.notes = [];
    },
    'Helitrooper': d => {
      d.equipDiscount = 2;
      d.abilities = [{ trig: 'attacks', effects: [{ e: 'pump', p: 0, t: 0, kw: ['flying'], tgt: 'T' }], target: { kind: 'permanent', types: ['creature'], you: true, attacking: true, other: true }, text: 'Whenever this creature attacks, another target attacking creature gains flying until end of turn.' }];
      d.notes = [];
    },
    'SOLDIER Military Program': d => {
      d.abilities = [{ trig: 'beginCombat', effects: [{ e: 'soldierProgram' }], text: 'At the beginning of combat on your turn, choose one (both if you control a commander): create a 1/1 Soldier; or +1/+1 counters on up to two Soldiers.' }];
      d.notes = [];
    },
    'Ultimate Magic: Holy': d => { d.foretell = '{2}{W}'; d.spell = { effects: [{ e: 'teamPump', p: 0, t: 0, kw: ['indestructible'] }, { e: 'preventSelfIfExile' }] }; d.notes = []; },
    'Ultimate Magic: Meteor': d => { d.foretell = '{5}{R}'; d.spell = { effects: [{ e: 'damageAll', n: 7, who: 'each creature' }, { e: 'meteorExile' }] }; d.notes = []; },
    "Lifestream's Blessing": d => { d.foretell = '{4}{G}'; d.spell = { greatestPower: true, effects: [{ e: 'draw', n: 'GREATESTPOWER', who: 'you' }, { e: 'gainIfExile', n: 'GREATESTPOWER', mult: 2 }] }; d.notes = []; },
    'Avalanche of Sector 7': d => {
      d.abilities = [{ static: 'basePower', n: 'OPPARTIFACTS' }, { trig: 'oppArtifactActivate', effects: [{ e: 'pingActivator' }], text: 'Whenever an opponent activates an ability of an artifact they control, Avalanche of Sector 7 deals 1 damage to that player.' }];
      d.notes = []; d.support = 'full';
    },
    'Cait Sith, Fortune Teller': d => { d.abilities = [{ trig: 'beginCombat', effects: [{ e: 'caitSith' }], text: 'Lucky Slots — At the beginning of combat on your turn, scry 1, then exile the top card of your library. You may play that card this turn. Target creature you control gets +X/+0, where X is its mana value.' }]; d.notes = []; },
    'Summon: Kujata': d => {
      d.abilities = [];
      d.saga = { final: 3, chapters: { 1: [{ e: 'kujata1' }], 2: [{ e: 'kujata2' }], 3: [{ e: 'kujata3' }] }, texts: { 1: 'I — Lightning — 3 damage to each of up to two target creatures.', 2: "II — Ice — Up to three target creatures can't block this turn.", 3: 'III — Fire — Discard a card, then draw two. Deals damage equal to the discarded card\'s mana value to each opponent.' } };
      d.notes = [];
    },
    'Vincent, Vengeful Atoner': d => {
      d.abilities = [
        { trig: 'alliesDamagePlayer', batch: true, effects: [{ e: 'counters', n: 1, tgt: 'self' }], text: 'Whenever one or more creatures you control deal combat damage to a player, put a +1/+1 counter on Vincent.' },
        { trig: 'combatDamagePlayer', effects: [{ e: 'vincent' }], text: "Chaos — Whenever Vincent deals combat damage to an opponent, it deals that much damage to each other opponent if Vincent's power is 7 or greater." }];
      d.notes = [];
    },
    'Yuffie, Materia Hunter': d => {
      d.ninjutsu = '{1}{R}';
      d.abilities = [{ trig: 'etb', effects: [{ e: 'yuffie' }], target: { kind: 'permanent', types: ['artifact'], nonTypes: ['creature'], opp: true }, text: 'When Yuffie enters, gain control of target noncreature artifact for as long as you control Yuffie. Then you may attach an Equipment you control to Yuffie.' }];
      d.notes = [];
    },
    'Bugenhagen, Wise Elder': d => { d.notes = d.notes.filter(n => !/^Condition ignored/.test(n)); d.abilities.forEach(a => { if (a.trig === 'upkeep') a.cond = { k: 'ctrlPower', n: 7 }; }); },
    'Professor Hojo': d => { d.hojo = true; d.abilities = [{ trig: 'creatureTargeted', once: true, effects: [{ e: 'draw', n: 1, who: 'you' }], text: 'Whenever one or more creatures you control become the target of an activated ability, draw a card. This ability triggers only once each turn.' }]; d.notes = []; },
    'Summoning Materia': d => { d.castTopCreatures = true; d.grantMana = ['G']; d.abilities = d.abilities.filter(a => a.equip).concat([{ static: 'attached', p: 2, t: 2, kw: ['vigilance'] }]); d.notes = []; },
    'Aerith, Last Ancient': d => {
      d.abilities = [{ trig: 'endStep', cond: { k: 'gainedLife', n: 1 }, effects: [{ e: 'aerith' }], target: { kind: 'gycard', types: ['creature'] }, text: 'Raise — At the beginning of your end step, if you gained life this turn, return target creature card from your graveyard to your hand. If you gained 7 or more life this turn, return it to the battlefield instead.' }];
      d.notes = [];
    },
    'Barret, Avalanche Leader': d => {
      d.abilities = [
        { trig: 'equipEtb', effects: [{ e: 'token', n: 1, p: 2, t: 2, colors: ['R'], sub: ['Rebel'], kw: [] }], text: 'Avalanche! — Whenever an Equipment you control enters, create a 2/2 red Rebel creature token.' },
        { trig: 'beginCombat', effects: [{ e: 'barret' }], text: 'At the beginning of combat on your turn, attach up to one target Equipment you control to target Rebel you control.' }];
      d.notes = [];
    },
    'Red XIII, Proud Warrior': d => { d.abilities = d.abilities.filter(a => a.trig === 'etb').concat([{ static: 'modifiedKw', kw: ['vigilance', 'trample'] }]); d.notes = d.notes.filter(n => !/modified/.test(n)); },
    'Conformer Shuriken': d => {
      d.abilities = d.abilities.filter(a => a.equip || a.static).concat([{ trig: 'equippedAttacks', effects: [{ e: 'shuriken' }], target: { kind: 'permanent', types: ['creature'], opp: true }, text: 'Equipped creature has "Whenever this creature attacks, tap target creature defending player controls. If that creature has greater power than this creature, put +1/+1 counters on this creature equal to the difference."' }]);
      d.notes = [];
    },
    'Wrecking Ball Arm': d => {
      d.abilities = d.abilities.filter(a => a.equip).concat([{ static: 'attachedBase', p: 7, t: 7 }, { static: 'attached', p: 0, t: 0, kw: ['evadePower2'] },
        { act: true, equip: true, sorcery: true, cost: { mana: '{3}' }, effects: [{ e: 'attach' }], target: { kind: 'permanent', types: ['creature'], you: true, legendary: true }, text: 'Equip legendary creature {3}' }]);
      d.notes = [];
    },
    'Bronze Guardian': d => { d.wardOthers = true; d.abilities = d.abilities.filter(a => !/power is equal/.test(a.text || '')).concat([{ static: 'basePower', n: 'ARTIFACTS' }]); d.notes = []; },
    'Clever Concealment': d => { d.kw.add('convoke'); d.spell = { effects: [{ e: 'phaseOut', ai: 0 }], target: { kind: 'permanent', nonTypes: ['land'], types: [], you: true, count: 30 } }; d.notes = []; },
    'Puresteel Paladin': d => { d.puresteel = true; d.abilities = [{ trig: 'equipEtb', optional: true, effects: [{ e: 'draw', n: 1, who: 'you' }], text: 'Whenever an Equipment you control enters, you may draw a card.' }]; d.notes = []; },
    'Unfinished Business': d => { d.spell = { effects: [{ e: 'unfinished' }], target: { kind: 'gycard', types: ['creature'] } }; d.notes = []; },
    'Vanquish the Horde': d => { d.costReducer = 'creaturesOnBF'; d.notes = d.notes.filter(n => !/less to cast/.test(n)); },
    'Chaos Warp': d => { d.spell = { effects: [{ e: 'chaosWarp' }], target: { kind: 'permanent', types: [] } }; d.notes = []; },
    'Hellkite Tyrant': d => {
      d.abilities = [{ trig: 'combatDamagePlayer', effects: [{ e: 'tyrant' }], text: 'Whenever this creature deals combat damage to a player, gain control of all artifacts that player controls.' },
        { trig: 'upkeep', cond: { k: 'artifacts20' }, effects: [{ e: 'winGame' }], text: 'At the beginning of your upkeep, if you control twenty or more artifacts, you win the game.' }];
      d.notes = [];
    },
    'Professional Face-Breaker': d => {
      d.abilities = [{ trig: 'alliesDamagePlayer', batch: true, effects: [{ e: 'treasure', n: 1, kind: 'treasure' }], text: 'Whenever one or more creatures you control deal combat damage to a player, create a Treasure token.' },
        { act: true, cost: { mana: '', sacPerm: ['treasure'] }, effects: [{ e: 'impulse', why: 'Face-Breaker' }], text: 'Sacrifice a Treasure: Exile the top card of your library. You may play that card this turn.' }];
      d.notes = [];
    },
    'Decimate': d => { d.castCond = { k: 'decimate' }; d.spell = { effects: [{ e: 'decimate', ai: 6 }], multi: ['artifact', 'creature', 'enchantment', 'land'].map(t => ({ kind: 'permanent', types: [t], raw: 'target ' + t })) }; ok(d); },
    'Armory Automaton': d => {
      const ab = { effects: [{ e: 'attachAnyToSelf' }], text: 'Whenever Armory Automaton enters or attacks, you may attach any number of target Equipment to it.' };
      d.abilities = [Object.assign({ trig: 'etb' }, ab), Object.assign({ trig: 'attacks' }, ab), { static: 'selfPT', n: 'EQUIPPED_SELF' }];
      d.abilities = d.abilities.filter(a => a.static !== 'selfPT');
      d.notes = d.notes.filter(n => !/attach any number/.test(n));
    },
    "Champion's Helm": d => { d.abilities = d.abilities.filter(a => a.equip || (a.static === 'attached' && a.p)).concat([{ static: 'attached', p: 0, t: 0, kw: ['hexproof'], legendaryOnly: true }]); d.notes = []; },
    "Hero's Heirloom": d => { d.abilities = d.abilities.filter(a => a.equip || (a.static === 'attached' && a.p)).concat([{ static: 'attached', p: 0, t: 0, kw: ['trample', 'haste'], legendaryOnly: true }]); d.notes = []; },
    "Conqueror's Flail": d => { d.flail = true; d.abilities = d.abilities.filter(a => a.equip).concat([{ static: 'attached', p: 0, t: 0, n: 'COLORS', kw: [] }]); d.notes = []; },
    'Inspiring Statuary': d => { d.statuary = true; d.notes = []; },
    "Bonders' Enclave": d => { d.abilities.forEach(a => { if (a.act && !a.mana) a.cond = { k: 'ctrlPower', n: 4 }; }); d.notes = d.notes.filter(n => !/draw a card/.test(n)); if (!d.abilities.some(a => a.act && !a.mana)) d.abilities.push({ act: true, cost: { mana: '{3}', tap: true }, cond: { k: 'ctrlPower', n: 4 }, effects: [{ e: 'draw', n: 1, who: 'you' }], text: '{3}, {T}: Draw a card. Activate only if you control a creature with power 4 or greater.' }); },
    'Scavenger Grounds': d => { d.abilities = d.abilities.filter(a => a.mana).concat([{ act: true, cost: { mana: '{2}', tap: true, sacPerm: ['desert'] }, effects: [{ e: 'exileAllGY' }], text: '{2}, {T}, Sacrifice a Desert: Exile all graveyards.' }]); d.notes = []; },
    'Zack Fair': d => { d.etbCounters = 1; d.abilities = [{ act: true, cost: { mana: '{1}', sacSelf: true }, effects: [{ e: 'zack' }], target: { kind: 'permanent', types: ['creature'], you: true, other: true }, text: "{1}, Sacrifice Zack Fair: Target creature you control gains indestructible until end of turn. Put Zack Fair's counters on that creature and attach an Equipment that was attached to Zack Fair to that creature." }]; d.notes = []; },
    'Dispatch': d => { d.spell = { effects: [{ e: 'dispatch' }], target: { kind: 'permanent', types: ['creature'] } }; d.notes = []; },
    'Secret Rendezvous': d => { d.spell = { effects: [{ e: 'bothDraw', n: 3 }], target: { kind: 'player', opp: true } }; d.notes = []; },
    'Furious Rise': d => { d.abilities = [{ trig: 'endStep', cond: { k: 'ctrlPower', n: 4 }, effects: [{ e: 'impulse', until: 'forever', group: 'furious', why: 'Furious Rise' }], text: 'At the beginning of your end step, if you control a creature with power 4 or greater, exile the top card of your library. You may play that card until you exile another card with Furious Rise.' }]; d.notes = []; },
    'Vandalblast': d => { d.overload = { cost: '{4}{R}', short: "each artifact you don't control", effects: [{ e: 'destroyAll', types: ['artifact'], opp: true, desc: "artifacts you don't control", ai: 4 }] }; d.notes = []; },
    'Colossus Hammer': d => { d.abilities = d.abilities.filter(a => a.equip).concat([{ static: 'attached', p: 10, t: 10, kw: ['loseflying'] }]); d.notes = []; },
    "Explorer's Scope": d => { d.abilities = d.abilities.filter(a => a.equip).concat([{ trig: 'equippedAttacks', effects: [{ e: 'scope' }], text: 'Whenever equipped creature attacks, look at the top card of your library. If it\'s a land card, you may put it onto the battlefield tapped.' }]); d.notes = []; },
    "Hero's Blade": d => { d.abilities = d.abilities.filter(a => a.equip || a.static).concat([{ trig: 'allyEtb', legendary: true, optional: true, effects: [{ e: 'attachSelfTo' }], text: "Whenever a legendary creature you control enters, you may attach Hero's Blade to it." }]); d.notes = []; },
    'Mask of Memory': d => { d.abilities = d.abilities.filter(a => a.equip || a.static).concat([{ trig: 'equippedDamagePlayer', optional: true, effects: [{ e: 'draw2discard1' }], text: 'Whenever equipped creature deals combat damage to a player, you may draw two cards. If you do, discard a card.' }]); d.notes = []; },
    'Skullclamp': d => { d.abilities = d.abilities.filter(a => a.equip || a.static).concat([{ trig: 'equippedDies', effects: [{ e: 'draw', n: 2, who: 'you' }], text: 'Whenever equipped creature dies, draw two cards.' }]); d.notes = []; },
    'Austere Command': d => { if (d.spell) { d.spell.chooseN = 2; d.spell.modes = [
      { text: 'Destroy all artifacts.', effects: [{ e: 'destroyAll', types: ['artifact'], desc: 'artifacts' }] },
      { text: 'Destroy all enchantments.', effects: [{ e: 'destroyAll', types: ['enchantment'], desc: 'enchantments' }] },
      { text: 'Destroy all creatures with mana value 3 or less.', effects: [{ e: 'destroyAllMV', max: 3 }] },
      { text: 'Destroy all creatures with mana value 4 or greater.', effects: [{ e: 'destroyAllMV', min: 4 }] }]; } d.notes = []; },
    // ----- FINAL FANTASY starter kit (Cloud / Sephiroth decks) -----
    'Cloud, Planet\'s Champion': d => { d.abilities = [{ static: 'selfKwMyTurn', equipped: true, kw: ['double strike', 'indestructible'] }]; d.equipDiscount = 2; d.notes = []; },
    'Slash of Light': d => { d.spell = { effects: [{ e: 'damage', n: 'CREATURES_EQUIP', tgt: 'T' }], target: { kind: 'permanent', types: ['creature'] } }; d.notes = []; },
    'Judgment Bolt': d => { d.spell = { effects: [{ e: 'judgment' }], target: { kind: 'permanent', types: ['creature'] } }; d.notes = []; },
    "G'raha Tia": d => { const ab = { once: true, onceKey: 'allagan', effects: [{ e: 'draw', n: 1, who: 'you' }], text: 'The Allagan Eye — Whenever one or more other creatures and/or artifacts you control die, draw a card. Once each turn.' }; d.abilities = [Object.assign({ trig: 'allyDies' }, ab), Object.assign({ trig: 'artifactDies' }, ab)]; d.notes = []; },
    'Rosa, Resolute White Mage': d => { d.abilities = [{ trig: 'beginCombat', effects: [{ e: 'counters', n: 1, tgt: 'T' }, { e: 'pump', p: 0, t: 0, kw: ['lifelink'], tgt: 'T' }], target: { kind: 'permanent', types: ['creature'], you: true }, text: 'At the beginning of combat on your turn, put a +1/+1 counter on target creature you control. It gains lifelink until end of turn.' }]; d.notes = []; },
    'Beatrix, Loyal General': d => { d.abilities = [{ trig: 'beginCombat', effects: [{ e: 'attachAll' }], target: { kind: 'permanent', types: ['creature'], you: true }, text: 'At the beginning of combat on your turn, attach any number of Equipment you control to target creature you control.' }]; d.notes = []; },
    'Item Shopkeep': d => { d.abilities = [{ trig: 'youAttack', effects: [{ e: 'shopkeep' }], text: 'Whenever you attack, an attacking equipped creature gains menace until end of turn.' }]; d.notes = []; },
    'Barret Wallace': d => { d.abilities = [{ trig: 'attacks', effects: [{ e: 'damage', n: 'EQUIPPED', tgt: 'DEF' }], text: 'Whenever Barret Wallace attacks, it deals damage equal to the number of equipped creatures you control to defending player.' }]; d.notes = []; },
    'White Mage\'s Staff': d => {
      d.abilities = d.abilities.filter(a => a.trig === 'etb' || a.equip);
      d.abilities.push({ static: 'attached', p: 1, t: 1, kw: [] }, { trig: 'equippedAttacks', effects: [{ e: 'gain', n: 1 }], text: 'Whenever equipped creature attacks, you gain 1 life.' });
      d.notes = [];
    },
    'Magitek Scythe': d => {
      d.abilities = d.abilities.filter(a => a.equip || a.static);
      d.abilities.push({ trig: 'etb', optional: true, effects: [{ e: 'attach' }, { e: 'pump', p: 0, t: 0, kw: ['first strike'], tgt: 'T' }], target: { kind: 'permanent', types: ['creature'], you: true }, text: 'When this Equipment enters, you may attach it to target creature you control. It gains first strike until end of turn.' });
      d.notes = []; d.abilities.forEach(a => { if (a.trig === 'etb') { a.effects[1].kw.push('mustbeblocked'); a.text = 'When this Equipment enters, you may attach it to target creature you control. It gains first strike until end of turn and must be blocked this turn if able.'; } });
    },
    'Al Bhed Salvagers': d => {
      const ab = { effects: [{ e: 'drainOpp', n: 1 }], text: 'Whenever this creature or another creature or artifact you control dies, target opponent loses 1 life and you gain 1 life.' };
      d.abilities = [Object.assign({ trig: 'dies' }, ab), Object.assign({ trig: 'allyDies' }, ab), Object.assign({ trig: 'artifactDies' }, ab)];
      d.notes = [];
    },
    'Shinra Reinforcements': d => { d.abilities = [{ trig: 'etb', effects: [{ e: 'mill', n: 3, who: 'you' }, { e: 'gain', n: 3 }], text: 'When this creature enters, mill three cards and you gain 3 life.' }]; d.notes = []; },
    'Seymour Flux': d => { d.abilities = [{ trig: 'upkeep', effects: [{ e: 'seymour' }], text: 'At the beginning of your upkeep, you may pay 1 life. If you do, draw a card and put a +1/+1 counter on Seymour Flux.' }]; d.notes = []; },
    'Deadly Embrace': d => { d.spell = { effects: [{ e: 'destroy', tgt: 'T' }, { e: 'draw', n: 'DIEDTHISTURN', who: 'you' }], target: { kind: 'permanent', types: ['creature'], opp: true } }; d.notes = []; },
    'Ultimecia, Temporal Threat': d => { d.abilities = [{ trig: 'etb', effects: [{ e: 'tapOpps' }], text: 'When Ultimecia enters, tap all creatures your opponents control.' }, { trig: 'allyDamagePlayer', effects: [{ e: 'draw', n: 1, who: 'you' }], text: 'Whenever a creature you control deals combat damage to a player, draw a card.' }]; d.notes = []; },
    'Terra, Herald of Hope': d => {
      d.abilities = [
        { trig: 'beginCombat', effects: [{ e: 'mill', n: 2, who: 'you' }, { e: 'pump', p: 0, t: 0, kw: ['flying'], tgt: 'self' }], text: 'Trance — At the beginning of combat on your turn, mill two cards. Terra gains flying until end of turn.' },
        { trig: 'combatDamagePlayer', optional: true, payCost: '{2}', effects: [{ e: 'reanimate', tgt: 'T', tapped: true }], target: { kind: 'gycard', types: ['creature'], powerMax: 3 }, text: 'Whenever Terra deals combat damage to a player, you may pay {2}. When you do, return target creature card with power 3 or less from your graveyard to the battlefield tapped.' }
      ];
      d.notes = []; d.support = 'full';
    },
    'Krenko, Mob Boss': d => { d.abilities = [{ act: true, cost: { tap: true, mana: '' }, effects: [{ e: 'krenko' }], text: '{T}: Create X 1/1 red Goblin tokens, where X is the number of Goblins you control.' }]; d.notes = []; d.support = 'full'; },
    'Ghalta, Primal Hunger': d => { d.costReducer = 'ghalta'; d.notes = []; d.support = 'full'; },
    'Prossh, Skyraider of Kher': d => {
      d.abilities = [{ trig: 'cast', effects: [{ e: 'token', n: 'MANASPENT', p: 0, t: 1, colors: ['R'], sub: ['Kobold'], kw: [] }], text: 'When you cast Prossh, create X 0/1 Kobolds.' },
        { act: true, cost: { mana: '', sacCreature: 'other' }, effects: [{ e: 'pump', p: 1, t: 0, kw: [], tgt: 'self' }], text: 'Sacrifice another creature: Prossh gets +1/+0 until end of turn.' }];
      d.notes = []; d.support = 'full';
    },
    'Sheoldred, the Apocalypse': d => { d.notes = []; d.support = 'full'; },
    'Crackling Doom': d => { d.spell = { effects: [{ e: 'damageAll', n: 2, who: 'each opponent' }, { e: 'edict', who: 'eachOpp', biggest: true }] }; d.notes = []; d.support = 'full'; },
    'Stitch Together': d => { d.spell = { effects: [{ e: 'regrow', tgt: 'T', threshold: true }], target: { kind: 'gycard', types: ['creature'] } }; d.notes = []; d.support = 'full'; },
    'Rejoin the Fight': d => { d.spell = { effects: [{ e: 'mill', n: 3, who: 'you' }, { e: 'reanimateWorst' }] }; d.notes = []; d.support = 'full'; },
    'Snort': d => { d.spell = { effects: [{ e: 'snort' }] }; d.notes = []; d.support = 'full'; },
    'Big Score': d => { d.addlCost = { discard: 1 }; d.spell = { effects: [{ e: 'draw', n: 2, who: 'you' }, { e: 'treasure', kind: 'treasure', n: 2 }] }; d.notes = []; d.support = 'full'; },
    'Celes, Rune Knight': d => {
      d.abilities = [{ trig: 'etb', effects: [{ e: 'draw', n: 1, who: 'you' }], text: 'When Celes enters, draw a card (simplified: discard none, draw one).' },
        { trig: 'allyEtbFromGY', effects: [{ e: 'counters', n: 1, tgt: 'team' }], text: 'Whenever other creatures enter from a graveyard, put a +1/+1 counter on each creature you control.' }];
      d.notes = ['Discard-and-redraw is simplified to "draw a card".']; d.support = 'partial';
    },
    'Kefka, Dancing Mad': d => { d.abilities = [{ static: 'indestructibleMyTurn' }]; d.notes = ['End step ability (casting exiled spells) is not simulated.']; d.support = 'partial'; },
    'Niv-Mizzet, Parun': d => { d.notes = []; d.support = 'full'; },
    'Espers to Magicite': d => { d.spell = { effects: [{ e: 'exileOppGY' }] }; d.notes = ['Token copy of an exiled creature is not simulated.']; d.support = 'partial'; },
    'Gray Merchant of Asphodel': d => { d.abilities = [{ trig: 'etb', effects: [{ e: 'graymerchant' }], text: 'When this enters, each opponent loses X life where X is your devotion to black. You gain that much.' }]; d.notes = []; d.support = 'full'; },
    'Fireball': d => { d.spell = { effects: [{ e: 'damageSplit', even: true, n: 'X', tgt: 'T' }], target: { kind: 'any', count: 99 } }; d.perTarget = 1; ok(d); },
    'Dragon\'s Hoard': d => { d.abilities = d.abilities.filter(a => a.mana).concat([{ trig: 'allyEtb', subtype: 'Dragon', effects: [{ e: 'goldCounter' }], text: 'Whenever a Dragon you control enters, put a gold counter on this artifact.' }, { act: true, cost: { mana: '', tap: true, rmCounter: 'gold' }, effects: [{ e: 'draw', n: 1, who: 'you' }], text: '{T}, Remove a gold counter: Draw a card.' }]); ok(d); },
    'Trailblazer\'s Boots': d => { d.abilities.find(a => a.static === 'attached').kw = ['landwalk:nonbasic']; ok(d); },
    'Nine Lives': d => { d.nineLives = true; d.abilities = [{ trig: 'leaves', effects: [{ e: 'loseGame' }], text: 'When this enchantment leaves the battlefield, you lose the game.' }]; ok(d); },
    'Midnight Snack': d => { d.abilities = [{ trig: 'endStep', cond: { k: 'attackedThisTurn' }, effects: [{ e: 'treasure', kind: 'food', n: 1 }], text: 'Raid — At the beginning of your end step, if you attacked this turn, create a Food token.' }, { act: true, cost: { mana: '{2}{B}', sacSelf: true }, effects: [{ e: 'lose', n: 'LIFEGAINED', who: 'T' }], target: { kind: 'player', opp: true }, text: '{2}{B}, Sacrifice this enchantment: Target opponent loses X life, where X is the amount of life you gained this turn.' }]; ok(d); },
    'Rent Is Due': d => { d.abilities = [{ trig: 'endStep', effects: [{ e: 'rentIsDue' }], text: 'At the beginning of your end step, you may tap two untapped creatures and/or Treasures you control. If you do, draw a card. Otherwise, sacrifice this enchantment.' }]; ok(d); },
    'Anger': d => { d.gyTeamKw = { land: 'Mountain', kw: 'haste' }; ok(d); },
    'Goblin Guide': d => { d.abilities = [{ trig: 'attacks', effects: [{ e: 'goblinGuide' }], text: "Whenever this creature attacks, defending player reveals the top card of their library. If it's a land card, that player puts it into their hand." }]; ok(d); },
    'Pegasus Courser': d => { d.abilities = [{ trig: 'attacks', effects: [{ e: 'pump', p: 0, t: 0, kw: ['flying'], tgt: 'T' }], target: { kind: 'permanent', types: ['creature'], attacking: true, other: true, raw: 'another attacking creature' }, text: 'Whenever this creature attacks, another target attacking creature gains flying until end of turn.' }]; ok(d); },
    'Thundermaw Hellkite': d => { d.abilities = [{ trig: 'etb', effects: [{ e: 'thundermaw' }], text: 'When this creature enters, it deals 1 damage to each creature with flying your opponents control. Tap those creatures.' }]; ok(d); },
    'Gogo, Mysterious Mime': d => { d.abilities = [{ trig: 'beginCombat', optional: true, effects: [{ e: 'gogo', tgt: 'T' }], target: { kind: 'permanent', types: ['creature'], you: true, other: true, raw: 'another creature you control' }, text: 'At the beginning of combat on your turn, you may have Gogo become a copy of another target creature you control until end of turn. If you do, both get +2/+0, gain haste and attack this turn if able.' }]; ok(d); },
    'Mog, Moogle Warrior': d => { d.abilities = [{ trig: 'endStep', effects: [{ e: 'mogDance' }], text: 'Dance — At the beginning of your end step, each player may discard a card, then draws a card if they did. A creature card: you create a 1/2 Moogle with lifelink. A noncreature card: +1/+1 counter on each Moogle you control.' }]; ok(d); },
    'Setzer, Wandering Gambler': d => { d.abilities = [{ trig: 'etb', effects: [{ e: 'blackjack' }], text: 'When Setzer enters, create The Blackjack, a legendary 3/3 Vehicle token with flying and crew 2.' },
      { trig: 'allyDamagePlayer', subtype: 'Vehicle', effects: [{ e: 'flipCoin' }], text: 'Whenever a Vehicle you control deals combat damage to a player, flip a coin.' },
      { trig: 'coinWin', effects: [{ e: 'tappedTreasures', n: 2 }], text: 'Whenever you win a coin flip, create two tapped Treasure tokens.' }]; ok(d); },
    'Strago and Relm': d => { d.abilities = [{ act: true, sorcery: true, cost: { mana: '{2}{R}', tap: true }, effects: [{ e: 'sketchLore' }], target: { kind: 'player', opp: true, raw: 'an opponent' }, text: 'Sketch and Lore — {2}{R}, {T}: Target opponent exiles cards from the top of their library until they exile an instant, sorcery, or creature card. You may cast that card without paying its mana cost. A creature cast this way gains haste and is sacrificed at the next end step. Activate only as a sorcery.' }]; ok(d); },
    'Ruinous Ultimatum': d => { d.spell = { effects: [{ e: 'wrath', kind: 'destroy', what: 'nonland permanents your opponents control' }] }; d.notes = []; d.support = 'full'; },
    'Thragtusk': d => { d.abilities = [{ trig: 'etb', effects: [{ e: 'gain', n: 5 }] }, { trig: 'leaves', effects: [{ e: 'token', n: 1, p: 3, t: 3, colors: ['G'], sub: ['Beast'], kw: [] }] }]; ok(d); },
    'Dark Ritual': d => { d.spell = { effects: [{ e: 'addMana', mana: ['B', 'B', 'B'] }] }; d.notes = []; d.support = 'full'; },
    'Mulldrifter': d => { d.abilities = [{ trig: 'etb', effects: [{ e: 'draw', n: 2, who: 'you' }] }]; d.evoke = '{2}{U}'; ok(d); },
    'Wurmcoil Engine': d => { d.abilities = [{ trig: 'dies', effects: [{ e: 'token', n: 1, p: 3, t: 3, colors: [], sub: ['Phyrexian', 'Wurm'], kw: ['deathtouch'], artifact: true }, { e: 'token', n: 1, p: 3, t: 3, colors: [], sub: ['Phyrexian', 'Wurm'], kw: ['lifelink'], artifact: true }] }]; d.notes = []; d.support = 'full'; },
    'Siegfried, Famed Swordsman': d => { d.abilities = [{ trig: 'etb', effects: [{ e: 'mill', n: 3, who: 'you' }, { e: 'counters', n: 'GYCREATURES2', tgt: 'self' }], text: 'When Siegfried enters, mill three cards, then put X +1/+1 counters on it (X = twice the creature cards in your graveyard).' }]; d.notes = []; d.support = 'full'; },
    'Gau, Feral Youth': d => { d.abilities = [{ trig: 'attacks', effects: [{ e: 'counters', n: 1, tgt: 'self' }] }, { trig: 'endStepAny', cond: 'gyLeft', effects: [{ e: 'damageAll', n: 'POWER', who: 'each opponent' }], text: 'At each end step, if a card left your graveyard this turn, Gau deals damage equal to its power to each opponent.' }]; d.notes = []; d.support = 'full'; },
    'General Leo Cristophe': d => { d.abilities = [{ trig: 'etb', effects: [{ e: 'reanimate', tgt: 'T' }, { e: 'counters', n: 'CREATURES', tgt: 'self' }], target: { kind: 'gycard', types: ['creature'], mvMax: 3 }, text: 'When Leo enters, return up to one creature card with MV 3 or less from your graveyard to the battlefield, then put a +1/+1 counter on Leo for each creature you control.' }]; d.notes = []; d.support = 'full'; },
    'Cyan, Vengeful Samurai': d => { d.costReducer = 'cyan'; d.abilities = [{ trig: 'gyLeave', batch: true, text: 'Whenever one or more creature cards leave your graveyard, put a +1/+1 counter on Cyan.', effects: [{ e: 'counters', n: 1, tgt: 'self' }] }]; d.notes = []; d.support = 'full'; },
    'The Warring Triad': d => { d.triad = true; d.abilities = d.abilities.filter(a => a.mana); d.abilities.push({ mana: true, cost: { tap: true, mana: '', mill: 1 }, any: true, amount: 1, text: '{T}, Mill a card: Add one mana of any color.' }); d.notes = []; d.support = 'full'; },
    'Edgar, Master Machinist': d => { d.abilities = [{ trig: 'attacks', effects: [{ e: 'pump', p: 'MAXARTMV', t: 0, kw: [], tgt: 'self' }] }]; d.notes = ['Casting artifacts from your graveyard is not simulated.']; d.support = 'partial'; },
    'Flayer of the Hatebound': d => { d.abilities = [{ trig: 'allyEtbFromGY', selfToo: true, effects: [{ e: 'flayer' }], target: { kind: 'any' }, text: 'Whenever Flayer or another creature enters from your graveyard, that creature deals damage equal to its power to any target.' }]; d.notes = []; d.support = 'full'; },
    'Sepulchral Primordial': d => { d.abilities = [{ trig: 'etb', effects: [{ e: 'eachOppReanimate' }], text: "When this creature enters, for each opponent, you may put up to one target creature card from that player's graveyard onto the battlefield under your control." }]; ok(d); },
    'Rise of the Dark Realms': d => { d.spell = { effects: [{ e: 'massReanimate' }] }; d.notes = []; d.support = 'full'; },
    'Tragic Arrogance': d => { d.spell = { effects: [{ e: 'tragic' }] }; ok(d); },
    'Combustible Gearhulk': d => { d.abilities = [{ trig: 'etb', effects: [{ e: 'gearhulk' }] }]; d.notes = []; d.support = 'full'; },
    'Coin of Fate': d => { d.abilities = [{ trig: 'etb', effects: [{ e: 'surveil', n: 1 }], text: 'When this artifact enters, surveil 1.' }, { act: true, cost: { mana: '{3}{W}', tap: true, sacSelf: true }, sorcery: false, effects: [{ e: 'coinOfFate' }, { e: 'monarch' }], text: '{3}{W}, {T}, Exile two creature cards from your graveyard, Sacrifice this artifact: An opponent chooses one of them to go to the bottom of your library; the other returns to the battlefield tapped. You become the monarch.' }]; ok(d); },
    'Umaro, Raging Yeti': d => { d.notes = d.notes.filter(n => !/random/.test(n)); },
    'Morbid Opportunist': d => { d.notes = []; d.support = 'full'; },
    'Craterhoof Behemoth': d => { d.abilities = [{ trig: 'etb', effects: [{ e: 'teamPump', p: 'CREATURES', t: 'CREATURES', kw: ['trample'] }] }]; d.notes = []; d.support = 'full'; },
    'Avenger of Zendikar': d => { d.abilities = [{ trig: 'etb', effects: [{ e: 'token', n: 'LANDS', p: 0, t: 1, colors: ['G'], sub: ['Plant'], kw: [] }] }, { trig: 'landfall', effects: [{ e: 'counters', n: 1, tgt: 'plants' }] }]; d.notes = []; d.support = 'full'; },
    'Elvish Archdruid': d => { d.notes = []; d.support = 'full'; },
    'Kokusho, the Evening Star': d => { d.abilities = [{ trig: 'dies', effects: [{ e: 'drainEach', n: 5 }] }]; d.notes = []; d.support = 'full'; }
  };

  // ---- Revival Trance (Final Fantasy VI precon + upgrades): exact rules for every card ----
  const ok = d => { d.notes = []; d.support = 'full'; };
  Object.assign(OVERRIDES, {
    // ---- cards in the put-together decks (js/data/homebrew.js) ----
    'Floodpits Drowner': d => {
      d.abilities = d.abilities.filter(a => a.trig).concat([{ act: true, cost: { mana: '{1}{U}', tap: true }, sorcery: false, effects: [{ e: 'tuckBoth' }], target: { kind: 'permanent', types: ['creature'], stunned: true }, text: '{1}{U}, {T}: Shuffle this creature and target creature with a stun counter on it into their owners\' libraries.' }]); ok(d);
    },
    // ---- cards in the Cloud and Sephiroth starter decks and their upgrades ----
    'Danitha, Sword of Hope': d => { d.abilities = [{ trig: 'castSpell', castTest: 'equipOrMine', once: true, effects: [{ e: 'draw', n: 1, who: 'you' }], text: 'Whenever you cast an Equipment spell or a spell that targets a creature you control, draw a card. This ability triggers only once each turn.' }]; ok(d); },
    'Patriot, Young Avenger': d => { d.abilities = [{ static: 'anthem', other: true, ifEquipped: true, p: 1, t: 0, kw: [] }]; ok(d); },
    'Captain America, Steve Rogers': d => { d.abilities = [{ trig: 'attacks', effects: [{ e: 'counters', n: 1, tgt: 'T' }, { e: 'pump', p: 0, t: 0, kw: ['indestructible'], tgt: 'T' }], target: { kind: 'permanent', types: ['creature'], you: true, other: true }, text: 'Whenever Captain America attacks, put a +1/+1 counter on another target creature you control. That creature gains indestructible until end of turn.' }]; ok(d); },
    "Hawkeye's Bow": d => { d.abilities.push({ trig: 'equippedTapped', effects: [{ e: 'damageAll', n: 1, who: 'each opponent' }], text: 'Whenever equipped creature becomes tapped, it deals 1 damage to each opponent.' }); ok(d); },
    "Medic's Kitesail": d => { d.abilities.push({ static: 'attached', p: 1, t: 0, kw: ['flying'] }, { trig: 'equippedAttacks', effects: [{ e: 'gain', n: 1 }], text: 'Whenever equipped creature attacks, you gain 1 life.' }); ok(d); },
    'Fate of the Sun-Cryst': d => { d.tappedDiscount = 2; ok(d); },
    'Suplex': d => { d.spell = { modes: [
      { text: 'Suplex deals 3 damage to target creature. If that creature would die this turn, exile it instead.', ok: true, effects: [{ e: 'damage', n: 3, tgt: 'T', exileDies: true }], target: { kind: 'permanent', types: ['creature'] } },
      { text: 'Exile target artifact.', ok: true, effects: [{ e: 'exile', tgt: 'T' }], target: { kind: 'permanent', types: ['artifact'] } }] }; ok(d); },
    'Lightning, Security Sergeant': d => { d.abilities = [{ trig: 'combatDamagePlayer', effects: [{ e: 'impulse', until: 'forever', whileSrc: true, why: 'Lightning, Security Sergeant' }], text: 'Whenever Lightning deals combat damage to a player, exile the top card of your library. You may play that card for as long as you control Lightning.' }]; ok(d); },
    'Sahagin': d => { d.abilities = [{ trig: 'castNoncreature', castTest: 'mana4', effects: [{ e: 'counters', n: 1, tgt: 'self' }, { e: 'pump', p: 0, t: 0, kw: ['unblockable'], tgt: 'self' }], text: 'Whenever you cast a noncreature spell, if at least four mana was spent to cast it, put a +1/+1 counter on this creature and it can\'t be blocked this turn.' }]; ok(d); },
    'Retrieve the Esper': d => { d.spell = { effects: [{ e: 'retrieve' }] }; ok(d); },
    "Relm's Sketching": d => { d.spell = { effects: [{ e: 'copyToken', tgt: 'T' }], target: { kind: 'permanent', types: ['artifact', 'creature', 'land'] } }; ok(d); },
    "Shambling Cie'th": d => { d.abilities = d.abilities.filter(a => a.trig !== 'castNoncreature').concat([{ trig: 'gyCastNoncreature', optional: true, payCost: '{B}', effects: [{ e: 'selfToHand' }], text: 'Whenever you cast a noncreature spell, you may pay {B}. If you do, return this card from your graveyard to your hand.' }]); ok(d); },
    "Banon, the Returners' Leader": d => {
      d.pray = true;
      d.abilities = [{ trig: 'youAttack', effects: [{ e: 'payDiscardDraw', pay: '{1}' }], text: 'Whenever you attack, you may pay {1} and discard a card. If you do, draw a card.' }];
      ok(d);
    },
    'Key to the City': d => {
      d.abilities = [
        { act: true, cost: { mana: '', tap: true, discard: 1 }, effects: [{ e: 'pump', p: 0, t: 0, kw: ['unblockable'], tgt: 'T' }], target: { kind: 'permanent', types: ['creature'] }, text: '{T}, Discard a card: Up to one target creature can\'t be blocked this turn.' },
        { trig: 'untapped', optional: true, payCost: '{2}', effects: [{ e: 'draw', n: 1, who: 'you' }], text: 'Whenever this artifact becomes untapped, you may pay {2}. If you do, draw a card.' }];
      ok(d);
    },
    'Locke, Treasure Hunter': d => {
      d.kw.add('lockeEvasion');
      d.abilities = [{ trig: 'attacks', effects: [{ e: 'lockeMug' }], text: 'Mug — Whenever Locke attacks, each player mills a card. If a land card was milled this way, create a Treasure token. Until end of turn, you may cast a spell from among those cards.' }];
      ok(d);
    },
    'Madame Hydra, Reanimated': d => {
      d.abilities = [{ static: 'selfPT', n: 'GYCREATURES' },
        { trig: 'etb', effects: [{ e: 'mill', n: 2, who: 'you' }], text: 'Whenever Madame Hydra enters or attacks, mill two cards.' },
        { trig: 'attacks', effects: [{ e: 'mill', n: 2, who: 'you' }], text: 'Whenever Madame Hydra enters or attacks, mill two cards.' }];
      ok(d);
    },
    'Too Evil to Stay Dead': d => {
      d.teamwork = 4;
      d.spell = { effects: [{ e: 'reanimate', tgt: 'T' }], target: { kind: 'gycard', types: ['creature'], mvMax: 4 } };
      d.teamworkTarget = { kind: 'gycard', types: ['creature'] };
      ok(d);
    },
    'Shadow, Mysterious Assassin': d => {
      d.abilities = [{ trig: 'combatDamagePlayer', effects: [{ e: 'shadowThrow' }], text: 'Throw — Whenever Shadow deals combat damage to a player, you may sacrifice another nonland permanent. If you do, draw two cards and each opponent loses life equal to its mana value.' }];
      ok(d);
    },
    "Ultimo, Civilization's End": d => {
      d.abilities = [{ trig: 'etb', effects: [{ e: 'edict', who: 'eachOpp' }], text: 'When Ultimo enters, each opponent sacrifices a creature of their choice.' }];
      d.handAbility = { cost: '{2}{B}', effects: [{ e: 'edict', who: 'eachOpp' }], text: '{2}{B}, Discard this card: Each opponent sacrifices a creature of their choice.' };
      ok(d);
    },
    'Celes, Rune Knight': d => {
      d.abilities = [{ trig: 'etb', effects: [{ e: 'celesLoot' }], text: 'When Celes enters, discard any number of cards, then draw that many cards plus one.' },
        { trig: 'allyEnterGY', batch: true, effects: [{ e: 'counters', n: 1, tgt: 'team' }], text: 'Whenever one or more other creatures you control enter, if one or more of them entered from a graveyard or was cast from a graveyard, put a +1/+1 counter on each creature you control.' }];
      ok(d);
    },
    'Edgar, Master Machinist': d => {
      d.edgar = true;
      d.abilities = [{ trig: 'attacks', effects: [{ e: 'pump', p: 'MAXARTMV', t: 0, kw: [], tgt: 'self' }], text: 'Tools — Whenever Edgar attacks, it gets +X/+0 until end of turn, where X is the greatest mana value among artifacts you control.' }];
      ok(d);
    },
    'M.O.D.O.K.': d => {
      d.abilities = [{ act: true, cost: { mana: '', life: 3 }, myTurn: true, effects: [{ e: 'connive' }], text: 'Mental Organism — Pay 3 life: M.O.D.O.K. connives. Activate only during your turn.' },
        { static: 'oppCreatures', p: -1, t: -1 }];
      ok(d);
    },
    "Interceptor, Shadow's Hound": d => {
      d.abilities = [{ static: 'anthem', filter: 'assassins', p: 0, t: 0, kw: ['menace'] }];
      d.gyAttackTrig = { optional: true, payCost: '{2}{B}', legendary: true, effects: [{ e: 'returnAttacking' }], text: 'Whenever you attack with one or more legendary creatures, you may pay {2}{B}. If you do, return this card from your graveyard to the battlefield tapped and attacking.' };
      ok(d);
    },
    'Palace Jailer': d => {
      d.abilities = [{ trig: 'etb', effects: [{ e: 'monarch' }], text: 'When this creature enters, you become the monarch.' },
        { trig: 'etb', effects: [{ e: 'jailerExile' }], target: { kind: 'permanent', types: ['creature'], opp: true }, text: 'When this creature enters, exile target creature an opponent controls until an opponent becomes the monarch.' }];
      ok(d);
    },
    'Summon: Esper Valigarmanda': d => {
      d.saga = { final: 4, chapters: { 1: [{ e: 'valiExile' }], 2: [{ e: 'valiCast' }], 3: [{ e: 'valiCast' }], 4: [{ e: 'valiCast' }] } };
      d.abilities = [];
      ok(d);
    },
    'Archfiend of Depravity': d => {
      d.abilities = [{ trig: 'oppEndStep', effects: [{ e: 'archfiend' }], text: "At the beginning of each opponent's end step, that player chooses up to two creatures they control, then sacrifices the rest." }];
      ok(d);
    },
    'General Leo Cristophe': d => { d.abilities = [{ trig: 'etb', effects: [{ e: 'reanimate', tgt: 'T' }, { e: 'counters', n: 'CREATURES', tgt: 'self' }], target: { kind: 'gycard', types: ['creature'], mvMax: 3, upTo: true }, text: 'When Leo enters, return up to one target creature card with mana value 3 or less from your graveyard to the battlefield. Then put a +1/+1 counter on Leo for each creature you control.' }]; ok(d); },
    'Sabin, Master Monk': d => { d.blitz = { cost: '{2}{R}{R}', discard: 1, fromGY: true }; d.abilities = []; ok(d); },
    'Thor, God of Thunder': d => {
      d.abilities = [{ trig: 'etb', effects: [{ e: 'thorExile' }], target: { kind: 'gycard', types: ['instant', 'sorcery'], subtypes: ['Equipment'] }, text: 'When Thor enters, exile target Equipment, instant, or sorcery card from your graveyard. Until the end of your next turn, you may play that card.' },
        { trig: 'castNoncreature', effects: [{ e: 'damage', n: 'SPELLMV', tgt: 'T' }], target: { kind: 'any' }, text: "Whenever you cast a noncreature spell, Thor deals damage equal to that spell's mana value to any target." }];
      ok(d);
    },
    'H.E.R.B.I.E. Scout Unit': d => { d.abilities = [{ trig: 'etb', effects: [{ e: 'draw', n: 1, who: 'you' }, { e: 'herbieLand' }], text: 'When this creature enters, draw a card, then you may put a land card from your hand onto the battlefield tapped.' }]; ok(d); },
    'Angel of the Ruins': d => { d.abilities = [{ trig: 'etb', effects: [{ e: 'exile', tgt: 'ALL' }], target: { kind: 'permanent', types: ['artifact', 'enchantment'], count: 2 }, text: 'When this creature enters, exile up to two target artifacts and/or enchantments.' }]; ok(d); },
    'Kefka, Dancing Mad': d => {
      d.abilities = [{ static: 'indestructibleMyTurn' },
        { trig: 'endStep', effects: [{ e: 'kefka' }], text: "At the beginning of your end step, exile a card at random from each opponent's graveyard. You may cast any number of spells from among cards exiled this way without paying their mana costs. Then each player who owns a spell you cast this way loses life equal to its mana value." }];
      ok(d);
    },
    'Paramecia Coloniex': d => {
      d.abilities = [{ trig: 'etb', effects: [{ e: 'mill', n: 3, who: 'you' }], text: 'When this creature enters, mill three cards.' },
        { trig: 'dies', effects: [{ e: 'parameciaTop' }], text: 'When this creature dies, you may exile it. When you do, put target creature card from your graveyard on top of your library.' }];
      ok(d);
    },
    'Espers to Magicite': d => { d.spell = { effects: [{ e: 'espers' }] }; ok(d); },
    'Legions to Ashes': d => { d.spell = { effects: [{ e: 'exile', tgt: 'T', sameNameTokens: true }], target: { kind: 'permanent', nonTypes: ['land'], types: [], opp: true } }; ok(d); },
    // ---- new pulls (December 2026 swaps) ----
    'Prophesied End': d => { d.spell = { effects: [{ e: 'prophesied', tgt: 'T' }], target: { kind: 'permanent', types: ['creature'] } }; ok(d); },
    'Wrath of the Bloodmane': d => { d.costReducer = 'legendCreature'; ok(d); },
    'Fateshaper Aspirant': d => {
      d.abilities = [{ trig: 'etb', text: 'When this creature enters, choose one — • Return target legendary card from your graveyard to your hand. • Put a +1/+1 counter on target creature. It gains vigilance and indestructible until end of turn.', modes: [
        { text: 'Return target legendary card from your graveyard to your hand.', effects: [{ e: 'regrow', tgt: 'T' }], target: { kind: 'gycard', legendary: true } },
        { text: 'Put a +1/+1 counter on target creature. It gains vigilance and indestructible until end of turn.', effects: [{ e: 'counters', n: 1, tgt: 'T' }, { e: 'pump', p: 0, t: 0, kw: ['vigilance', 'indestructible'], tgt: 'T' }], target: { kind: 'permanent', types: ['creature'] } }
      ] }];
      ok(d);
    },
    'Your Fate Ends Here': d => { d.spell = { effects: [{ e: 'destroy', tgt: 'T' }, { e: 'surveil', n: 1 }], target: { kind: 'permanent', types: ['creature', 'planeswalker'], mvMin: 3 } }; ok(d); },
    'Rejoin the Fight': d => { d.spell = { effects: [{ e: 'mill', n: 3, who: 'you' }, { e: 'rejoin' }] }; ok(d); },
    "Kingpin's Enforcers": d => { d.abilities = [{ act: true, cost: { mana: '{2}{B}', sacPerm: ['artifact', 'creature'] }, effects: [{ e: 'draw', n: 1, who: 'you' }], text: '{2}{B}, Sacrifice an artifact or creature: Draw a card.' }]; ok(d); },
    'The Falcon, Airship Restored': d => {
      d.abilities = [{ trig: 'combatDamagePlayer', effects: [{ e: 'falconSac' }], text: 'Whenever The Falcon deals combat damage to a player, you may sacrifice it. When you do, return target creature card from your graveyard to the battlefield.' }];
      d.gyAbility = { cost: '{4}{B}', effects: [{ e: 'returnSelf', tapped: true }], text: '{4}{B}: Return this card from your graveyard to the battlefield tapped.' };
      ok(d);
    },
    'Demolition Field': d => {
      d.abilities = [{ mana: true, cost: { mana: '', tap: true }, produce: ['C'], amount: 1, combo: true, text: '{T}: Add {C}.' },
        { act: true, cost: { mana: '{2}', tap: true, sacSelf: true }, effects: [{ e: 'demolition' }], target: { kind: 'permanent', types: ['land'], nonBasic: true, opp: true }, text: "{2}, {T}, Sacrifice this land: Destroy target nonbasic land an opponent controls. That land's controller may search their library for a basic land card, put it onto the battlefield, then shuffle. You may search your library for a basic land card, put it onto the battlefield, then shuffle." }];
      ok(d);
    },
    'Path of Ancestry': d => { d.abilities.forEach(a => { if (a.mana) a.pathScry = true; }); ok(d); },
    'Exotic Orchard': d => { d.abilities = [{ mana: true, cost: { mana: '', tap: true }, any: true, exotic: true, amount: 1, text: '{T}: Add one mana of any color that a land an opponent controls could produce.' }]; ok(d); },
    'The Warring Triad': d => { d.triad = true; d.abilities = [{ mana: true, cost: { tap: true, mana: '', mill: 1 }, any: true, amount: 1, text: '{T}, Mill a card: Target player adds one mana of any color.' }]; ok(d); }
  });

  const cache = {};
  function def(name) {
    if (cache[name]) return cache[name];
    const r = raw(name);
    if (!r) return null;
    const d = build(r);
    cache[name] = d;
    return d;
  }

  // ---------- newer-set mechanics ----------
  // Every creature type in the card library (changelings have all of them).
  let CREATURE_TYPES = null;
  function allCreatureTypes() {
    if (CREATURE_TYPES) return CREATURE_TYPES;
    const s = new Set();
    for (const r of (window.LIBRARY_RAW || [])) if (/Creature|Kindred|Tribal/.test(r[3]) && r[3].includes(' — ')) r[3].split(' — ')[1].split(' ').forEach(t => t && s.add(t));
    ['Aura', 'Equipment', 'Vehicle', 'Saga', 'Class', 'Case', 'Room', 'Shrine', 'Curse', 'Food', 'Treasure', 'Clue', 'Blood', 'Gold', 'Powerstone', 'Incubator', 'Map', 'Role', 'Plains', 'Island', 'Swamp', 'Mountain', 'Forest', 'Spacecraft', 'Planet', 'Background', 'Junk', 'Mount'].forEach(t => { if (t !== 'Mount') s.delete(t); });
    return (CREATURE_TYPES = [...s]);
  }
  const NUMW = n => ['zero', 'one', 'two', 'three', 'four', 'five', 'six'][n] || String(n);
  const COSTUP = s => s.toUpperCase();
  // One keyword. Returns replacement lines ([] when it only sets a flag or adds a ready-made ability), or null if unknown.
  function mechPart(p, d) {
    let m;
    if (p === 'changeling') { d.changeling = true; return []; }
    if (p === 'skulk') { d.kw.add('skulk'); return []; }
    if (p === 'riot') { d.riot = true; return []; }
    if (p === 'jump-start') { d.jumpStart = true; return []; }
    if (p === 'rebound') { d.rebound = true; return []; }
    if (p === 'daybound') { d.daybound = true; return []; }
    if (p === 'storied') { d.storied = true; return []; }
    if (p === 'nightbound') { d.nightbound = true; return []; }
    if ((m = p.match(/^disturb (\{[^ ]+\})$/))) { d.disturb = COSTUP(m[1]); return []; }
    if (p === 'extort') { d.abilities.push({ trig: 'castSpell', spellFilter: 'any', optional: true, payCost: '{W/B}', effects: [{ e: 'drainEach', n: 1 }], text: 'Extort — Whenever you cast a spell, you may pay {W/B}. If you do, each opponent loses 1 life and you gain that much life.' }); return []; }
    if (p === 'evolve') { d.abilities.push({ trig: 'allyEtb', evolve: true, effects: [{ e: 'counters', n: 1, tgt: 'self' }], text: 'Evolve — Whenever a creature you control enters, if it has greater power or toughness than this creature, put a +1/+1 counter on this creature.' }); return []; }
    if (p === 'mentor') { d.abilities.push({ trig: 'attacks', effects: [{ e: 'mentor' }], text: 'Mentor — Whenever this creature attacks, put a +1/+1 counter on target attacking creature with lesser power.' }); return []; }
    if (p === 'training') { d.abilities.push({ trig: 'attacks', effects: [{ e: 'training' }], text: 'Training — Whenever this creature attacks with another creature with greater power, put a +1/+1 counter on this creature.' }); return []; }
    if (p === 'exploit') { d.abilities.push({ trig: 'etb', effects: [{ e: 'exploit' }], text: 'Exploit — When this creature enters, you may sacrifice a creature.' }); return []; }
    if ((m = p.match(/^toxic (\d+)$/))) { d.toxic = (d.toxic || 0) + +m[1]; return []; }
    if ((m = p.match(/^afterlife (\d+)$/))) return [`when ~ dies, create ${NUMW(+m[1])} 1/1 white and black spirit creature token${+m[1] > 1 ? 's' : ''} with flying.`];
    if ((m = p.match(/^soulshift (\d+)$/))) return [`when ~ dies, you may return target spirit card with mana value ${m[1]} or less from your graveyard to your hand.`];
    if ((m = p.match(/^fabricate (\d+)$/))) { const n = +m[1]; d.abilities.push({ trig: 'etb', effects: [{ e: 'fabricate', n }], text: `Fabricate ${n} — When this creature enters, put ${n} +1/+1 counter${n > 1 ? 's' : ''} on it or create ${n} 1/1 colorless Servo artifact creature token${n > 1 ? 's' : ''}.` }); return []; }
    if ((m = p.match(/^backup (\d+)$/))) { d.backup = +m[1]; return []; }
    if ((m = p.match(/^mobilize (\d+|x)$/))) { const n = m[1] === 'x' ? 'POWER' : +m[1]; d.abilities.push({ trig: 'attacks', effects: [{ e: 'mobilize', n }], text: `Mobilize ${m[1].toUpperCase()} — Whenever this creature attacks, create ${m[1].toUpperCase()} tapped and attacking 1/1 red Warrior creature tokens. Sacrifice them at the beginning of the next end step.` }); return []; }
    if ((m = p.match(/^firebending (\d+)$/))) { const n = +m[1]; d.abilities.push({ trig: 'attacks', effects: [{ e: 'addMana', mana: Array(n).fill('R') }], text: `Firebending ${n} — Whenever this creature attacks, add ${'{R}'.repeat(n)}. This mana lasts until end of combat.` }); return []; }
    if ((m = p.match(/^devour (\d+)$/))) { d.devour = +m[1]; return []; }
    if ((m = p.match(/^dash (\{[^ ]+\})$/))) { d.dash = COSTUP(m[1]); return []; }
    if ((m = p.match(/^madness (\{[^ ]+\})$/))) { d.madness = COSTUP(m[1]); return []; }
    if ((m = p.match(/^mayhem (\{[^ ]+\})$/))) { d.mayhem = COSTUP(m[1]); return []; }
    if ((m = p.match(/^plot (\{[^ ]+\})$/))) { d.plot = COSTUP(m[1]); return []; }
    if ((m = p.match(/^warp (\{[^ ]+\})$/))) { d.warp = COSTUP(m[1]); return []; }
    if ((m = p.match(/^(morph|megamorph|disguise) (\{[^ ]+\})$/))) { d.morph = { cost: COSTUP(m[2]), mega: m[1] === 'megamorph', disguise: m[1] === 'disguise', word: m[1] }; return []; }
    if ((m = p.match(/^bestow (\{[^ ]+\})$/))) { d.bestow = COSTUP(m[1]); return []; }
    return null;
  }
  // One rules line. Returns replacement lines, or null to leave it alone.
  function expandMech(line, d) {
    let m;
    const l = line.trim().replace(/\.$/, '');
    // keyword lists like "flying, toxic 1" or "changeling"
    const parts = l.split(/,\s*/);
    if (parts.length && parts.some(p => /^(changeling|skulk|riot|jump-start|rebound|extort|evolve|mentor|training|exploit|toxic \d+|afterlife \d+|soulshift \d+|fabricate \d+|backup \d+|mobilize (?:\d+|x)|firebending \d+|devour \d+|daybound|nightbound|storied|(?:dash|madness|mayhem|plot|warp|disturb|morph|megamorph|disguise|bestow) \{.+)$/.test(p))) {
      const rest = [], out = [];
      for (const p of parts) { const r = mechPart(p, d); if (r) out.push(...r); else rest.push(p); }
      return (rest.length ? [rest.join(', ')] : []).concat(out);
    }
    if ((m = l.match(/^if ~ was kicked, it enters with (\w+) \+1\/\+1 counters? on it$/))) { d.kickCounters = num(m[1]); return []; }
    if (/^when ~ enters, attach it to target creature you control$/.test(l)) { d.abilities.push({ trig: 'etb', effects: [{ e: 'attach', tgt: 'T' }], target: { raw: 'target creature you control', kind: 'permanent', types: ['creature'], you: true }, text: 'When this Equipment enters, attach it to target creature you control.' }); return []; }
    if ((m = l.match(/^when ~ is put into a graveyard from the battlefield, (.+)$/))) { d.diesAsPerm = true; return [`when ~ dies, ${m[1]}.`]; }
    if ((m = l.match(/^~'s power and toughness are each equal to the number of (lands|creatures|cards in your hand|artifacts) you control$/)) || (m = l.match(/^~'s power and toughness are each equal to the number of (cards in your hand)$/))) {
      d.abilities.push({ static: 'basePower', both: true, n: { lands: 'LANDS', creatures: 'CREATURES', 'cards in your hand': 'HAND', artifacts: 'ARTIFACTS' }[m[1]] }); return [];
    }
    if ((m = l.match(/^~'s power is equal to the number of (lands|creatures|artifacts) you control$/))) { d.abilities.push({ static: 'basePower', n: { lands: 'LANDS', creatures: 'CREATURES', artifacts: 'ARTIFACTS' }[m[1]] }); return []; }
    if ((m = l.match(/^((?:\{[^}]+\})+): return this card from your graveyard to your hand$/))) { d.gyAbility = { cost: COSTUP(m[1]), effects: [{ e: 'selfToHand' }], text: `${COSTUP(m[1])}: Return this card from your graveyard to your hand.` }; return []; }
    if (/^you may play an additional land on each of your turns$/.test(l)) { d.abilities.push({ static: 'extraLand' }); return []; }
    if ((m = l.match(/^(?:threshold — )?~ gets \+(\d+)\/\+(\d+)(?: and has ([a-z ,]+?))? as long as (?:there are )?seven or more cards (?:are )?in your graveyard$/))) { d.abilities.push({ static: 'selfPTif', p: +m[1], t: +m[2], kw: m[3] ? m[3].split(/, | and /) : [], gy: 7 }); return []; }
    if (/^creatures with power less than ~'s power can't block it$/.test(l)) { d.kw.add('noBlockLess'); return []; }
    if (/^~ enters prepared$/.test(l)) { d.entersPrepared = true; return []; }
    if ((m = l.match(/^as ~ is turned face up, put (\w+) \+1\/\+1 counters? on it$/))) { d.faceUpCounters = num(m[1]); return []; }
    if (/^if it's neither day nor night, it becomes day as ~ enters$/.test(l)) { d.daybound = true; return []; }
    if (/^if ~ would be put into a graveyard from anywhere, exile it instead$/.test(l)) { d.exileIfGY = true; return []; }
    return null;
  }

  function build(r) {
    const tl = r.t.toLowerCase();
    const [left, right] = tl.split(' — ');
    const d = {
      name: r.n, raw: r, mc: r.mc, cost: parseCost(r.mc), cmc: r.cmc,
      types: left.split(' ').filter(x => ['creature', 'artifact', 'enchantment', 'instant', 'sorcery', 'land', 'planeswalker', 'battle', 'kindred', 'tribal'].includes(x)),
      legendary: left.includes('legendary'), basic: left.includes('basic'),
      subtypes: right ? r.t.split(' — ')[1].split(' ') : [],
      power: r.p != null ? (isNaN(+r.p) ? 0 : +r.p) : null,
      toughness: r.tg != null ? (isNaN(+r.tg) ? 0 : +r.tg) : null,
      loyalty: r.l != null ? +r.l : null,
      colors: r.c || [], identity: r.ci || [],
      kw: new Set((r.k || []).map(k => k.toLowerCase()).filter(k => KW.includes(k))),
      abilities: [], notes: [], spell: null, support: 'full', text: r.o
    };
    d.uncounterable = /can't be countered/.test((r.o || '').toLowerCase());
    d.isCreature = d.types.includes('creature');
    d.isLand = d.types.includes('land');
    d.isPermanent = !d.types.includes('instant') && !d.types.includes('sorcery');
    d.isInstant = d.types.includes('instant') || d.kw.has('flash');
    d.isAura = d.subtypes.includes('Aura');
    d.isEquipment = d.subtypes.includes('Equipment');
    if (d.isLand && d.basic) {
      const map = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G', Wastes: 'C' };
      const col = map[r.n] || 'C';
      d.abilities.push({ mana: true, cost: { tap: true, mana: '' }, choice: [col], amount: 1 });
      d.landColors = [col];
      d.support = 'full';
      return d;
    }

    const full = r.n.toLowerCase();
    const short = full.split(',')[0];
    let text = (r.o || '').toLowerCase().replace(/\([^)]*\)/g, '').replace(/−/g, '-');
    const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    text = text.replace(new RegExp(esc(full), 'g'), '~').replace(new RegExp('\\b' + esc(short) + '\\b', 'g'), '~')
      .replace(/\bthis (creature|artifact|enchantment|land|spell|permanent|equipment|aura|vehicle)\b/g, '~');
    // Join modal bullet lines with their header
    const rawLines = text.split('\n').map(x => x.trim()).filter(Boolean);
    const lines = [];
    for (const ln of rawLines) {
      if (ln.startsWith('•') && lines.length) lines[lines.length - 1] += '\n' + ln;
      else lines.push(ln);
    }

    // newer-set keywords: turn them into flags, ready-made abilities, or plain lines the parser below already reads
    for (let i = 0; i < lines.length; i++) { const ex = expandMech(lines[i], d); if (ex) { lines.splice(i, 1, ...ex); i += ex.length - 1; } }
    const spellLines = [];
    for (let line of lines) {
      line = line.trim();
      const exhaust = /^exhaust — /.test(line); // "Exhaust — ...": activate each exhaust ability only once
      // Ability words like "Trance — ..." or "Threshold — ..."
      line = line.replace(/^[a-z' ]+ — (?=(when|whenever|at the|\{))/, '');
      line = line.replace(/^[a-z' ]+ — (?=equip \{)/, ''); // "Murasame — Equip {5}"
      // "... and is a Samurai in addition to its other types" only changes creature types
      line = line.replace(/,? and is an? [a-z' ]+? in addition to its other types/, '').replace(/^(equipped creature gets [+-]\d+\/[+-]\d+), has ([a-z ,]+?),?\.?$/, '$1 and has $2');
      if (/^job select$/.test(line)) { d.abilities.push({ trig: 'etb', effects: [{ e: 'jobSelect' }], text: 'Job select — When this Equipment enters, create a 1/1 colorless Hero creature token, then attach this to it.' }); continue; }
      { const mt = line.match(/^during your turn, equipped creature has ([a-z ,]+)\.?$/); if (mt) { d.abilities.push({ static: 'attached', p: 0, t: 0, kw: mt[1].split(/, | and /), myTurn: true }); continue; } }
      { const mt = line.match(/^(?:[a-z' ]+ — )?during your turn, ~ has ([a-z ,]+)\.?$/); if (mt) { d.abilities.push({ static: 'selfKwMyTurn', kw: mt[1].split(/, | and /) }); continue; } }
      { const mt = line.match(/^~ gets \+1\/\+1 for each (equipment you control|noncreature, nonland card in your graveyard)\.?$/); if (mt) { d.abilities.push({ static: 'selfPT', n: /equipment/.test(mt[1]) ? 'EQUIPMENT' : 'GYNONCREATURE' }); continue; } }
      // keyword-only lines
      const kwParts = line.split(/,\s*|;\s*/).map(x => x.trim());
      if (kwParts.every(p => KW_RE.test(p))) {
        kwParts.forEach(p => {
          if (KW.includes(p) || p === 'persist' || p === 'undying') d.kw.add(p);
          else if (p === 'affinity for artifacts') d.costReducer = 'artifacts';
          else if (p === 'partner' || p === 'devoid') { /* deck building / colour only */ }
          else if (p === 'convoke' || p === 'unleash') { /* minor: cast normally */ }
          else if (/walk$/.test(p)) d.kw.add('landwalk:' + p.replace('walk', ''));
          else if (/^protection/.test(p)) { // "protection from Demons and from Dragons"
            p.replace(/^protection /, '').split(/,? and (?=from )|, (?=from )/).forEach(x => {
              if (/ (?:chosen|last chosen)|that |with |other than|source|until/.test(x) && !/everything/.test(x)) d.notes.push('Not simulated: protection ' + x); else d.kw.add('protection ' + x);
            });
          }
          else if (/^ward/.test(p)) {
            d.kw.add('ward'); let mw;
            if ((mw = p.match(/^ward ((?:\{[^}]+\})+)$/))) d.ward = { mana: mw[1].toUpperCase() };
            else if ((mw = p.match(/^ward—pay (\d+) life/))) d.ward = { life: +mw[1] };
            else if (/^ward—discard a card/.test(p)) d.ward = { discard: 1 };
            else if (/^ward—sacrifice a creature/.test(p)) d.ward = { sacCreature: 1 };
          }
          else if (/^equip \{(\d+)\}/.test(p)) d.abilities.push({ act: true, equip: true, sorcery: true, cost: { mana: '{' + p.match(/\d+/)[0] + '}' }, effects: [{ e: 'attach' }], target: { kind: 'permanent', types: ['creature'], you: true }, text: 'Equip ' + '{' + p.match(/\d+/)[0] + '}' });
          else if (p === 'enchant creature') d.enchant = 'creature';
        });
        continue;
      }
      let m;
      if ((m = line.match(/^equip \{(\d+)\}$/)) || (m = line.match(/^equip (\{\d+\})/))) {
        const c = m[1].startsWith('{') ? m[1] : '{' + m[1] + '}';
        d.abilities.push({ act: true, equip: true, sorcery: true, cost: { mana: c.toUpperCase() }, effects: [{ e: 'attach' }], target: { kind: 'permanent', types: ['creature'], you: true }, text: 'Equip ' + c });
        continue;
      }
      if (/^~ enters(?: the battlefield)? tapped\.?$/.test(line)) { d.etbTapped = true; continue; }
      if ((m = line.match(/^~ enters(?: the battlefield)? tapped unless you control an? ([a-z]+) or an? ([a-z]+)\.?$/))) { d.etbUnless = { types: [cap(m[1]), cap(m[2])] }; continue; }
      if (/^~ enters(?: the battlefield)? tapped unless you control two or more basic lands\.?$/.test(line)) { d.etbUnless = { basics: 2 }; continue; }
      if ((m = line.match(/^~ enters(?: the battlefield)? tapped unless (you control two or more other lands|you control two or fewer other lands|you control a basic land|you control a planeswalker|a player has (\d+) or less life|it's your turn)\.?$/))) {
        d.etbUnless = m[2] ? { lifeMax: +m[2] } : /more other/.test(m[1]) ? { othersMin: 2 } : /fewer other/.test(m[1]) ? { othersMax: 2 } : /basic/.test(m[1]) ? { basics: 1 } : /planeswalker/.test(m[1]) ? { planeswalker: true } : { myTurn: true };
        continue;
      }
      if ((m = line.match(/^~ enters(?: the battlefield)? tapped unless (.+?)\.?$/))) {
        const w = m[1]; let need;
        if (/^you have two or more opponents$/.test(w)) d.etbUnless = { opps: 2 };
        else if (/^your opponents control eight or more lands$/.test(w)) d.etbUnless = { oppLands: 8 };
        else if (/^it's your first, second, or third turn of the game$/.test(w)) d.etbUnless = { turnMax: 3 };
        else if ((need = parseCond(w))) d.etbUnless = { need };
        else d.notes.push('Condition ignored: ' + line);
        continue;
      }
      if ((m = line.match(/^as ~ enters(?: the battlefield)?, you may pay (\d+) life\. if you don't, (?:~|it) enters(?: the battlefield)? tapped\.?$/))) { d.etbPayLife = +m[1]; continue; }
      if ((m = line.match(/^buyback ((?:\{[^}]+\})+)\.?$/))) { d.buyback = m[1].toUpperCase(); continue; }
      if ((m = line.match(/^evoke (\{[^ ]+\})$/))) { d.evoke = m[1].toUpperCase(); continue; }
      if ((m = line.match(/^as ~ enters, you may reveal an? ([a-z]+) or ([a-z]+) card from your hand\. if you don't, ~ enters(?: the battlefield)? tapped\.?$/))) { d.etbReveal = [cap(m[1]), cap(m[2])]; continue; }
      if (/^as ~ enters, you may reveal/.test(line)) continue;
      if (/^you may look at the top card of your library any time/.test(line)) continue;
      if (/^you have no maximum hand size\.?$/.test(line)) { d.kw.add('nomaxhand'); continue; }
      if ((m = line.match(/^flashback (\{[^ ]+\})$/))) { d.flashback = m[1].toUpperCase(); continue; }
      if ((m = line.match(/^kicker (\{[^ ]+\})$/))) { d.kicker = m[1].toUpperCase(); continue; }
      if (/^(?:partner(?: with [^.]+)?|friends forever|doctor's companion|choose a background|~ can be your commander)\.?$/.test(line)) continue; // deck-building rules
      if ((m = line.match(/^echo (\{[^ ]+\})$/))) { d.echo = m[1].toUpperCase(); continue; }
      if ((m = line.match(/^bushido (\w+)$/))) { d.bushido = num(m[1]); continue; }
      if ((m = line.match(/^bloodthirst (\w+)$/))) { d.bloodthirst = num(m[1]); continue; }
      if ((m = line.match(/^enchant (land|creature you control|creature or vehicle|artifact|artifact or creature|permanent|nonland permanent|creature an opponent controls|planeswalker)$/))) { d.enchant = m[1]; d.enchantSpec = parseTarget('target ' + m[1]); continue; }
      if (/^as ~ enters(?: the battlefield)?, choose a creature type\.?$/.test(line)) { d.chooseType = true; continue; }
      if ((m = line.match(/^creatures you control of the chosen type get \+(\d+)\/\+(\d+)(?: and have ([a-z ,]+))?\.?$/))) { d.abilities.push({ static: 'anthem', filter: 'CHOSEN', p: +m[1], t: +m[2], kw: m[3] ? m[3].split(/, | and /) : [] }); continue; }
      if ((m = line.match(/^creature spells you cast of the chosen type cost \{(\d)\} less to cast\.?$/))) { d.typeDiscount = +m[1]; continue; }
      if ((m = line.match(/^foretell (\{[^ ]+\})$/))) { d.foretell = m[1].toUpperCase(); continue; }
      if ((m = line.match(/^overload (\{[^ ]+\})$/))) { d.overload = { cost: m[1].toUpperCase() }; continue; }
      if ((m = line.match(/^ninjutsu (\{[^ ]+\})$/))) { d.ninjutsu = m[1].toUpperCase(); continue; }
      if ((m = line.match(/^~ enters(?: the battlefield)? with (a|an|one|two|three|four|five|six|seven|eight|x|\d+) ([+-])1\/[+-]1 counters? on it\.?$/))) { if (m[2] === '+') d.etbCounters = num(m[1]); else d.etbMinus = num(m[1]); continue; }
      if ((m = line.match(/^~ enters(?: the battlefield)? with (a|an|one|two|three|four|five|\d+) charge counters? on it\.?$/))) { d.etbCharge = num(m[1]); continue; }
      if (/^~ can block only creatures with flying\.?$/.test(line)) { d.kw.add('blockFlyersOnly'); continue; }
      if ((m = line.match(/^~ can't be blocked by creatures with power (\w+) or less\.?$/))) { d.kw.add('noBlockPow:' + num(m[1])); continue; }
      if (/^(?:this spell|~) costs \{1\} less to cast for each creature on the battlefield\.?$/.test(line)) { d.costReducer = 'creaturesOnBF'; continue; }
      if (/^(?:this spell|~) costs \{1\} less to cast for each artifact you control\.?$/.test(line)) { d.costReducer = 'artifacts'; continue; }
      if ((m = line.match(/^(other )?creatures you control have ([a-z ,]+)\.?$/))) { d.abilities.push({ static: 'anthem', other: !!m[1], filter: null, color: null, p: 0, t: 0, kw: m[2].split(/, | and /) }); continue; }
      // Sagas: "I — ...", "II, III — ..."
      if (d.subtypes.includes('Saga') && (m = line.match(/^((?:i|ii|iii|iv|v|vi)(?:, (?:i|ii|iii|iv|v|vi))*) — (.+)$/s))) {
        const RN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6 };
        const pe = parseEffects(m[2].replace(/^[a-z' ]+ — /, ''));
        d.saga = d.saga || { final: 0, chapters: {}, targets: {}, texts: {} };
        m[1].split(', ').forEach(r => { const n = RN[r]; d.saga.chapters[n] = pe.effects; d.saga.targets[n] = pe.target; d.saga.texts[n] = line; d.saga.final = Math.max(d.saga.final, n); });
        if (!pe.ok) d.notes.push('Not simulated: ' + line);
        continue;
      }
      if ((m = line.match(/^unearth (\{[^ ]+\})$/))) { d.unearth = m[1].toUpperCase(); continue; }
      if ((m = line.match(/^(basic land|plains|island|swamp|mountain|forest)cycling (\{[^ ]+\})$/))) { d.cycling = { cost: m[2].toUpperCase(), land: m[1] }; continue; }
      if ((m = line.match(/^cycling (\{[^ ]+\})$/))) { d.cycling = { cost: m[1].toUpperCase() }; continue; }
      if ((m = line.match(/^crew (\d+)$/))) { d.crew = +m[1]; continue; }
      if (/^~ can't block\.?$/.test(line)) { d.kw.add('cantblock'); continue; }
      if (/^~ can't be blocked\.?$/.test(line)) { d.kw.add('unblockable'); continue; }
      if (/^~ can't be countered\.?$/.test(line)) { continue; }
      if (/^~ attacks each (?:combat|turn) if able\.?$/.test(line)) { d.kw.add('mustattack'); continue; }
      if (/^~ doesn't untap during your untap step\.?$/.test(line)) { d.kw.add('nountap'); continue; }
      // statics
      if ((m = line.match(/^(other )?(?:([a-z]+) )?creatures you control get \+(\d+)\/\+(\d+)(?: and have ([a-z ,]+))?\.?$/))) {
        d.abilities.push({ static: 'anthem', other: !!m[1], filter: m[2] && !COLORS[m[2]] ? m[2] : null, color: m[2] && COLORS[m[2]] ? COLORS[m[2]] : null, p: +m[3], t: +m[4], kw: m[5] ? m[5].split(/, | and /) : [] });
        continue;
      }
      if ((m = line.match(/^other ([a-z]+)s (?:you control )?get \+(\d+)\/\+(\d+)(?: and have ([a-z ,]+))?\.?$/))) {
        d.abilities.push({ static: 'anthem', other: true, filter: ({ allie: 'ally', elve: 'elf', dwarve: 'dwarf', wolve: 'wolf', werewolve: 'werewolf' })[m[1]] || m[1], p: +m[2], t: +m[3], kw: m[4] ? m[4].split(/, | and /) : [] });
        continue;
      }
      if ((m = line.match(/^(equipped|enchanted) creature gets ([+-]\d+)\/([+-]\d+)(?: and has ([a-z ,]+))?\.?$/))) {
        d.abilities.push({ static: 'attached', p: +m[2], t: +m[3], kw: m[4] ? m[4].split(/, | and /) : [] });
        continue;
      }
      if ((m = line.match(/^(equipped|enchanted) creature has ([a-z ,]+)\.?$/))) {
        d.abilities.push({ static: 'attached', p: 0, t: 0, kw: m[2].split(/, | and /) });
        continue;
      }
      if (/^enchanted creature can't attack or block/.test(line)) { d.abilities.push({ static: 'attached', p: 0, t: 0, kw: ['cantattack', 'cantblock'] }); continue; }
      if (/^enchanted creature doesn't untap/.test(line)) { d.abilities.push({ static: 'attached', p: 0, t: 0, kw: ['nountap'] }); continue; }
      if (/^enchant creature$/.test(line)) { d.enchant = 'creature'; continue; }
      // planeswalker loyalty
      if ((m = line.match(/^([+-]?\d+): (.+)$/))) {
        const pe = parseEffects(m[2]);
        d.abilities.push({ act: true, loyalty: +m[1], sorcery: true, effects: pe.effects, target: pe.target, text: line });
        if (!pe.ok) d.notes.push('Not simulated: ' + line);
        continue;
      }
      // triggers
      let trig = null;
      for (const [re, kinds, props] of TRIGGERS) {
        if ((m = line.match(re)) || (/choose one(?: at random)? —\n/.test(line) && (m = line.match(new RegExp(re.source, 's'))))) { trig = { kinds, body: m[1], props }; break; }
      }
      if (trig) {
        if (trig.kinds[0] === 'oppDrawLose') { d.abilities.push({ trig: 'oppDraw', effects: [{ e: 'lose', n: num(trig.body), who: 'drawer' }], text: line }); continue; }
        let body = trig.body; let optional = false;
        if (/^you may /.test(body)) { optional = true; body = body.slice(8); }
        let cond = null;
        if (/^if /.test(body)) { const mc = body.match(/^if ([^,]+), /); cond = mc && parseCond(mc[1]); if (!cond) d.notes.push('Condition ignored: ' + line); body = body.replace(/^if [^,]+, /, ''); }
        if (/^choose one(?: at random)? —\n/.test(body)) {
          const random = /^choose one at random/.test(body);
          const modes = body.split('\n').slice(1).map(x => x.replace(/^•\s*/, '')).map(x => ({ text: x, ...parseEffects(x) }));
          modes.filter(x => !x.ok).forEach(x => d.notes.push('Not simulated: ' + x.text));
          trig.kinds.forEach(k => d.abilities.push(Object.assign({ trig: k, random, optional, cond, modes: modes.filter(x => x.ok), text: line }, trig.props || {})));
          continue;
        }
        if (/^whenever (?:a|another) nontoken /.test(line)) trig.props = Object.assign({}, trig.props, { nontoken: true });
        if (/this ability triggers only once each turn\.?$/.test(body)) { trig.props = Object.assign({}, trig.props, { once: true }); body = body.replace(/\.?\s*this ability triggers only once each turn\.?$/, ''); }
        const pe = parseEffects(body);
        if (pe.target && /up to one (?:other )?target/.test(body)) pe.target.upTo = true;
        // "a creature you control enters" only counts this card itself when it is a creature
        if (trig.kinds.length === 2 && trig.kinds[1] === 'etb' && !d.isCreature) trig.kinds = trig.kinds.slice(0, 1);
        // "this or another creature dies" / "a creature dies" also counts this creature's own death
        if (trig.kinds.length === 1 && (trig.kinds[0] === 'allyDies' || trig.kinds[0] === 'creatureDies') && d.isCreature && /^whenever (?:~ or another|a) /.test(line) && !(trig.props && trig.props.oppCreature)) trig.kinds = trig.kinds.concat('dies');
        trig.kinds.forEach(k => d.abilities.push(Object.assign({ trig: k, optional, cond, effects: pe.effects, target: pe.target, text: line, batch: k === 'alliesDamagePlayer' }, trig.props || {})));
        if (!pe.ok) d.notes.push('Not simulated: ' + line);
        continue;
      }
      // activated abilities ("cost: effect")
      if ((m = line.match(/^([^:"]+): (.+)$/s)) && /^(\{|sacrifice|exile ~|pay|discard)/.test(m[1])) {
        const cost = parseActCost(m[1]);
        let eff = m[2];
        if (cost) {
          let mana = parseManaAbility(eff);
          if (mana) {
            // "Add {G}. If you control four or more creatures, add {G}{G} instead." = two versions of the same ability
            const inst = eff.match(/^(add [^.]+)\. if ([^.]+?), (add [^.]+?) instead\.?$/);
            if (inst) {
              const c2 = parseCond(inst[2].replace(/power-plant/, 'power-plant')), m2 = parseManaAbility(inst[3] + '.');
              if (c2 && m2) {
                d.abilities.push(Object.assign({ mana: true, cost, pain: 0, text: line, cond: { k: 'not', c: c2 } }, mana), Object.assign({ mana: true, cost, pain: 0, text: line, cond: c2 }, m2)); continue;
              }
              d.notes.push('The bigger mana bonus is not simulated: ' + line);
            }
            const pain = /deals 1 damage to you/.test(eff) ? 1 : 0;
            const need = eff.match(/activate only if you control an? ([a-z]+) or an? ([a-z]+)\.?$/); // Verge lands
            d.abilities.push(Object.assign({ mana: true, cost, pain, text: line }, mana, need ? { needSub: [cap(need[1]), cap(need[2])] } : {}));
            const only = !need && eff.match(/activate only if ([^.]+)\.?$/), oc = only && parseCond(only[1]);
            const mab = d.abilities[d.abilities.length - 1];
            if (/activate only once each turn/.test(eff)) mab.once = true;
            const sp = eff.match(/spend this mana only (?:to )?([^.]+)\.?/), sv = sp && parseSpend(sp[1]);
            if (sv) mab.spend = sv; else if (sp) d.notes.push('The "spend this mana only" rule is not checked: ' + line);
            // anything else the sentence says after adding the mana
            const tail = eff.replace(/^add [^.]+(?:\.|$)/, '').replace(/activate only (?:if|once)[^.]*\.?/g, '').replace(/spend this mana only[^.]*\.?/g, '').replace(/(?:~|this \w+|it) deals 1 damage to you\.?/, '').replace(/if [^.]* instead\.?/, '').replace(/activate only as a? ?[^.]*\.?/, '').trim();
            let mt;
            if (/^draw a card\.?$/.test(tail)) mab.after = { draw: 1 };
            else if ((mt = tail.match(/^you gain (\d+) life\.?$/))) mab.after = { gain: +mt[1] };
            else if ((mt = tail.match(/^(?:~|it) deals (\d+) damage to you\.?$/))) mab.after = { dmg: +mt[1] };
            else if (/^~ doesn't untap during your next untap step\.?$/.test(tail)) mab.after = { freeze: true };
            else if (tail && !/that (?:a land|lands)|path of ancestry|scry 1|colou?r identity/.test(tail)) d.notes.push('Extra effect of this mana is not simulated: ' + tail);
            if (oc) mab.cond = oc;
            else if (only) d.notes.push('The "activate only if" restriction is not checked: ' + line);
            continue;
          }
          let sorcery = false;
          if (/activate only as a sorcery/.test(eff)) { sorcery = true; eff = eff.replace(/\.?\s*activate only as a sorcery\.?/, ''); }
          const once = /activate only once each turn/.test(eff);
          eff = eff.replace(/\.?\s*activate only once each turn\.?/, '');
          let acond = null; { const mc = eff.match(/\.?\s*activate only if ([^.]+)\.?$/); if (mc) { acond = parseCond(mc[1]); if (acond) eff = eff.replace(/\.?\s*activate only if ([^.]+)\.?$/, ''); } }
          if (/^choose one —/.test(eff)) {
            const modes = eff.split('\n').slice(1).map(x => x.replace(/^•\s*/, ''));
            const pm = modes.map(x => ({ text: x, ...parseEffects(x) }));
            d.abilities.push({ act: true, cost, sorcery, modes: pm.filter(x => x.ok), text: line });
            if (pm.some(x => !x.ok)) d.notes.push('Some modes not simulated: ' + line.split('\n')[0]);
            continue;
          }
          const pe = parseEffects(eff);
          d.abilities.push(Object.assign({ act: true, cost, sorcery, once, cond: acond, effects: pe.effects, target: pe.target, target2: pe.target2, text: line }, exhaust ? { exhaust: true } : {}));
          if (!pe.ok) d.notes.push('Not simulated: ' + line);
          continue;
        }
      }
      if (/^as an additional cost to cast this spell, sacrifice a creature/.test(line) || /^as an additional cost to cast ~, sacrifice a creature/.test(line)) { d.addlCost = { sacCreature: true }; continue; }
      if (/^as an additional cost to cast (this spell|~), discard a card/.test(line)) { d.addlCost = { discard: 1 }; continue; }
      if (!d.isPermanent) { spellLines.push(line); continue; }
      d.notes.push('Not simulated: ' + line);
    }

    if (!d.isPermanent && spellLines.length) {
      const first = spellLines[0];
      if (/^choose (one|two|three|one or both|one or more) —/.test(first)) {
        const modes = first.split('\n').slice(1).map(x => x.replace(/^•\s*/, ''));
        const pm = modes.map(x => ({ text: x, ...parseEffects(x) }));
        d.spell = { modes: pm.filter(x => x.ok) };
        const how = first.match(/^choose (one|two|three|one or both|one or more)/)[1];
        if (how === 'two') d.spell.chooseN = 2; else if (how === 'three') d.spell.chooseN = 3;
        else if (how === 'one or both') { d.spell.chooseN = 2; d.spell.chooseOptional = true; }
        else if (how === 'one or more') { d.spell.chooseN = modes.length; d.spell.chooseOptional = true; }
        if (pm.some(x => !x.ok)) d.notes.push('Some modes not simulated.');
        spellLines.shift();
      } else {
        let txt = spellLines.join('. ');
        // Kicker: "If this spell was kicked, ... [instead]"
        let kick = null; { const mk = txt.match(/(?:^|\.\s+)if (?:this spell|~) was kicked, ([^.]+?)(?: instead)?\.?$/); if (mk && d.kicker) { kick = { text: mk[1], instead: / instead\.?$/.test(txt) }; txt = txt.slice(0, mk.index).trim(); } }
        const pe = parseEffects(txt);
        d.spell = { effects: pe.effects, target: pe.target, target2: pe.target2 };
        if (kick) { const pk = parseEffects(kick.text); if (pk.ok) { d.spell.kickedEffects = kick.instead ? pk.effects : pe.effects.concat(pk.effects.map(e => pk.target && pe.target && e.tgt === 'T' ? Object.assign({}, e, { tgt: 'T2' }) : e)); if (kick.instead) d.spell.kickedTarget = pk.target; else if (pk.target && pe.target) d.spell.target2 = pk.target; else if (pk.target) d.spell.kickedTarget = pk.target; } else d.notes.push('Not simulated: if kicked, ' + kick.text); }
        if (d.overload) { const po = parseEffects(txt.replace(/\btarget ([a-z ]+?)(s?)( you don't control| an opponent controls| you control)?\b(?=$|[.,])/, (mm, n, pl, who) => 'all ' + n + 's' + (who || ''))); if (po.ok && !po.target) { d.overload.effects = po.effects; d.overload.short = 'all of them'; } else { delete d.overload; } }
        if (!pe.ok) d.notes.push('Not simulated: ' + pe.failed.join('. '));
        spellLines.length = 0;
      }
      spellLines.forEach(l => d.notes.push('Not simulated: ' + l));
    }
    if (d.isAura && !d.enchant) d.enchant = 'creature';
    if (d.isLand) {
      const bad = d.abilities.some(a => a.mana) ? [] : d.notes.filter(n => /: add /.test(n));
      if (bad.length) {
        let cols = [...new Set((bad.join(' ').match(/\{([wubrg])\}/g) || []).map(x => x[1].toUpperCase()))];
        const anyCol = !cols.length;
        if (anyCol) cols = ['W', 'U', 'B', 'R', 'G'];
        d.abilities.push(Object.assign({ mana: true, cost: { tap: true, mana: '' }, amount: 1 }, anyCol ? { any: true } : { choice: cols }));
        d.notes = d.notes.filter(n => !/: add /.test(n)).concat(['Simplified: filter ability taps for one of ' + cols.join('/') + '.']);
      }
    }
    if (d.isLand && !d.abilities.some(a => a.mana)) {
      // lands with basic land types (Swamp Mountain, Plains Swamp...) tap for those colours intrinsically
      const BT = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G' };
      const cols = d.subtypes.filter(s => BT[s]).map(s => BT[s]);
      if (cols.length) d.abilities.push({ mana: true, cost: { tap: true, mana: '' }, choice: cols, amount: 1, text: '{T}: Add ' + cols.map(x => '{' + x + '}').join(' or ') + '.' });
    }
    if (d.isLand && !d.abilities.some(a => a.mana)) {
      // e.g. Exotic Orchard style; give any-color fallback only if text mentions mana
      if (/add/.test(text)) { d.abilities.push({ mana: true, cost: { tap: true, mana: '' }, any: true, amount: 1 }); d.notes = d.notes.filter(n => !/add/.test(n)); d.notes.push('Simplified: taps for any color.'); }
    }
    if (d.isLand) d.landColors = [...new Set(d.abilities.filter(a => a.mana && a.cost.tap).flatMap(a => a.any ? ['W', 'U', 'B', 'R', 'G'] : (a.choice || a.produce || [])))];
    // "exile target ... until ~ leaves the battlefield" (Oblivion Ring style): the card comes back when the source leaves
    d.abilities.forEach(a => { if (a.target && /until ~ leaves the battlefield/.test(a.target.raw || '') && a.effects) a.effects.forEach(e => { if (e.e === 'exile') e.untilLeaves = true; }); });
    if (window.PREP_FACES && window.PREP_FACES[r.n] && !r.isBack) {
      const s = window.PREP_FACES[r.n], cost = parseCost(s[1]);
      const sd = build({ n: s[0], mc: s[1], cmc: cost.generic + cost.W + cost.U + cost.B + cost.R + cost.G + cost.C + cost.hybrid.length, t: s[2], o: s[3], c: r.c, ci: r.ci, k: [], r: r.r, isBack: true, img: r.img, art: r.art });
      d.prepSpell = sd; sd.notes.forEach(n => d.notes.push('Prepared spell: ' + n));
      if (!d.entersPrepared && !/prepared/.test(text)) d.notes.push('Not simulated: how this card becomes prepared');
    }
    if (window.BACK_FACES && window.BACK_FACES[r.n] && !r.isBack) {
      const b = window.BACK_FACES[r.n];
      const br = { n: b[0], mc: '', cmc: r.cmc, t: b[1], o: b[2], p: b[3], tg: b[4], l: b[5], c: b[6], ci: r.ci, k: b[7], r: r.r, isBack: true,
        img: r.img && r.img.replace('/front/', '/back/'), art: r.art && r.art.replace('/front/', '/back/') };
      const bd = build(br); bd.isBackFace = true; d.back = bd;
      bd.notes.forEach(n => d.notes.push('Back face: ' + n));
      if (d.disturb && !bd.isCreature) d.notes.push('Not simulated: disturb onto a non-creature back face');
    }
    if (d.changeling) d.subtypes = allCreatureTypes().concat(d.subtypes.filter(s => !allCreatureTypes().includes(s)));
    if (d.backup) {
      const others = d.abilities.slice();
      if (others.some(a => a.act || (a.static && a.static !== 'selfPT'))) d.notes.push('Not simulated: backup (only keywords and triggered abilities are passed on)');
      d.abilities.unshift({ trig: 'etb', effects: [{ e: 'backup', n: d.backup }], target: { raw: 'target creature', kind: 'permanent', types: ['creature'] }, text: `Backup ${d.backup} — When this creature enters, put ${d.backup} +1/+1 counter${d.backup > 1 ? 's' : ''} on target creature. If that's another creature, it gains this creature's other abilities until end of turn.` });
      d.backupGrants = others.filter(a => a.trig || a.static === 'selfPT');
    }
    tidy(d);
    if (OVERRIDES[r.n]) OVERRIDES[r.n](d); else honest(d, text);
    if (d.notes.length) d.support = d.notes.every(n => /^Simplified|^Condition ignored/.test(n)) ? 'mostly' : 'partial';
    return d;
  }

  // Keyword lists inside effects ("gains flying and protection from red and from blue"): keep real keywords, note the rest.
  const KW_OK = new Set(KW.concat(['persist', 'undying', 'cantblock', 'cantattack', 'nountap', 'loseflying', 'landwalk', 'mustattack']));
  function tidy(d) {
    const seen = new Set();
    const walk = o => {
      if (!o || typeof o !== 'object' || o instanceof Set || seen.has(o)) return; seen.add(o);
      if (Array.isArray(o)) return o.forEach(walk);
      for (const k in o) {
        if (k === 'kw' && Array.isArray(o.kw)) {
          const out = [];
          o.kw.forEach(x => {
            if (typeof x !== 'string') return;
            x = x.trim().replace(/^and /, '');
            if (/^from /.test(x) && out.some(y => /^protection/.test(y))) x = 'protection ' + x;
            if (KW_OK.has(x) || /^landwalk:|^noBlockPow/.test(x)) out.push(x);
            else if (/^(island|mountain|forest|swamp|plains)walk$/.test(x)) out.push('landwalk:' + x.replace('walk', ''));
            else if (/^protection from (?!.*(?:chosen|choice|that |with |other ))/.test(x)) out.push(x);
            else if (/^["“]/.test(x) || /[a-z]/.test(x)) { if (/^[a-zA-Z]+$/.test(x) && !/^(all|banding|flanking|phasing|rampage|annihilator|toxic|changeling|riot|provoke|poisonous|afflict|skulk|evolve|training|mobilize)$/.test(x)) out.push(x); else d.notes.push('Not simulated: ' + x); }
          });
          o.kw = out;
        } else walk(o[k]);
      }
    };
    d.abilities.forEach(walk); if (d.spell) walk(d.spell);
    const specs = []; d.abilities.forEach(a => { specs.push(a.target, a.target2); (a.modes || []).forEach(m => specs.push(m.target)); });
    if (d.spell) { specs.push(d.spell.target, d.spell.target2, d.spell.kickedTarget); (d.spell.modes || []).forEach(m => specs.push(m.target)); }
    if (d.saga) Object.values(d.saga.targets).forEach(t => specs.push(t));
    specs.filter(x => x && x.unread).forEach(x => d.notes.push('Target rule not checked: "' + x.unread + '"'));
  }
  // Wording that usually means something special. If it left no trace in what the engine will do, say so on the card.
  const TRACES = [
    [/for each (?!opponent|player)/, /"n":"[A-Z]{3,}|"amount":"count"|stpGain|ForEach/, 'the "for each" amount'],
    [/\bonly once each turn/, /"once":true|Once/, 'the once-per-turn limit'],
    [/\bunless (?!you control|its controller pays \{|a player has|it's your)/, /unless|etbUnless|"ward"/, 'the "unless" part'],
    [/as long as /, /selfPTif|"ifE|legendaryOnly|myTurn|MyTurn|equipped|"cond"|"not"|gyTeam|filter|whileSrc/, 'the "as long as" condition'],
    [/\binstead\b/, /"not"|kicked|exileDies|threshold|instead|finality/, 'the "instead" part'],
    [/at random/, /"random":true/, 'the random choice'],
    [/\bif (?!able|you do\b|it would|that spell|you don't)/, /needSub|"cond":\{|"ifCond"|kick|"etbUnless"|etbPayLife|etbReveal|"need"/, 'the "if" condition'],
    [/another (?:target|creature|artifact|permanent)/, /"other"|allyEtb|allyDies|creatureDies|DiesOnce|"not"/, '"another"'],
    [/target (?:attacking|blocking) /, /"attacking"|"blocking"|"combat"/, 'attacking/blocking'],
    [/doesn't untap during its controller's (?:next )?untap step/, /freeze|stun|nountap|noUntap/, "\"doesn't untap\""],
    [/can't be regenerated this turn, and if it would die/, /exileDies/, '"exile it instead of dying"'],
    [/(?:this|that|the) mana (?:is|was) spent|when you spend this mana/, /spentBonus/, 'the bonus of this mana'],
    [/costs? \{\d+\} (?:less|more)/, /costReducer|equipDiscount|typeDiscount|spellDiscount|tappedDiscount|perTarget/, 'the changed cost']
  ];
  function honest(d, text) {
    if (d.notes.length || d.basic) return;
    const keep = {}; for (const k in d) if (!['text', 'raw', 'img', 'art', 'name', 'notes', 'kw'].includes(k)) keep[k] = d[k];
    const trace = JSON.stringify(keep, (k, v) => ['text', 'raw', 'texts', 'o', 'failed'].includes(k) || v === false || v === null || (Array.isArray(v) && !v.length) ? undefined : v) + [...d.kw].join(',');
    for (const [re, tr, what] of TRACES) if (re.test(text) && !tr.test(trace)) d.notes.push('Not fully simulated: ' + what + '.');
  }

  // ---------- card quality rating (0-10) for AI deck building and the advisor ----------
  function effValue(e) {
    const n = typeof e.n === 'number' ? e.n : 3;
    switch (e.e) {
      case 'damage': return 1 + n * 0.8;
      case 'damageAll': return e.who.includes('creature') ? 3 + n : 1 + n * 0.6;
      case 'draw': return n * 1.6;
      case 'gain': return n * 0.25;
      case 'lose': return e.who === 'you' ? -n * 0.3 : n * 0.5;
      case 'destroy': case 'exile': return 4.5;
      case 'bounce': return 2.2;
      case 'counter': return 3.5;
      case 'pump': return 1 + ((+e.p || 0) + (+e.t || 0)) * 0.3;
      case 'teamPump': return 2 + ((+e.p || 0) + (+e.t || 0)) * 0.7;
      case 'counters': return e.tgt === 'team' ? 3 : 1 + n * 0.6;
      case 'token': return (typeof e.n === 'number' ? e.n : 2) * (e.p + e.t + 0.5) * 0.45 + e.kw.length * 0.4;
      case 'treasure': return n * 0.9;
      case 'reanimate': return 4;
      case 'regrow': return 2.5;
      case 'wrath': return 5;
      case 'searchLand': return 2 * n;
      case 'cultivate': return 3.5;
      case 'tutor': return 3;
      case 'edict': return 3;
      case 'fight': case 'bite': return 3.5;
      case 'discard': return e.who === 'you' ? -1 : 1.6 * n;
      case 'krenko': return 6;
      case 'massReanimate': return 8;
      case 'tragic': return 6;
      case 'gearhulk': return 4;
      case 'coinOfFate': return 3;
      case 'monarch': return 3;
      case 'flayer': return 3;
      case 'snort': return 4;
      default: return 1;
    }
  }
  const KWV = { flying: 1.4, trample: 0.7, deathtouch: 1.2, lifelink: 1, 'first strike': 0.9, 'double strike': 2, vigilance: 0.5, haste: 0.8, menace: 0.7, hexproof: 1, indestructible: 1.6, flash: 0.4, reach: 0.3, defender: -1.5, prowess: 0.5, unblockable: 1.4, shroud: 0.8 };
  function rate(name) {
    const d = typeof name === 'string' ? def(name) : name;
    if (!d) return 0;
    if (d._rating != null) return d._rating;
    let v = 0;
    const cmc = Math.max(1, d.cmc);
    if (d.isLand) v = d.basic ? 4 : 5 + (d.landColors.length > 1 ? 1 : 0) - (d.etbTapped ? 0.5 : 0);
    else {
      if (d.isCreature) {
        const body = (d.power || 0) + (d.toughness || 0);
        v += body / 2;
        d.kw.forEach(k => v += KWV[k] || 0);
      }
      d.abilities.forEach(a => {
        if (a.mana) v += a.amount * 2;
        if (a.effects) v += a.effects.reduce((s, e) => s + effValue(e), 0) * (a.act ? 0.7 : a.trig === 'etb' || a.trig === 'dies' ? 1 : 1.1);
        if (a.modes) v += Math.max(...a.modes.map(m => m.effects.reduce((s, e) => s + effValue(e), 0)), 0) + 0.5;
        if (a.static === 'anthem') v += 3 + (a.p + a.t);
        if (a.static === 'attached') v += 1 + (a.p + a.t) * 0.6 + a.kw.length * 0.8 + (a.kw.includes('cantattack') ? 3.5 : 0);
      });
      if (d.spell) {
        if (d.spell.effects) v += d.spell.effects.reduce((s, e) => s + effValue(e), 0) + (d.isInstant ? 0.5 : 0);
        if (d.spell.modes) v += Math.max(0, ...d.spell.modes.map(m => m.effects.reduce((s, e) => s + effValue(e), 0))) + 0.8;
      }
      if (d.loyalty) v += d.loyalty * 0.8 + 2;
      v = (v / cmc) * 3.2 + (cmc >= 5 ? (v - cmc) * 0.3 : 0);
      if (d.support === 'partial') v -= 0.6;
    }
    const r = Math.max(0, Math.min(10, Math.round(v * 10) / 10));
    d._rating = r;
    return r;
  }

  // roles for the advisor/AI
  function roles(name) {
    const d = typeof name === 'string' ? def(name) : name;
    const r = new Set();
    if (!d) return r;
    if (d.isLand) { r.add('land'); return r; }
    const effs = [...(d.spell && d.spell.effects || []), ...((d.spell && d.spell.modes) || []).flatMap(m => m.effects), ...d.abilities.flatMap(a => a.effects || []), ...d.abilities.flatMap(a => (a.modes || []).flatMap(m => m.effects))];
    if (d.abilities.some(a => a.mana) || effs.some(e => ['searchLand', 'cultivate', 'treasure', 'addMana'].includes(e.e))) r.add('ramp');
    if (effs.some(e => ['destroy', 'exile', 'damage', 'bounce', 'fight', 'bite', 'edict'].includes(e.e)) || d.abilities.some(a => a.static === 'attached' && a.kw.includes('cantattack'))) r.add('removal');
    if (effs.some(e => e.e === 'wrath' || (e.e === 'damageAll' && /creature/.test(e.who)))) r.add('sweeper');
    if (effs.some(e => e.e === 'draw' && e.who !== 'eachOpp')) r.add('draw');
    if (effs.some(e => e.e === 'counter')) r.add('counter');
    if (effs.some(e => ['reanimate', 'regrow'].includes(e.e))) r.add('recursion');
    if (effs.some(e => e.e === 'token' || e.e === 'krenko')) r.add('tokens');
    if (effs.some(e => e.e === 'mill' && e.who === 'you')) r.add('self-mill');
    if (d.isCreature) r.add(d.power >= 4 || d.kw.has('flying') ? 'threat' : 'creature');
    if (d.isEquipment || d.isAura) r.add('equipment');
    if (effs.some(e => ['pump', 'teamPump', 'counters'].includes(e.e)) || d.abilities.some(a => a.static === 'anthem')) r.add('pump');
    return r;
  }

  window.Cards = { raw, def, rate, roles, parseCost, parseEffects, buildRaw: r => build(r), addToCache, KW, libRows: () => window.LIBRARY_RAW || [], hasLibrary: () => !!window.LIBRARY_RAW };
})();
