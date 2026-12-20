// The rules engine. Runs a full game of Magic as an async loop; each player has a
// controller (human UI or AI) that answers questions like "what do you do now?".
(function () {
  const COLORS = ['W', 'U', 'B', 'R', 'G'];
  let NEXT_ID = 1;
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  function makeTokenDef(e) {
    const kind = e.kind;
    if (kind === 'treasure') return { name: 'Treasure', types: ['artifact'], subtypes: ['Treasure'], kw: new Set(), abilities: [{ mana: true, cost: { tap: true, sacSelf: true, mana: '' }, any: true, amount: 1, text: '{T}, Sacrifice: Add one mana of any color.' }], cmc: 0, colors: [], isPermanent: true, token: true, notes: [], text: '{T}, Sacrifice this artifact: Add one mana of any color.' };
    if (kind === 'clue') return { name: 'Clue', types: ['artifact'], subtypes: ['Clue'], kw: new Set(), abilities: [{ act: true, cost: { mana: '{2}', sacSelf: true }, effects: [{ e: 'draw', n: 1, who: 'you' }], text: '{2}, Sacrifice: Draw a card.' }], cmc: 0, colors: [], isPermanent: true, token: true, notes: [], text: '{2}, Sacrifice this artifact: Draw a card.' };
    if (kind === 'food') return { name: 'Food', types: ['artifact'], subtypes: ['Food'], kw: new Set(), abilities: [{ act: true, cost: { mana: '{2}', tap: true, sacSelf: true }, effects: [{ e: 'gain', n: 3 }], text: '{2}, {T}, Sacrifice: Gain 3 life.' }], cmc: 0, colors: [], isPermanent: true, token: true, notes: [], text: '{2}, {T}, Sacrifice this artifact: You gain 3 life.' };
    const name = (e.sub && e.sub.length ? e.sub.join(' ') : 'Creature') + ' Token';
    return {
      name, types: e.artifact ? ['artifact', 'creature'] : ['creature'], subtypes: e.sub || [], power: e.p, toughness: e.t, kw: new Set((e.kw || []).map(k => k.toLowerCase())),
      abilities: [], cmc: 0, colors: e.colors || [], isCreature: true, isPermanent: true, token: true, notes: [], text: (e.kw || []).join(', '), tokenColors: e.colors
    };
  }

  class Player {
    constructor(i, opts) {
      this.id = i; this.name = opts.name; this.ctl = opts.ctl; this.avatar = opts.avatar || (i === 0 ? '🧑' : '🤖'); this.art = opts.art || '';
      this.life = opts.life; this.library = []; this.hand = []; this.graveyard = []; this.exile = []; this.battlefield = []; this.command = [];
      this.pool = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
      this.landsPlayed = 0; this.landLimit = 1; this.cmdDamage = {}; this.lost = false; this.monarch = false;
      this.commanderIdentity = []; this.commanderTax = {}; this.drewFromEmpty = false; this.gyLeft = false; this.isPlayer = true;
      this.mulligans = 0; this.mods = opts.mods || [];
    }
  }

  class Game {
    constructor(opts) {
      this.format = opts.format || 'standard';
      this.ui = opts.ui || null;
      this.stack = []; this.log = []; this.turn = 0; this.step = 'setup'; this.over = false; this.winner = null;
      this.fog = false; this.combat = null; this.pending = []; this.oncePerTurn = new Set();
      this.fastAI = !!opts.fastAI;
      const life = opts.life || (this.format === 'commander' ? 40 : 20);
      this.players = opts.players.map((po, i) => new Player(i, Object.assign({}, po, { life: po.life || life })));
      this.players.forEach((p, i) => {
        const po = opts.players[i];
        if (po.life) p.life = po.life;
        (po.deck || []).forEach(n => { const c = this.makeCard(n, p); if (c) { c.zone = 'library'; p.library.push(c); } });
        if (po.commander) {
          const c = this.makeCard(po.commander, p);
          if (c) { c.isCommander = true; c.zone = 'command'; p.command.push(c); p.commanderIdentity = c.def.identity.slice(); }
        }
        if (po.partner) {
          const c2 = this.makeCard(po.partner, p);
          if (c2) { c2.isCommander = true; c2.zone = 'command'; p.command.push(c2); p.commanderIdentity = [...new Set(p.commanderIdentity.concat(c2.def.identity))]; }
        }
        shuffle(p.library);
      });
      this.active = 0;
    }

    // ---------- basics ----------
    makeCard(name, owner) {
      const def = typeof name === 'string' ? Cards.def(name) : name;
      if (!def) return null;
      return { id: NEXT_ID++, name: def.name, def, owner, controller: owner, tapped: false, sick: true, damage: 0, counters: { p1: 0, m1: 0, loyalty: 0 }, temp: [], attachedTo: null, zone: 'library', isToken: !!def.token };
    }
    // The opponent that matters for p right now. Two players: the other one. Multiplayer: the player whose turn it is
    // (when it's not yours), the player you're attacking, or the opponent you're focusing on this turn.
    opp(p) {
      if (this.players.length === 2) return this.players[1 - p.id];
      const os = this.opps(p); if (!os.length) return this.players.find(x => x !== p);
      const act = this.players[this.active];
      if (act !== p && os.includes(act)) return act;
      if (this.combat && this.combat.defender && os.includes(this.combat.defender)) return this.combat.defender;
      if (p.focus && os.includes(p.focus)) return p.focus;
      return (p.focus = this.pickFocus(p));
    }
    defOf(a) { const c = this.combat; return c ? (c.targets && c.targets.get(a)) || c.defender : null; }
    isAttacked(p) { const c = this.combat; return !!c && c.attackers.some(a => a.zone === 'battlefield' && this.defOf(a) === p); }
    // next player still in the game, in turn order
    other(p) { const n = this.players.length; for (let i = 1; i <= n; i++) { const q = this.players[(p.id + i) % n]; if (!q.lost) return q; } return p; }
    // Multiplayer: which opponent to pressure this turn (AI). Prefers someone you can finish off, whoever hit you last, and the biggest threat.
    pickFocus(p) {
      const os = this.opps(p); if (os.length <= 1) return os[0] || this.players.find(x => x !== p);
      const myPow = p.battlefield.filter(c => this.isCreature(c)).reduce((s, c) => s + Math.max(0, this.power(c)), 0);
      const score = o => {
        const theirPow = o.battlefield.filter(c => this.isCreature(c)).reduce((s, c) => s + Math.max(0, this.power(c)), 0);
        const blockers = o.battlefield.filter(c => this.isCreature(c) && !c.tapped).length;
        const heat = (o.hitLog || []).filter(t => t > this.turn - this.players.length).length; // attacks they took this round
        return (myPow >= o.life + blockers * 2 ? 3 : 0) + (p.lastHitBy === o ? .5 : 0) + theirPow * .04 + (40 - o.life) * .02 - heat * .6 + Math.random() * 1.5;
      };
      return os.map(o => [o, score(o)]).sort((a, b) => b[1] - a[1])[0][0];
    }
    // Multiplayer: a player who loses leaves the game with everything they own (rule 800.4a)
    leaveGame(p) {
      for (const pl of this.players) for (const c of pl.battlefield.slice()) {
        if (c.owner === p) { this.removeFromZone(c); c.zone = 'exile'; c.attachedTo = null; p.exile.push(c); }
        else if (c.controller === p) { this.removeFromZone(c); c.controller = c.owner; c.threatenedBy = null; c.owner.battlefield.push(c); }
      }
      this.stack = this.stack.filter(it => it.controller !== p);
      this.pending = (this.pending || []).filter(x => x.controller !== p);
      if (this.combat) { this.combat.attackers = this.combat.attackers.filter(a => a.zone === 'battlefield'); }
      if (p.monarch) { p.monarch = false; const a = this.players[this.active]; if (a && !a.lost) a.monarch = true; }
    }
    activeP() { return this.players[this.active]; }
    async emit(type, data) { if (this.ui && this.ui.event) await this.ui.event(type, data || {}); }
    msg(text, kind) {
      const IRR = { goes: 'go', has: 'have', does: 'do', tries: 'try', scries: 'scry', searches: 'search', crews: 'crew' };
      text = fixYou(text, IRR);
      this.log.push({ text, kind, turn: this.turn }); if (this.ui && this.ui.logLine) this.ui.logLine(text, kind); }
    allPerms() { return this.players.flatMap(p => p.battlefield); }
    findCard(id) {
      for (const p of this.players) for (const z of ['battlefield', 'hand', 'graveyard', 'exile', 'library', 'command']) { const c = p[z].find(x => x.id === id); if (c) return c; }
      const s = this.stack.find(x => x.card && x.card.id === id); return s ? s.card : null;
    }

    // ---------- derived stats ----------
    isCreature(c) {
      if (c.crewed || c.earthbent) return true;
      if (!c.def.types.includes('creature')) return false;
      if (c.def.triad && c.controller.graveyard.length < 8) return false;
      return true;
    }
    statics(c) {
      // all static modifications applying to c
      let p = 0, t = 0; const kw = new Set();
      if (c.zone !== 'battlefield') return { p, t, kw };
      for (const src of this.allPerms()) {
        for (const a of src.def.abilities) {
          if (a.static === 'anthem' && src.controller === c.controller && this.isCreature(c)) {
            if (a.other && src === c) continue;
            if (a.ifEquipped && !this.allPerms().some(x => x.attachedTo === src && x.def.isEquipment)) continue;
            if (a.filter === 'CHOSEN') { if (!src.chosenType || !c.def.subtypes.includes(src.chosenType)) continue; }
            else if (a.filter && !this.anthemFits(a.filter, c)) continue;
            if (a.color && !(c.def.colors || []).includes(a.color) && !(c.def.tokenColors || []).includes(a.color)) continue;
            p += a.p; t += a.t; a.kw.forEach(k => kw.add(k));
          }
          if (a.static === 'attached' && src.attachedTo === c && (!a.myTurn || this.active === c.controller.id) && (!a.legendaryOnly || c.def.legendary)) { const n = a.n ? this.val(a.n, { p: src.controller, src }) : 0; p += a.p + n; t += a.t + n; a.kw.forEach(k => kw.add(k)); }
          if (a.static === 'modifiedKw' && src.controller === c.controller && src !== c && this.isCreature(c) && this.modified(c)) a.kw.forEach(k => kw.add(k));
          if (a.static === 'selfKwMyTurn' && src === c && this.active === c.controller.id && (!a.equipped || this.allPerms().some(x => x.attachedTo === c && x.def.isEquipment))) a.kw.forEach(k => kw.add(k));
          if (a.static === 'indestructibleMyTurn' && src === c && this.active === c.controller.id) kw.add('indestructible');
          if (a.static === 'selfPTif' && src === c && this.isCreature(c) && c.controller.graveyard.length >= a.gy) { p += a.p; t += a.t; a.kw.forEach(k => kw.add(k)); }
          if (a.static === 'selfPT' && src === c && this.isCreature(c)) { const n = this.val(a.n, { p: c.controller, src: c }); p += n; t += n; }
          if (a.static === 'oppCreatures' && src.controller !== c.controller && this.isCreature(c)) { p += a.p; t += a.t; }
        }
      }
      for (const m of c.controller.mods || []) if (m.k === 'anthem' && this.isCreature(c) && this.modFits(m.f, c)) { p += m.p || 0; t += m.t || 0; (m.kw || []).forEach(k => kw.add(k)); }
      for (const x of c.controller.graveyard) if (x.def.gyTeamKw && this.isCreature(c) && c.controller.battlefield.some(l => l.def.subtypes.includes(x.def.gyTeamKw.land))) kw.add(x.def.gyTeamKw.kw);
      return { p, t, kw };
    }
    // which creatures a relic boosts: { sub: ['Dragon'], color: 'R', cmcMax: 2, cmcMin: 5, token: true, kw: 'flying', legendary: true }
    modFits(f, c) {
      if (!f) return true; const d = c.def;
      if (f.sub && !f.sub.some(s => d.subtypes.includes(s))) return false;
      if (f.color && !(d.colors || d.tokenColors || []).concat(d.tokenColors || []).includes(f.color)) return false;
      if (f.notColor && (d.colors || d.tokenColors || []).includes(f.notColor)) return false;
      if (f.cmcMax != null && (d.cmc || 0) > f.cmcMax) return false;
      if (f.cmcMin != null && (d.cmc || 0) < f.cmcMin) return false;
      if (f.token && !c.isToken) return false;
      if (f.legendary && !d.legendary) return false;
      if (f.kw && !d.kw.has(f.kw)) return false;
      return true;
    }
    modN(p, k) { return (p.mods || []).filter(m => m.k === k).reduce((s, m) => s + (m.n || 1), 0); }
    // "Modified" = has counters on it or an Equipment / Aura you control attached (Sephiroth, Fallen Hero)
    modified(c) { return !!(c.counters.p1 || c.counters.m1 || c.counters.cell || this.allPerms().some(x => x.attachedTo === c && x.controller === c.controller)); }
    jenova(c) { return c.controller && c.controller.jenovaTurn === this.turn && this.isCreature(c) && this.modified(c); }
    // "base power and toughness 7/7" (Wrecking Ball Arm) and "power is equal to the number of ..." (Bronze Guardian)
    baseOverride(c) {
      let b = null;
      for (const a of c.def.abilities) if (a.static === 'basePower') { const v = this.val(a.n, { p: c.controller, src: c }); b = a.both ? { p: v, t: v } : { p: v }; }
      for (const x of this.allPerms()) if (x.attachedTo === c) for (const a of x.def.abilities) if (a.static === 'attachedBase') b = { p: a.p, t: a.t };
      return b;
    }
    power(c) {
      const s = this.statics(c), bo = this.jenova(c) ? null : this.baseOverride(c);
      const tb = c.temp.filter(x => x.base).pop();
      let v = (tb ? tb.base[0] : this.jenova(c) ? 7 : bo ? bo.p : c.crewed && c.def.power == null ? 0 : c.def.power || 0) + s.p + c.counters.p1 - c.counters.m1;
      c.temp.forEach(x => v += x.p || 0);
      return v;
    }
    toughness(c) {
      const s = this.statics(c);
      const bo = this.jenova(c) ? null : this.baseOverride(c);
      const tb = c.temp.filter(x => x.base).pop();
      let v = (tb ? tb.base[1] : this.jenova(c) ? 5 : bo && bo.t != null ? bo.t : c.def.toughness || 0) + s.t + c.counters.p1 - c.counters.m1;
      c.temp.forEach(x => v += x.t || 0);
      return v;
    }
    has(c, k) {
      if (c.phased && ['hexproof', 'indestructible', 'cantattack', 'cantblock'].includes(k)) return true; // phased out: treated as though it doesn't exist
      if (k === 'flying' && c.zone === 'battlefield' && this.allPerms().some(x => x.attachedTo === c && x.def.abilities.some(a => a.static === 'attached' && a.kw.includes('loseflying')))) return false;
      if (c.def.kw.has(k)) return true;
      if (k === 'haste' && (c.blitzed || c.unearthed || c.riotHaste || c.dashed || c.earthbent)) return true;
      if (c.temp.some(x => x.kw && x.kw.includes(k))) return true;
      return this.statics(c).kw.has(k);
    }
    keywords(c) {
      const s = new Set([...c.def.kw]);
      c.temp.forEach(x => (x.kw || []).forEach(k => s.add(k)));
      this.statics(c).kw.forEach(k => s.add(k));
      return [...s].filter(k => !['cantattack', 'cantblock', 'nountap', 'nomaxhand'].includes(k) || true);
    }
    // protection: can't be damaged, enchanted, equipped, blocked or targeted by what it has protection from
    protFrom(c, src) {
      if (!c || c.isPlayer || c.zone !== 'battlefield' || !src || !src.def) return false;
      const d = src.def, cols = (d.colors || []).concat(d.tokenColors || []), NAME = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
      for (const k of this.keywords(c)) {
        if (!k.startsWith('protection from ')) continue;
        const w = k.slice(16).replace(/^(?:the )?color /, '');
        if (w === 'everything' || (NAME[w] && cols.includes(NAME[w]))) return true;
        if (/^(?:all|each) colors?$/.test(w) && cols.length) return true;
        if (w === 'monocolored' && new Set(cols).size === 1 || w === 'multicolored' && new Set(cols).size > 1 || w === 'colorless' && !cols.length) return true;
        if (/opponents?$/.test(w)) { if (src.controller && src.controller !== c.controller) return true; continue; }
        const one = ({ sorceries: 'sorcery', elves: 'elf', dwarves: 'dwarf', allies: 'ally', wolves: 'wolf', werewolves: 'werewolf', mercenaries: 'mercenary' })[w] || w.replace(/s$/, '');
        if (one === 'creature' ? this.isCreature(src) : d.types.includes(one) || (d.subtypes || []).some(s => s.toLowerCase() === one)) return true;
      }
      return false;
    }
    canAttackWith(c) {
      return this.isCreature(c) && !c.tapped && (!c.sick || this.has(c, 'haste')) && !this.has(c, 'defender') && !this.has(c, 'cantattack');
    }
    canBlockWith(c) { return this.isCreature(c) && !c.tapped && !this.has(c, 'cantblock'); }
    canBlock(blocker, attacker) {
      if (!this.canBlockWith(blocker)) return false;
      if (this.has(attacker, 'unblockable')) return false;
      if (this.protFrom(attacker, blocker)) return false;
      if (this.has(attacker, 'flying') && !this.has(blocker, 'flying') && !this.has(blocker, 'reach')) return false;
      if ((this.has(attacker, 'fear') ) && !(blocker.def.colors || []).includes('B') && !blocker.def.types.includes('artifact')) return false;
      if (this.has(attacker, 'intimidate') && !(this.isCreature(blocker) && blocker.def.types.includes('artifact')) && !(blocker.def.colors || []).some(x => (attacker.def.colors || []).includes(x))) return false;
      if (this.has(attacker, 'lockeEvasion') && this.power(blocker) > this.power(attacker)) return false;
      if (this.has(attacker, 'evadePower2') && this.power(blocker) <= 2) return false;
      if (this.has(attacker, 'shadow') !== this.has(blocker, 'shadow')) return false;
      if (this.has(attacker, 'horsemanship') && !this.has(blocker, 'horsemanship')) return false;
      if (this.has(blocker, 'blockFlyersOnly') && !this.has(attacker, 'flying')) return false;
      if (this.has(attacker, 'skulk') && this.power(blocker) > this.power(attacker)) return false;
      if (this.isRingBearer(attacker) && this.power(blocker) > this.power(attacker)) return false;
      if (this.has(attacker, 'noBlockLess') && this.power(blocker) < this.power(attacker)) return false;
      for (const k of this.keywords(attacker)) if (k.startsWith('noBlockPow:') && this.power(blocker) <= +k.split(':')[1]) return false;
      for (const k of this.keywords(attacker)) if (k.startsWith('landwalk:')) {
        const t = k.split(':')[1]; const map = { island: 'Island', mountain: 'Mountain', forest: 'Forest', swamp: 'Swamp', plains: 'Plains' };
        if (t === 'nonbasic') { if (blocker.controller.battlefield.some(x => x.def.isLand && !x.def.basic)) return false; continue; }
        if (blocker.controller.battlefield.some(x => x.def.subtypes.includes(map[t]) || x.name === map[t])) return false;
      }
      return true;
    }

    // ---------- mana ----------
    // Every mana ability a player could activate right now. Abilities with a mana cost ({1}, {W/B}, ...) are
    // "filters": they are paid with mana from other sources and produce their own mana.
    manaSources(p, exclude) {
      const out = [];
      for (const c of p.battlefield) {
        if (exclude && exclude.includes(c)) continue;
        c.def.abilities.forEach((a, idx) => {
          if (!a.mana) return;
          if (a.cost.tap && c.tapped) return;
          if (a.needSub && !p.battlefield.some(x => a.needSub.some(t => x.def.subtypes.includes(t)))) return;
          if (a.cond && !this.condMet(p, a.cond, c)) return; // "Activate only if you control ..."
          if (a.once && c.usedMana === this.turn) return;
          if (a.spend && !this.spendOk(a.spend, p, c)) return;
          if (a.cost.tap && this.isCreature(c) && c.sick && !this.has(c, 'haste')) return;
          if (a.cost.mill && p.library.length === 0) return;
          if (a.cost.life && p.life <= a.cost.life) return;
          let colors;
          if (a.exotic) colors = [...new Set(this.opps(p).flatMap(o => o.battlefield.filter(l => l.def.isLand && !l.def.abilities.some(b => b.exotic)).flatMap(l => l.def.landColors || [])))].filter(k => k !== 'C');
          else colors = a.any ? (a.identity ? p.commanderIdentity.slice() : COLORS.slice()) : (a.choice || a.produce || []).slice();
          if (!colors.length) return;
          let amount = a.amount;
          if (amount === 'count') amount = p.battlefield.filter(x => x.def.subtypes.some(s => s.toLowerCase() === a.countType || s.toLowerCase() + 's' === a.countType)).length;
          if (!amount) return;
          const combo = !!(a.combo && a.produce);
          const filter = a.cost.mana ? Cards.parseCost(a.cost.mana) : null;
          out.push({ card: c, ab: a, idx, colors: combo ? [...new Set(a.produce)] : colors, produce: combo ? a.produce.slice() : null, amount, combo, filter, sac: !!a.cost.sacSelf,
            prio: filter ? 4 : c.def.isLand ? 0 : a.cost.sacSelf ? 3 : this.isCreature(c) ? 2 : 1 });
        });
      }
      for (const c of p.battlefield) {
        if (exclude && exclude.includes(c)) continue;
        if (!this.isCreature(c) || c.tapped || (c.sick && !this.has(c, 'haste'))) continue;
        const g = p.battlefield.find(x => x.attachedTo === c && x.def.grantMana);
        if (g) out.push({ card: c, ab: { mana: true, cost: { tap: true, mana: '' }, choice: g.def.grantMana, amount: 1, granted: true }, idx: 'granted', colors: g.def.grantMana.slice(), produce: null, amount: 1, combo: false, filter: null, sac: false, prio: 2 });
      }
      out.sort((a, b) => a.prio - b.prio || a.colors.length - b.colors.length || (a.ab.pain || 0) - (b.ab.pain || 0));
      return out;
    }
    // "Spend this mana only to cast artifact spells": may this mana pay for what is being paid right now?
    spendOk(sp, p, src) {
      const f = this.payFor; if (!f || !f.card) return false;
      const fits = k => k === 'chosen' ? f.card.def.isCreature && f.card.def.subtypes.includes(src.chosenType) : k === 'commander' ? !!f.card.isCommander : k === 'legendary' ? !!f.card.def.legendary : k === 'instant' || k === 'sorcery' || k === 'planeswalker' ? f.card.def.types.includes(k) : this.spellIs(f.card, k);
      if (f.ability) return sp.act === true || (sp.act || []).some(k => k === 'equip' ? f.equip : fits(k));
      return (sp.cast || []).some(k => Array.isArray(k) ? k.every(fits) : fits(k));
    }
    async paying(what, fn) { const was = this.payFor; this.payFor = what; try { return await fn(); } finally { this.payFor = was; } }
    payingSync(what, fn) { const was = this.payFor; this.payFor = what; try { return fn(); } finally { this.payFor = was; } }
    async manaAfter(p, c, ab) {
      const a = ab.after; if (!a) return;
      if (a.dmg) { this.msg(`${c.name} deals ${a.dmg} damage to ${p.name}.`, 'damage'); await this.dealDamage(c, p, a.dmg); }
      if (a.gain) await this.gainLife(p, a.gain);
      if (a.draw) await this.draw(p, a.draw);
      if (a.freeze) c.frozen = true;
    }
    usedManaAbility(c, ab) {
      if (ab.once) c.usedMana = this.turn;
      if (c.def.types.includes('artifact')) for (const o of this.opps(c.controller)) this.queueTrigger('oppArtifactActivate', o, { activator: c.controller }); // Avalanche of Sector 7
    }
    costOf(p, card, opts) {
      const d = card.def;
      const base = opts && opts.altCost ? Cards.parseCost(opts.altCost) : Object.assign({}, d.cost, { hybrid: d.cost.hybrid.slice() });
      const c = Object.assign({}, base, { hybrid: (base.hybrid || []).slice() });
      if (opts && opts.free) return Cards.parseCost("");
      if (card.isCommander && card.zone === 'command') c.generic += 2 * (p.commanderTax[card.id] || 0);
      if (opts && opts.x != null) c.generic += opts.x * (d.cost.x || 0);
      if (d.costReducer === 'ghalta') { const pw = p.battlefield.filter(x => this.isCreature(x)).reduce((s, x) => s + this.power(x), 0); c.generic = Math.max(0, c.generic - pw); }
      if (d.costReducer === 'legendCreature' && p.battlefield.some(x => this.isCreature(x) && x.def.legendary)) c.generic = Math.max(0, c.generic - 1);
      if (d.tappedDiscount) {
        const isT = x => x && x.zone === 'battlefield' && x.tapped && this.isCreature(x);
        if (opts && opts.tgt ? isT(opts.tgt) : this.allPerms().some(isT)) c.generic = Math.max(0, c.generic - d.tappedDiscount);
      }
      if (d.costReducer === 'cyan') { c.generic = Math.max(0, c.generic - p.graveyard.filter(x => x.def.isCreature).length); }
      if (d.costReducer === 'creaturesOnBF') c.generic = Math.max(0, c.generic - this.allPerms().filter(x => this.isCreature(x)).length);
      if (d.costReducer === 'artifacts') c.generic = Math.max(0, c.generic - p.battlefield.filter(x => x.def.types.includes('artifact')).length);
      for (const x of p.battlefield) { const sd = x.def.spellDiscount; if (sd && (!sd.subtypes || d.subtypes.some(t => sd.subtypes.includes(t))) && (!sd.types || d.types.some(t => sd.types.includes(t)))) c.generic = Math.max(0, c.generic - sd.n); }
      if (d.kw.has('delve') && !(opts && opts.free)) { const n = Math.min(c.generic, p.graveyard.filter(x => x !== card).length); c.generic -= n; c.delve = n; }
      for (const x of p.battlefield) { const td = x.def.typeDiscount; if (td && x.chosenType && d.isCreature && d.subtypes.includes(x.chosenType)) c.generic = Math.max(0, c.generic - td); }
      const addC = str => { const k = Cards.parseCost(str); c.generic += k.generic || 0; ['W', 'U', 'B', 'R', 'G', 'C'].forEach(col => c[col] = (c[col] || 0) + (k[col] || 0)); c.hybrid.push(...(k.hybrid || [])); };
      if (opts && opts.kicked && d.kicker) addC(d.kicker);
      if (opts && opts.extra) addC(opts.extra);
      if (d.costsLess) c.generic = Math.max(0, c.generic - d.costsLess); // foil bonus (Rogue Planeswalker)
      if (opts && opts.anyType) { c.generic += ['W', 'U', 'B', 'R', 'G', 'C'].reduce((s, k) => s + (c[k] || 0), 0) + c.hybrid.length; ['W', 'U', 'B', 'R', 'G', 'C'].forEach(k => c[k] = 0); c.hybrid = []; }
      return c;
    }
    // Works out exactly which mana abilities to activate (and which colour each one makes) to pay `cost`.
    // Returns a plan or null. Each land/artifact taps at most once; filter lands pay their own activation
    // cost with mana from other sources; extra mana made stays in the mana pool.
    planPayment(p, cost, exclude, opts = {}) {
      const colored = []; let generic = cost.generic || 0;
      for (const col of ['W', 'U', 'B', 'R', 'G', 'C']) for (let i = 0; i < (cost[col] || 0); i++) colored.push([col]);
      (cost.hybrid || []).forEach(h => colored.push(h.slice()));
      if (opts.anyType) { generic += colored.length; colored.length = 0; }
      const srcs = [];
      for (const col of (opts.poolOrder || ['W', 'U', 'B', 'R', 'G', 'C'])) if (p.pool[col] > 0) srcs.push({ pool: col, colors: [col], produce: null, amount: p.pool[col], prio: -1, filter: null, ab: { cost: {} } });
      if (!opts.poolOnly) srcs.push(...this.manaSources(p, exclude));
      if (!opts.poolOnly && (opts.improvise || opts.convoke)) for (const c of p.battlefield) {
        if (c.tapped || (exclude && exclude.includes(c)) || srcs.some(x => x.card === c)) continue;
        if (opts.improvise && c.def.types.includes('artifact') && !this.isCreature(c)) srcs.push({ card: c, ab: { cost: { tap: true }, improvise: true }, idx: 'improvise', colors: ['C'], produce: null, amount: 1, combo: false, filter: null, sac: false, prio: 5 });
        else if (opts.convoke && this.isCreature(c)) srcs.push({ card: c, ab: { cost: { tap: true }, convoke: true }, idx: 'convoke', colors: (c.def.colors || []).length ? c.def.colors.slice() : ['C'], produce: null, amount: 1, combo: false, filter: null, sac: false, prio: 6 });
      }
      srcs.forEach(s => { s.left = s.amount; s.given = []; s.rem = s.produce ? s.produce.slice() : null; s.paid = []; });
      const tapLock = new Map();
      const locked = s => s.card && s.ab.cost.tap && tapLock.has(s.card) && tapLock.get(s.card) !== s;
      const canUse = s => s.left > 0 && !locked(s);
      const produces = (s, col) => s.rem ? s.rem.includes(col) : s.colors.includes(col);
      const baseUnits = []; // filter activation costs: [{need:[cols], f}] and generic {gen:true, f}
      const take = (s, col, to) => {
        const fresh = s.left === s.amount;
        if (col == null) col = s.rem ? s.rem[0] : s.colors[0];
        s.left--; s.given.push({ col, to });
        if (s.rem) s.rem.splice(s.rem.indexOf(col), 1);
        let lockedNow = false, added = 0;
        if (fresh && s.card && s.ab.cost.tap && !tapLock.has(s.card)) { tapLock.set(s.card, s); lockedNow = true; }
        if (fresh && s.filter) {
          for (const k of ['W', 'U', 'B', 'R', 'G', 'C']) for (let i = 0; i < (s.filter[k] || 0); i++) { baseUnits.push({ need: [k], f: s }); added++; }
          (s.filter.hybrid || []).forEach(h => { baseUnits.push({ need: h.slice(), f: s }); added++; });
          for (let i = 0; i < (s.filter.generic || 0); i++) { baseUnits.push({ gen: true, f: s }); added++; }
        }
        return () => {
          s.left++; const g = s.given.pop(); if (s.rem) s.rem.push(g.col);
          if (lockedNow) tapLock.delete(s.card);
          baseUnits.splice(baseUnits.length - added, added);
        };
      };
      // greedy generic allocation once every coloured requirement has a source; undoes itself on failure
      const allocGeneric = () => {
        const undos = [];
        const fail = () => { while (undos.length) undos.pop()(); return false; };
        const baseSrcs = srcs.filter(s => !s.filter);
        const takeAny = (list, to) => { for (const s of list) if (canUse(s)) { undos.push(take(s, null, to)); return true; } return false; };
        // filter activation costs (generic part) must come from non-filter sources
        for (let i = 0; i < baseUnits.length; i++) if (baseUnits[i].gen && !baseUnits[i].done) { baseUnits[i].done = true; const u = baseUnits[i]; undos.push(() => { u.done = false; }); if (!takeAny(baseSrcs, u.f)) return fail(); }
        let need = generic;
        const cap = list => { const seen = new Map(); let n = 0; for (const s of list) { if (!canUse(s)) continue; const key = s.card && s.ab.cost.tap ? s.card : s; if (tapLock.get(s.card) === s) { n += s.left; seen.set(key, true); continue; } if (seen.has(key)) continue; seen.set(key, true); n += s.left; } return n; };
        let baseCap = cap(baseSrcs);
        const activeF = srcs.filter(s => s.filter && tapLock.get(s.card) === s);
        let fCap = activeF.reduce((t, s) => t + s.left, 0);
        if (baseCap + fCap < need) {
          // activate extra filter lands that have no other mana ability: pay {1}, get 2 (net +1)
          const pure = srcs.filter(s => s.filter && canUse(s) && s.left === s.amount && !tapLock.has(s.card) && !srcs.some(o => o.card === s.card && !o.filter) && !s.filter.hybrid.length && ['W', 'U', 'B', 'R', 'G', 'C'].every(k => !s.filter[k]));
          for (const f of pure) {
            if (baseCap + fCap >= need) break;
            if (baseCap < f.filter.generic || f.amount <= f.filter.generic) continue;
            for (let i = 0; i < f.filter.generic; i++) if (!takeAny(baseSrcs, f)) return fail();
            // activate f: lock it (its activation cost was paid above)
            tapLock.set(f.card, f); undos.push(() => tapLock.delete(f.card));
            baseCap -= f.filter.generic; fCap += f.amount;
          }
        }
        if (baseCap + fCap < need) return fail();
        while (need > 0) { if (!takeAny(baseSrcs, null) && !takeAny(activeF.concat(srcs.filter(s => s.filter && tapLock.get(s.card) === s)), null)) return fail(); need--; }
        return true;
      };
      const solve = (i, j) => {
        let unit, to = null, onlyBase = false;
        if (i < colored.length) unit = colored[i];
        else {
          while (j < baseUnits.length && baseUnits[j].gen) j++;
          if (j < baseUnits.length) { unit = baseUnits[j].need; to = baseUnits[j].f; onlyBase = true; }
          else return allocGeneric();
        }
        const tried = new Set();
        for (const s of srcs) {
          if (!canUse(s) || (onlyBase && s.filter)) continue;
          const fresh = s.left === s.amount;
          if (fresh && s.ab && s.ab.mana) { const key = s.ab; if (tried.has(key)) continue; }
          let any = false;
          for (const col of unit) {
            if (!produces(s, col)) continue;
            any = true;
            const undo = take(s, col, to);
            if (i < colored.length ? solve(i + 1, j) : solve(i, j + 1)) return true;
            undo();
          }
          if (any && fresh && s.ab && s.ab.mana) tried.add(s.ab);
        }
        return false;
      };
      if (!solve(0, 0)) return null;
      const used = srcs.filter(s => s.given.length || (s.filter && s.card && tapLock.get(s.card) === s));
      return { sources: used, tapCards: [...new Set(used.filter(s => s.card).map(s => s.card))], cost, generic };
    }
    canPay(p, cost, exclude, opts) { return !!this.planPayment(p, cost, exclude, opts); }
    maxManaAvailable(p, exclude) {
      const per = new Map(); let filters = 0;
      for (const s of this.manaSources(p, exclude)) {
        if (s.filter) { if (!s.card.def.abilities.some(a => a.mana && !a.cost.mana)) filters += Math.max(0, s.amount - 1); continue; }
        const key = s.ab.cost.tap ? s.card : s; per.set(key, Math.max(per.get(key) || 0, s.amount));
      }
      const base = [...per.values()].reduce((a, b) => a + b, 0) + Object.values(p.pool).reduce((a, b) => a + b, 0);
      return base + (base > 0 ? filters : 0);
    }
    // ---------- manual mana (the human taps their own lands, like in paper) ----------
    costSize(cost) { return (cost.generic || 0) + ['W', 'U', 'B', 'R', 'G', 'C'].reduce((s, k) => s + (cost[k] || 0), 0) + (cost.hybrid || []).length; }
    // Every way to tap this one card for mana right now: [{ src, colors:[exact mana added], label }]
    manaOptions(p, card, exclude) {
      const out = [];
      for (const s of this.manaSources(p, exclude)) {
        if (s.card !== card) continue;
        if (s.filter && !this.planPayment(p, s.filter, null, { poolOnly: true })) continue;
        const sets = [];
        if (s.produce) sets.push(s.produce.slice());
        else if (s.amount === 1) s.colors.forEach(c => sets.push([c]));
        else if (s.amount === 2 && s.colors.length <= 3) { for (let i = 0; i < s.colors.length; i++) for (let j = i; j < s.colors.length; j++) sets.push([s.colors[i], s.colors[j]]); }
        else s.colors.forEach(c => sets.push(Array(s.amount).fill(c)));
        for (const cols of sets) {
          const extra = [s.filter ? 'pay ' + (s.ab.cost.mana || '') : '', s.ab.pain ? '1 damage to you' : '', s.ab.cost.mill ? 'mill 1' : '', s.ab.cost.sacSelf ? 'sacrifice it' : ''].filter(Boolean);
          out.push({ src: s, colors: cols, label: 'Add ' + cols.map(c => '{' + c + '}').join('') + (extra.length ? ' (' + extra.join(', ') + ')' : '') });
        }
      }
      return out;
    }
    // Activate one mana option chosen by the player. Returns an undo record (null if it can't be undone).
    // keep: the mana still needed for the spell being paid ("{1}{W}{W}"), so a filter's own cost spends other mana first
    async tapForMana(p, opt, keep) {
      const s = opt.src, c = s.card, pool = p.pool;
      if (s.filter) {
        const want = new Set((String(keep || '').match(/[WUBRG]/g) || []));
        const poolOrder = ['C'].concat(['W', 'U', 'B', 'R', 'G'].filter(k => !want.has(k)), ['W', 'U', 'B', 'R', 'G'].filter(k => want.has(k)));
        const fp = this.planPayment(p, s.filter, null, { poolOnly: true, poolOrder });
        if (!fp) return false;
        for (const x of fp.sources) for (const gv of x.given) pool[gv.col] = Math.max(0, pool[gv.col] - 1);
      }
      if (s.ab.cost.tap) { c.tapped = true; this.becameTapped([c]); }
      this.usedManaAbility(c, s.ab);
      if (s.ab.cost.life) await this.loseLife(p, s.ab.cost.life);
      if (s.ab.cost.mill) await this.mill(p, 1);
      opt.colors.forEach(col => pool[col]++);
      if (s.ab.pathScry) p.pathMana = (p.pathMana || 0) + opt.colors.length;
      this.msg(`${p.name} taps ${c.name} for ${opt.colors.map(x => '{' + x + '}').join('')}.`, 'info');
      if (s.ab.pain) { this.msg(`${c.name} deals 1 damage to ${p.name}.`, 'damage'); await this.dealDamage(c, p, 1); }
      if (s.ab.cost.sacSelf) await this.moveCard(c, 'graveyard', { sacrificed: true });
      await this.manaAfter(p, c, s.ab);
      await this.emit('tap', { cards: [c] });
      await this.emit('update', {});
      const clean = !s.filter && !s.ab.pain && !s.ab.cost.life && !s.ab.spend && !s.ab.after && !c.def.types.includes('artifact') && !s.ab.cost.mill && !s.ab.cost.sacSelf && s.ab.cost.tap;
      return clean ? { card: c, colors: opt.colors.slice(), path: !!s.ab.pathScry } : null;
    }
    // Take back a clean tap (only if its mana is still unspent in the pool).
    untapForMana(p, rec) {
      if (!rec || rec.card.zone !== 'battlefield' || !rec.card.tapped) return false;
      const need = {}; rec.colors.forEach(c => need[c] = (need[c] || 0) + 1);
      if (Object.entries(need).some(([k, v]) => p.pool[k] < v)) return false;
      Object.entries(need).forEach(([k, v]) => p.pool[k] -= v);
      if (rec.path) p.pathMana = Math.max(0, (p.pathMana || 0) - rec.colors.length);
      rec.card.tapped = false;
      return true;
    }
    async pay(p, cost, exclude, opts) {
      if (p.manualMana && p.ctl.payManually && this.costSize(cost) > 0 && !(opts && (opts.anyType || ((opts.improvise || opts.convoke) && !this.canPay(p, cost, exclude, { anyType: false }))))) {
        let how = true;
        if (!this.planPayment(p, cost, exclude, Object.assign({}, opts, { poolOnly: true }))) {
          how = await p.ctl.payManually(this, p, cost, exclude, opts);
          if (!how) return false;
        }
        if (how !== 'auto') { // 'auto': the player let the game choose the lands, so carry on below
        const plan = this.planPayment(p, cost, exclude, Object.assign({}, opts, { poolOnly: true }));
        if (!plan) return false;
        for (const s of plan.sources) for (const gv of s.given) p.pool[gv.col] = Math.max(0, p.pool[gv.col] - 1);
        if (p.pathMana) { plan.sources.push({ ab: { pathScry: true }, card: p.battlefield.find(x => x.name === 'Path of Ancestry') || null }); p.pathMana = 0; }
        await this.emit('update', {});
        return plan;
        }
      }
      const plan = this.planPayment(p, cost, exclude, opts);
      if (!plan) return false;
      const pool = p.pool;
      const produce = async s => {
        if (s.pool) return;
        const c = s.card;
        if (s.ab.cost.tap) { c.tapped = true; this.becameTapped([c]); }
        if (!s.ab.improvise && !s.ab.convoke) this.usedManaAbility(c, s.ab);
        if (s.ab.cost.life) await this.loseLife(p, s.ab.cost.life);
        if (s.ab.cost.mill) await this.mill(p, 1);
        for (const g of s.given) pool[g.col]++;
        const extra = s.rem ? s.rem.slice() : Array(s.left).fill(s.colors[0]);
        for (const col of extra) pool[col]++;
        s.left = 0; if (s.rem) s.rem = [];
        if (s.ab.pain) { this.msg(`${c.name} deals 1 damage to ${p.name}.`, 'damage'); await this.dealDamage(c, p, 1); }
        if (s.ab.cost.sacSelf) await this.moveCard(c, 'graveyard', { sacrificed: true });
        await this.manaAfter(p, c, s.ab);
      };
      const spend = (to) => { for (const s of plan.sources) for (const g of s.given) if (g.to === to && !g.spent) { g.spent = true; pool[g.col] = Math.max(0, pool[g.col] - 1); } };
      const base = plan.sources.filter(s => !s.filter), filt = plan.sources.filter(s => s.filter);
      for (const s of base) await produce(s);
      for (const f of filt) { spend(f); await produce(f); }
      spend(null);
      if (plan.tapCards.length) await this.emit('tap', { cards: plan.tapCards });
      await this.emit('update', {});
      return plan;
    }

    // ---------- moving cards ----------
    removeFromZone(c) {
      for (const p of this.players) for (const z of ['battlefield', 'hand', 'graveyard', 'exile', 'library', 'command']) {
        const i = p[z].indexOf(c); if (i >= 0) { p[z].splice(i, 1); return z; }
      }
      const si = this.stack.findIndex(x => x.card === c); if (si >= 0) { this.stack.splice(si, 1); return 'stack'; }
      return null;
    }
    async moveCard(c, to, opts = {}) {
      const from = c.zone;
      if (from === 'battlefield' && c.def.isCreature && this.isCreature(c) && to === 'graveyard' && this.has(c, 'indestructible') && opts.destroy) return false;
      // Unearth: if it would leave the battlefield, exile it instead
      if (from === 'battlefield' && c.unearthed && to !== 'exile') to = 'exile';
      // Suplex: if it would die this turn, exile it instead
      if (from === 'battlefield' && to === 'graveyard' && c.exileIfDies === this.turn && this.isCreature(c)) { to = 'exile'; this.msg(`${c.name} is exiled instead of dying.`, 'info'); }
      c.exileIfDies = null;
      if (to === 'graveyard' && (c.def.exileIfGY || (from === 'battlefield' && c.disturbed))) { to = 'exile'; }
      // a creature with a finality counter is exiled instead of dying
      if (from === 'battlefield' && to === 'graveyard' && c.counters.finality) { to = 'exile'; this.msg(`${c.name} had a finality counter, so it is exiled.`, 'info'); }
      if (from === 'battlefield') c.exhausted = null;
      if (from === 'battlefield' && c.earthbent && to !== 'battlefield') { c.earthbent = false; if ((to === 'graveyard' || to === 'exile') && !c.isToken) this.pending.push({ src: c, ab: { effects: [{ e: 'earthReturn' }], text: `Earthbend — return ${c.name} to the battlefield tapped.` }, controller: c.controller, info: {} }); }
      if (from === 'battlefield' && to !== 'battlefield') c.goadedBy = null;
      if (from === 'battlefield' && to !== 'battlefield') for (const a of c.def.abilities) if (a.trig === 'leaves') this.pending.push({ src: c, ab: a, controller: c.controller, info: { card: c } });
      this.removeFromZone(c);
      const wasCreature = from === 'battlefield' && this.isCreature(c);
      if (c.mimic && to !== 'battlefield') { c.def = c.mimic; c.mimic = null; }
      if (c.front && to !== 'battlefield') { c.def = c.front; c.name = c.front.name; c.front = null; } // transformed cards turn back to their front face
      const lki = from === 'battlefield' ? { power: this.power(c), controller: c.controller, p1: c.counters.p1, m1: c.counters.m1, blitzed: c.blitzed, def: c.def, faceDown: !!c.faceDown } : null;
      if (c.hidden && to !== 'battlefield') { const fd = c.faceDown; this.reveal(c); if (fd && from === 'battlefield') this.msg(`The face-down creature was ${c.name}.`, 'info'); }
      if (from === 'battlefield') {
        // detach things
        lki.equips = [];
        for (const x of this.allPerms()) if (x.attachedTo === c) { lki.equips.push(x); x.attachedTo = null; if (x.def.isAura) this.pending.push({ sba: true }); }
        c.attachedTo = null;
        c.phased = false;
        // Yuffie: things she took control of go back to their owners when she leaves
        if (c.stealing && c.stealing.length) { const back = c.stealing.filter(x => x.zone === 'battlefield'); c.stealing = []; for (const x of back) { this.removeFromZone(x); x.controller = x.owner; x.owner.battlefield.push(x); x.stolenBy = null; this.msg(`${x.name} goes back to ${x.owner.name} (${c.name} left).`, 'info'); } }
        if (c.threatenedBy) { c.controller = c.owner; c.threatenedBy = null; }
      }
      // an Oblivion Ring style card left: everything it was holding in exile returns to the battlefield
      if (from === 'battlefield' && c.holding && c.holding.length) {
        const back = c.holding.filter(x => x.zone === 'exile'); c.holding = [];
        for (const x of back) { this.msg(`${x.name} returns to the battlefield (${c.name} left).`, 'info'); await this.moveCard(x, 'battlefield', { controller: x.owner }); }
      }
      if (from === 'graveyard') { c.owner.gyLeft = true; if (c.def.isCreature) this.queueTrigger('gyLeave', c.owner); }
      if (from === 'battlefield' && to !== 'battlefield' && c.def.abilities.some(a => a.static === 'extraLand')) c.controller.landLimit = Math.max(1, c.controller.landLimit - c.def.abilities.filter(a => a.static === 'extraLand').length);
      if (from === 'battlefield' && to === 'graveyard' && c.def.diesAsPerm && !wasCreature) for (const a of c.def.abilities) if (a.trig === 'dies') this.pending.push({ src: c, ab: a, controller: c.controller, info: { card: c } });
      if (from === 'hand' && to === 'graveyard') { c.discardTurn = this.turn; if (c.def.madness) this.pending.push({ src: c, ab: { effects: [{ e: 'madnessCast' }], text: `Madness — you may cast ${c.name} for ${c.def.madness}.` }, controller: c.owner, info: {} }); }
      const dying = to === 'graveyard';
      // a noncreature artifact (Treasure, Mind Stone...) going to the graveyard from the battlefield "dies" for cards like Al Bhed Salvagers
      if (from === 'battlefield' && dying && !wasCreature && lki && lki.def.types.includes('artifact')) this.queueTrigger('artifactDies', lki.controller, { card: c });
      // commander replacement
      if (c.isCommander && (to === 'graveyard' || to === 'exile')) {
        to = 'command';
        this.msg(`${c.name} returns to the command zone.`, 'info');
      }
      const controllerBefore = c.controller;
      c.tapped = false; c.damage = 0; c.temp = []; c.crewed = false; c.dt = false; c.attacking = false; c.blocking = null;
      c.unearthed = false; c.sacAtEnd = null; c.blitzed = !!opts.blitz; c.castFromGY = !!opts.castFromGY;
      if (to !== 'battlefield') { c.counters = { p1: 0, m1: 0, loyalty: 0 }; c.controller = c.owner; }
      if (c.isToken && to !== 'battlefield') {
        c.zone = 'gone';
        if (wasCreature) await this.fireDeath(c, controllerBefore, lki, dying);
        await this.emit('leave', { card: c, from, to });
        return true;
      }
      const owner = opts.controller || c.owner;
      c.zone = to;
      if (to === 'battlefield') {
        if (opts.transformed && c.def.back) { c.front = c.def; c.def = c.def.back; c.name = c.def.name; }
        if (c.def.daybound && !this.dayNight) { this.dayNight = 'day'; this.msg('☀️ It becomes day.', 'info'); }
        if (c.def.daybound && this.dayNight === 'night' && c.def.back) { c.front = c.def; c.def = c.def.back; c.name = c.def.name; }
        c.disturbed = !!opts.disturb;
        c.controller = opts.controller || c.controller || owner;
        c.counters = { p1: 0, m1: 0, loyalty: 0 };
        c.tapped = !!opts.tapped || !!c.def.etbTapped || this.entersTapped(c, c.controller);
        if (c.def.etbPayLife && !c.tapped) { // shock lands
          const pl = c.controller, k = c.def.etbPayLife;
          if (pl.life > k && await pl.ctl.chooseYesNo(this, pl, `${c.name}: pay ${k} life so it enters untapped?`, { kind: 'shock', card: c, src: c })) { this.msg(`${pl.name} pays ${k} life for ${c.name}.`, 'info'); await this.loseLife(pl, k); }
          else c.tapped = true;
        }
        c.controller.battlefield.push(c);
        c.sick = true; c.enteredTurn = this.turn; c.frozen = false;
        if (c.def.loyalty) c.counters.loyalty = c.def.loyalty;
        if (opts.counter1) c.counters.p1 += opts.counter1;
        if (c.def.etbCounters) c.counters.p1 += c.def.etbCounters === 'X' ? (opts.x || 0) : c.def.etbCounters;
        if (c.def.etbMinus) c.counters.m1 += c.def.etbMinus;
        if (c.def.bloodthirst && this.opps(c.controller).some(o => o.damagedTurn === this.turn)) { c.counters.p1 += c.def.bloodthirst; this.msg(`Bloodthirst: ${c.name} enters with ${c.def.bloodthirst} +1/+1 counter${c.def.bloodthirst > 1 ? 's' : ''}.`, 'good'); }
        if (c.def.echo) c.echoDue = true;
        if (c.def.chooseType) c.chosenType = this.pickType(c.controller, c);
        if (c.def.etbCharge) c.counters.charge = c.def.etbCharge === 'kick' ? (opts.kicks || 0) : c.def.etbCharge;
        c.kicked = !!opts.kicked;
        if (opts.counterM1) c.counters.m1 += opts.counterM1;
        if (c.def.kickCounters && opts.kicked) c.counters.p1 += c.def.kickCounters;
        if (c.def.abilities.some(a => a.static === 'extraLand')) c.controller.landLimit += c.def.abilities.filter(a => a.static === 'extraLand').length;
        c.riotHaste = false; c.dashed = !!opts.dash; c.warped = !!opts.warp; c.prepared = !!c.def.entersPrepared; c.prepCopy = null;
        if (c.def.riot) {
          const pl = c.controller, counter = await pl.ctl.chooseYesNo(this, pl, `Riot: should ${c.name} enter with a +1/+1 counter? (Choose No to give it haste instead.)`, { kind: 'riot', card: c });
          if (counter) c.counters.p1++; else c.riotHaste = true;
          this.msg(`Riot: ${c.name} ${counter ? 'enters with a +1/+1 counter' : 'gets haste'}.`, 'info');
        }
        if (c.def.devour) {
          const pl = c.controller, opts2 = pl.battlefield.filter(x => x !== c && this.isCreature(x));
          const ch = opts2.length ? await pl.ctl.chooseCards(this, pl, opts2, -1, `Devour ${c.def.devour}: sacrifice any number of other creatures (each gives ${c.name} ${c.def.devour} +1/+1 counter${c.def.devour > 1 ? 's' : ''})`, 'sacrificeAny') : [];
          for (const x of ch || []) await this.moveCard(x, 'graveyard', { sacrificed: true });
          if (ch && ch.length) { c.counters.p1 += ch.length * c.def.devour; c.devoured = ch.length; this.msg(`${c.name} devours ${ch.length} creature${ch.length > 1 ? 's' : ''}.`, 'info'); }
        }
        await this.emit('enter', { card: c, from });
        if (this.deferEnter) this.deferEnter.push([c, from]); else this.onEnter(c, from);
      } else if (to === 'library') {
        if (opts.bottom) c.owner.library.push(c); else c.owner.library.unshift(c);
      } else {
        c.owner[to].push(c);
        if (to === 'graveyard') { c.gyTurn = this.turn; c.gyFromBF = from === 'battlefield'; }
      }
      if (from === 'battlefield') {
        await this.emit('leave', { card: c, from, to });
        if (wasCreature) await this.fireDeath(c, controllerBefore, lki, dying);
      } else if (to !== 'battlefield') await this.emit('move', { card: c, from, to });
      return true;
    }
    // "As this land enters" checks: check lands, Snarls, Smoldering Marsh...
    entersTapped(c, p) {
      const d = c.def;
      if (d.etbUnless) {
        if (d.etbUnless.types) return !p.battlefield.some(x => x !== c && x.def.isLand && d.etbUnless.types.some(t => x.def.subtypes.includes(t)));
        if (d.etbUnless.othersMin) return p.battlefield.filter(x => x !== c && x.def.isLand).length < d.etbUnless.othersMin;
        if (d.etbUnless.othersMax) return p.battlefield.filter(x => x !== c && x.def.isLand).length > d.etbUnless.othersMax;
        if (d.etbUnless.lifeMax) return !this.players.some(x => !x.lost && x.life <= d.etbUnless.lifeMax);
        if (d.etbUnless.planeswalker) return !p.battlefield.some(x => x.def.types.includes('planeswalker'));
        if (d.etbUnless.myTurn) return this.active !== p.id;
        if (d.etbUnless.opps) return this.opps(p).length < d.etbUnless.opps;
        if (d.etbUnless.oppLands) return this.opps(p).reduce((s, o) => s + o.battlefield.filter(x => x.def.isLand).length, 0) < d.etbUnless.oppLands;
        if (d.etbUnless.turnMax) return Math.floor((this.turn - 1) / this.players.length) + 1 > d.etbUnless.turnMax;
        if (d.etbUnless.need) return !this.condMet(p, d.etbUnless.need, c);
        if (d.etbUnless.basics) return p.battlefield.filter(x => x !== c && x.def.isLand && x.def.basic).length < d.etbUnless.basics;
      }
      if (d.etbReveal) {
        const r = p.hand.find(x => x !== c && x.def.isLand && d.etbReveal.some(t => x.def.subtypes.includes(t)));
        if (r) { this.msg(`${p.name} reveals ${r.name} so ${c.name} enters untapped.`, 'info'); return false; }
        return true;
      }
      return false;
    }
    // Move several cards to the battlefield "at the same time" so enter-triggers see each other.
    async moveTogether(cards, opts) {
      this.deferEnter = [];
      try { for (const c of cards) await this.moveCard(c, 'battlefield', opts); }
      finally { const list = this.deferEnter; this.deferEnter = null; for (const [c, from] of list) if (c.zone === 'battlefield') this.onEnter(c, from); }
    }
    async fireDeath(c, ctrl, lki, died) {
      if (!died) return;
      if (lki && lki.equips) for (const eq of lki.equips) if (eq.zone === 'battlefield' && eq.def.isEquipment) this.queueTrigger('equippedDies', eq.controller, { only: eq, card: c });
      if (lki && lki.controller) for (const o of this.opps(lki.controller)) this.queueTrigger('oppCreatureDies', o, { card: c, ctrl: lki.controller });
      if (!(lki && lki.faceDown)) this.queueTrigger('dies', ctrl, { only: c, card: c });
      if (c.hitTurn === this.turn) for (const s of new Set(c.hitBy)) if (s.zone === 'battlefield' && s !== c) this.queueTrigger('victimDies', s.controller, { only: s, card: c });
      this.queueTrigger('allyDies', ctrl, { except: c, card: c });
      if (!this.deaths || this.deaths.turn !== this.turn) this.deaths = { turn: this.turn, n: 0 };
      this.deaths.n++;
      for (const p of this.players) { this.queueTrigger('creatureDies', p, { card: c, ctrl }); this.queueTrigger('creatureDiesOnce', p, { except: c, card: c, once: true }); }
      for (const p of this.players) for (const em of (p.emblems || [])) if (em.trig === 'creatureDies') this.pending.push({ src: em.src, ab: em, controller: p, info: { card: c, ctrl } });
      if (lki && lki.blitzed) this.pending.push({ src: c, ab: { effects: [{ e: 'draw', n: 1, who: 'you' }], text: 'Blitz — When this creature dies, draw a card.' }, controller: ctrl, info: {} });
      // persist / undying (checked against the counters it had as it died)
      if (c.zone === 'graveyard' && !c.isToken) {
        if (c.def.kw.has('undying') && !(lki && lki.p1 > 0)) { await this.moveCard(c, 'battlefield', { controller: c.owner, counter1: 1 }); this.msg(`${c.name} returns with undying!`, 'good'); }
        else if (c.def.kw.has('persist') && !(lki && lki.m1 > 0)) { await this.moveCard(c, 'battlefield', { controller: c.owner, counterM1: 1 }); this.msg(`${c.name} returns with persist!`, 'good'); }
      }
    }
    onEnter(c, from) {
      const p = c.controller;
      this.queueTrigger('etb', p, { only: c, card: c });
      if (this.isCreature(c)) this.queueTrigger('allyEtb', p, { except: c, card: c });
      if (from === 'graveyard' && this.isCreature(c)) for (const pl of this.players) this.queueTrigger('allyEtbFromGY', pl, { card: c, entered: c, gyOwner: c.owner });
      if (this.isCreature(c) && (from === 'graveyard' || c.castFromGY)) this.queueTrigger('allyEnterGY', p, { except: c, card: c });
      if (c.def.isLand) this.queueTrigger('landfall', p, { card: c });
      if (c.def.saga) this.addLore(c);
      if (c.def.isEquipment) this.queueTrigger('equipEtb', p, { card: c });
      if (c.def.types.includes('enchantment')) this.queueTrigger('enchEtb', p, { card: c });
      if (c.def.types.includes('artifact')) this.queueTrigger('artifactEtb', p, { card: c });
      // legend rule handled in SBA
    }
    // Sagas: add a lore counter and trigger that chapter
    addLore(c) {
      c.counters.lore = (c.counters.lore || 0) + 1;
      const n = c.counters.lore; const eff = c.def.saga.chapters[n];
      const tg = c.def.saga.targets && c.def.saga.targets[n];
      if (eff) this.pending.push({ src: c, ab: { effects: eff, target: tg, chapter: n, text: (c.def.saga.texts && c.def.saga.texts[n]) || `Chapter ${['', 'I', 'II', 'III', 'IV', 'V', 'VI'][n]}` }, controller: c.controller, info: { chapter: n } });
    }
    async draw(p, n = 1) {
      for (let i = 0; i < n; i++) {
        if (!p.library.length) { p.drewFromEmpty = true; this.msg(`${p.name} tried to draw from an empty deck!`, 'bad'); continue; }
        const c = p.library.shift(); c.zone = 'hand'; p.hand.push(c);
        await this.emit('draw', { player: p, card: c });
        this.queueTrigger('youDraw', p, {});
        if (p.drawTurn !== this.turn) { p.drawTurn = this.turn; p.drawnThisTurn = 0; } if (++p.drawnThisTurn === 2) this.queueTrigger('secondDraw', p, {});
        for (const o of this.opps(p)) this.queueTrigger('oppDraw', o, { drawer: p });
      }
    }
    async mill(p, n) {
      const cards = [];
      for (let i = 0; i < n && p.library.length; i++) { const c = p.library.shift(); c.zone = 'graveyard'; c.gyTurn = this.turn; c.gyFromBF = false; p.graveyard.push(c); cards.push(c); }
      if (cards.length) { this.msg(`${p.name} mills ${cards.map(c => c.name).join(', ')}.`, 'info'); await this.emit('mill', { player: p, cards }); }
      return cards;
    }
    async gainLife(p, n) {
      if (p.noGainTurn === this.turn) { if (n > 0) this.msg(`${p.name} can't gain life this turn.`, 'info'); return; }
      if (n > 0 && this.modN(p, 'halfGain')) n = Math.ceil(n / 2);
      if (n <= 0) return; p.life += n; await this.emit('life', { player: p, delta: n });
      if (p.lifeGainTurn !== this.turn) { p.lifeGainTurn = this.turn; p.lifeGained = 0; } p.lifeGained += n;
      this.queueTrigger('gainLife', p, {});
    }
    async loseLife(p, n) { if (n <= 0) return; p.life -= n; await this.emit('life', { player: p, delta: -n }); }
    async dealDamage(src, tgt, n, combat) {
      if (n <= 0) return 0;
      if (tgt.isPlayer && combat && src && src.controller && src.controller !== tgt) { // relics and curses that change damage to players
        if (this.modN(src.controller, 'halfCombat')) n = Math.floor(n / 2);
        if (this.modN(tgt, 'exposed')) n = Math.ceil(n * 1.5);
      }
      if (tgt.isPlayer && !combat && this.modN(tgt, 'shield')) n = Math.max(0, n - this.modN(tgt, 'shield'));
      if (n <= 0) return 0;
      if (tgt.phased) return 0;
      if (tgt.prevent && tgt.preventTurn === this.turn) { const k = Math.min(tgt.prevent, n); tgt.prevent -= k; n -= k; this.msg(`${k} damage to ${tgt.name} is prevented.`, 'info'); if (n <= 0) return 0; }
      if (!tgt.isPlayer && this.protFrom(tgt, src)) { this.msg(`${tgt.name} has protection from ${src.name}: no damage.`, 'info'); return 0; }
      if (tgt.isPlayer) {
        const nl = tgt.battlefield.find(x => x.def.nineLives);
        if (nl) {
          nl.counters.incarnation = (nl.counters.incarnation || 0) + 1; this.msg(`${nl.name} prevents ${n} damage (incarnation counter ${nl.counters.incarnation} of 9).`, 'info');
          if (nl.counters.incarnation === 9) this.pending.push({ src: nl, ab: { effects: [{ e: 'exileSrc' }], text: 'When there are nine or more incarnation counters on Nine Lives, exile it.' }, controller: tgt, info: {} });
          await this.emit('update', {}); return 0;
        }
      }
      if (tgt.isPlayer && tgt.preventAllTurn === this.turn) { this.msg(`Damage to ${tgt.name} is prevented.`, 'info'); return 0; }
      const srcCtl = src && src.controller;
      const infect = src && src.def && src.zone === 'battlefield' && this.has(src, 'infect');
      if (tgt.isPlayer && infect) {
        tgt.poison = (tgt.poison || 0) + n; this.msg(`${tgt.name} gets ${n} poison counter${n > 1 ? 's' : ''} (${tgt.poison}/10).`, 'damage');
        await this.emit('damage', { source: src, target: tgt, amount: n, combat }); tgt.damagedTurn = this.turn;
        if (src && combat && src.isCommander) { tgt.cmdDamage[src.id] = (tgt.cmdDamage[src.id] || 0) + n; }
      } else if (tgt.isPlayer) {
        tgt.damagedTurn = this.turn;
        await this.loseLife(tgt, n);
        if (combat && src && src.def && src.def.toxic) { tgt.poison = (tgt.poison || 0) + src.def.toxic; this.msg(`${tgt.name} gets ${src.def.toxic} poison counter${src.def.toxic > 1 ? 's' : ''} (toxic, ${tgt.poison}/10).`, 'damage'); }
        await this.emit('damage', { source: src, target: tgt, amount: n, combat });
        if (src && combat && src.isCommander) { tgt.cmdDamage[src.id] = (tgt.cmdDamage[src.id] || 0) + n; }
      } else if (tgt.zone === 'battlefield') {
        if (tgt.def.types.includes('planeswalker') && !this.isCreature(tgt)) tgt.counters.loyalty -= n;
        else if (infect || (src && src.def && src.zone === 'battlefield' && this.has(src, 'wither'))) { tgt.counters.m1 += n; if (this.has(src, 'deathtouch')) tgt.dt = true; this.queueTrigger('dealtDamage', tgt.controller, { only: tgt, amount: n, source: src }); }
        else { tgt.damage += n; if (src && src.def && this.isCreature(tgt)) { if (tgt.hitTurn !== this.turn) { tgt.hitTurn = this.turn; tgt.hitBy = []; } tgt.hitBy.push(src); } if (src && src.zone !== undefined && this.has(src, 'deathtouch')) tgt.dt = true; this.queueTrigger('dealtDamage', tgt.controller, { only: tgt, amount: n, source: src }); }
        await this.emit('damage', { source: src, target: tgt, amount: n, combat });
      } else return 0;
      if (src && src.def && src.zone === 'battlefield' && this.has(src, 'lifelink')) await this.gainLife(srcCtl, n);
      else if (src && src.def && src.def.kw && src.def.kw.has('lifelink') && src.zone !== 'battlefield') await this.gainLife(srcCtl || src.owner, n);
      return n;
    }

    // ---------- triggers ----------
    // extra conditions on "whenever you cast ..." abilities
    castTest(kind, p, item) {
      if (!item) return false;
      if (kind === 'mana4') return (item.manaSpent || 0) >= 4; // Sahagin
      if (kind === 'equipOrMine') return !!(item.card && item.card.def.isEquipment) || [...(item.targets || [item.target]), item.target2].some(t => t && t.zone === 'battlefield' && t.controller === p && this.isCreature(t)); // Danitha
      return true;
    }
    // "Whenever equipped creature becomes tapped"
    becameTapped(list) { for (const c of list) for (const eq of this.allPerms()) if (eq.attachedTo === c && eq.def.abilities.some(a => a.trig === 'equippedTapped')) this.queueTrigger('equippedTapped', eq.controller, { only: eq, attacker: c }); }
    queueTrigger(kind, p, info = {}) {
      for (const src of [...p.battlefield, ...(kind === 'cast' ? [] : [])]) {
        if (info.only && src !== info.only) continue;
        if (info.except && src === info.except) continue;
        (src.granted && src.granted.length ? src.def.abilities.concat(src.granted.filter(g => g.turn === this.turn).map(g => g.a)) : src.def.abilities).forEach((a, idx) => {
          if (a.trig !== kind) return;
          if (kind === 'allyEtbFromGY' && info.gyOwner && info.gyOwner !== p) return; // "from your graveyard"
          if (kind === 'allyEtbFromGY' && !a.selfToo && info.card === src) return;
          if (a.other && info.card === src) return; // "another creature"
          if (a.oppCreature && (!info.ctrl || info.ctrl === p)) return; // "a creature an opponent controls"
          if (a.yourCreatureOrArtifact && info.ctrl && info.ctrl !== p) return;
          if (a.legendary && !(info.card && info.card.def.legendary)) return;
          if (a.nontoken && info.card && info.card.isToken) return;
          if (a.evolve && !(info.card && info.card !== src && this.isCreature(info.card) && (this.power(info.card) > this.power(src) || this.toughness(info.card) > this.toughness(src)))) return;
          if (a.creatureOnly && !(info.card && info.card.def.isCreature)) return;
          if (a.subtype && !(info.card && info.card.def.subtypes.includes(a.subtype))) return;
          if (a.spellFilter && !this.spellIs(info.item && info.item.card, a.spellFilter)) return;
          if (a.minPower && !(info.sources || []).some(x => this.power(x) >= a.minPower)) return;
          if (a.oppOnly && info.hit && info.hit === p) return;
          // "Whenever one or more ..." abilities trigger once per batch of simultaneous events
          if (a.batch && this.pending.some(x => x.src === src && x.ab === a)) return;
          if (a.castTest && !this.castTest(a.castTest, p, info.item)) return;
          if (a.once || info.once) { const key = src.id + ':' + (a.onceKey || idx) + ':' + this.turn; if (this.oncePerTurn.has(key)) return; this.oncePerTurn.add(key); }
          this.pending.push({ src, ab: a, controller: p, info });
        });
        if (kind === 'castNoncreature' && this.has(src, 'prowess')) this.pending.push({ src, ab: { effects: [{ e: 'pump', p: 1, t: 1, kw: [], tgt: 'self' }], text: 'Prowess: +1/+1 until end of turn.' }, controller: p, info });
      }
      if (kind === 'dies' && info.only && info.only.zone === 'graveyard') {
        // dies triggers of the creature itself (it is now in the graveyard)
        info.only.def.abilities.forEach(a => { if (a.trig === 'dies') this.pending.push({ src: info.only, ab: a, controller: p, info }); });
      }
    }
    async flushTriggers() {
      while (this.pending.length) {
        const list = this.pending.splice(0).filter(x => !x.sba);
        // active player's triggers first on stack (resolve last)
        list.sort((a, b) => (a.controller.id === this.active ? 0 : 1) - (b.controller.id === this.active ? 0 : 1));
        for (const t of list) {
          if (t.ab.cond === 'gyLeft' && !t.controller.gyLeft) continue;
          if (t.ab.cond && typeof t.ab.cond === 'object' && !this.condMet(t.controller, t.ab.cond, t.src, t.info)) continue;
          if (t.ab.trig === 'endStepAny' && false) continue;
          if (!(t.ab.effects && t.ab.effects.length) && !(t.ab.modes && t.ab.modes.length)) continue;
          const item = { isStackItem: true, id: NEXT_ID++, kind: 'trigger', src: t.src, card: null, controller: t.controller, ab: t.ab, effects: t.ab.effects, info: t.info, text: pretty(t.ab.text, t.src.name) || (t.src.name + ' trigger') };
          if (t.ab.random && t.ab.modes && t.ab.modes.length) { const m = t.ab.modes[Math.floor(Math.random() * t.ab.modes.length)]; item.effects = m.effects; item.tspec = m.target; item.text = t.src.name + ': ' + pretty(m.text, t.src.name); await this.emit('randomMode', { src: t.src, text: pretty(m.text, t.src.name) }); }
          else if (t.ab.modes && t.ab.modes.length) {
            // "choose one" trigger: the controller picks a mode that has a legal target (none legal → it does nothing)
            const modes = t.ab.modes.filter(m => !m.target || this.legalTargets(t.controller, m.target, t.src).length);
            if (!modes.length) { this.msg(`${t.src.name}'s ability has no legal targets.`, 'info'); continue; }
            const pick = modes.length === 1 ? 0 : await t.controller.ctl.chooseMode(this, t.controller, modes, t.src, true);
            const m = modes[pick == null ? 0 : pick];
            item.effects = m.effects; item.tspec = m.target; item.text = t.src.name + ': ' + pretty(m.text, t.src.name);
          }
          else item.tspec = t.ab.target;
          // "you may pay X. When you do, ... target ..." (Terra): ask about paying first, choose the target after paying
          if (item.tspec && t.ab.optional && t.ab.payCost) {
            if (!this.legalTargets(t.controller, item.tspec, t.src).length) { this.msg(`${t.src.name}'s ability can't be used: ${this.noTargetWhy(item.tspec)}`, 'info'); await this.emit('cantUse', { player: t.controller, src: t.src, why: this.noTargetWhy(item.tspec) }); continue; }
            item.deferTspec = item.tspec; item.tspec = null;
          }
          if (item.tspec) {
            const tg = await this.pickTargets(t.controller, item.tspec, t.src, item);
            if (!tg) { continue; }
            if (tg !== 'none') { item.target = tg[0]; item.targets = tg; }
          }
          this.stack.push(item);
          await this.emit('stack', { item });
          this.msg(`${t.src.name} triggers: ${shortText(item.text)}`, 'trigger');
        }
      }
    }
    // Chooses targets for a spell or ability. Returns an array, 'none' (an "up to" ability with no target chosen) or null.
    async pickTargets(p, spec, src, item, legalIn) {
      let legal = legalIn || this.legalTargets(p, spec, src);
      const upTo = spec.upTo || (spec.count && !spec.exact);
      if (upTo && p.ctl.isAI && p.ctl.harmful && p.ctl.harmful(item.effects || [])) legal = legal.filter(t => t.isPlayer ? t !== p : t.controller !== p);
      if (!legal.length) return upTo ? 'none' : null;
      if (spec.exact && legal.length < spec.count) return null;
      const div = (item && item.effects || []).find(e => e.e === 'damageSplit');
      const total = div ? this.val(div.n, { p, src, x: item.x, info: item.info }) : 0;
      if (div && p.ctl.isAI) {
        if (total <= 0) return upTo ? 'none' : null;
        const m = this.aiSplit(p, legal, total, div.even ? 1 : spec.count || 1); if (!m.size) return upTo ? 'none' : null;
        item.split = m; return [...m.keys()];
      }
      // several cards from a graveyard: pick them all on one screen
      if (spec.kind === 'gycard' && spec.count > 1 && !p.ctl.isAI) {
        const ch = await p.ctl.chooseCards(this, p, legal, Math.min(spec.count, legal.length), `${src.name}: choose up to ${Math.min(spec.count, legal.length)} card${legal.length > 1 ? 's' : ''}`, 'upTo');
        const l = (ch || []).filter(c => !spec.sameOwner || c.owner === ch[0].owner); return l.length ? l : 'none';
      }
      const first = await p.ctl.chooseTarget(this, p, spec, legal, src, item);
      if (!first) return upTo ? 'none' : null;
      const all = [first];
      while (spec.count && all.length < spec.count) {
        const rest = legal.filter(t => !all.includes(t) && (!spec.sameOwner || t.owner === first.owner));
        if (!rest.length || (div && all.length >= total)) break;
        if (!spec.exact && !(await p.ctl.chooseYesNo(this, p, `${src.name}: choose another target? (up to ${spec.count})`, { kind: 'moreTargets' }))) break;
        const t = await p.ctl.chooseTarget(this, p, spec, rest, src, item);
        if (!t) break;
        all.push(t);
      }
      if (div && !div.even && all.length > 1) item.split = await p.ctl.chooseSplit(this, p, src, all, total);
      return all;
    }
    noTargetWhy(spec) {
      if (spec.kind === 'gycard') {
        const what = (spec.types || ['card']).join(' or ') + ' card' + (spec.powerMax != null ? ` with power ${spec.powerMax} or less` : '') + (spec.mvMax != null ? ` with mana value ${spec.mvMax} or less` : '');
        return `there's no ${what} in ${spec.oppGY ? "an opponent's" : spec.anyGY ? 'any' : 'your'} graveyard.`;
      }
      return 'there is no legal target.';
    }
    async chooseTargetFor(p, spec, src, item) {
      const legal = this.legalTargets(p, spec, src);
      if (!legal.length) return null;
      return await p.ctl.chooseTarget(this, p, spec, legal, src, item);
    }

    // ---------- targeting ----------
    matchesPerm(spec, c, p, src) {
      if (c.zone !== 'battlefield') return false;
      const types = spec.types || [];
      if (types.length) {
        const ok = types.some(t => t === 'creature' ? this.isCreature(c) : t === 'nonland' ? !c.def.isLand : c.def.types.includes(t) || c.def.subtypes.some(x => x.toLowerCase() === t) || (t === 'permanent'));
        if (!ok) return false;
      }
      if (spec.nonTypes && spec.nonTypes.some(t => t === 'land' ? c.def.isLand : t === 'creature' ? this.isCreature(c) : t === 'token' ? c.isToken : t === 'legendary' ? c.def.legendary : t === 'basic' ? c.def.basic : c.def.types.includes(t) || c.def.subtypes.some(x => x.toLowerCase() === t))) return false;
      if (spec.nonColor && (c.def.colors || []).includes(spec.nonColor)) return false;
      if (spec.colors && !spec.colors.some(k => (c.def.colors || []).includes(k))) return false;
      if (spec.allTypes && !spec.allTypes.every(t => t === 'creature' ? this.isCreature(c) : c.def.types.includes(t) || c.def.subtypes.some(x => x.toLowerCase() === t))) return false;
      if (spec.basicOnly && !c.def.basic) return false;
      if (spec.nonToken && c.isToken) return false;
      if (spec.token && !c.isToken) return false;
      if (spec.blocking && !c.blocking) return false;
      if (spec.noFlying && this.has(c, 'flying')) return false;
      if (spec.kwNeed && !this.has(c, spec.kwNeed)) return false;
      if (spec.untapped && c.tapped) return false;
      if (spec.toughMax != null && this.toughness(c) > spec.toughMax) return false;
      if (spec.toughMin != null && this.toughness(c) < spec.toughMin) return false;
      if (src && src.def && this.protFrom(c, src)) return false;
      if (spec.you && c.controller !== p) return false;
      if (spec.opp && c.controller === p) return false;
      // "artifact, enchantment, or creature with power 4 or greater": the last part only describes the creature
      const free = types.length > 1 && types.some(t => t !== 'creature' && c.def.types.includes(t));
      if (spec.flying && !free && !this.has(c, 'flying')) return false;
      if (spec.damaged && !c.damage && !c.dt) return false;
      if (spec.stunned && !c.counters.stun) return false;
      if (spec.combat && !(c.attacking || c.blocking)) return false;
      if (spec.tapped && !c.tapped) return false;
      if (spec.powerMin != null && !free && this.power(c) < spec.powerMin) return false;
      if (spec.powerMax != null && this.power(c) > spec.powerMax) return false;
      if (spec.mvMax != null && c.def.cmc > spec.mvMax) return false;
      if (spec.mvMin != null && c.def.cmc < spec.mvMin) return false;
      if (spec.nonBasic && c.def.basic) return false;
      if (spec.legendary && !c.def.legendary) return false;
      if (spec.subtype && !c.def.subtypes.includes(spec.subtype)) return false;
      if (spec.attacking && !c.attacking) return false;
      if (spec.other && src && c === src) return false;
      if (c.phased) return false;
      if (c.controller !== p && (this.has(c, 'hexproof'))) return false;
      if (this.has(c, 'shroud')) return false;
      return true;
    }
    legalTargets(p, spec, src) {
      const out = [];
      if (spec.kind === 'any') {
        this.players.forEach(pl => { if (!pl.lost) out.push(pl); });
        this.allPerms().forEach(c => { if ((this.isCreature(c) || c.def.types.includes('planeswalker')) && this.matchesPerm({}, c, p, src)) out.push(c); });
      } else if (spec.kind === 'player') {
        this.players.forEach(pl => { if (!pl.lost && (!spec.opp || pl !== p)) out.push(pl); });
        if (spec.orPW) this.allPerms().forEach(c => { if (c.def.types.includes('planeswalker') && (!spec.opp || c.controller !== p)) out.push(c); });
      } else if (spec.kind === 'permanent') {
        this.allPerms().forEach(c => { if (this.matchesPerm(spec, c, p, src)) out.push(c); });
      } else if (spec.kind === 'spell') {
        this.stack.forEach(it => {
          if (it.kind !== 'spell') return;
          if (src && it.card === src) return;
          if (spec.types && spec.types.length && !spec.types.some(t => it.card.def.types.includes(t))) return;
          if (spec.nonTypes && spec.nonTypes.some(t => it.card.def.types.includes(t))) return;
          if (spec.colors && !spec.colors.some(k => (it.card.def.colors || []).includes(k))) return;
          if (spec.atYours && !(it.targets || [it.target]).some(t => t && (t === p ? spec.atYours.you : !t.isPlayer && t.controller === p && t.zone === 'battlefield' && (!spec.atYours.creature || this.isCreature(t))))) return;
          { const mv = it.card.def.cmc + (it.x || 0) * (it.card.def.cost.x || 0); if (spec.mvMin != null && mv < spec.mvMin) return; if (spec.mvMax != null && mv > spec.mvMax) return; }
          out.push(it);
        });
      } else if (spec.kind === 'gycard') {
        const gys = spec.oppGY ? this.opps(p) : spec.anyGY ? this.players : [p];
        gys.forEach(pl => pl.graveyard.forEach(c => {
          const types = spec.types || [];
          if (types.length && !types.some(t => c.def.types.includes(t)) && !(spec.subtypes && spec.subtypes.some(t => c.def.subtypes.includes(t)))) return;
          if (spec.permanent && !c.def.isPermanent) return;
          if (spec.legendary && !c.def.legendary) return;
          if (spec.nonland && c.def.isLand) return;
          if (spec.mvMax != null && c.def.cmc > spec.mvMax) return;
          if (spec.powerMax != null && (c.def.power || 0) > spec.powerMax) return;
          if (spec.nonSubtype && c.def.subtypes.includes(spec.nonSubtype)) return;
          if (spec.other && c === src) return;
          if (spec.nonTypes && spec.nonTypes.some(t => t === 'legendary' ? c.def.legendary : c.def.types.includes(t) || c.def.subtypes.some(x => x.toLowerCase() === t))) return;
          if (spec.subtypes && !types.length && !spec.subtypes.some(t => c.def.subtypes.includes(t))) return;
          if (spec.historic && !(c.def.types.includes('artifact') || c.def.legendary || c.def.saga || c.def.subtypes.includes('Saga'))) return;
          out.push(c);
        }));
      }
      return out;
    }
    stillLegal(p, spec, tgt, src) {
      if (!spec || !tgt) return true;
      return this.legalTargets(p, spec, src).includes(tgt);
    }

    // ---------- actions available ----------
    isSorceryTime(p) { return this.active === p.id && (this.step === 'main1' || this.step === 'main2') && this.stack.length === 0; }
    // Cards p may cast from a graveyard or exile because of an effect (Locke, Thor, ...). Stale entries
    // (the card moved since) are ignored.
    // Turn number on which p's next turn ends ("until the end of your next turn"), counting every seat at the table.
    turnOfNextEnd(p) {
      const n = this.players.length; let steps = 0, i = this.active;
      do { i = (i + 1) % n; if (!this.players[i].lost) steps++; } while (i !== p.id && steps <= n);
      return this.turn + steps;
    }
    castPermsFor(p) { return (p.castPerms || []).filter(x => x.card.zone === x.zone && x.until >= this.turn && (!x.from || x.from <= this.turn) && (!x.whileSrc || (x.whileSrc.zone === 'battlefield' && x.whileSrc.controller === p))); }
    playable(p) {
      const acts = [];
      const sorc = this.isSorceryTime(p);
      const timing = d => sorc || d.isInstant;
      const myTurn = this.active === p.id;
      for (const c of p.hand) {
        const d = c.def;
        if (d.isLand) { if (sorc && p.landsPlayed < p.landLimit) acts.push({ type: 'land', card: c, label: 'Play land' }); }
        else if (timing(d) && this.castable(p, c)) acts.push({ type: 'cast', card: c, label: 'Cast' });
        if (d.ninjutsu && myTurn && this.combat && this.step === 'blockers' && this.combat.attackers.some(a => a.zone === 'battlefield' && a.attacking && a.controller === p && !a.wasBlocked) && this.canPay(p, Cards.parseCost(d.ninjutsu))) acts.push({ type: 'ninjutsu', card: c, idx: 'ninjutsu', label: `Ninjutsu ${d.ninjutsu} (return an unblocked attacker, put ${c.name} in attacking)` });
        if (d.blitz && timing(d) && this.castable(p, c, { via: 'blitz' })) acts.push({ type: 'cast', card: c, via: 'blitz', idx: 'blitz', alt: true, label: `Blitz ${d.blitz.cost} (discard a card)` });
        if (d.evoke && timing(d) && this.castable(p, c, { altCost: d.evoke })) acts.push({ type: 'cast', card: c, via: 'evoke', idx: 'evoke', alt: true, label: `Evoke ${d.evoke} (it's sacrificed when it enters)` });
        if (d.kicker && timing(d) && this.castable(p, c, { kicked: true })) acts.push({ type: 'cast', card: c, kicked: true, idx: 'kick', alt: true, label: `Cast with kicker ${d.kicker}` });
        if (d.buyback && timing(d) && this.castable(p, c, { extra: d.buyback })) acts.push({ type: 'cast', card: c, via: 'buyback', idx: 'buyback', alt: true, label: `Cast with buyback ${d.buyback} (it comes back to your hand)` });
        if (d.overload && timing(d) && this.castable(p, c, { altCost: d.overload.cost, overload: true })) acts.push({ type: 'cast', card: c, via: 'overload', idx: 'overload', alt: true, label: `Overload ${d.overload.cost} (${d.overload.short || 'affects each one'})` });
        if (d.dash && timing(d) && this.castable(p, c, { altCost: d.dash })) acts.push({ type: 'cast', card: c, via: 'dash', idx: 'dash', alt: true, label: `Dash ${d.dash} (haste; returns to your hand at end of turn)` });
        if (d.morph && sorc && this.canPay(p, Cards.parseCost('{3}'))) acts.push({ type: 'cast', card: c, via: 'faceDown', idx: 'faceDown', alt: true, label: `Cast face down for {3} (a 2/2${d.morph.disguise ? ' with ward {2}' : ''}; turn it face up any time for its ${d.morph.word} cost ${d.morph.cost})` });
        if (d.bestow && timing(d) && this.allPerms().some(x => this.isCreature(x)) && this.castable(p, c, { altCost: d.bestow })) acts.push({ type: 'cast', card: c, via: 'bestow', idx: 'bestow', alt: true, label: `Bestow ${d.bestow} (cast it as an Aura on a creature; if that creature leaves, it becomes a creature again)` });
        if (d.warp && timing(d) && this.castable(p, c, { altCost: d.warp })) acts.push({ type: 'cast', card: c, via: 'warp', idx: 'warp', alt: true, label: `Warp ${d.warp} (exiled at end of turn; cast it again later)` });
        if (d.plot && sorc && this.canPay(p, Cards.parseCost(d.plot))) acts.push({ type: 'plot', card: c, idx: 'plot', label: `Plot ${d.plot} (exile it; cast it free on a later turn)` });
        if (d.foretell && myTurn && this.canPay(p, Cards.parseCost('{2}'))) acts.push({ type: 'foretell', card: c, idx: 'foretell', label: `Foretell (pay {2}, exile it face down; cast it later for ${d.foretell})` });
        if (d.cycling && this.canPay(p, Cards.parseCost(d.cycling.cost))) acts.push({ type: 'cycle', card: c, label: (d.cycling.land ? d.cycling.land + 'cycling ' : 'Cycling ') + d.cycling.cost });
        if (d.handAbility && this.canPay(p, Cards.parseCost(d.handAbility.cost))) acts.push({ type: 'handActivate', card: c, idx: 'hand', label: shortText(d.handAbility.text) });
      }
      for (const c of p.command) if (timing(c.def) && this.castable(p, c)) acts.push({ type: 'cast', card: c, label: 'Cast commander' });
      const banon = myTurn && p.prayUsedTurn !== this.turn && p.battlefield.some(x => x.def.pray);
      const edgar = myTurn && p.edgarUsedTurn !== this.turn && p.battlefield.some(x => x.def.edgar);
      for (const c of p.graveyard) {
        const d = c.def;
        if (d.flashback && timing(d) && this.castable(p, c, { altCost: d.flashback })) acts.push({ type: 'cast', card: c, flashback: true, label: 'Flashback ' + d.flashback });
        if (d.unearth && sorc && this.canPay(p, Cards.parseCost(d.unearth))) acts.push({ type: 'unearth', card: c, label: 'Unearth ' + d.unearth });
        if (d.disturb && d.back && d.back.isCreature && timing(d) && this.castable(p, c, { altCost: d.disturb })) acts.push({ type: 'cast', card: c, via: 'disturb', idx: 'disturb', alt: true, label: `Disturb ${d.disturb} (cast it transformed from your graveyard)` });
        if (d.jumpStart && timing(d) && p.hand.length && this.castable(p, c)) acts.push({ type: 'cast', card: c, via: 'jumpStart', idx: 'jumpStart', alt: true, label: 'Jump-start (cast from graveyard, discard a card)' });
        if (d.mayhem && c.discardTurn === this.turn && timing(d) && this.castable(p, c, { altCost: d.mayhem })) acts.push({ type: 'cast', card: c, via: 'mayhem', idx: 'mayhem', alt: true, label: `Mayhem ${d.mayhem} (cast it from your graveyard)` });
        if (d.blitz && d.blitz.fromGY && timing(d) && this.castable(p, c, { via: 'blitz' })) acts.push({ type: 'cast', card: c, via: 'blitz', idx: 'blitz', alt: true, label: `Blitz ${d.blitz.cost} from graveyard (discard a card)` });
        if (banon && d.isCreature && c.gyTurn === this.turn && !c.gyFromBF && timing(d) && this.castable(p, c)) acts.push({ type: 'cast', card: c, via: 'pray', idx: 'pray', alt: true, label: 'Pray — cast from graveyard (Banon)' });
        if (edgar && d.types.includes('artifact') && !d.isLand && timing(d) && this.castable(p, c)) acts.push({ type: 'cast', card: c, via: 'edgar', idx: 'edgar', alt: true, label: 'Cast from graveyard (Edgar) — enters tapped' });
        if (d.gyAbility && d.gyAbility.sacModified && !p.battlefield.some(x => this.isCreature(x) && this.modified(x))) continue;
        if (d.gyAbility && (!d.gyAbility.sorcery || sorc) && this.canPay(p, Cards.parseCost(d.gyAbility.cost))) acts.push({ type: 'gyActivate', card: c, idx: 'gy', label: shortText(d.gyAbility.text) });
      }
      // Summoning Materia: cast creature spells from the top of your library
      const top = p.library[0];
      if (top && top.def.isCreature && p.battlefield.some(x => x.def.castTopCreatures && x.attachedTo) && timing(top.def) && this.castable(p, top)) acts.push({ type: 'cast', card: top, via: 'perm', perm: { card: top, zone: 'library', until: this.turn, why: 'top of library' }, idx: 'top', alt: true, label: `Cast ${top.name} from the top of your library` });
      for (const perm of this.castPermsFor(p)) {
        const c = perm.card, d = c.def;
        if (acts.some(a => a.card === c && a.via === 'perm')) continue;
        if (d.isLand) { if (perm.land && sorc && p.landsPlayed < p.landLimit) acts.push({ type: 'land', card: c, via: 'perm', perm, label: `Play ${c.name} (${perm.why})` }); continue; }
        if (perm.sorc && !sorc) continue;
        if (perm.altCost && !((timing(d) || perm.sorc) && this.castable(p, c, { altCost: perm.altCost }))) continue;
        if (perm.sorc) { acts.push({ type: 'cast', card: c, via: 'perm', perm, idx: 'perm', alt: true, label: `Cast ${c.name} (${perm.why})` }); continue; }
        if (timing(d) && this.castable(p, c, { anyType: perm.anyType, altCost: perm.altCost })) acts.push({ type: 'cast', card: c, via: 'perm', perm, idx: 'perm', alt: true, label: `Cast ${c.name} (${perm.why})` });
      }
      for (const c of p.battlefield) { const uc = this.upCost(c); if (uc && this.canPay(p, Cards.parseCost(uc))) acts.push({ type: 'turnUp', card: c, idx: 'turnUp', label: `Turn face up for ${uc} — it's ${c.hidden.name}` }); }
      for (const c of p.battlefield) if (c.prepared && c.def.prepSpell) {
        const sd = c.def.prepSpell; if (!c.prepCopy) { c.prepCopy = this.makeCard(sd, p); c.prepCopy.isSpellCopy = true; c.prepCopy.zone = 'limbo'; }
        if ((sorc || sd.isInstant) && this.castable(p, c.prepCopy)) acts.push({ type: 'castPrepared', card: c, idx: 'prep', label: `Cast a copy of ${sd.name} ${sd.mc} (prepared)` });
      }
      for (const c of p.battlefield) {
        c.def.abilities.forEach((a, idx) => {
          if (!a.act) return;
          if ((a.sorcery || a.loyalty != null) && !sorc) return;
          if (a.myTurn && !myTurn) return;
          if (this.canActivate(p, c, a)) acts.push({ type: 'activate', card: c, idx, label: abilityLabel(a) });
        });
        if (c.def.crew && !this.isCreature(c) && !c.crewed) {
          const pw = p.battlefield.filter(x => x !== c && this.isCreature(x) && !x.tapped).reduce((s, x) => s + this.power(x), 0);
          if (pw >= c.def.crew) acts.push({ type: 'crew', card: c, label: 'Crew ' + c.def.crew });
        }
      }
      return acts;
    }
    teamworkPower(p) { return p.battlefield.filter(x => this.isCreature(x) && !x.tapped).reduce((s, x) => s + Math.max(0, this.power(x)), 0); }
    castable(p, c, opts = {}) {
      const d = c.def;
      if (d.isLand) return false;
      const others = p.hand.filter(x => x !== c).length;
      if (this.active !== p.id && this.players[this.active] && this.players[this.active].battlefield.some(x => x.def.flail && x.attachedTo)) return false;
      if (d.castCond && !this.condMet(p, d.castCond, c)) return false;
      if (d.addlCost && d.addlCost.sacCreature && !p.battlefield.some(x => this.isCreature(x))) return false;
      const discards = (d.addlCost && d.addlCost.discard || 0) + (opts.via === 'blitz' ? d.blitz.discard : 0);
      if (discards && others < discards) return false;
      const cOpts = Object.assign({ x: 0 }, opts);
      if (opts.via === 'blitz') cOpts.altCost = d.blitz.cost;
      const cost = this.costOf(p, c, cOpts);
      if (!opts.free && !this.canPay(p, cost, null, Object.assign({ anyType: opts.anyType }, this.helpOpts(p, c)))) return false;
      // need targets?
      const spec = opts.overload ? null : opts.kicked && d.spell && d.spell.kickedTarget ? d.spell.kickedTarget : this.castTargetSpec(c);
      if (spec && spec.exact && !opts.kicked) { // needs all its targets
        let l = this.legalTargets(p, spec, c); if (p.ctl.isAI && p.ctl.harmful(d.spell && d.spell.effects || [])) l = l.filter(t => t.isPlayer ? t !== p : t.controller !== p);
        if (l.length < spec.count) return false;
      }
      if (spec && (!spec.count || spec.kind === 'any' || p.ctl.isAI) && !this.legalTargets(p, spec, c).length && !(d.spell && d.spell.modes)) {
        if (!(d.teamwork && this.teamworkPower(p) >= d.teamwork && this.legalTargets(p, d.teamworkTarget, c).length)) return false;
      }
      if (d.spell && d.spell.modes && !d.spell.modes.some(m => !m.target || this.legalTargets(p, m.target, c).length)) return false;
      return true;
    }
    castTargetSpec(c) {
      const d = c.def;
      if (d.enchantSpec) return Object.assign({ aura: true }, d.enchantSpec);
      if (d.enchant === 'creature' || d.isAura) return { kind: 'permanent', types: ['creature'], aura: true };
      if (d.spell && d.spell.target) return d.spell.target;
      return null;
    }
    canActivate(p, c, a) {
      if (a.loyalty != null) {
        if (c.usedLoyalty === this.turn) return false;
        if (a.loyalty < 0 && c.counters.loyalty + a.loyalty < 0) return false;
      }
      const cost = a.cost || { mana: '' };
      if (cost.tap && (c.tapped || (this.isCreature(c) && c.sick && !this.has(c, 'haste')))) return false;
      if (cost.sacCreature && !p.battlefield.some(x => this.isCreature(x) && (cost.sacCreature !== 'other' || x !== c))) return false;
      if (cost.sacPerm && !p.battlefield.some(x => cost.sacPerm.some(t => this.permIs(x, t)))) return false;
      if (a.cond && !this.condMet(p, a.cond, c)) return false;
      if (a.once && c.usedOnce === this.turn) return false;
      if (a.exhaust && c.exhausted && c.exhausted.includes(a)) return false;
      if (cost.rmCounter && (c.counters[cost.rmCounter] || 0) < 1) return false;
      if (cost.discard && !p.hand.length) return false;
      if (cost.life && p.life < cost.life) return false;
      if (cost.mill && !p.library.length) return false;
      if (cost.mana) { let mc = Cards.parseCost(cost.mana); if (a.equip) mc = this.equipCost(p, c, a, null, mc); if (!this.canPay(p, mc, cost.tap ? [c] : null)) return false; }
      if (a.equip && !p.battlefield.some(x => this.isCreature(x) && x !== c.attachedTo && this.matchesPerm({ kind: 'permanent', types: ['creature'], you: true }, x, p, c))) return false;
      if (a.target && !a.target.upTo && !a.target.count && !this.legalTargets(p, a.target, c).length) return false;
      if (a.modes && !a.modes.some(m => !m.target || this.legalTargets(p, m.target, c).length)) return false;
      if (a.effects && a.effects.some(e => e.e === 'coinOfFate') && p.graveyard.filter(x => x.def.isCreature).length < 2) return false;
      return true;
    }

    // ---------- performing actions ----------
    async perform(p, act) {
      if (act.type === 'land') {
        if (act.perm) p.castPerms = (p.castPerms || []).filter(x => x !== act.perm);
        return this.playLand(p, act.card);
      }
      if (act.type === 'cast') {
        const c = act.card;
        if (act.via === 'faceDown' && !c.hidden) { this.hideAs(c, this.faceDownDef(c.def)); c.faceDown = true; }
        if (act.via === 'bestow' && !c.hidden) { this.hideAs(c, this.bestowDef(c.def)); c.bestowed = true; }
        const ok = await this.cast(p, c, act);
        if (!ok && c.hidden && c.zone === 'hand') this.reveal(c);
        return ok;
      }
      if (act.type === 'turnUp') {
        const c = act.card, real = c.hidden, uc = this.upCost(c);
        if (!uc || c.zone !== 'battlefield') return false;
        if (!(await this.pay(p, Cards.parseCost(uc)))) return false;
        this.reveal(c);
        this.msg(`🎭 ${p.name} turns a face-down creature face up: it's ${c.name}!`, 'good');
        if (real.morph && real.morph.mega) { c.counters.p1++; this.msg(`Megamorph: ${c.name} gets a +1/+1 counter.`, 'info'); }
        if (real.faceUpCounters) c.counters.p1 += real.faceUpCounters;
        for (const a of real.abilities) if (a.trig === 'turnedUp') this.pending.push({ src: c, ab: a, controller: p, info: {} });
        await this.emit('update', {});
        await this.flushTriggers();
        return true;
      }
      if (act.type === 'activate') return this.activate(p, act.card, act.idx);
      if (act.type === 'handActivate' || act.type === 'gyActivate') return this.activateFromZone(p, act.card, act.type === 'handActivate' ? act.card.def.handAbility : act.card.def.gyAbility, act.type);
      if (act.type === 'ninjutsu') {
        const c = act.card, cb = this.combat; if (!cb) return false;
        const un = cb.attackers.filter(a => a.zone === 'battlefield' && a.attacking && a.controller === p && !a.wasBlocked);
        if (!un.length) return false;
        const ch = un.length === 1 ? un : await p.ctl.chooseCards(this, p, un, 1, `Ninjutsu: return an unblocked attacker to your hand`, 'sacrifice');
        const back = (ch || [])[0]; if (!back) return false;
        if (!(await this.pay(p, Cards.parseCost(c.def.ninjutsu)))) return false;
        const def = this.defOf(back);
        this.msg(`${p.name} uses ninjutsu: ${back.name} returns to hand and ${c.name} enters attacking!`, 'attack');
        await this.moveCard(back, 'hand');
        await this.moveCard(c, 'battlefield', { controller: p, tapped: true });
        c.attacking = true; cb.attackers.push(c); if (cb.targets) cb.targets.set(c, def); if (cb.blocks) cb.blocks.set(c, []);
        await this.flushTriggers();
        return true;
      }
      if (act.type === 'castPrepared') {
        const c = act.card, cp = c.prepCopy; if (!c.prepared || !cp) return false;
        const ok = await this.cast(p, cp, {});
        if (ok) { c.prepared = false; c.prepCopy = null; this.msg(`${c.name} is no longer prepared.`, 'info'); }
        return ok;
      }
      if (act.type === 'plot') {
        const c = act.card; if (!(await this.pay(p, Cards.parseCost(c.def.plot)))) return false;
        this.removeFromZone(c); c.zone = 'exile'; p.exile.push(c);
        p.castPerms = (p.castPerms || []).concat([{ card: c, zone: 'exile', until: Infinity, from: this.turn + 1, altCost: '{0}', sorc: true, why: 'plotted — free' }]);
        this.msg(`${p.name} plots ${c.name} (it can be cast for free on a later turn).`, 'info');
        await this.emit('move', { card: c, from: 'hand', to: 'exile' });
        return true;
      }
      if (act.type === 'foretell') {
        const c = act.card; if (!(await this.pay(p, Cards.parseCost('{2}')))) return false;
        this.removeFromZone(c); c.zone = 'exile'; c.foretold = true; p.exile.push(c);
        p.castPerms = (p.castPerms || []).concat([{ card: c, zone: 'exile', until: Infinity, from: this.turn + 1, altCost: c.def.foretell, why: 'foretold, ' + c.def.foretell }]);
        this.msg(`${p.name} foretells a card (pays {2} and exiles it face down).`, 'info');
        await this.emit('move', { card: c, from: 'hand', to: 'exile' });
        return true;
      }
      if (act.type === 'cycle') {
        const c = act.card; if (!(await this.pay(p, Cards.parseCost(c.def.cycling.cost)))) return false;
        await this.moveCard(c, 'graveyard');
        this.msg(`${p.name} cycles ${c.name}.`, 'info');
        if (c.def.cycling.land) await this.fx_searchLand(p, { n: 1, dest: 'hand', type: c.def.cycling.land });
        else await this.draw(p, 1);
        return true;
      }
      if (act.type === 'unearth') {
        // Unearth is an activated ability: it goes on the stack
        const c = act.card; if (!(await this.pay(p, Cards.parseCost(c.def.unearth)))) return false;
        const item = { isStackItem: true, id: NEXT_ID++, kind: 'ability', src: c, card: null, controller: p, ab: { effects: [{ e: 'unearth' }] }, effects: [{ e: 'unearth' }], text: `Unearth ${c.name}` };
        this.msg(`${p.name} activates unearth on ${c.name}.`, 'ability');
        this.stack.push(item); await this.emit('stack', { item }); await this.flushTriggers();
        return true;
      }
      if (act.type === 'crew') {
        const c = act.card; let need = c.def.crew;
        const crew = p.battlefield.filter(x => x !== c && this.isCreature(x) && !x.tapped).sort((a, b) => this.power(a) - this.power(b));
        const chosen = []; for (const x of crew) { if (need <= 0) break; chosen.push(x); need -= this.power(x); }
        chosen.forEach(x => x.tapped = true); this.becameTapped(chosen); c.crewed = true;
        await this.emit('tap', { cards: chosen });
        this.msg(`${p.name} crews ${c.name} with ${chosen.map(x => x.name).join(', ')}.`, 'info');
        return true;
      }
      return false;
    }
    async playLand(p, c) {
      p.landsPlayed++;
      this.msg(`${p.name} plays ${c.name}.`, 'land');
      await this.moveCard(c, 'battlefield', { controller: p });
      await this.flushTriggers();
      return true;
    }
    async cast(p, c, act = {}) {
      const d = c.def;
      const via = act.via || null;
      const item = { isStackItem: true, id: NEXT_ID++, kind: 'spell', card: c, controller: p, x: 0, text: d.text };
      const opts = {};
      if (act.flashback) { opts.altCost = d.flashback; item.flashback = true; }
      if (via === 'blitz') { opts.altCost = d.blitz.cost; item.blitz = true; }
      if (via === 'buyback') { opts.extra = d.buyback; item.buyback = true; }
      if (via === 'evoke') { opts.altCost = d.evoke; item.evoke = true; }
      if (via === 'dash') { opts.altCost = d.dash; item.dash = true; }
      if (via === 'disturb') { opts.altCost = d.disturb; item.disturb = true; }
      if (via === 'warp') { opts.altCost = d.warp; item.warp = true; }
      if (via === 'mayhem') { opts.altCost = d.mayhem; }
      if (via === 'jumpStart') item.flashback = true;
      if (act.madness) opts.altCost = d.madness;
      if (c.zone === 'hand' && d.rebound) item.rebound = true;
      if (act.free) opts.free = true;
      if (act.anyType || (act.perm && act.perm.anyType)) opts.anyType = true;
      if (act.perm && act.perm.altCost) opts.altCost = act.perm.altCost;
      if (act.kicked) { opts.kicked = true; item.kicked = true; }
      if (this.nextSacAtEnd === c) { item.sacAtEnd = !!d.isCreature; this.nextSacAtEnd = null; }
      // modes
      if (via === 'overload') { opts.altCost = d.overload.cost; item.effects = d.overload.effects; item.overload = true; }
      else if (d.spell && d.spell.modes) {
        let modes = d.spell.modes.map((m, i) => ({ m, i })).filter(({ m }) => !m.target || this.legalTargets(p, m.target, c).length);
        if (d.spell.tiered) modes = modes.filter(({ m }) => { const k = Cards.parseCost(m.addCost || ''); return this.canPay(p, this.costOf(p, c, Object.assign({}, opts, { extra: m.addCost }))); });
        if (!modes.length) return false;
        const pick = await p.ctl.chooseMode(this, p, modes.map(x => x.m), c);
        if (pick == null) return false;
        const mode = modes[pick].m;
        item.effects = mode.effects.slice(); item.tspec = mode.target; item.modeText = mode.text;
        if (mode.addCost) opts.extra = mode.addCost;
        // "choose two" / "choose one or both" / "choose one or more"
        const maxN = d.spell.chooseN || 1; const used = [modes[pick].i];
        while (used.length < maxN) {
          const rest = modes.filter(x => !used.includes(x.i)); if (!rest.length) break;
          if (d.spell.chooseOptional && !(await p.ctl.chooseYesNo(this, p, `${c.name}: choose another mode too?`, { kind: 'moreModes', modes: rest.map(x => x.m) }))) break;
          const pk = await p.ctl.chooseMode(this, p, rest.map(x => x.m), c);
          if (pk == null) break;
          const m2 = rest[pk].m; used.push(rest[pk].i);
          if (m2.target && item.tspec) { item.tspec2 = m2.target; item.effects.push(...m2.effects.map(e => e.tgt === 'T' ? Object.assign({}, e, { tgt: 'T2' }) : e)); }
          else { if (m2.target) item.tspec = m2.target; item.effects.push(...m2.effects); }
          item.modeText += ' + ' + m2.text;
        }
      } else if (d.spell) { item.effects = item.kicked && d.spell.kickedEffects ? d.spell.kickedEffects : d.spell.effects; item.tspec = item.kicked && d.spell.kickedTarget ? d.spell.kickedTarget : d.spell.target; item.tspec2 = d.spell.target2; }
      else if (d.enchantSpec) { item.tspec = Object.assign({ aura: true }, d.enchantSpec); item.aura = true; }
      else if (d.enchant === 'creature' || d.isAura) { item.tspec = { kind: 'permanent', types: ['creature'], aura: true }; item.aura = true; }
      // Teamwork (Too Evil to Stay Dead): optionally tap creatures with total power 4+ to widen the target
      let teamTap = null;
      if (d.teamwork && this.teamworkPower(p) >= d.teamwork && this.legalTargets(p, d.teamworkTarget, c).length) {
        const normal = this.legalTargets(p, item.tspec, c);
        const bigger = this.legalTargets(p, d.teamworkTarget, c).filter(x => !normal.includes(x));
        if (bigger.length && (!normal.length || await p.ctl.chooseYesNo(this, p, `${c.name}: use Teamwork? (Tap creatures you control with total power ${d.teamwork} or more so you can return ANY creature card, not just mana value 4 or less.)`, { kind: 'teamwork', bigger, normal }))) {
          item.tspec = d.teamworkTarget; item.teamwork = true;
        }
      }
      // X
      if (d.cost.x && !opts.free) {
        const base = this.costOf(p, c, Object.assign({ x: 0 }, opts));
        const max = Math.max(0, this.maxManaAvailable(p) - (base.generic + ['W', 'U', 'B', 'R', 'G', 'C'].reduce((s, k) => s + base[k], 0) + base.hybrid.length));
        const x = await p.ctl.chooseX(this, p, c, max);
        if (x == null) return false;
        item.x = x; opts.x = x;
      }
      // targets
      if (item.tspec) {
        // a discount that depends on the target: only offer targets you can actually pay for
        const afford = d.tappedDiscount && !opts.free ? this.legalTargets(p, item.tspec, c).filter(t => this.canPay(p, this.costOf(p, c, Object.assign({}, opts, { tgt: t })))) : undefined;
        if (d.perTarget && !opts.free) item.tspec = Object.assign({}, item.tspec, { count: 1 + Math.floor(Math.max(0, this.maxManaAvailable(p) - this.costSize(this.costOf(p, c, opts))) / d.perTarget) });
        if (item.tspec.mvX) item.tspec = Object.assign({}, item.tspec, item.tspec.mvX === 'max' ? { mvMax: item.x } : { mvMin: item.x, mvMax: item.x });
        const tg = await this.pickTargets(p, item.tspec, c, item, afford);
        if (!tg) return false;
        if (d.perTarget && tg !== 'none') opts.extra = '{' + d.perTarget * (tg.length - 1) + '}';
        if (tg !== 'none') { item.target = tg[0]; item.targets = tg; }
        if (d.tappedDiscount) opts.tgt = item.target;
      }
      if (d.spell && d.spell.multi && !act.free0) {
        const all = [];
        for (const sp of d.spell.multi) {
          const l = this.legalTargets(p, sp, c).filter(t => !all.includes(t)); const t = l.length ? await p.ctl.chooseTarget(this, p, sp, l, c, { effects: [{ e: 'destroy' }] }) : null;
          if (!t) return false; all.push(t);
        }
        item.targets = all; item.target = all[0];
      }
      if (item.tspec2) {
        const legal2 = this.legalTargets(p, item.tspec2, c).filter(x => !(item.targets || []).includes(x) || item.tspec2.kind === 'player');
        const tg2 = legal2.length ? await this.pickTargets(p, item.tspec2, c, item, legal2) : null;
        if (tg2 && tg2 !== 'none') item.target2 = tg2[0];
      }
      // additional costs
      const discardN = (d.addlCost && d.addlCost.discard || 0) + (via === 'blitz' ? d.blitz.discard : 0) + (via === 'jumpStart' ? 1 : 0);
      if (discardN) {
        const options = p.hand.filter(x => x !== c);
        if (options.length < discardN) return false;
        const ch = await p.ctl.chooseCards(this, p, options, discardN, `Discard ${discardN > 1 ? discardN + ' cards' : 'a card'} (additional cost)`, 'discard');
        if (!ch || ch.length < discardN) return false;
        item.discardCost = ch.slice(0, discardN);
      }
      if (d.addlCost && d.addlCost.sacCreature) {
        const options = p.battlefield.filter(x => this.isCreature(x));
        const ch = await p.ctl.chooseCards(this, p, options, 1, 'Sacrifice a creature (additional cost)', 'sacrifice');
        if (!ch || !ch.length) return false;
        item.sacCost = ch;
      }
      if (item.teamwork) {
        const pool = p.battlefield.filter(x => this.isCreature(x) && !x.tapped);
        let ch = await p.ctl.chooseCards(this, p, pool, -1, `Teamwork: tap creatures with total power ${d.teamwork} or more`, 'teamwork');
        ch = (ch || []).filter(x => pool.includes(x));
        if (ch.reduce((s, x) => s + this.power(x), 0) < d.teamwork) { // top up automatically with the weakest creatures
          for (const x of pool.filter(x => !ch.includes(x)).sort((a, b) => this.power(a) - this.power(b))) { if (ch.reduce((s, y) => s + this.power(y), 0) >= d.teamwork) break; ch.push(x); }
        }
        teamTap = ch;
      }
      const cost = this.costOf(p, c, opts);
      const manaBefore = this.maxManaAvailable(p);
      const plan = await this.pay(p, cost, null, Object.assign({ anyType: opts.anyType }, this.helpOpts(p, c)));
      if (!plan) return false;
      item.manaSpent = Math.max(0, manaBefore - this.maxManaAvailable(p)) || d.cmc;
      if (teamTap) { teamTap.forEach(x => x.tapped = true); this.becameTapped(teamTap); await this.emit('tap', { cards: teamTap }); this.msg(`Teamwork: ${p.name} taps ${teamTap.map(x => x.name).join(', ')}.`, 'info'); }
      if (item.discardCost) for (const x of item.discardCost) await this.moveCard(x, 'graveyard');
      if (item.sacCost) for (const x of item.sacCost) await this.moveCard(x, 'graveyard', { sacrificed: true });
      if (cost.delve) { const ex = p.graveyard.filter(x => x !== c).sort((a, b) => (b.def.isCreature ? 0 : 1) - (a.def.isCreature ? 0 : 1)).slice(0, cost.delve); for (const x of ex) { this.removeFromZone(x); x.zone = 'exile'; p.exile.push(x); } if (ex.length) this.msg(`Delve: ${p.name} exiles ${ex.length} card${ex.length > 1 ? 's' : ''} from their graveyard.`, 'info'); }
      const fromZone = c.zone;
      if (fromZone === 'command') p.commanderTax[c.id] = (p.commanderTax[c.id] || 0) + 1;
      if (fromZone === 'graveyard') { item.fromGY = true; c.owner.gyLeft = true; if (d.isCreature) this.queueTrigger('gyLeave', c.owner); }
      if (via === 'pray') p.prayUsedTurn = this.turn;
      if (via === 'edgar') { p.edgarUsedTurn = this.turn; item.entersTapped = true; }
      if (via === 'perm' && act.perm) p.castPerms = (p.castPerms || []).filter(x => act.perm.group ? x.group !== act.perm.group : x !== act.perm);
      if (fromZone === 'exile') item.fromExile = true;
      if (d.spell && d.spell.greatestPower) item.greatestPower = Math.max(0, ...p.battlefield.filter(x => this.isCreature(x)).map(x => this.power(x)));
      c.foretold = false;
      this.removeFromZone(c);
      c.zone = 'stack';
      this.stack.push(item);
      const how = via === 'blitz' ? ' with blitz' : via === 'pray' ? ' from the graveyard (Pray)' : via === 'edgar' ? ' from the graveyard (Edgar)' : act.free ? ' without paying its mana cost' : fromZone === 'graveyard' ? ' from the graveyard' : fromZone === 'exile' ? ' from exile' : '';
      this.msg(`${p.name} casts ${c.name}${how}${item.target ? ' targeting ' + (item.targets || [item.target]).map(nameOf).join(', ') : ''}${item.x ? ' (X=' + item.x + ')' : ''}.`, 'cast');
      await this.emit('cast', { item, player: p });
      if (!(await this.wardCheck(p, item))) return true;
      // Path of Ancestry: mana spent on a creature spell sharing a type with your commander -> scry 1
      if (d.isCreature) {
        const path = plan.sources.find(s => s.ab && s.ab.pathScry);
        const cmdTypes = new Set(p.command.concat(p.battlefield.filter(x => x.isCommander)).flatMap(x => x.def.subtypes));
        if (path && path.card && d.subtypes.some(t => cmdTypes.has(t))) this.pending.push({ src: path.card, ab: { effects: [{ e: 'scry', n: 1 }], text: 'Path of Ancestry — scry 1.' }, controller: p, info: {} });
      }
      // cast triggers
      if (!d.isCreature) {
        this.queueTrigger('castNoncreature', p, { item });
        for (const x of p.graveyard) for (const a of x.def.abilities) if (a.trig === 'gyCastNoncreature') this.pending.push({ src: x, ab: a, controller: p, info: { item } }); // Shambling Cie'th
      }
      this.queueTrigger('castSpell', p, { item, card: c });
      for (const o of this.opps(p)) this.queueTrigger('oppCastSpell', o, { item, card: c, caster: p });
      p.spellsCast = p.spellsTurn === this.turn ? (p.spellsCast || 0) + 1 : 1; p.spellsTurn = this.turn;
      { this.spellLog = this.spellLog || {}; const l = this.spellLog[this.turn] = this.spellLog[this.turn] || { total: 0, by: {}, active: this.active }; l.total++; l.by[p.id] = (l.by[p.id] || 0) + 1; }
      if (p.spellsCast === 2) this.queueTrigger('secondSpell', p, { item, card: c });
      if (d.types.includes('instant') || d.types.includes('sorcery')) { this.queueTrigger('castInstSorc', p, { item }); for (const pl of this.players) this.queueTrigger('anyCastInstSorc', pl, { item }); }
      d.abilities.forEach(a => { if (a.trig === 'cast') this.pending.push({ src: c, ab: a, controller: p, info: { item } }); });
      if (d.kw.has('cascade')) this.pending.push({ src: c, ab: { effects: [{ e: 'cascade', mv: d.cmc }], text: 'Cascade — exile cards from the top of your library until you exile a nonland card that costs less. You may cast it without paying its mana cost.' }, controller: p, info: { item } });
      await this.flushTriggers();
      return true;
    }
    // Activated abilities that work from the hand (Ultimo) or the graveyard (The Falcon)
    async activateFromZone(p, c, ab, type) {
      let sac = null;
      if (ab.sacModified) { const opts = p.battlefield.filter(x => this.isCreature(x) && this.modified(x)); const ch = await p.ctl.chooseCards(this, p, opts, 1, 'Sacrifice a modified creature', 'sacrifice'); if (!ch || !ch.length) return false; sac = ch[0]; }
      if (!(await this.pay(p, Cards.parseCost(ab.cost)))) return false;
      if (sac) { this.msg(`${p.name} sacrifices ${sac.name}.`, 'bad'); await this.moveCard(sac, 'graveyard', { sacrificed: true }); }
      if (type === 'handActivate') { this.msg(`${p.name} discards ${c.name}.`, 'info'); await this.moveCard(c, 'graveyard'); }
      const item = { isStackItem: true, id: NEXT_ID++, kind: 'ability', src: c, card: null, controller: p, ab, effects: ab.effects, text: pretty(ab.text, c.name) };
      this.msg(`${p.name} activates ${c.name}: ${shortText(item.text)}`, 'ability');
      this.stack.push(item);
      await this.emit('stack', { item });
      await this.flushTriggers();
      return true;
    }
    async activate(p, c, idx) {
      const a = c.def.abilities[idx];
      const item = { isStackItem: true, id: NEXT_ID++, kind: 'ability', src: c, card: null, controller: p, ab: a, effects: a.effects, tspec: a.target, text: pretty(a.text, c.name) || abilityLabel(a) };
      if (a.modes) {
        const modes = a.modes.filter(m => !m.target || this.legalTargets(p, m.target, c).length);
        const pick = await p.ctl.chooseMode(this, p, modes, c);
        if (pick == null) return false;
        item.effects = modes[pick].effects; item.tspec = modes[pick].target; item.text = pretty(modes[pick].text, c.name);
      }
      if (item.tspec) {
        const legal = this.legalTargets(p, item.tspec, c).filter(x => !(a.equip && x === c.attachedTo));
        const tg = await this.pickTargets(p, item.tspec, c, item, legal);
        if (!tg) return false;
        if (tg !== 'none') { item.target = tg[0]; item.targets = tg; }
      }
      const cost = a.cost || { mana: '' };
      if (cost.sacCreature) {
        const opts = p.battlefield.filter(x => this.isCreature(x) && (cost.sacCreature !== 'other' || x !== c));
        const ch = await p.ctl.chooseCards(this, p, opts, 1, 'Sacrifice a creature', 'sacrifice');
        if (!ch || !ch.length) return false;
        item.sacCost = ch;
      }
      if (cost.sacPerm) {
        const opts = p.battlefield.filter(x => cost.sacPerm.some(t => this.permIs(x, t)));
        const ch = await p.ctl.chooseCards(this, p, opts, 1, `Sacrifice ${cost.sacPerm.map(t => 'a' + (/^[aeiou]/.test(t) ? 'n ' : ' ') + t).join(' or ')}`, 'sacrifice');
        if (!ch || !ch.length) return false;
        item.sacCost = ch;
      }
      if (cost.discard) {
        const ch = await p.ctl.chooseCards(this, p, p.hand.slice(), 1, 'Discard a card (cost)', 'discard');
        if (!ch || !ch.length) return false;
        item.discardCost = ch;
      }
      let manaCost = cost.mana ? Cards.parseCost(cost.mana) : null;
      if (manaCost && a.equip) manaCost = this.equipCost(p, c, a, item.target, manaCost, true);
      // Professor Hojo: the first activated ability you activate during your turn that targets a creature you control costs {2} less
      const tgts = item.targets || (item.target ? [item.target] : []);
      if (manaCost && this.active === p.id && p.hojoTurn !== this.turn && p.battlefield.some(x => x.def.hojo) && tgts.some(t => !t.isPlayer && t.controller === p && this.isCreature(t))) { p.hojoTurn = this.turn; manaCost.generic = Math.max(0, manaCost.generic - 2); this.msg('Professor Hojo makes it cost {2} less.', 'info'); }
      if (cost.sacSelf) item.lki = { p1: c.counters.p1, equips: this.allPerms().filter(x => x.attachedTo === c && x.def.isEquipment) };
      if (manaCost && !(await this.pay(p, manaCost, cost.tap ? [c] : null))) return false;
      if (cost.tap) { c.tapped = true; this.becameTapped([c]); await this.emit('tap', { cards: [c] }); }
      if (cost.rmCounter) c.counters[cost.rmCounter]--;
      if (cost.life) await this.loseLife(p, cost.life);
      if (cost.mill) await this.mill(p, 1);
      if (a.loyalty != null) { c.counters.loyalty += a.loyalty; c.usedLoyalty = this.turn; }
      if (item.sacCost) for (const x of item.sacCost) await this.moveCard(x, 'graveyard', { sacrificed: true });
      if (item.discardCost) for (const x of item.discardCost) await this.moveCard(x, 'graveyard');
      if (cost.sacSelf) await this.moveCard(c, 'graveyard', { sacrificed: true });
      if (cost.exileSelf) await this.moveCard(c, 'exile');
      if (a.once) c.usedOnce = this.turn;
      if (a.exhaust) c.exhausted = (c.exhausted || []).concat(a);
      this.msg(`${p.name} activates ${c.name}: ${shortText(item.text)}${item.target ? ' → ' + (item.targets || [item.target]).map(nameOf).join(', ') : ''}`, 'ability');
      if (!(await this.wardCheck(p, item))) return true;
      // Avalanche of Sector 7: an opponent activated an ability of an artifact
      if (c.def.types.includes('artifact')) for (const o of this.opps(p)) this.queueTrigger('oppArtifactActivate', o, { activator: p });
      if (a.equip || true) for (const pl of this.players) if (tgts.some(t => !t.isPlayer && t.def && t.controller === pl && this.isCreature(t))) this.queueTrigger('creatureTargeted', pl, {});
      this.stack.push(item);
      await this.emit('stack', { item });
      await this.flushTriggers();
      return true;
    }

    // ---------- resolution ----------
    async resolveTop() {
      const item = this.stack.pop();
      if (!item) return;
      await this.emit('resolve', { item });
      const p = item.controller;
      if (item.kind === 'spell') {
        const c = item.card; const d = c.def;
        if (c.bestowed && item.aura && !this.checkTargets(item, p, c)) { this.reveal(c); item.aura = false; item.target = null; item.tspec = null; this.msg(`${c.name}'s target is gone, so it enters as a creature instead.`, 'info'); }
        if (!this.checkTargets(item, p, c)) {
          this.msg(`${c.name} fizzles — its target is gone.`, 'bad');
          c.zone = 'graveyard'; c.gyTurn = this.turn; c.gyFromBF = false; this.reveal(c); if (c.isSpellCopy) c.zone = 'gone'; else c.owner.graveyard.push(c);
          await this.emit('move', { card: c, from: 'stack', to: 'graveyard' });
          return;
        }
        if (d.isPermanent) {
          await this.moveCard(c, 'battlefield', { controller: p, tapped: !!item.entersTapped, blitz: !!item.blitz, dash: !!item.dash, warp: !!item.warp, transformed: !!item.disturb, disturb: !!item.disturb, castFromGY: !!item.fromGY, x: item.x, kicked: !!item.kicked, kicks: item.kicked ? 1 : 0 });
          if (item.blitz) this.msg(`${c.name} was blitzed: it has haste, draws you a card when it dies, and is sacrificed at the next end step.`, 'info');
          if (item.evoke && c.zone === 'battlefield') this.pending.push({ src: c, ab: { effects: [{ e: 'sacSelf' }], text: 'Evoke — sacrifice ' + c.name + '.' }, controller: p, info: {} });
          if (item.sacAtEnd && c.zone === 'battlefield') { c.sacAtEnd = this.turn; c.temp.push({ p: 0, t: 0, kw: ['haste'] }); }
          if (item.aura && item.target) c.attachedTo = item.target;
          await this.emit('update', {});
        } else {
          await this.runEffects(item.effects || [], { p, src: c, item, T: item.target, T2: item.target2, x: item.x, fromExile: !!item.fromExile, kicked: !!item.kicked });
          if (c.zone === 'stack') {
            c.zone = item.flashback || item.rebound ? 'exile' : item.buyback ? 'hand' : 'graveyard';
            if (item.rebound && !c.isCommander) { p.rebounds = (p.rebounds || []).concat(c); this.msg(`${c.name} is exiled (rebound). You may cast it free at your next upkeep.`, 'info'); }
            if (c.isCommander) c.zone = 'command';
            if (c.isSpellCopy) c.zone = 'gone'; else c.owner[c.zone].push(c); c.gyTurn = this.turn; c.gyFromBF = false;
            await this.emit('move', { card: c, from: 'stack', to: c.zone });
          }
        }
      } else {
        const src = item.src;
        if (!this.checkTargets(item, p, src)) { this.msg(`${src.name}'s ability fizzles.`, 'bad'); return; }
        if (item.ab && item.ab.cond && typeof item.ab.cond === 'object' && !this.condMet(p, item.ab.cond, src, item.info)) { this.msg(`${src.name}'s ability does nothing (its condition is no longer true).`, 'info'); return; }
        if (item.ab && item.ab.optional) {
          let yes = true;
          if (item.ab.payCost) {
            const cost = Cards.parseCost(item.ab.payCost);
            if (item.deferTspec && !this.legalTargets(p, item.deferTspec, src).length) { this.msg(`${src.name}'s ability can't be used: ${this.noTargetWhy(item.deferTspec)}`, 'info'); await this.emit('cantUse', { player: p, src, why: this.noTargetWhy(item.deferTspec) }); return; }
            if (!this.canPay(p, cost)) {
              const why = `you don't have ${item.ab.payCost} available (not enough untapped lands or mana rocks)`;
              this.msg(`${src.name}'s ability can't be used: ${why}.`, 'bad'); await this.emit('cantUse', { player: p, src, why }); return;
            }
            yes = await p.ctl.chooseYesNo(this, p, `${src.name}: pay ${item.ab.payCost}? (${shortText(item.ab.text)})`, item);
            if (yes) yes = !!(await this.pay(p, cost));
            if (yes && item.deferTspec) {
              item.tspec = item.deferTspec;
              const tg = await this.pickTargets(p, item.tspec, src, item);
              if (!tg || tg === 'none') return;
              item.target = tg[0]; item.targets = tg;
            }
          } else yes = await p.ctl.chooseYesNo(this, p, `${src.name}: use this ability? (${shortText(item.ab.text)})`, item);
          if (!yes) return;
        }
        await this.runEffects(item.effects || [], { p, src, item, T: item.target, x: 0, info: item.info });
      }
    }

    // On resolution, drop targets that became illegal; if every target is illegal the spell/ability doesn't resolve.
    checkTargets(item, p, src) {
      if (!item.tspec || !item.target) return true;
      const all = item.targets || [item.target];
      const legal = all.filter(t => this.stillLegal(p, item.tspec, t, src));
      if (!legal.length) return false;
      item.targets = legal; item.target = legal[0];
      return true;
    }
    val(n, ctx) {
      if (typeof n === 'number') return n;
      const p = ctx.p;
      switch (n) {
        case 'X': return ctx.x || 0;
        case 'POWER': return ctx.src ? this.power(ctx.src) : 0;
        case 'CREATURES': return p.battlefield.filter(x => this.isCreature(x)).length;
        case 'LANDS': return p.battlefield.filter(x => x.def.isLand).length;
        case 'GYCREATURES': return p.graveyard.filter(x => x.def.isCreature).length;
        case 'SPELLMV': { const it = ctx.info && ctx.info.item; return it && it.card ? it.card.def.cmc + (it.x || 0) * (it.card.def.cost.x || 0) : 0; }
        case 'GYCREATURES2': return 2 * p.graveyard.filter(x => x.def.isCreature).length;
        case 'MANASPENT': return ctx.info && ctx.info.item ? ctx.info.item.manaSpent || 0 : 0;
        case 'EQUIPMENT': return p.battlefield.filter(x => x.def.isEquipment).length;
        case 'CREATURES_EQUIP': return p.battlefield.filter(x => this.isCreature(x)).length + p.battlefield.filter(x => x.def.isEquipment).length;
        case 'EQUIPPED': return p.battlefield.filter(x => this.isCreature(x) && this.allPerms().some(e => e.attachedTo === x && e.def.isEquipment)).length;
        case 'GYNONCREATURE': return p.graveyard.filter(x => !x.def.isCreature && !x.def.isLand).length;
        case 'DIEDTHISTURN': return this.deaths && this.deaths.turn === this.turn ? this.deaths.n : 0;
        case 'MAXARTMV': return Math.max(0, ...p.battlefield.filter(x => x.def.types.includes('artifact')).map(x => x.def.cmc));
        case 'ARTIFACTS': return p.battlefield.filter(x => x.def.types.includes('artifact')).length;
        case 'OPPARTIFACTS': return this.opps(p).reduce((s, o) => s + o.battlefield.filter(x => x.def.types.includes('artifact')).length, 0);
        case 'COLORS': return new Set(p.battlefield.flatMap(x => (x.def.colors || []).concat(x.def.tokenColors || []))).size;
        case 'SOLDIERS': return p.battlefield.filter(x => x.def.subtypes.includes('Soldier')).length;
        case 'MAXPOWER': return Math.max(0, ...p.battlefield.filter(x => this.isCreature(x)).map(x => this.power(x)));
        case 'GREATESTPOWER': return ctx.item && ctx.item.greatestPower != null ? ctx.item.greatestPower : Math.max(0, ...p.battlefield.filter(x => this.isCreature(x)).map(x => this.power(x)));
        case 'HAND': return p.hand.length;
        case 'GY': return p.graveyard.length;
        case 'LIFEGAINED': return p.lifeGainTurn === this.turn ? p.lifeGained || 0 : 0;
        case 'AMOUNT': return ctx.info && ctx.info.amount || 0;
        case 'OPPS': return this.opps(p).length;
        case 'ENCHANTMENTS': return p.battlefield.filter(x => x.def.types.includes('enchantment')).length;
        case 'CHARGE': return ctx.src && ctx.src.counters ? ctx.src.counters.charge || 0 : 0;
        default: return 1;
      }
    }

    // ----- rules helpers -----
    permIs(x, t) { t = t.toLowerCase(); return t === 'creature' ? this.isCreature(x) : t === 'permanent' || x.def.types.includes(t) || x.def.subtypes.some(s => s.toLowerCase() === t) || (t === 'nonland' && !x.def.isLand); }
    spellIs(c, f) {
      if (!c) return false; const d = c.def;
      switch (f) {
        case 'any': return true;
        case 'historic': return d.types.includes('artifact') || d.legendary || d.subtypes.includes('Saga');
        case 'creature': return d.isCreature;
        case 'noncreature': return !d.isCreature;
        case 'instsorc': return d.types.includes('instant') || d.types.includes('sorcery');
        case 'artifact': return d.types.includes('artifact');
        case 'enchantment': return d.types.includes('enchantment');
        case 'colorless': return !(d.colors || []).length;
        case 'multicolored': return (d.colors || []).length > 1;
        default: return f.length === 1 ? (d.colors || []).includes(f) : d.subtypes.some(s => s.toLowerCase() === f);
      }
    }
    helpOpts(p, c) {
      const d = c.def, o = {};
      if (d.kw.has('improvise') || (!d.types.includes('artifact') && p.battlefield.some(x => x.def.statuary))) o.improvise = true;
      if (d.kw.has('convoke')) o.convoke = true;
      return o;
    }
    // "As this enters, choose a creature type": the most common type among your creatures (or ask the human)
    pickType(p, src) {
      const cnt = {};
      p.battlefield.concat(p.hand, p.library, p.command).forEach(x => { if (x.def.isCreature) x.def.subtypes.forEach(t => cnt[t] = (cnt[t] || 0) + 1); });
      const best = Object.entries(cnt).sort((a, b) => b[1] - a[1]);
      const t = best.length ? best[0][0] : 'Human';
      this.msg(`${src.name}: ${p.name} chooses ${t}.`, 'info');
      return t;
    }
    metalcraft(p) { return p.battlefield.filter(x => x.def.types.includes('artifact')).length >= 3; }
    equipCost(p, eq, a, tgt, mc, say) {
      const disc = tgt ? tgt.def.equipDiscount || 0 : Math.max(0, ...p.battlefield.filter(x => this.isCreature(x)).map(x => x.def.equipDiscount || 0));
      if (disc) { mc.generic = Math.max(0, mc.generic - disc); if (say) this.msg(`${tgt.name} makes the equip cost {${disc}} cheaper.`, 'info'); }
      if (this.metalcraft(p) && p.battlefield.some(x => x.def.puresteel)) { if (say) this.msg('Puresteel Paladin: equip {0} (metalcraft).', 'info'); return Cards.parseCost(''); }
      return mc;
    }
    // "if ..." conditions on triggers, abilities and spells
    condMet(p, cond, src, info) {
      const n = cond.n == null ? 1 : cond.n;
      switch (cond.k) {
        case 'ctrlPower': return p.battlefield.some(x => this.isCreature(x) && this.power(x) >= n);
        case 'enduringStory': return this.storyCheck(p);
        case 'notPrepared': return !!(src && src.zone === 'battlefield' && !src.prepared);
        case 'noSpellsLastTurn': { if (this.turn <= 1) return false; const l = (this.spellLog || {})[this.turn - 1]; return !l || !l.total; }
        case 'twoSpellsLastTurn': { const l = (this.spellLog || {})[this.turn - 1]; return !!l && Object.values(l.by).some(v => v >= 2); }
        case 'gainedLife': return p.lifeGainTurn === this.turn && (p.lifeGained || 0) >= n;
        case 'ctrlCount': return p.battlefield.filter(x => x !== (cond.other ? src : null) && this.permIs(x, cond.t)).length >= n;
        case 'ctrlNone': return !p.battlefield.some(x => this.permIs(x, cond.t));
        case 'lifeAtLeast': return p.life >= n;
        case 'lifeAtMost': return p.life <= n;
        case 'lifeMoreThanStart': return p.life > (this.startLife || 40);
        case 'handEmpty': return !p.hand.length;
        case 'handAtMost': return p.hand.length <= n;
        case 'handAtLeast': return p.hand.length >= n;
        case 'oppMoreLands': { const m = p.battlefield.filter(x => x.def.isLand).length; return this.opps(p).some(o => o.battlefield.filter(x => x.def.isLand).length > m); }
        case 'oppMoreCreatures': { const m = p.battlefield.filter(x => this.isCreature(x)).length; return this.opps(p).some(o => o.battlefield.filter(x => this.isCreature(x)).length > m); }
        case 'oppMoreLife': return this.opps(p).some(o => o.life > p.life);
        case 'gyAtLeast': return p.graveyard.length >= n;
        case 'gyCreatures': return p.graveyard.filter(x => x.def.isCreature).length >= n;
        case 'ctrlCommander': return p.battlefield.some(x => x.isCommander);
        case 'metalcraft': return this.metalcraft(p);
        case 'yourTurn': return this.active === p.id;
        case 'not': return !this.condMet(p, cond.c, src, info);
        case 'any': return cond.list.some(x => this.condMet(p, x, src, info));
        case 'all': return cond.list.every(x => this.condMet(p, x, src, info));
        case 'enteredThisTurn': return !!src && src.enteredTurn === this.turn;
        case 'ctrlBasic': return p.battlefield.some(x => x.def.isLand && x.def.basic);
        case 'playedLand': return p.landsPlayed > 0 && this.active === p.id;
        case 'totalPower': return p.battlefield.filter(x => this.isCreature(x)).reduce((s, x) => s + this.power(x), 0) >= n;
        case 'oppPoison': return this.opps(p).some(o => (o.poison || 0) >= n);
        case 'counters': return !!src && (src.counters[cond.c] || 0) >= n;
        case 'selfCreature': return !!src && this.isCreature(src);
        case 'sameNameLands': { const m = {}; p.battlefield.forEach(x => { if (x.def.isLand) m[x.name] = (m[x.name] || 0) + 1; }); return Object.values(m).some(v => v >= n); }
        case 'legendColor': return p.battlefield.some(x => x.def.legendary && this.isCreature(x) && (x.def.colors || []).includes(cond.c));
        case 'notYourTurn': return this.active !== p.id;
        case 'kicked': return !!(src && src.kicked);
        case 'fromExile': return !!(info && info.fromExile);
        case 'decimate': return ['artifact', 'creature', 'enchantment', 'land'].every(t => this.allPerms().some(x => this.permIs(x, t) && this.matchesPerm({}, x, p, src)));
        case 'selfPower': return !!src && src.zone === 'battlefield' && this.power(src) >= n;
        case 'selfTapped': return !!src && src.tapped;
        case 'selfUntapped': return !!src && !src.tapped;
        case 'equipped': return !!src && this.allPerms().some(x => x.attachedTo === src && x.def.isEquipment);
        case 'monarch': return !!p.monarch;
        case 'creatureDied': return !!(this.deaths && this.deaths.turn === this.turn && this.deaths.n);
        case 'attackedThisTurn': return p.attackedTurn === this.turn;
        case 'artifacts20': return p.battlefield.filter(x => x.def.types.includes('artifact')).length >= 20;
        default: return true;
      }
    }
    // Ward: when a spell or ability an opponent controls targets this, counter it unless that player pays the ward cost
    async wardCheck(p, item) {
      const tgts = (item.targets || (item.target ? [item.target] : [])).concat(item.target2 ? [item.target2] : []);
      for (const t of tgts) {
        if (!t || t.isPlayer || t.isStackItem || t.zone !== 'battlefield' || t.controller === p) continue;
        const w = this.wardOf(t); if (!w) continue;
        const desc = w.life ? `pay ${w.life} life` : w.discard ? 'discard a card' : w.sacCreature ? 'sacrifice a creature' : `pay ${w.mana}`;
        let ok = false;
        if (w.life) ok = p.life > w.life && await p.ctl.chooseYesNo(this, p, `${t.name} has ward — ${desc}, or your ${item.card ? 'spell' : 'ability'} is countered. Pay?`, { kind: 'ward' });
        else if (w.discard || w.sacCreature) {
          const from = w.discard ? p.hand.slice() : p.battlefield.filter(x => this.isCreature(x));
          if (from.length && await p.ctl.chooseYesNo(this, p, `${t.name} has ward — ${desc}, or your ${item.card ? 'spell' : 'ability'} is countered. Pay?`, { kind: 'ward' })) {
            const ch = await p.ctl.chooseCards(this, p, from, 1, w.discard ? 'Discard a card (ward)' : 'Sacrifice a creature (ward)', w.discard ? 'discard' : 'sacrifice');
            const x = ch && ch[0]; if (x) { ok = true; this.msg(`${p.name} ${w.discard ? 'discards' : 'sacrifices'} ${x.name}.`, 'bad'); await this.moveCard(x, 'graveyard', w.discard ? {} : { sacrificed: true }); }
          }
        }
        else if (this.canPay(p, Cards.parseCost(w.mana))) ok = await p.ctl.chooseYesNo(this, p, `${t.name} has ward — ${desc}, or your ${item.card ? 'spell' : 'ability'} is countered. Pay?`, { kind: 'ward' }) && !!(await this.pay(p, Cards.parseCost(w.mana)));
        if (ok) { if (w.life) await this.loseLife(p, w.life); this.msg(`${p.name} pays the ward cost of ${t.name}.`, 'info'); continue; }
        this.msg(`Ward: ${item.card ? item.card.name : 'the ability'} is countered (${t.name}).`, 'bad');
        const i = this.stack.indexOf(item); if (i >= 0) this.stack.splice(i, 1);
        if (item.card) { const c = item.card; this.removeFromZone(c); c.zone = c.isCommander ? 'command' : 'graveyard'; c.owner[c.zone].push(c); await this.emit('move', { card: c, from: 'stack', to: c.zone }); }
        return false;
      }
      return true;
    }
    wardOf(c) {
      if (c.def.ward) return c.def.ward;
      if (c.def.kw.has('ward')) return { mana: '{2}' };
      if (c.def.types.includes('artifact') && c.controller.battlefield.some(x => x !== c && x.def.wardOthers)) return { mana: '{2}' };
      return null;
    }
    // gain control of permanents (Yuffie: "for as long as you control Yuffie"; Hellkite Tyrant: for good)
    async steal(p, cards, holder) {
      for (const x of cards) {
        if (x.zone !== 'battlefield' || x.controller === p) continue;
        this.removeFromZone(x); x.controller = p; p.battlefield.push(x); x.sick = true; x.attachedTo = x.def.isEquipment ? null : x.attachedTo;
        if (holder) { x.stolenBy = holder; (holder.stealing = holder.stealing || []).push(x); }
        this.msg(`${p.name} gains control of ${x.name}.`, 'good');
      }
      await this.emit('update', {});
    }
    // "choose up to N" helper that works for both the human and the AI
    async chooseUpTo(p, list, n, prompt, score) {
      if (!list.length) return [];
      const max = n < 0 ? 99 : n;
      if (p.ctl.isAI) { const sc = score || (() => 1); return list.map(x => [x, sc(x)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, max).map(x => x[0]); }
      const ch = await p.ctl.chooseCards(this, p, list, max, prompt + (n > 0 && list.length > n && !/up to/i.test(prompt) ? ` (up to ${n})` : ''), 'upTo');
      return (ch || []).filter(x => list.includes(x)).slice(0, max);
    }
    aiVal(x) { return x.def ? (x.def.cmc || 0) + (this.isCreature(x) ? this.power(x) : 0) + 1 : 1; }
    // Regeneration shield: the next time it would be destroyed this turn, tap it and remove it from combat instead
    tryRegen(c) {
      if (!(c.regen > 0 && c.regenTurn === this.turn)) return false;
      c.regen--; c.damage = 0; c.dt = false; c.tapped = true; c.attacking = false; c.blocking = null;
      this.msg(`${c.name} regenerates!`, 'good'); return true;
    }
    async runEffects(effects, ctx) {
      for (const e of effects) {
        if (this.over) return;
        if (e.ifCond) { // "if <condition>, <effect>"
          const k = e.ifCond.k;
          const ok = k === 'fromExile' ? !!ctx.fromExile : k === 'kicked' ? !!(ctx.kicked || (ctx.src && ctx.src.kicked)) : this.condMet(ctx.p, e.ifCond, ctx.src, ctx.info);
          if (!ok) continue;
        }
        const fn = this['fx_' + e.e];
        if (!fn) { continue; }
        if (e.tgt === 'ALL' && !['exile', 'flicker'].includes(e.e)) { // "up to two target creatures": do it to each chosen target
          const list = (ctx.item && ctx.item.targets) || (ctx.T ? [ctx.T] : []);
          for (const t of list) await fn.call(this, ctx.p, Object.assign({}, e, { tgt: 'T' }), Object.assign({}, ctx, { T: t }));
          await this.emit('update', {}); continue;
        }
        await fn.call(this, ctx.p, e, ctx);
        await this.emit('update', {});
      }
    }
    tgtOf(e, ctx) { return e.tgt === 'IT' ? (ctx.T && !ctx.T.isPlayer ? ctx.T : ctx.src) : e.tgt === 'self' ? ctx.src : e.tgt === 'T2' ? (ctx.T2 || ctx.T) : e.tgt === 'DEF' ? ((this.combat && this.defOf(ctx.src)) || this.opp(ctx.p)) : ctx.T; }
    async fx_tapOpps(p) { for (const o of this.opps(p)) for (const c of o.battlefield) if (this.isCreature(c)) c.tapped = true; this.msg(`${p.name} taps all creatures their opponents control.`, 'info'); }

    // ----- effect implementations: FINAL FANTASY "Limit Break" and general rules -----
    async fx_attachTo(p, e, ctx) { // attach target Equipment (ctx.T) to this creature
      const eq = ctx.T, c = ctx.src; if (!eq || eq.zone !== 'battlefield' || c.zone !== 'battlefield' || !this.isCreature(c)) return;
      eq.attachedTo = c; this.msg(`${eq.name} is attached to ${c.name}.`, 'good');
    }
    async fx_attachAnyToSelf(p, e, ctx) { // Armory Automaton / Yuffie: attach Equipment you control to this
      const c = ctx.src; if (c.zone !== 'battlefield') return;
      const eqs = p.battlefield.filter(x => x.def.isEquipment && x.attachedTo !== c);
      const ch = await this.chooseUpTo(p, eqs, e.n || -1, `${c.name}: attach Equipment to it`, x => x.attachedTo ? 0.5 : 2);
      for (const x of ch) x.attachedTo = c;
      if (ch.length) this.msg(`${p.name} attaches ${ch.map(x => x.name).join(', ')} to ${c.name}.`, 'good');
    }
    async fx_attachSelfTo(p, e, ctx) { // Hero's Blade: attach this Equipment to the creature that entered
      const t = ctx.info && ctx.info.card; if (!t || t.zone !== 'battlefield' || ctx.src.zone !== 'battlefield') return;
      ctx.src.attachedTo = t; this.msg(`${ctx.src.name} is attached to ${t.name}.`, 'good');
    }
    async fx_cloudAttack(p, e, ctx) {
      const n = p.battlefield.filter(x => x.attacking && this.isCreature(x) && this.allPerms().some(q => q.attachedTo === x && q.def.isEquipment)).length;
      if (n) { this.msg(`${p.name} draws ${n} (equipped attackers).`, 'good'); await this.draw(p, n); }
      if (ctx.src.zone === 'battlefield' && this.power(ctx.src) >= 7) await this.fx_treasure(p, { n: 2, kind: 'treasure' }, ctx);
    }
    async fx_tifa(p, e, ctx) {
      for (const c of p.battlefield) if (this.isCreature(c)) c.tapped = false;
      this.msg(`${p.name} untaps all creatures they control.`, 'good'); await this.emit('untap', { player: p });
      if (this.active === p.id && (p.combatsThisTurn || 1) === 1) { p.extraCombat = true; this.msg('There will be an additional combat phase after this one.', 'good'); }
    }
    async fx_destroyEach(p, e, ctx) { // Blade Beam: destroy targets with different controllers
      const seen = new Set();
      for (const t of (ctx.item && ctx.item.targets) || []) { if (!t || t.zone !== 'battlefield' || seen.has(t.controller)) continue; seen.add(t.controller); await this.destroy(t); }
    }
    async fx_destroyAll(p, e, ctx) {
      const list = this.allPerms().filter(c => (!e.tapped || c.tapped) && (!e.types || e.types.some(t => this.permIs(c, t))) && (!e.opp || c.controller !== p) && !c.phased);
      this.msg(`Destroy all ${e.desc || 'of them'} (${list.length}).`, 'bad');
      for (const c of list) await this.destroy(c);
    }
    async fx_echo(p, e, ctx) {
      const c = ctx.src; if (c.zone !== 'battlefield') return;
      const cost = Cards.parseCost(e.cost);
      if (this.canPay(p, cost) && await p.ctl.chooseYesNo(this, p, `Echo: pay ${e.cost} to keep ${c.name}? (If you don't, sacrifice it.)`, { kind: 'echo' }) && await this.pay(p, cost)) { this.msg(`${p.name} pays echo for ${c.name}.`, 'info'); return; }
      this.msg(`${p.name} sacrifices ${c.name} (echo not paid).`, 'bad'); await this.moveCard(c, 'graveyard', { sacrificed: true });
    }
    async fx_cascade(p, e, ctx) {
      const shown = []; let hit = null;
      while (p.library.length) { const c = p.library.shift(); c.zone = 'exile'; p.exile.push(c); shown.push(c); if (!c.def.isLand && c.def.cmc < e.mv) { hit = c; break; } }
      this.msg(`Cascade: ${p.name} exiles ${shown.map(x => x.name).join(', ') || 'nothing'}.`, 'info');
      let cast = false;
      if (hit && (p.ctl.isAI || await p.ctl.chooseYesNo(this, p, `Cascade: cast ${hit.name} without paying its mana cost?`, { kind: 'cascade' }))) cast = await this.cast(p, hit, { free: true });
      const rest = shown.filter(x => x.zone === 'exile'); for (const x of rest) { this.removeFromZone(x); x.zone = 'library'; }
      shuffle(rest).forEach(x => p.library.push(x));
      await this.emit('update', {});
    }
    async fx_destroyAllMV(p, e, ctx) {
      const list = this.allPerms().filter(c => this.isCreature(c) && !c.phased && (e.max == null || c.def.cmc <= e.max) && (e.min == null || c.def.cmc >= e.min));
      this.msg(`Destroy all creatures with mana value ${e.max != null ? e.max + ' or less' : e.min + ' or greater'} (${list.length}).`, 'bad');
      for (const c of list) await this.destroy(c);
    }
    async fx_heideggerTokens(p, e, ctx) {
      const mine = p.battlefield.filter(x => this.isCreature(x)).length;
      const n = this.opps(p).filter(o => o.battlefield.filter(x => this.isCreature(x)).length > mine).length;
      if (n) await this.fx_token(p, { n, p: 1, t: 1, colors: ['W'], sub: ['Soldier'], kw: [] }, ctx);
    }
    async fx_soldierProgram(p, e, ctx) {
      const both = p.battlefield.some(x => x.isCommander) || p.command.length === 0 && p.battlefield.some(x => x.isCommander);
      const modes = [{ text: 'Create a 1/1 white Soldier creature token.', effects: [{ e: 'token', n: 1, p: 1, t: 1, colors: ['W'], sub: ['Soldier'], kw: [] }] }, { text: 'Put a +1/+1 counter on each of up to two Soldiers you control.', effects: [{ e: 'soldierCounters' }] }];
      if (both) modes.push({ text: 'Both (you control a commander).', effects: modes[0].effects.concat(modes[1].effects) });
      const pick = p.ctl.isAI ? modes.length - 1 : await p.ctl.chooseMode(this, p, modes, ctx.src, true);
      await this.runEffects(modes[pick == null ? modes.length - 1 : pick].effects, ctx);
    }
    async fx_soldierCounters(p, e, ctx) {
      const list = p.battlefield.filter(x => this.isCreature(x) && x.def.subtypes.includes('Soldier'));
      const ch = await this.chooseUpTo(p, list, 2, 'Put a +1/+1 counter on up to two Soldiers', x => this.aiVal(x));
      for (const x of ch) { x.counters.p1++; await this.emit('pump', { card: x, p: 1, t: 1 }); }
      if (ch.length) this.msg(`+1/+1 counter on ${ch.map(x => x.name).join(', ')}.`, 'good');
    }
    async fx_preventSelfIfExile(p, e, ctx) { if (ctx.fromExile) { p.preventAllTurn = this.turn; this.msg(`All damage that would be dealt to ${p.name} this turn is prevented.`, 'good'); } }
    async fx_meteorExile(p, e, ctx) {
      if (!ctx.fromExile) return;
      const chosen = [];
      for (const o of this.opps(p)) {
        const list = o.battlefield.filter(x => x.def.types.includes('artifact') || x.def.isLand);
        const ch = await this.chooseUpTo(p, list, 1, `Meteor: choose an artifact or land ${o.name} controls`, x => x.def.isLand ? (x.def.basic ? 1 : 3) : 2 + x.def.cmc);
        chosen.push(...ch);
      }
      for (const x of chosen) await this.destroy(x);
    }
    async fx_gainIfExile(p, e, ctx) { if (ctx.fromExile) { const n = this.val(e.n, ctx) * (e.mult || 1); this.msg(`${p.name} gains ${n} life.`, 'good'); await this.gainLife(p, n); } }
    async fx_pingActivator(p, e, ctx) { const o = ctx.info && ctx.info.activator; if (o && !o.lost) { this.msg(`${ctx.src.name} deals 1 damage to ${o.name}.`, 'damage'); await this.dealDamage(ctx.src, o, 1); } }
    async fx_impulse(p, e, ctx) { // exile the top card of your library; you may play it this turn (or until ...)
      if ((e.n || 1) > 1) { for (let i = 0; i < e.n; i++) await this.fx_impulse(p, Object.assign({}, e, { n: 1 }), ctx); return null; }
      const c = p.library[0]; if (!c) return null;
      this.removeFromZone(c); c.zone = 'exile'; p.exile.push(c);
      const perm = { card: c, zone: 'exile', until: e.until === 'nextEnd' ? this.turnOfNextEnd(p) : e.until === 'forever' ? Infinity : this.turn, why: e.why || ctx.src.name, land: true };
      if (e.whileSrc) perm.whileSrc = ctx.src;
      if (e.group) { perm.group = e.group + ctx.src.id; p.castPerms = (p.castPerms || []).filter(x => x.group !== perm.group); }
      p.castPerms = (p.castPerms || []).concat([perm]);
      this.msg(`${p.name} exiles ${c.name} from the top of their library — they may play it${e.whileSrc ? ' for as long as they control ' + ctx.src.name : perm.until === Infinity ? ' until they exile another card with ' + ctx.src.name : ' this turn'}.`, 'info');
      await this.emit('impulse', { player: p, card: c, src: ctx.src, how: e.whileSrc ? 'for as long as you control ' + ctx.src.name : perm.until === Infinity ? 'until you exile another card with ' + ctx.src.name : perm.until > this.turn ? 'until the end of your next turn' : 'this turn' });
      return c;
    }
    async fx_caitSith(p, e, ctx) {
      await this.fx_scry(p, { n: 1 }, ctx);
      const c = await this.fx_impulse(p, { why: 'Lucky Slots' }, ctx); if (!c) return;
      const x = c.def.cmc || 0;
      const t = await this.chooseTargetFor(p, { kind: 'permanent', types: ['creature'], you: true }, ctx.src, { effects: [{ e: 'pump' }] });
      if (t && x) { t.temp.push({ p: x, t: 0, kw: [] }); this.msg(`${t.name} gets +${x}/+0 until end of turn.`, 'good'); await this.emit('pump', { card: t, p: x, t: 0 }); }
    }
    async fx_kujata1(p, e, ctx) {
      const list = this.legalTargets(p, { kind: 'permanent', types: ['creature'] }, ctx.src);
      const ch = await this.chooseUpTo(p, list, 2, 'Lightning: 3 damage to each of up to two target creatures', x => x.controller === p ? 0 : (this.toughness(x) - x.damage <= 3 ? 5 + this.aiVal(x) : 1));
      for (const t of ch) { this.msg(`${ctx.src.name} deals 3 damage to ${t.name}.`, 'damage'); await this.dealDamage(ctx.src, t, 3); }
    }
    async fx_kujata2(p, e, ctx) {
      const list = this.legalTargets(p, { kind: 'permanent', types: ['creature'] }, ctx.src);
      const ch = await this.chooseUpTo(p, list, 3, "Ice: up to three target creatures can't block this turn", x => x.controller === p ? 0 : this.aiVal(x));
      for (const t of ch) t.temp.push({ p: 0, t: 0, kw: ['cantblock'] });
      if (ch.length) this.msg(`${ch.map(x => x.name).join(', ')} can't block this turn.`, 'info');
    }
    async fx_kujata3(p, e, ctx) {
      if (!p.hand.length) { await this.draw(p, 2); return; }
      const ch = await p.ctl.chooseCards(this, p, p.hand.slice(), 1, 'Fire: discard a card (then draw two). Its mana value is dealt to each opponent.', 'discard');
      const d = (ch && ch[0]) || p.hand[0]; await this.moveCard(d, 'graveyard'); this.msg(`${p.name} discards ${d.name}.`, 'info');
      await this.draw(p, 2);
      const n = d.def.cmc || 0;
      if (n) { this.msg(`${ctx.src.name} deals ${n} damage to each opponent.`, 'damage'); for (const o of this.opps(p)) await this.dealDamage(ctx.src, o, n); }
    }
    async fx_vincent(p, e, ctx) {
      const src = ctx.src, hit = ctx.info && ctx.info.hit, n = ctx.info && ctx.info.amount || 0;
      if (!hit || hit === p || src.zone !== 'battlefield' || this.power(src) < 7 || !n) return;
      for (const o of this.opps(p)) if (o !== hit && !o.lost) { this.msg(`Chaos: ${src.name} deals ${n} damage to ${o.name}.`, 'damage'); await this.dealDamage(src, o, n); }
    }
    async fx_yuffie(p, e, ctx) {
      if (ctx.T && ctx.src.zone === 'battlefield') await this.steal(p, [ctx.T], ctx.src);
      if (ctx.src.zone === 'battlefield' && p.battlefield.some(x => x.def.isEquipment)) await this.fx_attachAnyToSelf(p, { n: 1 }, ctx);
    }
    async fx_aerith(p, e, ctx) {
      const t = ctx.T; if (!t || t.zone !== 'graveyard') return;
      if (this.val('LIFEGAINED', ctx) >= 7) { this.msg(`${t.name} returns to the battlefield!`, 'good'); await this.moveCard(t, 'battlefield', { controller: p }); }
      else { this.msg(`${t.name} returns to ${p.name}'s hand.`, 'good'); await this.moveCard(t, 'hand'); }
    }
    async fx_barret(p, e, ctx) {
      const eqs = p.battlefield.filter(x => x.def.isEquipment); const rebels = p.battlefield.filter(x => this.isCreature(x) && x.def.subtypes.includes('Rebel'));
      if (!eqs.length || !rebels.length) return;
      const ch = await this.chooseUpTo(p, eqs, 1, 'Attach up to one Equipment you control to a Rebel', x => x.attachedTo && x.attachedTo.def.subtypes.includes('Rebel') ? 0 : 2);
      if (!ch.length) return;
      const t = await this.chooseTargetFor(p, { kind: 'permanent', types: ['creature'], you: true, subtype: 'Rebel' }, ctx.src, { effects: [{ e: 'pump' }] });
      if (t) { ch[0].attachedTo = t; this.msg(`${ch[0].name} is attached to ${t.name}.`, 'good'); }
    }
    async fx_reunion(p, e, ctx) { const c = ctx.src; if (c.zone !== 'graveyard') return; this.msg(`${c.name} returns from the graveyard (The Reunion)!`, 'good'); await this.moveCard(c, 'battlefield', { controller: p, tapped: true }); }
    async fx_shuriken(p, e, ctx) {
      const t = ctx.T, a = ctx.info && ctx.info.attacker; if (!t || t.zone !== 'battlefield') return;
      t.tapped = true; await this.emit('tap', { cards: [t] }); this.msg(`${t.name} is tapped.`, 'info');
      if (a && a.zone === 'battlefield') { const diff = this.power(t) - this.power(a); if (diff > 0) { a.counters.p1 += diff; this.msg(`${a.name} gets ${diff} +1/+1 counter${diff > 1 ? 's' : ''}.`, 'good'); await this.emit('pump', { card: a, p: diff, t: diff }); } }
    }
    async fx_phaseOut(p, e, ctx) {
      const list = ((ctx.item && ctx.item.targets) || (ctx.T ? [ctx.T] : [])).filter(x => x && x.zone === 'battlefield');
      const all = list.concat(this.allPerms().filter(x => list.includes(x.attachedTo)));
      for (const x of all) { x.phased = true; x.attacking = false; x.blocking = null; }
      if (all.length) this.msg(`${all.map(x => x.name).join(', ')} phase out until ${p.name}'s next turn.`, 'info');
    }
    async fx_unfinished(p, e, ctx) {
      const t = ctx.T; if (!t || t.zone !== 'graveyard') return;
      await this.moveCard(t, 'battlefield', { controller: p }); this.msg(`${t.name} returns to the battlefield.`, 'good');
      const list = p.graveyard.filter(x => x.def.isEquipment || x.def.isAura);
      const ch = await this.chooseUpTo(p, list, 2, `Return up to two Aura and/or Equipment cards attached to ${t.name}`, x => 1 + x.def.cmc);
      for (const x of ch) { await this.moveCard(x, 'battlefield', { controller: p }); if (t.zone === 'battlefield') x.attachedTo = t; this.msg(`${x.name} returns attached to ${t.name}.`, 'good'); }
    }
    async fx_chaosWarp(p, e, ctx) {
      const t = ctx.T; if (!t || t.zone !== 'battlefield') return; const o = t.owner;
      this.msg(`${t.name} is shuffled into ${o.name}'s library.`, 'bad');
      await this.moveCard(t, 'library'); if (t.isToken) { } else shuffle(o.library);
      const top = o.library[0]; if (!top) return;
      this.msg(`${o.name} reveals ${top.name}.`, 'info');
      if (top.def.isPermanent) { await this.moveCard(top, 'battlefield', { controller: o }); this.msg(`${top.name} is put onto the battlefield.`, 'info'); }
    }
    async fx_tyrant(p, e, ctx) { const o = ctx.info && ctx.info.hit; if (o && o !== p) await this.steal(p, o.battlefield.filter(x => x.def.types.includes('artifact'))); }
    async fx_winGame(p, e, ctx) { this.msg(`🏆 ${p.name} wins the game (${ctx.src.name})!`, 'good'); for (const o of this.opps(p)) { o.life = 0; } await this.checkSBA(); }
    async fx_decimate(p, e, ctx) {
      const ts = (ctx.item && ctx.item.targets) || [], specs = ctx.src.def.spell.multi;
      for (let i = 0; i < ts.length; i++) if (this.stillLegal(p, specs[i], ts[i], ctx.src)) await this.destroy(ts[i]);
    }
    async fx_exileAllGY(p) { for (const pl of this.players) { const g = pl.graveyard.slice(); for (const c of g) { this.removeFromZone(c); c.zone = 'exile'; pl.exile.push(c); } } this.msg('All graveyards are exiled.', 'bad'); await this.emit('update', {}); }
    async fx_zack(p, e, ctx) {
      const t = ctx.T, l = ctx.item && ctx.item.lki; if (!t || t.zone !== 'battlefield') return;
      t.temp.push({ p: 0, t: 0, kw: ['indestructible'] });
      if (l && l.p1) { t.counters.p1 += l.p1; await this.emit('pump', { card: t, p: l.p1, t: l.p1 }); }
      const eq = l && l.equips && l.equips.find(x => x.zone === 'battlefield'); if (eq) eq.attachedTo = t;
      this.msg(`${t.name} gains indestructible${l && l.p1 ? ', gets Zack\'s counters' : ''}${eq ? ' and ' + eq.name : ''}.`, 'good');
    }
    async fx_dispatch(p, e, ctx) { const t = ctx.T; if (!t || t.zone !== 'battlefield') return; t.tapped = true; await this.emit('tap', { cards: [t] }); if (this.metalcraft(p)) { this.msg(`Metalcraft: ${t.name} is exiled.`, 'bad'); await this.moveCard(t, 'exile'); } else this.msg(`${t.name} is tapped.`, 'info'); }
    async fx_bothDraw(p, e, ctx) { await this.draw(p, e.n); if (ctx.T && ctx.T.isPlayer) await this.draw(ctx.T, e.n); }
    async fx_scope(p, e, ctx) {
      const c = p.library[0]; if (!c) return;
      if (c.def.isLand && (p.ctl.isAI || await p.ctl.chooseYesNo(this, p, `${ctx.src.name}: the top card is ${c.name}. Put it onto the battlefield tapped?`, { kind: 'scope' }))) { await this.moveCard(c, 'battlefield', { controller: p, tapped: true }); this.msg(`${p.name} puts ${c.name} onto the battlefield tapped.`, 'good'); }
      else if (p.id === 0) this.msg(`${ctx.src.name}: the top card is ${c.name}.`, 'info');
    }
    async fx_draw2discard1(p, e, ctx) { await this.draw(p, 2); if (p.hand.length) { const ch = await p.ctl.chooseCards(this, p, p.hand.slice(), 1, 'Discard a card', 'discard'); const d = (ch && ch[0]) || p.hand[0]; await this.moveCard(d, 'graveyard'); this.msg(`${p.name} discards ${d.name}.`, 'info'); } }
    async fx_regen(p, e, ctx) { if (e.tgt === 'team') { for (const x of p.battlefield.filter(y => this.isCreature(y))) await this.fx_regen(p, { tgt: 'T' }, Object.assign({}, ctx, { T: x })); return; } const c = e.tgt === 'T' ? ctx.T : ctx.src; if (!c || c.zone !== 'battlefield') return; if (c.regenTurn !== this.turn) { c.regenTurn = this.turn; c.regen = 0; } c.regen++; this.msg(`${c.name} gets a regeneration shield.`, 'info'); }
    async fx_proliferate(p, e, ctx) {
      for (const c of this.allPerms()) { if (c.controller === p && c.counters.p1 > 0) c.counters.p1++; else if (c.controller !== p && c.counters.m1 > 0) c.counters.m1++; if (c.controller === p && c.counters.loyalty > 0 && c.def.types.includes('planeswalker')) c.counters.loyalty++; if (c.controller === p && c.counters.charge > 0) c.counters.charge++; }
      this.msg(`${p.name} proliferates.`, 'good'); await this.emit('update', {});
    }
    async fx_investigate(p, e, ctx) { await this.fx_treasure(p, { n: e.n || 1, kind: 'clue' }, ctx); }
    async fx_monstrosity(p, e, ctx) { const c = ctx.src; if (c.zone !== 'battlefield' || c.monstrous) return; c.monstrous = true; c.counters.p1 += this.val(e.n, ctx); this.msg(`${c.name} becomes monstrous!`, 'good'); await this.emit('pump', { card: c, p: e.n, t: e.n }); this.queueTrigger('monstrous', p, { only: c }); }
    async fx_lookTopPick(p, e, ctx) { // look at the top N, put one (of a type) into your hand, rest on the bottom
      const top = p.library.slice(0, this.val(e.n, ctx)); if (!top.length) return;
      const ok = top.filter(c => !e.types || e.types.some(t => t === 'permanent' ? c.def.isPermanent : c.def.types.includes(t) || c.def.subtypes.some(s => s.toLowerCase() === t)));
      const ch = ok.length ? await p.ctl.chooseCards(this, p, ok, Math.min(e.k || 1, ok.length), `Put ${e.k > 1 ? e.k + ' cards' : 'a card'} into your hand`, 'tutor') : [];
      for (const c of (ch || []).slice(0, e.k || 1)) { this.removeFromZone(c); c.zone = 'hand'; p.hand.push(c); this.msg(`${p.name} puts a card into their hand.`, 'info'); }
      for (const c of top.filter(x => x.zone === 'library')) { if (e.restGY) await this.moveCard(c, 'graveyard'); else { this.removeFromZone(c); p.library.push(c); } }
      await this.emit('update', {});
    }

    // ----- effect implementations -----
    async fx_noop() { }
    // "you may sacrifice another creature. If you do, draw a card." (any: sacrifice any number, draw that many)
    async fx_sacDraw(p, e, ctx) {
      const src = ctx.src, opts = p.battlefield.filter(x => this.isCreature(x) && x !== src);
      if (!opts.length) return;
      let pick;
      if (e.any) pick = await p.ctl.chooseCards(this, p, opts, -1, `${src.name}: sacrifice any number of other creatures, then draw that many cards (pick none to skip)`, 'sacrificeAny');
      else {
        if (!(await p.ctl.chooseYesNo(this, p, `${src.name}: sacrifice another creature to draw a card?`, { kind: 'sacDraw', options: opts, src }))) return;
        pick = await p.ctl.chooseCards(this, p, opts, 1, 'Sacrifice a creature', 'sacrifice');
      }
      pick = (pick || []).filter(x => x.zone === 'battlefield'); if (!pick.length) return;
      for (const x of pick) { this.msg(`${p.name} sacrifices ${x.name}.`, 'bad'); await this.moveCard(x, 'graveyard', { sacrificed: true }); }
      await this.draw(p, pick.length);
    }
    // target opponent loses N life and you gain N life
    async fx_drainOpp(p, e, ctx) {
      const o = ctx.T && ctx.T.isPlayer ? ctx.T : this.opp(p); if (!o || o.lost) return;
      const n = this.val(e.n, ctx);
      this.msg(`${o.name} loses ${n} life and ${p.name} gains ${n}.`, 'damage');
      await this.loseLife(o, n); await this.gainLife(p, n);
      if (e.countTransform) { // Sephiroth, Fabled SOLDIER: the 4th time this resolves in a turn, transform
        const src = ctx.src; if (src.sephTurn !== this.turn) { src.sephTurn = this.turn; src.sephCount = 0; }
        src.sephCount++;
        if (src.sephCount === 4 && src.zone === 'battlefield' && src.def.back) await this.transform(src);
      }
    }
    async transform(c) {
      if (c.front) { const was = c.name; c.def = c.front; c.front = null; c.name = c.def.name; this.msg(`✨ ${was} transforms back into ${c.name}.`, 'good'); await this.emit('transform', { card: c }); return; }
      const back = c.def.back; if (!back) return;
      c.front = c.def; c.def = back; c.name = back.name;
      this.msg(`✨ ${c.front.name} transforms into ${back.name}!`, 'good');
      if (back.onTransform === 'supernova') {
        const p = c.controller; p.emblems = p.emblems || [];
        p.emblems.push({ trig: 'creatureDies', src: c, effects: [{ e: 'drainOpp', n: 1 }], text: 'Super Nova emblem — Whenever a creature dies, target opponent loses 1 life and you gain 1 life.' });
        this.msg(`${p.name} gets the Super Nova emblem: whenever a creature dies, drain 1.`, 'good');
      }
      await this.emit('transform', { card: c });
    }
    // creatures your opponents control get +P/+T until end of turn (usually negative)
    async fx_oppTeamPump(p, e, ctx) {
      for (const o of this.opps(p)) for (const c of o.battlefield) if (this.isCreature(c)) c.temp.push({ p: e.p, t: e.t, kw: [] });
      this.msg(`Creatures ${p.name}'s opponents control get ${e.p}/${e.t} until end of turn.`, 'damage');
    }
    // Job select: make a 1/1 Hero and attach this Equipment to it
    async fx_jobSelect(p, e, ctx) {
      const def = makeTokenDef({ p: 1, t: 1, colors: [], sub: ['Hero'], kw: [] });
      const tk = this.makeCard(def, p); tk.isToken = true; tk.zone = 'limbo'; await this.moveCard(tk, 'battlefield', { controller: p });
      if (ctx.src.zone === 'battlefield' && tk.zone === 'battlefield') { ctx.src.attachedTo = tk; this.msg(`Job select: ${p.name} creates a 1/1 Hero and equips it with ${ctx.src.name}.`, 'good'); }
    }
    // Jenova Cells: cell counter on a creature; modified creatures you control are 7/5 this turn
    async fx_jenova(p, e, ctx) {
      const t = ctx.T; p.jenovaTurn = this.turn;
      if (t && t.zone === 'battlefield') { t.counters.cell = (t.counters.cell || 0) + 1; this.msg(`Jenova Cells: a cell counter on ${t.name}. ${p.name}'s modified creatures are 7/5 this turn.`, 'good'); }
    }
    // Beatrix: attach any number of your Equipment to target creature you control
    async fx_attachAll(p, e, ctx) {
      const t = ctx.T; if (!t || t.zone !== 'battlefield') return;
      const eq = p.battlefield.filter(x => x.def.isEquipment && x.attachedTo !== t); if (!eq.length) return;
      eq.forEach(x => x.attachedTo = t); this.msg(`${p.name} attaches ${eq.map(x => x.name).join(', ')} to ${t.name}.`, 'good');
    }
    // Seymour Flux: you may pay 1 life; if you do, draw a card and put a +1/+1 counter on it
    async fx_seymour(p, e, ctx) {
      if (p.life <= 1 || !(await p.ctl.chooseYesNo(this, p, `${ctx.src.name}: pay 1 life to draw a card and put a +1/+1 counter on it?`, { kind: 'payLifeDraw' }))) return;
      await this.loseLife(p, 1); await this.draw(p, 1);
      if (ctx.src.zone === 'battlefield') { ctx.src.counters.p1++; await this.emit('pump', { card: ctx.src, p: 1, t: 1 }); }
    }
    // Retrieve the Esper: a 3/3 Robot, with two +1/+1 counters if cast from the graveyard (flashback)
    async fx_retrieve(p, e, ctx) {
      const had = new Set(p.battlefield);
      await this.fx_token(p, { n: 1, p: 3, t: 3, colors: ['U'], sub: ['Robot', 'Warrior'], kw: [], artifact: true }, ctx);
      if (ctx.item && ctx.item.fromGY) for (const t of p.battlefield.filter(x => !had.has(x) && x.isToken)) { t.counters.p1 += 2; this.msg(`${t.name} gets two +1/+1 counters.`, 'good'); await this.emit('pump', { card: t, p: 2, t: 2 }); }
    }
    // Relm's Sketching: a token that's a copy of the target
    async fx_copyToken(p, e, ctx) {
      const c = ctx.T; if (!c || c.zone !== 'battlefield') return;
      const tok = this.makeCard(Object.assign({}, c.def, { token: true }), p); tok.isToken = true; tok.zone = 'limbo';
      await this.moveCard(tok, 'battlefield', { controller: p });
      this.msg(`${p.name} creates a token that's a copy of ${c.name}.`, 'good');
    }
    // Shambling Cie'th: back to hand from the graveyard
    async fx_selfToHand(p, e, ctx) { const c = ctx.src; if (c.zone !== 'graveyard') return; await this.moveCard(c, 'hand'); this.msg(`${c.name} returns to ${p.name}'s hand.`, 'good'); }
    // Item Shopkeep: an attacking equipped creature gains menace
    async fx_shopkeep(p, e, ctx) {
      const t = p.battlefield.filter(x => x.attacking && this.allPerms().some(q => q.attachedTo === x && q.def.isEquipment)).sort((a, b) => this.power(b) - this.power(a))[0];
      if (t) { t.temp.push({ p: 0, t: 0, kw: ['menace'] }); this.msg(`${t.name} gains menace until end of turn.`, 'good'); }
    }
    // Judgment Bolt: 5 to a creature and X (your Equipment count) to its controller
    async fx_judgment(p, e, ctx) {
      const t = ctx.T; if (!t || t.zone !== 'battlefield') return; const ctl = t.controller, x = this.val('EQUIPMENT', ctx);
      this.msg(`${ctx.src.name} deals 5 damage to ${t.name}${x ? ` and ${x} to ${ctl.name}` : ''}.`, 'damage');
      await this.dealDamage(ctx.src, t, 5); if (x) await this.dealDamage(ctx.src, ctl, x);
    }
    async fx_damageSplit(p, e, ctx) { // "N damage divided as you choose among ..."
      const list = (ctx.item && ctx.item.targets) || (ctx.T ? [ctx.T] : []), split = (ctx.item && ctx.item.split) || new Map();
      const n = this.val(e.n, ctx);
      for (const t of list) {
        const k = e.even ? Math.floor(n / list.length) : split.has(t) ? split.get(t) : list.length === 1 ? n : 0;
        if (k > 0) { this.msg(`${ctx.src.name} deals ${k} damage to ${nameOf(t)}.`, 'damage'); await this.dealDamage(ctx.src, t, k); }
      }
    }
    // the computer's way to divide damage: kill the best creatures it can, the rest goes to a player
    aiSplit(p, legal, n, max) {
      const out = new Map(); let left = n;
      const hurt = t => this.toughness(t) - t.damage;
      for (const t of legal.filter(t => !t.isPlayer && t.controller !== p && this.isCreature(t) && hurt(t) > 0).sort((a, b) => Cards.rate(b.def) / hurt(b) - Cards.rate(a.def) / hurt(a))) {
        if (out.size >= max || hurt(t) > left) continue;
        out.set(t, hurt(t)); left -= hurt(t);
      }
      if (left > 0) {
        const face = legal.filter(t => t.isPlayer && t !== p).sort((a, b) => a.life - b.life)[0];
        if (face && out.size < max) out.set(face, left);
        else if (out.size) { const k = [...out.keys()][0]; out.set(k, out.get(k) + left); }
        else { const t = face || legal.filter(t => !t.isPlayer && t.controller !== p)[0]; if (t) out.set(t, left); }
      }
      return out;
    }
    async fx_flicker(p, e, ctx) { // exile, then return to the battlefield
      const list = (e.tgt === 'ALL' ? (ctx.item && ctx.item.targets) || [ctx.T] : [this.tgtOf(e, ctx)]).filter(t => t && t.zone === 'battlefield');
      for (const t of list) { this.msg(`${t.name} is exiled, then returns to the battlefield.`, 'info'); await this.moveCard(t, 'exile'); }
      for (const t of list) if (t.zone === 'exile' || t.zone === 'command') await this.moveCard(t, 'battlefield', { controller: e.yours ? p : t.owner, tapped: !!e.tapped });
    }
    async fx_damage(p, e, ctx) { const t = this.tgtOf(e, ctx); if (!t) return; const n = this.val(e.n, ctx); if (e.exileDies && !t.isPlayer) t.exileIfDies = this.turn; this.msg(`${ctx.src.name} deals ${n} damage to ${nameOf(t)}.`, 'damage'); await this.dealDamage(ctx.src, t, n); }
    async fx_damageAll(p, e, ctx) {
      const n = this.val(e.n, ctx); const who = e.who;
      const targets = [];
      if (/each opponent/.test(who)) targets.push(...this.opps(p));
      if (/each player/.test(who)) targets.push(...this.players);
      if (who === 'you') targets.push(p);
      if (/creature/.test(who)) this.allPerms().forEach(c => {
        if (/oppsOnly/.test(who) && c.controller === p) return;
        if (/ofT/.test(who) && c.controller !== ctx.T) return;
        if (/planeswalker/.test(who) && c.def.types.includes('planeswalker') && !this.isCreature(c)) { targets.push(c); return; }
        if (!this.isCreature(c)) return;
        if (/other/.test(who) && c === ctx.src) return;
        if (/without flying/.test(who) && this.has(c, 'flying')) return;
        if (/with flying/.test(who) && !this.has(c, 'flying')) return;
        targets.push(c);
      });
      this.msg(`${ctx.src.name} deals ${n} damage to ${who.replace(/ oppsOnly/, ' your opponents control').replace(/ ofT/, ' that player controls')}.`, 'damage');
      for (const t of targets) await this.dealDamage(ctx.src, t, n);
    }
    async fx_draw(p, e, ctx) {
      const n = this.val(e.n, ctx);
      const who = e.who === 'T' ? [ctx.T] : e.who === 'each' ? this.players : [p];
      for (const w of who) if (w && w.isPlayer) await this.draw(w, n);
    }
    async fx_gain(p, e, ctx) { if (e.who === 'T' && ctx.T && ctx.T.isPlayer) p = ctx.T; const n = this.val(e.n, ctx); this.msg(`${p.name} gains ${n} life.`, 'good'); await this.gainLife(p, n); }
    async fx_lose(p, e, ctx) {
      const n = this.val(e.n, ctx);
      const who = e.who === 'T' ? [ctx.T] : e.who === 'you' ? [p] : e.who === 'each' ? this.players : e.who === 'drawer' ? [ctx.info && ctx.info.drawer] : this.opps(p);
      for (const w of who) if (w && w.isPlayer) { this.msg(`${w.name} loses ${n} life.`, 'damage'); await this.loseLife(w, n); }
    }
    async fx_loseMV(p, e, ctx) { const t = ctx.T; if (t && t.def) { this.msg(`${p.name} loses ${t.def.cmc} life.`, 'damage'); await this.loseLife(p, t.def.cmc); } }
    async fx_drainEach(p, e, ctx) { let tot = 0; for (const o of this.opps(p)) { await this.loseLife(o, e.n); tot += e.n; } await this.gainLife(p, tot); }
    async fx_graymerchant(p, e, ctx) {
      const dev = p.battlefield.reduce((s, c) => s + ((c.def.mc || '').match(/\{B\}/g) || []).length, 0);
      this.msg(`Devotion to black: ${dev}. Drain ${dev}!`, 'damage');
      let tot = 0; for (const o of this.opps(p)) { await this.loseLife(o, dev); tot += dev; } await this.gainLife(p, tot);
    }
    async destroy(c, why) {
      if (c.zone !== 'battlefield') return false;
      if (this.has(c, 'indestructible')) { this.msg(`${c.name} is indestructible!`, 'info'); return false; }
      if (c.phased) return false;
      if (this.tryRegen(c)) return false;
      this.msg(`${c.name} is destroyed${why ? ' (' + why + ')' : ''}.`, 'bad');
      await this.emit('destroy', { card: c });
      return this.moveCard(c, 'graveyard');
    }
    async fx_destroy(p, e, ctx) {
      const t = this.tgtOf(e, ctx); if (!t) return;
      const twins = e.sameName ? this.allPerms().filter(x => x !== t && x.name === t.name) : []; // Maelstrom Pulse
      await this.destroy(t); for (const x of twins) await this.destroy(x);
    }
    async fx_exileTgtGY(p, e, ctx) { // Angel of Finality
      const t = ctx.T; if (!t || !t.isPlayer) return;
      this.msg(`${t.name}'s graveyard is exiled.`, 'info'); for (const c of t.graveyard.slice()) await this.moveCard(c, 'exile');
    }
    async fx_tuckBoth(p, e, ctx) { // Floodpits Drowner: both creatures are shuffled into their owners' libraries
      for (const c of [ctx.src, ctx.T]) if (c && c.zone === 'battlefield') { const o = c.owner; this.msg(`${c.name} is shuffled into ${o.name}'s library.`, 'info'); await this.moveCard(c, 'library'); shuffle(o.library); }
    }
    // Prophesied End: destroy target creature; if it wasn't attacking, its controller draws a card
    async fx_prophesied(p, e, ctx) {
      const t = this.tgtOf(e, ctx); if (!t) return;
      const wasAttacking = !!t.attacking, ctl = t.controller;
      await this.destroy(t);
      if (!wasAttacking) { this.msg(`${t.name} wasn't attacking, so ${ctl.name} draws a card.`, 'info'); await this.draw(ctl, 1); }
    }
    async fx_exile(p, e, ctx) {
      const list = e.tgt === 'ALL' ? ((ctx.item && ctx.item.targets) || (ctx.T ? [ctx.T] : [])) : [this.tgtOf(e, ctx)];
      for (const t of list) {
        if (!t || !t.zone || t.zone === 'gone' || t.isPlayer) continue;
        const ctl = t.controller, nm = t.name, onBF = t.zone === 'battlefield';
        this.msg(`${t.name} is exiled${e.untilLeaves && ctx.src && ctx.src.zone === 'battlefield' ? ` until ${ctx.src.name} leaves the battlefield` : ''}.`, 'bad'); await this.emit('destroy', { card: t, exile: true }); await this.moveCard(t, 'exile');
        if (e.untilLeaves && ctx.src && t.zone === 'exile') { if (ctx.src.zone === 'battlefield') (ctx.src.holding = ctx.src.holding || []).push(t); else { await this.moveCard(t, 'battlefield', { controller: t.owner }); } }
        // Legions to Ashes: also every token that player controls with the same name
        if (e.sameNameTokens && onBF) for (const x of ctl.battlefield.filter(x => x.isToken && x.name === nm)) { this.msg(`${x.name} token is exiled.`, 'bad'); await this.moveCard(x, 'exile'); }
      }
    }
    async fx_stpGain(p, e, ctx) { const t = ctx.T; if (t && t.zone === 'battlefield') await this.gainLife(t.controller, Math.max(0, this.power(t))); }
    async fx_pathLand(p, e, ctx) {
      const t = ctx.T; if (!t) return; const o = t.owner, had = new Set(o.battlefield);
      await this.fx_searchLand(o, { n: 1, dest: 'battlefield', tapped: !e.untapped }, ctx);
      if (e.stun) for (const x of o.battlefield) if (!had.has(x) && x.def.isLand) x.counters.stun = e.stun;
    }
    async fx_tgtControllerLose(p, e, ctx) { const t = ctx.T, w = t && (t.controller || t.owner); if (w) await this.loseLife(w, e.n); }
    async fx_tgtControllerToken(p, e, ctx) { const t = ctx.T; const w = t && (t.card || t).owner; if (w) await this.fx_token(w, { n: 1, p: 3, t: 3, colors: ['G'], sub: ['Beast'], kw: [] }, ctx); }
    async fx_bounce(p, e, ctx) { const t = this.tgtOf(e, ctx); if (!t || t.zone !== 'battlefield') return; this.msg(`${t.name} returns to its owner's hand.`, 'info'); await this.moveCard(t, 'hand'); }
    async fx_bounceOwnLand(p, e, ctx) {
      const lands = p.battlefield.filter(x => x.def.isLand && x !== ctx.src);
      if (!lands.length) { await this.moveCard(ctx.src, 'hand'); return; }
      const pick = lands.sort((a, b) => (b.tapped - a.tapped) || (b.def.basic - a.def.basic))[0];
      await this.moveCard(pick, 'hand');
    }
    async fx_counter(p, e, ctx) {
      const it = ctx.T; if (!it || !it.isStackItem) return;
      if (it.card && it.card.def.uncounterable) { this.msg(`${it.card.name} can't be countered!`, 'info'); return; }
      if (this.stack.indexOf(it) < 0) return;
      if (e.unlessPay) { // "... unless its controller pays {3}"
        const q = it.controller, str = e.unlessPay.replace(/\{X\}/g, '{' + (ctx.x || 0) + '}'), k = Cards.parseCost(str);
        if (this.canPay(q, k) && await q.ctl.chooseYesNo(this, q, `${ctx.src.name}: pay ${str}, or ${it.card ? it.card.name : 'your ability'} is countered. Pay?`, { kind: 'ward' }) && await this.pay(q, k)) { this.msg(`${q.name} pays ${str}.`, 'info'); return; }
      }
      const i = this.stack.indexOf(it); if (i < 0) return;
      this.stack.splice(i, 1);
      this.msg(`${it.card ? it.card.name : 'Ability'} is countered!`, 'bad');
      await this.emit('countered', { item: it });
      if (it.card) { const c = it.card; this.reveal(c); c.zone = c.isCommander ? 'command' : it.flashback ? 'exile' : 'graveyard'; if (c.isSpellCopy) c.zone = 'gone'; else c.owner[c.zone].push(c); c.gyTurn = this.turn; c.gyFromBF = false; await this.emit('move', { card: c, from: 'stack', to: c.zone }); }
    }
    async fx_pump(p, e, ctx) {
      const t = this.tgtOf(e, ctx); if (!t || t.zone !== 'battlefield') return;
      const pp = this.val(e.p === 'X' ? 'X' : e.p, ctx), tt = this.val(e.t === 'X' ? 'X' : e.t, ctx);
      t.temp.push({ p: pp, t: tt, kw: (e.kw || []).map(k => k.toLowerCase().trim()) });
      await this.emit('pump', { card: t, p: pp, t: tt });
    }
    async fx_teamPump(p, e, ctx) {
      const pp = this.val(e.p, ctx), tt = this.val(e.t, ctx);
      for (const c of p.battlefield) {
        if (e.kw && e.kw.includes('indestructible') && !pp && !tt) { c.temp.push({ p: 0, t: 0, kw: ['indestructible'] }); continue; }
        if (!this.isCreature(c)) continue;
        if (e.attackingOnly && !c.attacking) continue;
        if (e.other && c === ctx.src) continue;
        if (e.sub && !c.def.subtypes.includes(e.sub)) continue;
        c.temp.push({ p: pp, t: tt, kw: (e.kw || []).map(k => k.toLowerCase().trim()) });
      }
      this.msg(`${p.name}'s creatures get +${pp}/+${tt}${e.kw && e.kw.length ? ' and ' + e.kw.join(', ') : ''}.`, 'good');
      await this.emit('teamPump', { player: p });
    }
    async fx_counters(p, e, ctx) {
      const n = this.val(e.n, ctx);
      const ts = e.tgt === 'team' ? p.battlefield.filter(x => this.isCreature(x) && !(e.other && x === ctx.src) && (!e.sub || x.def.subtypes.includes(e.sub))) : e.tgt === 'plants' ? p.battlefield.filter(x => x.def.subtypes.includes('Plant')) : [this.tgtOf(e, ctx)];
      for (const t of ts) if (t && t.zone === 'battlefield') { t.counters.p1 += n; await this.emit('pump', { card: t, p: n, t: n }); }
      if (ts.length) this.msg(`+1/+1 counter${n > 1 ? 's' : ''} on ${ts.length > 2 ? ts.length + ' creatures' : ts.map(x => x && x.name).join(', ')}.`, 'good');
    }
    async fx_token(p, e, ctx) {
      if (e.who === 'T' && ctx.T && ctx.T.isPlayer) p = ctx.T;
      const n = this.val(e.n, ctx);
      const def = makeTokenDef(e);
      for (let i = 0; i < n; i++) { const c = this.makeCard(def, p); c.isToken = true; c.zone = 'limbo'; await this.moveCard(c, 'battlefield', { controller: p, tapped: !!e.tapped }); }
      if (n) this.msg(`${p.name} creates ${n} ${def.name.replace(' Token', '')} token${n > 1 ? 's' : ''} (${def.power}/${def.toughness}).`, 'good');
    }
    async fx_treasure(p, e, ctx) {
      if (e.who === 'T' && ctx.T && ctx.T.isPlayer) p = ctx.T;
      if (e.who === 'each') { for (const w of this.players) await this.fx_treasure(w, Object.assign({}, e, { who: null }), ctx); return; }
      const def = makeTokenDef(e); const n = this.val(e.n, ctx);
      for (let i = 0; i < n; i++) { const c = this.makeCard(def, p); c.isToken = true; c.zone = 'limbo'; await this.moveCard(c, 'battlefield', { controller: p }); }
      this.msg(`${p.name} creates ${n} ${def.name} token${n > 1 ? 's' : ''}.`, 'good');
    }
    async fx_krenko(p, e, ctx) {
      const n = p.battlefield.filter(x => x.def.subtypes.includes('Goblin')).length;
      await this.fx_token(p, { n, p: 1, t: 1, colors: ['R'], sub: ['Goblin'], kw: [] }, ctx);
    }
    async fx_reanimate(p, e, ctx) {
      const t = this.tgtOf(e, ctx); if (!t || t.zone !== 'graveyard') return;
      this.msg(`${t.name} returns from the graveyard!`, 'good');
      await this.moveCard(t, 'battlefield', { controller: p, tapped: !!e.tapped });
      if (t.zone === 'battlefield') { if (e.plus) t.counters.p1 += e.plus; if (e.finality) t.counters.finality = 1; }
      ctx.T = t;
    }
    async fx_massReanimate(p, e, ctx) {
      await this.moveTogether(this.players.flatMap(pl => pl.graveyard.filter(x => x.def.isCreature)), { controller: p });
      this.msg(`Every creature in every graveyard joins ${p.name}!`, 'good');
    }
    async fx_reanimateWorst(p, e, ctx) {
      const opts = p.graveyard.filter(x => x.def.isCreature);
      if (!opts.length) return;
      const pick = opts.sort((a, b) => Cards.rate(a.def) - Cards.rate(b.def))[0];
      this.msg(`Opponent chooses ${pick.name} to return.`, 'info');
      await this.moveCard(pick, 'battlefield', { controller: p });
    }
    async fx_regrow(p, e, ctx) {
      const t = this.tgtOf(e, ctx); if (!t || t.zone !== 'graveyard') return;
      if (e.threshold && p.graveyard.length >= 7) { await this.fx_reanimate(p, { tgt: 'T' }, ctx); return; }
      this.msg(`${t.name} returns to ${p.name}'s hand.`, 'good');
      await this.moveCard(t, 'hand');
    }
    async fx_mill(p, e, ctx) {
      const n = this.val(e.n, ctx);
      const who = e.who === 'T' ? [ctx.T] : e.who === 'each' ? this.players : e.who === 'eachOpp' ? this.opps(p) : [p];
      for (const w of who) if (w && w.isPlayer) await this.mill(w, n);
    }
    async discard(w, n, random) {
      for (let i = 0; i < n && w.hand.length; i++) {
        let c;
        if (random) c = w.hand[Math.floor(Math.random() * w.hand.length)];
        else { const ch = await w.ctl.chooseCards(this, w, w.hand.slice(), 1, 'Choose a card to discard', 'discard'); c = ch && ch[0] || w.hand[0]; }
        this.msg(`${w.name} discards ${c.name}.`, 'bad');
        await this.moveCard(c, 'graveyard');
      }
    }
    async fx_discard(p, e, ctx) {
      const n = this.val(e.n, ctx);
      const who = e.who === 'hit' ? [(ctx.info && ctx.info.hit) || this.opp(p)] : e.who === 'T' ? [ctx.T] : e.who === 'each' ? this.players : e.who === 'eachOpp' ? this.opps(p) : [p];
      for (const w of who) if (w && w.isPlayer) await this.discard(w, n, !!e.random);
    }
    async fx_chooseDiscard(p, e, ctx) {
      const o = ctx.T && ctx.T.isPlayer ? ctx.T : this.opp(p);
      const opts = o.hand.filter(c => !c.def.isLand && (e.filter.includes('noncreature') ? !c.def.isCreature : true));
      await this.emit('reveal', { player: o, cards: o.hand.slice() });
      if (!opts.length) { this.msg(`${o.name} has nothing to take.`, 'info'); return; }
      const ch = await p.ctl.chooseCards(this, p, opts, 1, `Choose a card from ${o.name}'s hand to discard`, 'opponentDiscard');
      const c = (ch && ch[0]) || opts[0];
      this.msg(`${o.name} discards ${c.name}.`, 'bad');
      await this.moveCard(c, 'graveyard');
    }
    async fx_searchLand(p, e, ctx) {
      const want = e.type && e.type !== 'basic land' ? e.type[0].toUpperCase() + e.type.slice(1) : null;
      for (let i = 0; i < (e.n || 1); i++) {
        let opts = p.library.filter(c => c.def.isLand && (c.def.basic || e.anyLand) && (!want || c.name === want));
        if (!opts.length) break;
        // pick the color we have the least of (among identity/needed)
        const ch = await p.ctl.chooseCards(this, p, uniqueByName(opts), 1, 'Choose a land to search for', 'searchLand');
        const pickName = (ch && ch[0] || opts[0]).name;
        const c = opts.find(x => x.name === pickName);
        if (e.dest === 'battlefield') await this.moveCard(c, 'battlefield', { controller: p, tapped: e.tapped !== false && e.tapped });
        else { this.removeFromZone(c); c.zone = 'hand'; p.hand.push(c); await this.emit('draw', { player: p, card: c }); }
        this.msg(`${p.name} searches for ${c.name}.`, 'info');
      }
      shuffle(p.library);
    }
    async fx_cultivate(p, e, ctx) { await this.fx_searchLand(p, { n: 1, dest: 'battlefield', tapped: true }, ctx); await this.fx_searchLand(p, { n: 1, dest: 'hand' }, ctx); }
    async fx_tutor(p, e, ctx) {
      let opts = p.library.slice();
      if (e.what === 'creature card') opts = opts.filter(c => c.def.isCreature);
      else if (e.what !== 'card') { const sub = e.what.replace(' card', ''); opts = opts.filter(c => c.def.subtypes.some(s => s.toLowerCase() === sub) || c.def.types.includes(sub)); }
      if (!opts.length) return;
      const ch = await p.ctl.chooseCards(this, p, uniqueByName(opts), 1, 'Search your library for a card', 'tutor');
      const nm = (ch && ch[0] || opts[0]).name; const c = opts.find(x => x.name === nm);
      if (e.dest === 'battlefield') await this.moveCard(c, 'battlefield', { controller: p });
      else { this.removeFromZone(c); c.zone = 'hand'; p.hand.push(c); await this.emit('draw', { player: p, card: c }); }
      this.msg(`${p.name} tutors a card${p.id === 0 ? ': ' + c.name : ''}.`, 'info');
      shuffle(p.library);
    }
    async fx_scry(p, e, ctx, surveil) {
      const n = this.val(e.n, ctx);
      const top = p.library.slice(0, n);
      if (!top.length) return;
      const bottom = await p.ctl.chooseCards(this, p, top, -1, surveil ? `Surveil ${n}: choose cards to put in your graveyard` : `Scry ${n}: choose cards to put on the BOTTOM`, surveil ? 'surveil' : 'scry');
      for (const c of (bottom || [])) {
        const i = p.library.indexOf(c); if (i < 0) continue;
        p.library.splice(i, 1);
        if (surveil) { c.zone = 'graveyard'; c.gyTurn = this.turn; c.gyFromBF = false; p.graveyard.push(c); } else p.library.push(c);
      }
      this.msg(`${p.name} ${surveil ? 'surveils' : 'scries'} ${n}.`, 'info');
      await this.emit('update', {});
    }
    async fx_surveil(p, e, ctx) { return this.fx_scry(p, e, ctx, true); }
    async fx_putBack(p, e, ctx) {
      const ch = await p.ctl.chooseCards(this, p, p.hand.slice(), e.n, `Put ${e.n} cards from your hand on top of your library`, 'putBack');
      for (const c of (ch || []).slice(0, e.n)) { this.removeFromZone(c); c.zone = 'library'; p.library.unshift(c); }
      await this.emit('update', {});
    }
    async fx_tap(p, e, ctx) { const t = this.tgtOf(e, ctx); if (t && t.zone === 'battlefield') { t.tapped = true; if (e.freeze) { t.frozen = true; this.msg(`${t.name} is tapped and won't untap during its controller's next untap step.`, 'info'); } if (e.stun) { t.counters.stun = (t.counters.stun || 0) + e.stun; this.msg(`${t.name} is tapped and stunned: it skips its next ${e.stun > 1 ? e.stun + ' untaps' : 'untap'}.`, 'info'); } await this.emit('tap', { cards: [t] }); } }
    async fx_tapAttached(p, e, ctx) { const t = ctx.src.attachedTo; if (t) { t.tapped = true; await this.emit('tap', { cards: [t] }); } }
    async fx_untapLands(p, e, ctx) { p.battlefield.filter(x => x.def.isLand && x.tapped).slice(0, e.n).forEach(x => x.tapped = false); }
    async fx_edict(p, e, ctx) {
      const who = e.who === 'T' ? [ctx.T] : e.who === 'each' ? this.players : this.opps(p);
      for (const w of who) {
        if (!w || !w.isPlayer) continue;
        if (e.ptypes || (e.n || 1) > 1 || e.exile) {
          const okT = x => (e.ptypes || ['creature']).some(t => t === 'creature' ? this.isCreature(x) : x.def.types.includes(t)) && (!e.nontoken || !x.isToken) && (!e.tokenOnly || x.isToken);
          for (let k = 0; k < (e.n || 1); k++) {
            const list = w.battlefield.filter(okT); if (!list.length) break;
            const ch = await w.ctl.chooseCards(this, w, list, 1, `${e.exile ? 'Exile' : 'Sacrifice'} ${(e.ptypes || ['creature']).join(' or ')}`, 'sacrifice'); const pk = (ch && ch[0]) || list[0];
            this.msg(`${w.name} ${e.exile ? 'exiles' : 'sacrifices'} ${pk.name}.`, 'bad');
            await this.moveCard(pk, e.exile ? 'exile' : 'graveyard', { sacrificed: !e.exile });
          }
          continue;
        }
        const cr = w.battlefield.filter(x => this.isCreature(x));
        if (!cr.length) continue;
        let pick;
        if (e.biggest) { const mx = Math.max(...cr.map(x => this.power(x))); pick = cr.filter(x => this.power(x) === mx); const ch = await w.ctl.chooseCards(this, w, pick, 1, 'Sacrifice a creature', 'sacrifice'); pick = (ch && ch[0]) || pick[0]; }
        else { const ch = await w.ctl.chooseCards(this, w, cr, 1, 'Sacrifice a creature', 'sacrifice'); pick = (ch && ch[0]) || cr[0]; }
        this.msg(`${w.name} sacrifices ${pick.name}.`, 'bad');
        await this.moveCard(pick, 'graveyard', { sacrificed: true });
      }
    }
    async fx_wrath(p, e, ctx) {
      const w = e.what;
      let list = this.allPerms().filter(c => {
        if (e.sub && (c.def.subtypes.includes(e.sub) === !!e.notSub)) return false;
        if (e.pow != null && (e.powDir === 'less' ? this.power(c) > e.pow : this.power(c) < e.pow)) return false;
        if (/your opponents control/.test(w) && c.controller === p) return false;
        if (/other/.test(w) && c === ctx.src) return false;
        if (/^creatures|other creatures/.test(w)) return this.isCreature(c);
        if (/nonland permanents/.test(w)) return !c.def.isLand;
        if (/artifacts/.test(w)) return c.def.types.includes('artifact');
        if (w === 'planeswalkers') return c.def.types.includes('planeswalker');
        if (w === 'battles') return c.def.types.includes('battle');
        if (w === 'tapped creatures') return this.isCreature(c) && c.tapped;
        if (w === 'untapped creatures') return this.isCreature(c) && !c.tapped;
        if (w === 'creature tokens') return this.isCreature(c) && c.isToken;
        if (w === 'tokens') return !!c.isToken;
        if (/enchantments/.test(w)) return c.def.types.includes('enchantment');
        return false;
      });
      if (e.kind === 'minus') { list.forEach(c => c.temp.push({ p: -e.n, t: -e.n })); this.msg(`All those creatures get -${e.n}/-${e.n}.`, 'bad'); await this.emit('wrath', {}); return; }
      this.msg(e.kind === 'exile' ? 'Everything is exiled!' : 'Board wipe! Everything is destroyed!', 'bad');
      await this.emit('wrath', {});
      for (const c of list) { if (e.kind === 'exile') await this.moveCard(c, 'exile'); else await this.destroy(c); }
    }
    myBest(p) { return p.battlefield.filter(x => this.isCreature(x)).sort((a, b) => this.power(b) - this.power(a))[0]; }
    async pickMine(p, ctx, verb) {
      const mine = this.legalTargets(p, { kind: 'permanent', types: ['creature'], you: true }, ctx.src);
      if (mine.length < 2 || p.ctl.isAI) return mine.sort((a, b) => this.power(b) - this.power(a))[0];
      const ch = await p.ctl.chooseCards(this, p, mine, 1, `Choose your creature to ${verb} ${nameOf(ctx.T)}`, 'keep'); return (ch && ch[0]) || mine[0];
    }
    async fx_fight(p, e, ctx) {
      const me = e.selfFight ? ctx.src : await this.pickMine(p, ctx, 'fight'); const t = ctx.T;
      if (!me || !t || me.zone !== 'battlefield' || t.zone !== 'battlefield') return;
      this.msg(`${me.name} fights ${t.name}!`, 'damage');
      const a = this.power(me), b = this.power(t);
      await this.dealDamage(me, t, a); await this.dealDamage(t, me, b);
    }
    async fx_bite(p, e, ctx) { const me = ctx.T && await this.pickMine(p, ctx, 'deal damage to'); const t = ctx.T; if (!me || !t) return; this.msg(`${me.name} bites ${nameOf(t)}!`, 'damage'); await this.dealDamage(me, t, this.power(me)); }
    async fx_selfBite(p, e, ctx) { const t = ctx.T; if (t) await this.dealDamage(ctx.src, t, this.power(ctx.src)); }
    async fx_flayer(p, e, ctx) { const c = ctx.info && ctx.info.entered || ctx.src; const t = ctx.T; if (c && t) { this.msg(`${c.name} deals ${this.power(c)} damage to ${nameOf(t)}.`, 'damage'); await this.dealDamage(c, t, this.power(c)); } }
    async fx_fog() { this.fog = true; this.msg('All combat damage this turn will be prevented.', 'info'); }
    async fx_addMana(p, e) { e.mana.forEach(m => p.pool[m]++); await this.emit('update', {}); }
    async fx_threaten(p, e, ctx) { const t = ctx.T; if (!t || t.zone !== 'battlefield') return; t.threatenedBy = p; const prev = t.controller; this.removeFromZone(t); t.controller = p; p.battlefield.push(t); t.tapped = false; t.temp.push({ kw: ['haste'] }); t.returnTo = prev; this.msg(`${p.name} takes control of ${t.name} until end of turn!`, 'bad'); }
    async fx_monarch(p) {
      this.players.forEach(x => x.monarch = false); p.monarch = true; this.msg(`👑 ${p.name} becomes the Monarch (draws an extra card each end step).`, 'good'); await this.emit('update', {});
      // Palace Jailer: exiled cards come back when an opponent of the Jailer's controller becomes the monarch
      const back = (this.jailed || []).filter(j => j.ctl !== p);
      this.jailed = (this.jailed || []).filter(j => j.ctl === p);
      for (const j of back) if (j.card.zone === 'exile') { this.msg(`${j.card.name} returns from Palace Jailer's exile.`, 'info'); await this.moveCard(j.card, 'battlefield', { controller: j.card.owner }); }
    }
    async fx_attach(p, e, ctx) { const t = ctx.T; if (t && t.zone === 'battlefield') { ctx.src.attachedTo = t; this.msg(`${ctx.src.name} is equipped to ${t.name}.`, 'info'); await this.emit('update', {}); } }
    async fx_wheel(p, e, ctx) {
      for (const w of this.players) {
        const yes = e.optional === false ? true : await w.ctl.chooseYesNo(this, w, 'Discard your hand and draw seven?', { kind: 'wheel' });
        if (!yes) continue;
        for (const c of w.hand.slice()) await this.moveCard(c, 'graveyard');
        await this.draw(w, 7);
      }
    }
    async fx_snort(p, e, ctx) {
      for (const w of this.players) {
        const yes = await w.ctl.chooseYesNo(this, w, 'Snort: discard your hand and draw five cards?' + (w !== p ? ' (If you do, you take 5 damage.)' : ''), { kind: 'snort', self: w === p });
        if (!yes) continue;
        for (const c of w.hand.slice()) await this.moveCard(c, 'graveyard');
        await this.draw(w, 5);
        if (w !== p) await this.dealDamage(ctx.src, w, 5);
      }
    }
    async fx_tragic(p, e, ctx) {
      for (const w of this.players) {
        const keep = new Set();
        for (const ty of ['creature', 'artifact', 'enchantment', 'planeswalker']) {
          const list = w.battlefield.filter(c => !c.def.isLand && c.def.types.includes(ty)).sort((a, b) => (Cards.rate(b.def) - Cards.rate(a.def)) * (w === p ? 1 : -1)); // you choose: your best, their worst
          let best = list[0];
          if (list.length > 1 && !p.ctl.isAI) { const ch = await p.ctl.chooseCards(this, p, list, 1, `${ctx.src.name}: choose the ${ty} that ${w === p ? 'you keep' : w.name + ' keeps'}`, 'keep'); best = (ch && ch[0]) || best; }
          if (best) keep.add(best);
        }
        for (const c of w.battlefield.filter(c => !c.def.isLand && !keep.has(c))) await this.moveCard(c, 'graveyard', { sacrificed: true });
      }
      this.msg('Tragic Arrogance: each player keeps one of each permanent type.', 'bad');
    }
    async fx_gearhulk(p, e, ctx) {
      const o = this.opp(p);
      const letDraw = await o.ctl.chooseYesNo(this, o, `Combustible Gearhulk: let ${p.name} draw three cards? (If not, they mill 3 and you take damage equal to the total mana value.)`, { kind: 'gearhulk' });
      if (letDraw) { await this.draw(p, 3); return; }
      const cards = await this.mill(p, 3);
      const dmg = cards.reduce((s, c) => s + c.def.cmc, 0);
      this.msg(`Gearhulk deals ${dmg} damage to ${o.name}!`, 'damage');
      await this.dealDamage(ctx.src, o, dmg);
    }
    async fx_coinOfFate(p, e, ctx) { // you exile two creature cards; an opponent picks which one goes to the bottom
      const pool = p.graveyard.filter(c => c.def.isCreature).sort((a, b) => Cards.rate(b.def) - Cards.rate(a.def)); if (pool.length < 2) return;
      let two = pool.length === 2 || p.ctl.isAI ? pool.slice(0, 2) : await p.ctl.chooseCards(this, p, pool, 2, `${ctx.src.name}: exile two creature cards`, 'keep');
      two = (two && two.length === 2 ? two : pool.slice(0, 2));
      for (const c of two) await this.moveCard(c, 'exile');
      const o = this.opp(p), ch = await o.ctl.chooseCards(this, o, two, 1, `${ctx.src.name}: choose the card that goes to the bottom of ${p.name}'s library (the other returns to the battlefield)`, 'copy');
      const low = (ch && ch[0]) || two[0], back = two.find(x => x !== low);
      this.msg(`${o.name} puts ${low.name} on the bottom; ${back.name} returns to the battlefield tapped.`, 'info');
      if (low.zone === 'exile') await this.moveCard(low, 'library', { bottom: true });
      if (back.zone === 'exile' || back.zone === 'command') await this.moveCard(back, 'battlefield', { controller: p, tapped: true });
    }
    async fx_eachOppReanimate(p, e, ctx) { // Sepulchral Primordial: up to one creature card from each opponent's graveyard
      for (const o of this.opps(p)) {
        const list = o.graveyard.filter(x => x.def.isCreature).sort((a, b) => Cards.rate(b.def) - Cards.rate(a.def)); if (!list.length) continue;
        const ch = p.ctl.isAI ? [list[0]] : await p.ctl.chooseCards(this, p, list, 1, `${ctx.src.name}: choose up to one creature card in ${o.name}'s graveyard`, 'upTo');
        if (ch && ch[0]) { this.msg(`${ch[0].name} joins ${p.name}!`, 'good'); await this.moveCard(ch[0], 'battlefield', { controller: p }); }
      }
    }
    async fx_sacSelf(p, e, ctx) { const c = ctx.src; if (c.zone === 'battlefield') { this.msg(`${c.name} is sacrificed.`, 'info'); await this.moveCard(c, 'graveyard', { sacrificed: true }); } }
    async fx_freeze(p, e, ctx) { const t = this.tgtOf(e, ctx); if (t && t.zone === 'battlefield') { t.frozen = true; this.msg(`${t.name} won't untap during its controller's next untap step.`, 'info'); } }
    async fx_exileSrc(p, e, ctx) { if (ctx.src.zone === 'battlefield') await this.moveCard(ctx.src, 'exile'); }
    async fx_loseGame(p, e, ctx) { this.msg(`${p.name} loses the game (${ctx.src.name}).`, 'bad'); p.mustLose = true; await this.checkSBA(); }
    async fx_rentIsDue(p, e, ctx) {
      const ok = p.battlefield.filter(c => !c.tapped && (this.isCreature(c) || c.def.subtypes.includes('Treasure'))); let two = null;
      if (ok.length >= 2 && await p.ctl.chooseYesNo(this, p, `${ctx.src.name}: tap two untapped creatures and/or Treasures to draw a card? (If not, it's sacrificed)`, { kind: 'rent', src: ctx.src }))
        two = ok.length === 2 || p.ctl.isAI ? ok.sort((a, b) => this.power(a) - this.power(b)).slice(0, 2) : await p.ctl.chooseCards(this, p, ok, 2, `${ctx.src.name}: tap two`, 'keep');
      if (two && two.length === 2) { two.forEach(c => c.tapped = true); this.becameTapped(two); await this.emit('tap', { cards: two }); await this.draw(p, 1); }
      else await this.fx_sacSelf(p, e, ctx);
    }
    async fx_goldCounter(p, e, ctx) { const c = ctx.src; if (c.zone === 'battlefield') { c.counters.gold = (c.counters.gold || 0) + 1; this.msg(`${c.name} gets a gold counter (${c.counters.gold}).`, 'info'); await this.emit('update', {}); } }
    async fx_goblinGuide(p, e, ctx) {
      const o = (this.combat && this.defOf(ctx.src)) || this.opp(p), c = o.library[0]; if (!c) return;
      this.msg(`${o.name} reveals ${c.name}${c.def.isLand ? ' and puts it into their hand' : ''}.`, 'info'); await this.emit('reveal', { player: o, cards: [c] });
      if (c.def.isLand) await this.moveCard(c, 'hand');
    }
    async fx_thundermaw(p, e, ctx) {
      for (const o of this.opps(p)) for (const c of o.battlefield.filter(x => this.isCreature(x) && this.has(x, 'flying'))) { await this.dealDamage(ctx.src, c, 1); c.tapped = true; await this.emit('tap', { cards: [c] }); }
      this.msg(`${ctx.src.name} deals 1 damage to each opposing flyer and taps them.`, 'damage');
    }
    // Gogo: become a copy of another creature you control until end of turn
    async fx_gogo(p, e, ctx) {
      const me = ctx.src, t = ctx.T; if (!t || t.zone !== 'battlefield' || me.zone !== 'battlefield') return;
      if (!me.mimic) me.mimic = me.def;
      me.def = Object.assign({}, t.def, { name: me.name });
      this.msg(`${me.name} becomes a copy of ${t.name} until end of turn. Both get +2/+0 and haste, and must attack.`, 'good');
      for (const x of [me, t]) { x.temp.push({ p: 2, t: 0, kw: ['haste'] }); x.mustAttackTurn = this.turn; }
      await this.emit('recard', { card: me });
    }
    async fx_mogDance(p, e, ctx) {
      let creature = false, other = false; const threw = [];
      for (const w of this.players) {
        if (w.lost || !w.hand.length) continue;
        const ch = w.ctl.isAI ? (w.battlefield.filter(x => x.def.isLand).length >= 5 ? w.hand.filter(c => c.def.isLand).slice(0, 1) : []) : await w.ctl.chooseCards(this, w, w.hand.slice(), 1, `${ctx.src.name}: you may discard a card to draw a card`, 'upTo');
        if (!ch || !ch[0]) continue;
        threw.push(w); this.msg(`${w.name} discards ${ch[0].name}.`, 'info');
        if (ch[0].def.isCreature) creature = true; else other = true;
        await this.moveCard(ch[0], 'graveyard');
      }
      for (const w of threw) await this.draw(w, 1);
      if (creature) await this.fx_token(p, { n: 1, p: 1, t: 2, colors: ['W'], sub: ['Moogle'], kw: ['lifelink'] }, ctx);
      if (other) for (const c of p.battlefield.filter(x => x.def.subtypes.includes('Moogle'))) { c.counters.p1++; await this.emit('pump', { card: c, p: 1, t: 1 }); }
    }
    async fx_blackjack(p, e, ctx) {
      const def = { name: 'The Blackjack', types: ['artifact'], subtypes: ['Vehicle'], legendary: true, power: 3, toughness: 3, crew: 2, kw: new Set(['flying']), abilities: [], cmc: 0, colors: [], isPermanent: true, token: true, notes: [], text: 'Flying. Crew 2.' };
      const tok = this.makeCard(def, p); tok.isToken = true; tok.zone = 'limbo';
      await this.moveCard(tok, 'battlefield', { controller: p }); this.msg(`${p.name} creates The Blackjack, a 3/3 flying Vehicle.`, 'good');
    }
    async flipCoin(p) { const win = Math.random() < .5; this.msg(`🪙 ${p.name} flips a coin and ${win ? 'wins' : 'loses'} the flip.`, win ? 'good' : 'bad'); if (win) this.queueTrigger('coinWin', p, {}); return win; }
    async fx_flipCoin(p) { await this.flipCoin(p); }
    async fx_tappedTreasures(p, e, ctx) { const had = new Set(p.battlefield); await this.fx_treasure(p, { n: e.n, kind: 'treasure' }, ctx); for (const c of p.battlefield) if (!had.has(c)) c.tapped = true; }
    async fx_sketchLore(p, e, ctx) {
      const o = ctx.T || this.opp(p); let hit = null;
      while (o.library.length && !hit) { const c = o.library[0]; this.removeFromZone(c); c.zone = 'exile'; o.exile.push(c); if (c.def.isCreature || c.def.types.some(t => t === 'instant' || t === 'sorcery')) hit = c; }
      if (!hit) { this.msg('No instant, sorcery or creature card was found.', 'info'); return; }
      this.msg(`${o.name} exiles cards until ${hit.name}.`, 'info');
      if (!(await p.ctl.chooseYesNo(this, p, `${ctx.src.name}: cast ${hit.name} without paying its mana cost?`, { kind: 'castFree', card: hit }))) return;
      this.nextSacAtEnd = hit; await this.cast(p, hit, { free: true });
    }
    async fx_exileOppGY(p) { for (const o of this.opps(p)) for (const c of o.graveyard.slice()) await this.moveCard(c, 'exile'); }

    // ----- Revival Trance card effects -----
    opps(p) { return this.players.filter(x => x !== p && !x.lost); }
    async fx_rejoin(p, e, ctx) {
      // each opponent (here: your one opponent) chooses a creature card in your graveyard; you return it
      const opts = p.graveyard.filter(x => x.def.isCreature);
      if (!opts.length) return;
      const o = this.opp(p);
      const ch = await o.ctl.chooseCards(this, o, opts, 1, `Rejoin the Fight: choose a creature card in ${p.name}'s graveyard. It returns to the battlefield under their control.`, 'oppGives');
      const pick = (ch && ch[0]) || opts[0];
      this.msg(`${o.name} chooses ${pick.name}.`, 'info');
      await this.moveCard(pick, 'battlefield', { controller: p });
    }
    async fx_payDiscardDraw(p, e, ctx) {
      const cost = Cards.parseCost(e.pay);
      if (!p.hand.length || !this.canPay(p, cost)) return;
      if (!(await p.ctl.chooseYesNo(this, p, `${ctx.src.name}: pay ${e.pay} and discard a card to draw a card?`, { kind: 'loot' }))) return;
      if (!(await this.pay(p, cost))) return;
      const ch = await p.ctl.chooseCards(this, p, p.hand.slice(), 1, 'Discard a card', 'discard');
      const c = (ch && ch[0]) || p.hand[0];
      this.msg(`${p.name} discards ${c.name}.`, 'info');
      await this.moveCard(c, 'graveyard');
      await this.draw(p, 1);
    }
    async fx_lockeMug(p, e, ctx) {
      const milled = [];
      for (const pl of this.players) milled.push(...await this.mill(pl, 1));
      if (milled.some(c => c.def.isLand)) await this.fx_treasure(p, { kind: 'treasure', n: 1 }, ctx);
      const group = NEXT_ID++;
      const spells = milled.filter(c => !c.def.isLand && c.zone === 'graveyard');
      if (spells.length) {
        p.castPerms = (p.castPerms || []).concat(spells.map(c => ({ card: c, zone: 'graveyard', until: this.turn, group, why: 'Locke' })));
        this.msg(`Until end of turn, ${p.name} may cast one of: ${spells.map(c => c.name).join(', ')}.`, 'info');
      }
    }
    async fx_shadowThrow(p, e, ctx) {
      const opts = p.battlefield.filter(x => x !== ctx.src && !x.def.isLand);
      if (!opts.length) return;
      if (!(await p.ctl.chooseYesNo(this, p, `${ctx.src.name}: sacrifice another nonland permanent? If you do, draw two cards and each opponent loses life equal to its mana value.`, { kind: 'shadow', options: opts }))) return;
      const ch = await p.ctl.chooseCards(this, p, opts, 1, 'Sacrifice another nonland permanent', 'sacrifice');
      const c = (ch && ch[0]) || opts[0];
      const mv = c.def.cmc || 0;
      this.msg(`${p.name} sacrifices ${c.name} (mana value ${mv}).`, 'info');
      await this.moveCard(c, 'graveyard', { sacrificed: true });
      await this.draw(p, 2);
      for (const o of this.opps(p)) { this.msg(`${o.name} loses ${mv} life.`, 'damage'); await this.loseLife(o, mv); }
    }
    async fx_celesLoot(p, e, ctx) {
      const ch = p.hand.length ? await p.ctl.chooseCards(this, p, p.hand.slice(), -1, `${ctx.src.name}: discard any number of cards, then draw that many plus one`, 'celesDiscard') : [];
      const list = (ch || []).filter(x => x.zone === 'hand' && x.owner === p);
      for (const c of list) await this.moveCard(c, 'graveyard');
      if (list.length) this.msg(`${p.name} discards ${list.map(c => c.name).join(', ')}.`, 'info');
      await this.draw(p, list.length + 1);
    }
    async fx_connive(p, e, ctx) {
      const src = ctx.src;
      await this.draw(p, 1);
      if (!p.hand.length) return;
      const ch = await p.ctl.chooseCards(this, p, p.hand.slice(), 1, `${src.name} connives: discard a card (a nonland card gives it a +1/+1 counter)`, 'discard');
      const c = (ch && ch[0]) || p.hand[0];
      this.msg(`${p.name} discards ${c.name}.`, 'info');
      await this.moveCard(c, 'graveyard');
      if (!c.def.isLand && src.zone === 'battlefield') { src.counters.p1++; this.msg(`${src.name} gets a +1/+1 counter.`, 'good'); await this.emit('pump', { card: src, p: 1, t: 1 }); }
    }
    async fx_herbieLand(p, e, ctx) {
      const lands = p.hand.filter(c => c.def.isLand);
      if (!lands.length) return;
      if (!(await p.ctl.chooseYesNo(this, p, `${ctx.src.name}: put a land card from your hand onto the battlefield${e.untapped ? '' : ' tapped'}?`, { kind: 'herbie' }))) return;
      const ch = await p.ctl.chooseCards(this, p, lands, 1, 'Choose a land to put onto the battlefield tapped', 'searchLand');
      const c = (ch && ch[0]) || lands[0];
      this.msg(`${p.name} puts ${c.name} onto the battlefield${e.untapped ? '' : ' tapped'}.`, 'land');
      await this.moveCard(c, 'battlefield', { controller: p, tapped: !e.untapped });
    }
    async fx_returnAttacking(p, e, ctx) {
      const c = ctx.src; if (c.zone !== 'graveyard') return;
      await this.moveCard(c, 'battlefield', { controller: p, tapped: true });
      if (this.combat && this.active === p.id) { c.attacking = true; this.combat.attackers.push(c); }
      this.msg(`${c.name} returns from the graveyard tapped and attacking!`, 'good');
    }
    async fx_returnSelf(p, e, ctx) {
      const c = ctx.src; if (c.zone !== 'graveyard') return;
      this.msg(`${c.name} returns from the graveyard${e.tapped ? ' tapped' : ''}.`, 'good');
      await this.moveCard(c, 'battlefield', { controller: p, tapped: !!e.tapped });
    }
    async fx_unearth(p, e, ctx) {
      const c = ctx.src; if (c.zone !== 'graveyard') return;
      await this.moveCard(c, 'battlefield', { controller: p });
      c.unearthed = true;
      this.msg(`${p.name} unearths ${c.name}! (It has haste and is exiled at the next end step.)`, 'good');
    }
    // ----- newer-set mechanics -----
    async fx_optLoot(p, e, ctx) {
      if (!p.hand.length || !((ctx.item && ctx.item.ab && ctx.item.ab.optional) || await p.ctl.chooseYesNo(this, p, `${ctx.src.name}: discard a card to draw ${e.n > 1 ? e.n + ' cards' : 'a card'}?`, { kind: 'loot' }))) return;
      const ch = await p.ctl.chooseCards(this, p, p.hand.slice(), 1, 'Discard a card', 'discard'); const c = (ch && ch[0]) || p.hand[0];
      this.msg(`${p.name} discards ${c.name}.`, 'info'); await this.moveCard(c, 'graveyard'); await this.draw(p, e.n || 1);
    }
    async fx_mentor(p, e, ctx) {
      const src = ctx.src; if (!this.combat) return;
      const list = this.combat.attackers.filter(x => x !== src && x.zone === 'battlefield' && x.controller === p && this.power(x) < this.power(src));
      if (!list.length) return;
      const ch = list.length === 1 ? list : await p.ctl.chooseCards(this, p, list, 1, `Mentor: put a +1/+1 counter on an attacking creature with less power than ${src.name}`, 'keep');
      const t = (ch && ch[0]) || list[0]; t.counters.p1++; this.msg(`Mentor: ${t.name} gets a +1/+1 counter.`, 'good');
    }
    async fx_training(p, e, ctx) {
      const src = ctx.src; if (!this.combat || src.zone !== 'battlefield') return;
      if (!this.combat.attackers.some(x => x !== src && x.zone === 'battlefield' && this.power(x) > this.power(src))) return;
      src.counters.p1++; this.msg(`Training: ${src.name} gets a +1/+1 counter.`, 'good');
    }
    async fx_exploit(p, e, ctx) {
      const src = ctx.src, opts = p.battlefield.filter(x => this.isCreature(x));
      if (!opts.length || !(await p.ctl.chooseYesNo(this, p, `Exploit: sacrifice a creature for ${src.name}'s bonus?`, { kind: 'sacDraw', options: opts, src }))) return;
      const ch = await p.ctl.chooseCards(this, p, opts, 1, 'Exploit: sacrifice a creature', 'sacrifice'); const x = ch && ch[0]; if (!x) return;
      this.msg(`${p.name} exploits ${x.name}.`, 'info'); await this.moveCard(x, 'graveyard', { sacrificed: true });
      for (const a of src.def.abilities) if (a.trig === 'exploits') this.pending.push({ src, ab: a, controller: p, info: { card: x } });
    }
    async fx_fabricate(p, e, ctx) {
      const src = ctx.src, n = e.n;
      const counters = src.zone === 'battlefield' && await p.ctl.chooseYesNo(this, p, `Fabricate ${n}: put ${n} +1/+1 counter${n > 1 ? 's' : ''} on ${src.name}? (Choose No to create ${n} 1/1 Servo token${n > 1 ? 's' : ''} instead.)`, { kind: 'fabricate' });
      if (counters) { src.counters.p1 += n; this.msg(`${src.name} gets ${n} +1/+1 counter${n > 1 ? 's' : ''}.`, 'good'); }
      else await this.fx_token(p, { n, p: 1, t: 1, colors: [], sub: ['Servo'], kw: [], artifact: true }, ctx);
    }
    async fx_backup(p, e, ctx) {
      const t = ctx.T, src = ctx.src; if (!t || t.zone !== 'battlefield') return;
      t.counters.p1 += e.n; this.msg(`Backup: ${t.name} gets ${e.n} +1/+1 counter${e.n > 1 ? 's' : ''}.`, 'good');
      if (t !== src) {
        const kw = [...src.def.kw]; if (kw.length) t.temp.push({ p: 0, t: 0, kw });
        if ((src.def.backupGrants || []).length) { t.granted = (t.granted || []).concat(src.def.backupGrants.map(a => ({ a, turn: this.turn }))); }
        if (kw.length) this.msg(`${t.name} gains ${kw.join(', ')} until end of turn.`, 'info');
      }
    }
    async fx_mobilize(p, e, ctx) {
      const n = this.val(e.n, ctx); if (!n) return;
      const def = makeTokenDef({ p: 1, t: 1, colors: ['R'], sub: ['Warrior'], kw: [] });
      for (let i = 0; i < n; i++) {
        const c = this.makeCard(def, p); c.isToken = true; c.zone = 'limbo'; await this.moveCard(c, 'battlefield', { controller: p, tapped: true });
        c.sacAtEnd = this.turn; if (this.combat && this.active === p.id) { c.attacking = true; this.combat.attackers.push(c); }
      }
      this.msg(`Mobilize: ${p.name} creates ${n} tapped and attacking 1/1 Warrior token${n > 1 ? 's' : ''}.`, 'good');
    }
    async fx_explore(p, e, ctx) {
      const src = e.tgt === 'T' && ctx.T && ctx.T.zone === 'battlefield' ? ctx.T : ctx.src, top = p.library[0]; if (!top) return;
      this.msg(`${src.name} explores and reveals ${top.name}.`, 'info');
      if (top.def.isLand) { await this.moveCard(top, 'hand'); return; }
      if (src.zone === 'battlefield') src.counters.p1++;
      if (await p.ctl.chooseYesNo(this, p, `Explore: put ${top.name} into your graveyard? (No keeps it on top of your library.)`, { kind: 'exploreGY', card: top })) await this.moveCard(top, 'graveyard');
    }
    async fx_bolster(p, e, ctx) {
      const list = p.battlefield.filter(x => this.isCreature(x)); if (!list.length) return;
      const low = Math.min(...list.map(x => this.toughness(x))), ties = list.filter(x => this.toughness(x) === low);
      const ch = ties.length > 1 ? await p.ctl.chooseCards(this, p, ties, 1, `Bolster ${e.n}: choose a creature with the least toughness`, 'keep') : ties;
      const t = (ch && ch[0]) || ties[0]; t.counters.p1 += e.n; this.msg(`Bolster: ${t.name} gets ${e.n} +1/+1 counter${e.n > 1 ? 's' : ''}.`, 'good');
    }
    async fx_adapt(p, e, ctx) { const c = ctx.src; if (c.zone !== 'battlefield' || c.counters.p1) return; c.counters.p1 += e.n; this.msg(`${c.name} adapts (${e.n} +1/+1 counter${e.n > 1 ? 's' : ''}).`, 'good'); }
    async fx_amass(p, e, ctx) {
      let army = p.battlefield.find(x => x.def.subtypes.includes('Army'));
      if (!army) { await this.fx_token(p, { n: 1, p: 0, t: 0, colors: ['B'], sub: [e.sub, 'Army'], kw: [] }, ctx); army = p.battlefield.filter(x => x.def.subtypes.includes('Army')).pop(); }
      if (army) { army.counters.p1 += e.n; this.msg(`Amass: ${army.name} gets ${e.n} +1/+1 counter${e.n > 1 ? 's' : ''}.`, 'good'); }
    }
    async fx_madnessCast(p, e, ctx) {
      const c = ctx.src; if (c.zone !== 'graveyard') return;
      if (!this.castable(p, c, { altCost: c.def.madness })) { this.msg(`${p.name} can't cast ${c.name} for its madness cost.`, 'info'); return; }
      if (await p.ctl.chooseYesNo(this, p, `Madness: cast ${c.name} for ${c.def.madness}?`, { kind: 'madness', card: c })) await this.cast(p, c, { madness: true });
    }
    async fx_reboundCast(p, e, ctx) {
      const c = ctx.src; if (c.zone !== 'exile') return;
      if (this.castable(p, c, { free: true }) && await p.ctl.chooseYesNo(this, p, `Rebound: cast ${c.name} without paying its mana cost?`, { kind: 'rebound', card: c })) { await this.cast(p, c, { free: true }); return; }
      this.removeFromZone(c); c.zone = 'graveyard'; p.graveyard.push(c); await this.emit('move', { card: c, from: 'exile', to: 'graveyard' });
    }
    async fx_dashReturn(p, e, ctx) { const c = ctx.src; if (c.zone === 'battlefield' && c.dashed) { this.msg(`${c.name} returns to ${c.owner.name}'s hand (dash).`, 'info'); await this.moveCard(c, 'hand'); } }
    async fx_warpExile(p, e, ctx) {
      const c = ctx.src; if (c.zone !== 'battlefield' || !c.warped) return;
      const owner = c.owner; await this.moveCard(c, 'exile');
      if (c.zone === 'exile' && !c.isToken) owner.castPerms = (owner.castPerms || []).concat([{ card: c, zone: 'exile', until: Infinity, from: this.turn + 1, why: 'warped — cast it from exile' }]);
      this.msg(`${c.name} is exiled (warp). It can be cast from exile on a later turn.`, 'info');
    }
    async fx_prevent(p, e, ctx) { const t = ctx.T; if (!t) return; const n = this.val(e.n, ctx); if (t.preventTurn !== this.turn) { t.prevent = 0; t.preventTurn = this.turn; } t.prevent += n; this.msg(`The next ${n} damage to ${t.name} this turn will be prevented.`, 'good'); }
    async fx_exileIfDies(p, e, ctx) { const t = ctx.T; if (t && !t.isPlayer && t.zone === 'battlefield') t.exileIfDies = this.turn; }
    async fx_untap(p, e, ctx) { const t = this.tgtOf(e, ctx); if (t && t.zone === 'battlefield' && t.tapped) { t.tapped = false; this.msg(`${t.name} untaps.`, 'info'); await this.emit('update', {}); } }
    async fx_tuck(p, e, ctx) {
      const t = this.tgtOf(e, ctx); if (!t || t.isPlayer || !['battlefield', 'graveyard'].includes(t.zone)) return;
      let top = !!e.top;
      if (e.choice) top = await t.owner.ctl.chooseYesNo(this, t.owner, `Put ${t.name} on top of your library? (No = the bottom)`, { kind: 'tuckTop', card: t });
      this.msg(`${t.name} is put on the ${top ? 'top' : 'bottom'} of its owner's library.`, 'info');
      await this.moveCard(t, 'library', { bottom: !top });
    }
    async fx_setBase(p, e, ctx) { const t = this.tgtOf(e, ctx); if (!t || t.zone !== 'battlefield') return; t.temp.push({ p: 0, t: 0, kw: [], base: [e.p, e.t] }); this.msg(`${t.name} has base power and toughness ${e.p}/${e.t} until end of turn.`, 'info'); await this.emit('update', {}); }
    async fx_goad(p, e, ctx) { const t = this.tgtOf(e, ctx); if (!t || t.zone !== 'battlefield') return; t.goadedBy = p; this.msg(`${t.name} is goaded: it attacks each combat if able until ${p.name}'s next turn.`, 'info'); }
    async fx_massPump(p, e, ctx) {
      const f = e.f || {}; const who = f.ctl === 'T' ? ctx.T : null;
      const list = this.allPerms().filter(c => this.isCreature(c) && (f.maxPow == null || this.power(c) <= f.maxPow) && (f.ctl === 'any' || (f.ctl === 'you' && c.controller === p) || (f.ctl === 'opp' && c.controller !== p) || (f.ctl === 'T' && c.controller === who)) && (!f.token || c.isToken) && (!f.noFlying || !this.has(c, 'flying')) && (!f.notSub || !c.def.subtypes.includes(f.notSub)));
      for (const c of list) c.temp.push({ p: e.p, t: e.t, kw: (e.kw || []).slice() });
      if (list.length) this.msg(`${list.length} creature${list.length > 1 ? 's' : ''} ${e.kw && e.kw.includes('cantblock') ? "can't block this turn" : `get ${e.p >= 0 ? '+' : ''}${e.p}/${e.t >= 0 ? '+' : ''}${e.t}`}.`, e.p < 0 ? 'bad' : 'info');
      await this.emit('update', {});
    }
    async fx_tapAll(p, e, ctx) { const w = ctx.T; if (!w || !w.isPlayer) return; for (const c of w.battlefield) if (this.isCreature(c)) c.tapped = true; this.msg(`All creatures ${w.name} controls become tapped.`, 'info'); }
    async fx_gyShuffle(p, e, ctx) { const w = ctx.T && ctx.T.isPlayer ? ctx.T : p; for (const c of w.graveyard.slice()) await this.moveCard(c, 'library'); w.library.sort(() => Math.random() - .5); this.msg(`${w.name} shuffles their graveyard into their library.`, 'info'); }
    async fx_rummageHand(p, e, ctx) { const n = p.hand.length; for (const c of p.hand.slice()) await this.moveCard(c, 'graveyard'); this.msg(`${p.name} discards ${n} card${n === 1 ? '' : 's'} and draws that many.`, 'info'); await this.draw(p, n); }
    async fx_handExile(p, e, ctx) {
      const ws = e.who === 'T' ? [ctx.T] : this.opps(p);
      for (const w of ws) { if (!w || !w.isPlayer) continue; for (let i = 0; i < e.n && w.hand.length; i++) { const ch = await w.ctl.chooseCards(this, w, w.hand.slice(), 1, 'Exile a card from your hand', 'discard'); const c = (ch && ch[0]) || w.hand[0]; this.msg(`${w.name} exiles ${c.name} from their hand.`, 'bad'); await this.moveCard(c, 'exile'); } }
    }
    async fx_sacThenDraw(p, e, ctx) {
      const list = p.battlefield.filter(x => e.what === 'creature' ? this.isCreature(x) : e.what === 'artifact' ? x.def.types.includes('artifact') : true);
      if (list.length) { const ch = await p.ctl.chooseCards(this, p, list, 1, `Sacrifice a${e.what === 'artifact' ? 'n' : ''} ${e.what}`, 'sacrifice'); const c = (ch && ch[0]) || list[0]; this.msg(`${p.name} sacrifices ${c.name}.`, 'info'); await this.moveCard(c, 'graveyard', { sacrificed: true }); }
      await this.draw(p, e.n);
    }
    async fx_massBounce(p, e, ctx) {
      const w = e.what; const list = this.allPerms().filter(c => w === 'nonland permanents' ? !c.def.isLand : this.isCreature(c) && (w !== 'creature tokens' || c.isToken) && (w !== 'nontoken creatures' || !c.isToken) && (w !== 'other creatures' || c !== ctx.src));
      this.msg(`All ${w} return to their owners' hands.`, 'info');
      for (const c of list) await this.moveCard(c, 'hand');
    }
    async fx_extraLandTurn(p, e, ctx) { p.landLimit += e.n; p.landRevert = (p.landRevert || 0) + e.n; this.msg(`${p.name} may play ${e.n} additional land${e.n > 1 ? 's' : ''} this turn.`, 'info'); }
    async fx_doublePT(p, e, ctx) { const t = this.tgtOf(e, ctx); if (!t || t.zone !== 'battlefield') return; const a = this.power(t), b = this.toughness(t); t.temp.push({ p: Math.max(0, a), t: Math.max(0, b), kw: [] }); this.msg(`${t.name}'s power and toughness double.`, 'good'); }
    async fx_noGain(p) { for (const o of this.opps(p)) o.noGainTurn = this.turn; this.msg('Your opponents can\'t gain life this turn.', 'info'); }
    async fx_earthbend(p, e, ctx) {
      const t = ctx.T; if (!t || t.zone !== 'battlefield') return; const n = this.val(e.n, ctx);
      t.earthbent = true; t.counters.p1 += n;
      this.msg(`🪨 Earthbend ${n}: ${t.name} becomes a 0/0 creature with haste (still a land) with ${n} +1/+1 counter${n === 1 ? '' : 's'}.`, 'good');
      await this.emit('update', {});
    }
    async fx_earthReturn(p, e, ctx) { const c = ctx.src; if (!c || !['graveyard', 'exile'].includes(c.zone)) return; this.msg(`${c.name} returns to the battlefield tapped.`, 'info'); await this.moveCard(c, 'battlefield', { controller: c.owner, tapped: true }); }
    async fx_manifestDread(p, e, ctx) {
      for (let k = 0; k < (e.n || 1); k++) {
        const top = p.library.slice(0, 2); if (!top.length) return;
        let pick = top[0];
        if (top.length > 1) { const ch = await p.ctl.chooseCards(this, p, top, 1, 'Manifest dread: choose a card to put onto the battlefield face down as a 2/2 (the other goes to your graveyard)', 'keep'); pick = (ch && ch[0]) || top[0]; }
        for (const c of top) if (c !== pick) await this.moveCard(c, 'graveyard');
        this.removeFromZone(pick); pick.zone = 'limbo';
        this.hideAs(pick, this.faceDownDef({})); pick.faceDown = true; pick.manifested = true;
        await this.moveCard(pick, 'battlefield', { controller: p });
        this.msg(`${p.name} manifests dread: a face-down 2/2 creature enters.`, 'good');
        ctx.manifested = pick;
      }
    }
    upCost(c) { if (!c.faceDown || !c.hidden) return null; const r = c.hidden; return r.morph ? r.morph.cost : c.manifested && r.isCreature && r.mc ? r.mc : null; }
    hideAs(c, nd) { c.hidden = c.def; c.def = nd; c.name = nd.name; }
    reveal(c) { if (!c || !c.hidden) return; c.def = c.hidden; c.hidden = null; c.name = c.def.name; c.faceDown = false; c.bestowed = false; }
    faceDownDef(real) {
      const dz = !!(real.morph && real.morph.disguise);
      const key = dz ? '_fdDisguise' : '_fdMorph';
      if (!Game[key]) { Game[key] = Cards.buildRaw({ n: 'Face-down creature', mc: '{3}', cmc: 0, t: 'Creature', o: dz ? 'Ward {2}' : '', p: '2', tg: '2', c: [], ci: [], k: dz ? ['Ward'] : [] }); Game[key].faceDown = true; }
      return Game[key];
    }
    bestowDef(real) {
      return Object.assign({}, real, { mc: real.bestow, cost: Cards.parseCost(real.bestow), types: ['enchantment'], subtypes: ['Aura'], isCreature: false, isAura: true, enchant: 'creature', power: null, toughness: null, isBestowAura: true });
    }
    isRingBearer(c) { const p = c && c.controller; return !!(p && p.ringBearer === c && c.zone === 'battlefield' && p.ringLevel); }
    storyCheck(p) {
      if (p.enduringStory) return true;
      if (!p.battlefield.some(x => x.def.storied)) return false;
      const n = p.battlefield.filter(x => x.def.types.includes('artifact') || x.def.legendary || x.def.subtypes.includes('Saga')).length;
      if (n >= 3) { p.enduringStory = true; this.msg(`📜 ${p.name} has an enduring story for the rest of the game.`, 'good'); }
      return !!p.enduringStory;
    }
    async fx_ringTempts(p, e, ctx) {
      p.ringLevel = Math.min(4, (p.ringLevel || 0) + 1);
      const list = p.battlefield.filter(x => this.isCreature(x));
      if (list.length) {
        const ch = list.length === 1 ? list : await p.ctl.chooseCards(this, p, list, 1, 'The Ring tempts you: choose your Ring-bearer', 'keep');
        p.ringBearer = (ch && ch[0]) || list[0];
      }
      const LV = ['', 'it is legendary and can\'t be blocked by creatures with greater power', 'whenever it attacks, draw then discard', 'creatures blocking it are sacrificed at end of combat', 'its combat damage to a player makes each opponent lose 3 life'];
      this.msg(`💍 The Ring tempts ${p.name} (level ${p.ringLevel})${p.ringBearer && p.ringBearer.zone === 'battlefield' ? ': ' + p.ringBearer.name + ' is the Ring-bearer' : ''} — ${LV[p.ringLevel]}.`, 'good');
      this.queueTrigger('ringTempts', p, {});
    }
    async fx_ringLoot(p, e, ctx) { await this.draw(p, 1); if (!p.hand.length) return; const ch = await p.ctl.chooseCards(this, p, p.hand.slice(), 1, 'The Ring: discard a card', 'discard'); const c = (ch && ch[0]) || p.hand[0]; this.msg(`${p.name} discards ${c.name}.`, 'info'); await this.moveCard(c, 'graveyard'); }
    async fx_drainEachLose(p, e, ctx) { for (const o of this.opps(p)) await this.loseLife(o, e.n); }
    async fx_recruit(p, e, ctx) {
      await this.draw(p, 1); if (!p.hand.length) return;
      const ch = await p.ctl.chooseCards(this, p, p.hand.slice(), 1, 'Recruit: discard a card (a nonland card makes a 1/1 Human Soldier)', 'discard'); const c = (ch && ch[0]) || p.hand[0];
      this.msg(`${p.name} discards ${c.name}.`, 'info'); await this.moveCard(c, 'graveyard');
      if (!c.def.isLand) await this.fx_token(p, { n: 1, p: 1, t: 1, colors: ['W'], sub: ['Human', 'Soldier'], kw: [] }, ctx);
    }
    async fx_empowerJace(p, e, ctx) {
      let j = p.battlefield.find(x => x.jaceToken);
      if (!j) {
        const def = Cards.buildRaw({ n: 'Jace', mc: '', cmc: 0, t: 'Legendary Planeswalker — Jace', o: '−1: Surveil 1.\n−3: Draw a card.', l: '0', c: ['U'], ci: ['U'], k: [] });
        def.token = true; j = this.makeCard(def, p); j.isToken = true; j.jaceToken = true; j.zone = 'limbo';
        await this.moveCard(j, 'battlefield', { controller: p });
        this.msg(`${p.name} creates a Jace planeswalker token.`, 'good');
      }
      j.counters.loyalty += e.n; this.msg(`Empower Jace: Jace gets ${e.n} loyalty (now ${j.counters.loyalty}).`, 'good');
    }
    async fx_prepare(p, e, ctx) { const c = ctx.src; if (c.zone === 'battlefield' && c.def.prepSpell && !c.prepared) { c.prepared = true; c.prepCopy = null; this.msg(`${c.name} becomes prepared.`, 'info'); } }
    async fx_transformSelf(p, e, ctx) { const c = ctx.src; if (c.zone === 'battlefield' && (c.def.back || c.front)) await this.transform(c); }
    async fx_sagaFlip(p, e, ctx) {
      const c = ctx.src; if (c.zone !== 'battlefield' || !c.def.back) return;
      await this.moveCard(c, 'exile'); if (c.zone !== 'exile') return;
      await this.moveCard(c, 'battlefield', { controller: p, transformed: true });
      this.msg(`${c.front ? c.front.name : ''} returns transformed as ${c.name}!`, 'good');
    }
    // Day and night: if it's day and last turn's active player cast no spells, it becomes night; if it's night and they cast two or more, it becomes day.
    async dayNightCheck() {
      if (!this.dayNight) return;
      const l = (this.spellLog || {})[this.turn - 1], n = l ? (l.by[l.active] || 0) : 0;
      const was = this.dayNight;
      if (was === 'day' && n === 0) this.dayNight = 'night'; else if (was === 'night' && n >= 2) this.dayNight = 'day';
      if (was === this.dayNight) return;
      this.msg(this.dayNight === 'night' ? '🌙 It becomes night.' : '☀️ It becomes day.', 'info');
      for (const c of this.allPerms()) {
        if (this.dayNight === 'night' && c.def.daybound && c.def.back && !c.front) await this.transform(c);
        else if (this.dayNight === 'day' && c.front && c.def.nightbound) await this.transform(c);
      }
    }
    async fx_sacBlitz(p, e, ctx) { const c = ctx.src; if (c.zone === 'battlefield' && c.blitzed) { this.msg(`${c.name} is sacrificed (blitz).`, 'info'); await this.moveCard(c, 'graveyard', { sacrificed: true }); } }
    async fx_exileUnearthed(p, e, ctx) { const c = ctx.src; if (c.zone === 'battlefield' && c.unearthed) { this.msg(`${c.name} is exiled (unearth).`, 'info'); await this.moveCard(c, 'exile'); } }
    async fx_jailerExile(p, e, ctx) {
      const t = ctx.T; if (!t || t.zone !== 'battlefield') return;
      this.msg(`${t.name} is exiled until an opponent becomes the monarch.`, 'bad');
      await this.emit('destroy', { card: t, exile: true });
      await this.moveCard(t, 'exile');
      if (t.zone === 'exile') (this.jailed = this.jailed || []).push({ card: t, ctl: p });
    }
    async fx_valiExile(p, e, ctx) {
      const src = ctx.src; src.valiExiled = src.valiExiled || [];
      for (const pl of this.players) {
        const opts = pl.graveyard.filter(c => c.def.types.includes('instant') || c.def.types.includes('sorcery'));
        if (!opts.length) continue;
        const ch = await p.ctl.chooseCards(this, p, opts, 1, `${src.name}: exile an instant or sorcery card from ${pl.name}'s graveyard`, 'valiExile');
        const c = (ch && ch[0]) || opts[0];
        await this.moveCard(c, 'exile');
        if (c.zone === 'exile') { src.valiExiled.push(c); this.msg(`${c.name} is exiled with ${src.name}.`, 'info'); }
      }
    }
    async fx_valiCast(p, e, ctx) {
      const src = ctx.src; const n = (ctx.info && ctx.info.chapter) || src.counters.lore || 0;
      p.pool.R += n; this.msg(`${p.name} adds ${'{R}'.repeat(n)}.`, 'info'); await this.emit('update', {});
      const opts = (src.valiExiled || []).filter(c => c.zone === 'exile' && this.castable(p, c, { anyType: true }));
      if (!opts.length) return;
      if (!(await p.ctl.chooseYesNo(this, p, `${src.name}: cast an instant or sorcery card exiled with it? (Mana of any type can be spent.)`, { kind: 'castExiled', options: opts }))) return;
      const ch = await p.ctl.chooseCards(this, p, opts, 1, 'Choose a card to cast', 'castExiled');
      const c = (ch && ch[0]) || opts[0];
      await this.cast(p, c, { anyType: true, via: 'effect' });
    }
    async fx_archfiend(p, e, ctx) {
      const w = this.activeP(); if (w === p) return;
      const cr = w.battlefield.filter(x => this.isCreature(x));
      if (cr.length <= 2) return;
      const ch = await w.ctl.chooseCards(this, w, cr, 2, `${ctx.src.name}: choose up to two creatures to KEEP. The rest are sacrificed.`, 'keep');
      const keep = (ch || []).slice(0, 2);
      const sac = cr.filter(x => !keep.includes(x));
      this.msg(`${w.name} keeps ${keep.map(x => x.name).join(' and ') || 'nothing'} and sacrifices ${sac.length} creature${sac.length > 1 ? 's' : ''}.`, 'bad');
      for (const c of sac) if (c.zone === 'battlefield') await this.moveCard(c, 'graveyard', { sacrificed: true });
    }
    async fx_thorExile(p, e, ctx) {
      const t = ctx.T; if (!t || t.zone !== 'graveyard') return;
      await this.moveCard(t, 'exile');
      if (t.zone !== 'exile') return;
      const until = this.turnOfNextEnd(p);
      (p.castPerms = p.castPerms || []).push({ card: t, zone: 'exile', until, land: true, why: 'Thor' });
      this.msg(`${t.name} is exiled. ${p.name} may play it until the end of their next turn.`, 'info');
    }
    async fx_kefka(p, e, ctx) {
      const exiled = [];
      for (const o of this.opps(p)) {
        if (!o.graveyard.length) continue;
        const c = o.graveyard[Math.floor(Math.random() * o.graveyard.length)];
        await this.moveCard(c, 'exile');
        if (c.zone === 'exile') { exiled.push(c); this.msg(`${ctx.src.name} exiles ${c.name} at random from ${o.name}'s graveyard.`, 'info'); }
      }
      const cast = [];
      for (const c of exiled) {
        if (c.def.isLand || !this.castable(p, c, { free: true })) continue;
        if (!(await p.ctl.chooseYesNo(this, p, `${ctx.src.name}: cast ${c.name} without paying its mana cost? (Its owner loses life equal to its mana value.)`, { kind: 'castFree', card: c }))) continue;
        if (await this.cast(p, c, { free: true, via: 'effect' })) cast.push(c);
      }
      for (const c of cast) { this.msg(`${c.owner.name} loses ${c.def.cmc} life.`, 'damage'); await this.loseLife(c.owner, c.def.cmc); }
    }
    async fx_parameciaTop(p, e, ctx) {
      const src = ctx.src; if (src.zone !== 'graveyard') return;
      const others = p.graveyard.filter(x => x !== src && x.def.isCreature);
      if (!(await p.ctl.chooseYesNo(this, p, `${src.name}: exile it? When you do, put target creature card from your graveyard on top of your library.`, { kind: 'paramecia', options: others }))) return;
      await this.moveCard(src, 'exile');
      const spec = { kind: 'gycard', types: ['creature'] };
      const legal = this.legalTargets(p, spec, src);
      if (!legal.length) return;
      const t = await p.ctl.chooseTarget(this, p, spec, legal, src, { kind: 'trigger', effects: [{ e: 'regrow' }] });
      if (!t || t.zone !== 'graveyard') return;
      await this.moveCard(t, 'library');
      this.msg(`${t.name} is put on top of ${p.name}'s library.`, 'info');
    }
    async fx_espers(p, e, ctx) {
      const exiled = [];
      for (const o of this.opps(p)) for (const c of o.graveyard.slice()) { await this.moveCard(c, 'exile'); if (c.zone === 'exile') exiled.push(c); }
      this.msg(`${ctx.src.name} exiles ${exiled.length} card${exiled.length === 1 ? '' : 's'} from opponents' graveyards.`, 'info');
      const cr = exiled.filter(c => c.def.isCreature);
      if (!cr.length) return;
      const ch = await p.ctl.chooseCards(this, p, cr, 1, 'Choose up to one creature card exiled this way: create a token copy of it that is an artifact (not a creature)', 'copy');
      const c = ch && ch[0]; if (!c) return;
      const d = c.def;
      const copy = Object.assign({}, d, { types: ['artifact'], subtypes: [], isCreature: false, isPermanent: true, isLand: false, isAura: false, isEquipment: false, token: true, saga: null, triad: false, abilities: d.abilities.slice(), kw: new Set(d.kw) });
      const tok = this.makeCard(copy, p); tok.isToken = true; tok.zone = 'limbo';
      await this.moveCard(tok, 'battlefield', { controller: p });
      this.msg(`${p.name} creates a token copy of ${c.name} (an artifact, not a creature).`, 'good');
    }
    async fx_falconSac(p, e, ctx) {
      const src = ctx.src; if (src.zone !== 'battlefield') return;
      const opts = p.graveyard.filter(x => x.def.isCreature);
      if (!(await p.ctl.chooseYesNo(this, p, `${src.name}: sacrifice it? When you do, return target creature card from your graveyard to the battlefield.`, { kind: 'falcon', options: opts, src }))) return;
      await this.moveCard(src, 'graveyard', { sacrificed: true });
      const spec = { kind: 'gycard', types: ['creature'] };
      const legal = this.legalTargets(p, spec, src);
      if (!legal.length) return;
      const t = await p.ctl.chooseTarget(this, p, spec, legal, src, { kind: 'trigger', effects: [{ e: 'reanimate' }] });
      if (t) await this.fx_reanimate(p, { tgt: 'T' }, { p, src, T: t });
    }
    async fx_demolition(p, e, ctx) {
      const t = ctx.T; if (!t) return;
      const ctl = t.controller;
      await this.destroy(t);
      if (await ctl.ctl.chooseYesNo(this, ctl, 'Demolition Field: search your library for a basic land and put it onto the battlefield?', { kind: 'search' })) await this.fx_searchLand(ctl, { n: 1, dest: 'battlefield', tapped: false }, ctx);
      if (await p.ctl.chooseYesNo(this, p, 'Demolition Field: search your library for a basic land and put it onto the battlefield?', { kind: 'search' })) await this.fx_searchLand(p, { n: 1, dest: 'battlefield', tapped: false }, ctx);
    }

    // ---------- state-based actions ----------
    async checkSBA() {
      for (const pl of this.players) if (!pl.enduringStory) this.storyCheck(pl);
      let changed = true; let guard = 0;
      while (changed && guard++ < 20) {
        changed = false;
        for (const p of this.players) {
          if (p.lost) continue;
          if (p.life <= 0 || p.mustLose || p.drewFromEmpty || Object.values(p.cmdDamage).some(v => v >= 21) || (p.poison || 0) >= 10) {
            p.lost = true; changed = true;
            const why = (p.poison || 0) >= 10 ? '10 poison counters' : p.mustLose ? 'a card says so' : p.life <= 0 ? 'life reached 0' : p.drewFromEmpty ? 'had no cards to draw (deck out)' : '21 commander damage';
            this.msg(`${p.name} loses — ${why}!`, 'bad');
            if (this.players.filter(x => !x.lost).length >= 2) { this.leaveGame(p); await this.emit('eliminated', { player: p, why }); }
          }
        }
        const alive = this.players.filter(p => !p.lost);
        if (alive.length <= 1 || (this.endWhenLost && this.endWhenLost.lost)) { this.over = true; this.winner = alive.length === 1 ? alive[0] : null; await this.emit('gameover', { winner: this.winner }); return; }
        for (const c of this.allPerms()) {
          if (this.isCreature(c)) {
            const t = this.toughness(c);
            if (t <= 0) { this.msg(`${c.name} dies (0 toughness).`, 'bad'); await this.moveCard(c, 'graveyard'); changed = true; continue; }
            if ((c.damage >= t || (c.dt && c.damage > 0)) && !this.has(c, 'indestructible') && !this.tryRegen(c)) { this.msg(`${c.name} is destroyed.`, 'bad'); await this.emit('destroy', { card: c }); await this.moveCard(c, 'graveyard'); changed = true; continue; }
          }
          if (c.def.types.includes('planeswalker') && !this.isCreature(c) && c.counters.loyalty <= 0) { await this.moveCard(c, 'graveyard'); changed = true; continue; }
          if (c.def.saga && (c.counters.lore || 0) >= c.def.saga.final && !this.stack.some(it => it.src === c && it.ab && it.ab.chapter) && !this.pending.some(x => x.src === c)) { this.msg(`${c.name} is sacrificed (final chapter).`, 'info'); await this.moveCard(c, 'graveyard', { sacrificed: true }); changed = true; continue; }
          if (c.def.isAura && c.bestowed && (!c.attachedTo || c.attachedTo.zone !== 'battlefield')) { c.attachedTo = null; this.reveal(c); this.msg(`${c.name} is no longer attached to anything, so it becomes a creature again.`, 'info'); await this.emit('update', {}); changed = true; continue; }
          if (c.def.isAura && (!c.attachedTo || c.attachedTo.zone !== 'battlefield')) { await this.moveCard(c, 'graveyard'); changed = true; continue; }
          if (c.attachedTo && this.protFrom(c.attachedTo, c) && !c.def.abilities.some(a => (a.kw || []).some(k => k.startsWith('protection from')))) { this.msg(`${c.name} falls off ${c.attachedTo.name} (protection).`, 'info'); c.attachedTo = null; changed = true; if (c.def.isAura) { await this.moveCard(c, 'graveyard'); continue; } }
          if (c.def.isEquipment && c.attachedTo && (c.attachedTo.zone !== 'battlefield' || c.attachedTo.controller !== c.controller)) { c.attachedTo = null; changed = true; }
        }
        // legend rule
        for (const p of this.players) {
          const seen = {};
          for (const c of p.battlefield.slice().reverse()) {
            if (!c.def.legendary) continue;
            if (seen[c.name]) { this.msg(`Legend rule: ${c.name} goes to the graveyard.`, 'info'); await this.moveCard(c, 'graveyard'); changed = true; }
            else seen[c.name] = true;
          }
        }
      }
    }

    // ---------- turn structure ----------
    // "Attacking creatures you control get +1/+1", "Artifact creatures you control…", "Other Elves you control…"
    anthemFits(f, c) {
      const cols = c.def.colors || [], worn = k => this.allPerms().some(x => x.attachedTo === c && x.def[k]);
      switch (f) {
        case 'attacking': return !!c.attacking;
        case 'untapped': return !c.tapped;
        case 'legendary': return !!c.def.legendary;
        case 'nonlegendary': return !c.def.legendary;
        case 'token': return !!c.isToken;
        case 'nontoken': return !c.isToken;
        case 'multicolored': return cols.length > 1;
        case 'colorless': return !cols.length;
        case 'nonblack': return !cols.includes('B');
        case 'enchanted': return worn('isAura');
        case 'equipped': return worn('isEquipment');
        case 'commander': return !!c.isCommander;
      }
      return c.def.types.includes(f) || c.def.subtypes.some(s => s.toLowerCase() === f || s.toLowerCase() + 's' === f);
    }
    async setStep(s) { this.step = s; await this.emit('step', { step: s, player: this.activeP() }); }
    emptyPools() { this.players.forEach(p => { if (this.onPoolLost && Object.values(p.pool).some(v => v > 0)) { try { this.onPoolLost(p, Object.assign({}, p.pool)); } catch (e) { } } for (const k in p.pool) p.pool[k] = 0; p.pathMana = 0; }); }

    async priorityWindow(first) {
      // both players may act at instant speed; ends when both pass in a row with an empty stack
      let cur = first; let passes = 0;
      while (!this.over && passes < this.players.filter(x => !x.lost).length) {
        const act = await cur.ctl.chooseAction(this, cur, { main: false, step: this.step });
        if (!act || act.type === 'pass') { passes++; cur = this.other(cur); continue; }
        const ok = await this.perform(cur, act);
        if (ok) { await this.resolveStack(); passes = 0; }
        else passes++;
        await this.checkSBA();
      }
    }
    async resolveStack() {
      await this.flushTriggers();
      while (this.stack.length && !this.over) {
        const top = this.stack[this.stack.length - 1];
        let cur = this.other(top.controller); let passes = 0;
        while (passes < this.players.filter(x => !x.lost).length && !this.over) {
          const before = this.stack.length;
          const act = await cur.ctl.chooseAction(this, cur, { main: false, responding: true, step: this.step });
          if (!act || act.type === 'pass') { passes++; cur = this.other(cur); continue; }
          const ok = await this.perform(cur, act);
          if (!ok || this.stack.length === before) passes++; else passes = 0;
          cur = this.other(cur);
        }
        if (this.over) return;
        await this.resolveTop();
        await this.checkSBA();
        await this.flushTriggers();
        await this.checkSBA();
      }
    }
    async stepWithTriggers() { await this.flushTriggers(); await this.resolveStack(); await this.checkSBA(); }

    async mulligans() {
      for (const p of this.players) {
        const hand = Math.max(1, 7 + this.modN(p, 'hand'));
        // "Always starts in your opening hand" (a full-art bonus in Rogue Planeswalker)
        const readyOnTop = () => { const r = p.library.filter(c => c.def.startsInHand); if (r.length) p.library = r.concat(p.library.filter(c => !c.def.startsInHand)); };
        readyOnTop();
        await this.draw(p, hand);
        this.pending = [];
        let free = this.format === 'commander';
        while (p.mulligans < 3) {
          const keep = await p.ctl.mulligan(this, p);
          if (keep) break;
          p.mulligans++;
          for (const c of p.hand.slice()) { this.removeFromZone(c); c.zone = 'library'; p.library.push(c); }
          shuffle(p.library); readyOnTop();
          await this.emit('update', {});
          await this.draw(p, hand);
          this.pending = [];
        }
        const bottom = p.mulligans - (free ? 1 : 0);
        if (bottom > 0) {
          const ch = await p.ctl.chooseCards(this, p, p.hand.slice(), bottom, `Put ${bottom} card${bottom > 1 ? 's' : ''} on the bottom of your deck`, 'mulliganBottom');
          for (const c of (ch || p.hand.slice(0, bottom)).slice(0, bottom)) { this.removeFromZone(c); c.zone = 'library'; p.library.push(c); }
          await this.emit('update', {});
        }
      }
      this.pending = [];
    }

    async run(opts = {}) {
      if (!opts.skipSetup) {
        this.active = opts.first != null ? opts.first : Math.floor(Math.random() * this.players.length);
        await this.emit('coin', { first: this.activeP() });
        this.msg(`${this.activeP().name} goes first.`, 'info');
        await this.mulligans();
      }
      this.firstPlayer = this.firstPlayer != null ? this.firstPlayer : this.active;
      while (!this.over) {
        await this.runTurn();
        if (this.turnLimit && this.turn >= this.turnLimit) break;
      }
      return this.winner;
    }

    async runTurn(startAt) {
      const p = this.activeP(); const o = this.other(p);
      if (!startAt) {
        this.turn++;
        p.landsPlayed = 0; this.players.forEach(x => x.gyLeft = false); this.fog = false;
        if (this.players.length > 2 && !p.ctl.keepsFocus) p.focus = this.pickFocus(p);
        await this.emit('turn', { player: p, turn: this.turn });
        for (const c of this.allPerms()) if (c.goadedBy === p) c.goadedBy = null;
        this.msg(`— Turn ${this.turn}: ${p.name} —`, 'turn');
        await this.setStep('untap');
        const untapped = [];
        for (const c of p.battlefield) { if (c.phased) { c.phased = false; this.msg(`${c.name} phases in.`, 'info'); } }
        for (const c of p.battlefield) { if (c.frozen) { c.frozen = false; if (c.tapped) { this.msg(`${c.name} doesn't untap this turn.`, 'info'); c.sick = false; continue; } } if (c.tapped && !this.has(c, 'nountap') && !c.skipUntap && c.counters.stun) { c.counters.stun--; this.msg(`${c.name} stays tapped (a stun counter is removed instead).`, 'info'); c.sick = false; continue; } if (c.tapped && !this.has(c, 'nountap') && !c.skipUntap) { c.tapped = false; untapped.push(c); } c.sick = false; }
        for (const c of untapped) this.queueTrigger('untapped', p, { only: c });
        await this.emit('untap', { player: p });
        await this.setStep('upkeep');
        await this.dayNightCheck();
        this.queueTrigger('upkeep', p, {});
        for (const rc of (p.rebounds || []).splice(0)) if (rc.zone === 'exile') this.pending.push({ src: rc, ab: { effects: [{ e: 'reboundCast' }], text: `Rebound — you may cast ${rc.name} without paying its mana cost.` }, controller: p, info: {} });
        if (this.modN(p, 'upkeepGain')) { this.msg(`✨ A relic gives ${p.name} ${this.modN(p, 'upkeepGain')} life.`, 'good'); await this.gainLife(p, this.modN(p, 'upkeepGain')); }
        for (const c of p.battlefield) if (c.echoDue) { c.echoDue = false; this.pending.push({ src: c, ab: { effects: [{ e: 'echo', cost: c.def.echo }], text: `Echo ${c.def.echo} — pay it or sacrifice ${c.name}.` }, controller: p, info: {} }); }
        for (const x of this.players) if (!x.lost) this.queueTrigger('upkeepAny', x, { activeP: p });
        for (const x of this.opps(p)) this.queueTrigger('oppUpkeep', x, { activeP: p });
        await this.stepWithTriggers();
        if (this.over) return;
        await this.setStep('draw');
        if (!(this.turn === 1)) await this.draw(p, 1);
        await this.checkSBA(); if (this.over) return;
        await this.stepWithTriggers();
        if (this.over) return;
      }
      if (!startAt || startAt === 'main1') {
        await this.setStep('main1');
        // Sagas get a lore counter after your draw step
        for (const c of p.battlefield.filter(x => x.def.saga)) this.addLore(c);
        await this.mainPhase(p); if (this.over) return;
        this.emptyPools();
        p.combatsThisTurn = 0;
        while (!p.lost && !this.over) { p.extraCombat = false; p.combatsThisTurn++; await this.combatPhase(p); if (this.over || !p.extraCombat || p.combatsThisTurn > 4) break; this.msg(`⚔️ ${p.name} gets an additional combat phase!`, 'attack'); }
        if (this.over) return;
      }
      this.emptyPools();
      await this.setStep('main2');
      await this.mainPhase(p); if (this.over) return;
      this.emptyPools();
      await this.setStep('end');
      if (this.modN(p, 'endBurn')) for (const o of this.opps(p)) { this.msg(`🔥 A relic deals ${this.modN(p, 'endBurn')} damage to ${o.name}.`, 'damage'); await this.dealDamage({ name: 'Relic', relic: true }, o, this.modN(p, 'endBurn')); }
      if (this.modN(p, 'endLose')) { this.msg(`☠ A curse drains ${this.modN(p, 'endLose')} life from ${p.name}.`, 'bad'); await this.loseLife(p, this.modN(p, 'endLose')); }
      await this.checkSBA(); if (this.over) return;
      this.queueTrigger('endStep', p, {});
      for (const x of this.opps(p)) this.queueTrigger('oppEndStep', x, {});
      for (const c of this.allPerms()) {
        if (c.blitzed) this.pending.push({ src: c, ab: { effects: [{ e: 'sacBlitz' }], text: 'Blitz — sacrifice this creature.' }, controller: c.controller, info: {} });
        if (c.sacAtEnd) this.pending.push({ src: c, ab: { effects: [{ e: 'sacSelf' }], text: 'At the beginning of the end step, sacrifice this creature.' }, controller: c.controller, info: {} });
        if (c.unearthed) this.pending.push({ src: c, ab: { effects: [{ e: 'exileUnearthed' }], text: 'Unearth — exile this creature.' }, controller: c.controller, info: {} });
        if (c.dashed) this.pending.push({ src: c, ab: { effects: [{ e: 'dashReturn' }], text: 'Dash — return this creature to its owner\'s hand.' }, controller: c.controller, info: {} });
        if (c.warped) this.pending.push({ src: c, ab: { effects: [{ e: 'warpExile' }], text: 'Warp — exile this. You may cast it from exile on a later turn.' }, controller: c.controller, info: {} });
      }
      for (const pl of this.players) this.queueTrigger('endStepAny', pl, {});
      if (p.monarch) { this.msg(`👑 ${p.name} draws for being the Monarch.`, 'info'); await this.draw(p, 1); }
      await this.stepWithTriggers(); if (this.over) return;
      await this.priorityWindow(this.other(p)); if (this.over) return;
      // cleanup
      await this.setStep('cleanup');
      if (p.landRevert) { p.landLimit -= p.landRevert; p.landRevert = 0; }
      const max = p.battlefield.some(c => c.def.kw.has('nomaxhand')) ? 99 : 7;
      if (p.hand.length > max) {
        const n = p.hand.length - max;
        const ch = await p.ctl.chooseCards(this, p, p.hand.slice(), n, `Discard down to ${max} cards (discard ${n})`, 'discard');
        for (const c of (ch || p.hand.slice(0, n)).slice(0, n)) await this.moveCard(c, 'graveyard');
      }
      for (const c of this.allPerms().slice()) {
        c.damage = 0; c.dt = false; c.temp = []; c.crewed = false;
        if (c.mimic) { c.def = c.mimic; c.mimic = null; await this.emit('recard', { card: c }); }
        if (c.threatenedBy) { this.removeFromZone(c); c.controller = c.returnTo || c.owner; c.controller.battlefield.push(c); c.threatenedBy = null; }
      }
      this.emptyPools();
      for (const pl of this.players) pl.castPerms = (pl.castPerms || []).filter(x => x.until > this.turn && x.card.zone === x.zone);
      await this.checkSBA();
      this.active = this.other(p).id;
    }

    async mainPhase(p) {
      await this.stepWithTriggers();
      while (!this.over && !p.lost) {
        const act = await p.ctl.chooseAction(this, p, { main: true, step: this.step });
        if (!act || act.type === 'pass') {
          if (this.stack.length) { await this.resolveStack(); continue; }
          return;
        }
        await this.perform(p, act);
        await this.resolveStack();
        await this.checkSBA();
      }
    }

    async combatPhase(p) {
      let o = this.opp(p);
      await this.setStep('beginCombat');
      this.queueTrigger('beginCombat', p, {});
      await this.stepWithTriggers(); if (this.over) return;
      await this.setStep('attackers');
      const cands = p.battlefield.filter(c => this.canAttackWith(c));
      if (!cands.length) { await this.setStep('endCombat'); return; }
      let attackers = await p.ctl.declareAttackers(this, p, cands);
      attackers = (attackers || []).filter(c => cands.includes(c));
      for (const c of cands) if (!attackers.includes(c) && (this.has(c, 'mustattack') || c.mustAttackTurn === this.turn || c.goadedBy)) { attackers.push(c); this.msg(`${c.name} must attack if able.`, 'info'); }
      if (!attackers.length) { await this.setStep('endCombat'); return; }
      p.attackedTurn = this.turn;
      // who each attacker is attacking (multiplayer: attackers can be split between opponents)
      const targets = new Map();
      if (this.players.length > 2) {
        const os = this.opps(p);
        const main = os.includes(p.attackTarget) ? p.attackTarget : os.includes(p.focus) ? p.focus : this.opp(p);
        const pa = p.attackAssign instanceof Map ? p.attackAssign : null;
        for (const a of attackers) { const t = pa && pa.get(a); targets.set(a, t && os.includes(t) ? t : main); }
        p.attackTarget = null; p.attackAssign = null;
      } else attackers.forEach(a => targets.set(a, o));
      const defenders = this.players.filter(x => [...targets.values()].includes(x));
      o = defenders.includes(o) ? o : defenders[0];
      defenders.forEach(d => { d.lastHitBy = p; (d.hitLog = d.hitLog || []).push(this.turn); });
      this.combat = { attackers, blocks: new Map(), defender: o, defenders, targets };
      for (const a of attackers) { a.attacking = true; if (!this.has(a, 'vigilance')) { a.tapped = true; this.becameTapped([a]); } }
      if (this.players.length > 2) this.msg(`${p.name} attacks ${defenders.map(d => `${d.name} with ${attackers.filter(a => targets.get(a) === d).map(a => a.name).join(', ')}`).join(', and ')}!`, 'attack');
      else this.msg(`${p.name} attacks with ${attackers.map(a => a.name).join(', ')}!`, 'attack');
      await this.emit('attack', { attackers, player: p, defender: o, defenders, targets });
      for (const a of attackers) { this.queueTrigger('attacks', p, { only: a }); for (const eq of p.battlefield.filter(x => x.attachedTo === a)) this.queueTrigger('equippedAttacks', p, { only: eq, attacker: a }); }
      this.queueTrigger('youAttack', p, { attackers });
      for (const a of attackers) if (this.isRingBearer(a) && p.ringLevel >= 2) this.pending.push({ src: a, ab: { effects: [{ e: 'ringLoot' }], text: 'The Ring — whenever your Ring-bearer attacks, draw a card, then discard a card.' }, controller: p, info: {} });
      for (const a of attackers) this.queueTrigger('allyAttacks', p, { card: a });
      // melee / battle cry / exalted
      for (const a of attackers) {
        if (this.has(a, 'melee')) { const n = defenders.length; a.temp.push({ p: n, t: n, kw: [] }); this.msg(`Melee: ${a.name} gets +${n}/+${n}.`, 'good'); }
        if (this.has(a, 'battle cry')) for (const x of attackers) if (x !== a) x.temp.push({ p: 1, t: 0, kw: [] });
      }
      if (attackers.length === 1) { const ex = p.battlefield.filter(x => this.has(x, 'exalted')).length; if (ex) { attackers[0].temp.push({ p: ex, t: ex, kw: [] }); this.msg(`Exalted: ${attackers[0].name} gets +${ex}/+${ex}.`, 'good'); } }
      if (attackers.some(a => a.def.legendary)) for (const c of p.graveyard) if (c.def.gyAttackTrig) this.pending.push({ src: c, ab: c.def.gyAttackTrig, controller: p, info: {} });
      await this.stepWithTriggers(); if (this.over) return;
      await this.priorityWindow(o); if (this.over) return;
      // blockers
      await this.setStep('blockers');
      const live = this.combat.attackers.filter(a => a.zone === 'battlefield' && a.attacking);
      const byAtt = new Map(); live.forEach(a => byAtt.set(a, []));
      this.combat.blocks = byAtt;
      const blocks = [];
      // each defending player blocks the creatures attacking them
      for (const d of this.combat.defenders.filter(x => !x.lost)) {
        const mine = live.filter(a => this.defOf(a) === d);
        if (!mine.length) continue;
        const possible = d.battlefield.filter(c => this.canBlockWith(c));
        let bl = possible.length ? await d.ctl.declareBlockers(this, d, mine, possible) : [];
        bl = this.validateBlocks(bl || [], mine).filter(([b]) => b.controller === d);
        for (const [b, a] of bl) { b.blocking = a; byAtt.get(a).push(b); }
        if (bl.length) { this.msg(`${d.name} blocks: ${bl.map(([b, a]) => `${b.name} → ${a.name}`).join(', ')}.`, 'block'); await this.emit('block', { blocks: bl, player: d }); }
        else { this.msg(`${d.name} doesn't block.`, 'info'); await this.emit('block', { blocks: [], player: d }); }
        for (const [b] of bl) this.queueTrigger('blocks', d, { only: b });
        blocks.push(...bl);
        if (this.over) return;
      }
      for (const a of live) if (byAtt.get(a).length) { a.wasBlocked = true; if (this.isRingBearer(a) && a.controller.ringLevel >= 3) byAtt.get(a).forEach(b => b.ringDoomed = true); }
      for (const c of live.filter(a => a.wasBlocked).concat(blocks.map(x => x[0]))) { const n = c.def.bushido; if (n) { c.temp.push({ p: n, t: n, kw: [] }); this.msg(`Bushido: ${c.name} gets +${n}/+${n}.`, 'good'); } }
      await this.stepWithTriggers(); if (this.over) return;
      await this.priorityWindow(p); if (this.over) return;
      // damage
      await this.setStep('damage');
      const anyFirst = [...live, ...blocks.map(x => x[0])].some(c => this.has(c, 'first strike') || this.has(c, 'double strike'));
      if (anyFirst) { await this.combatDamage(p, o, byAtt, 'first'); await this.checkSBA(); await this.stepWithTriggers(); if (this.over) return; }
      await this.combatDamage(p, o, byAtt, anyFirst ? 'second' : 'all');
      await this.checkSBA(); if (this.over) return;
      await this.stepWithTriggers(); if (this.over) return;
      await this.setStep('endCombat');
      for (const c of this.allPerms().filter(x => x.ringDoomed)) { c.ringDoomed = false; this.msg(`The Ring: ${c.name} blocked the Ring-bearer and is sacrificed.`, 'info'); await this.moveCard(c, 'graveyard', { sacrificed: true }); }
      for (const c of this.allPerms()) { c.attacking = false; c.blocking = null; c.wasBlocked = false; }
      this.combat = null;
      await this.emit('update', {});
    }
    validateBlocks(blocks, attackers) {
      const used = new Set(); const out = [];
      for (const [b, a] of blocks) {
        if (used.has(b) || !attackers.includes(a) || !this.canBlock(b, a)) continue;
        used.add(b); out.push([b, a]);
      }
      // menace: needs 2+ blockers
      const count = new Map(); out.forEach(([b, a]) => count.set(a, (count.get(a) || 0) + 1));
      const ok = out.filter(([b, a]) => !(this.has(a, 'menace') && count.get(a) < 2));
      // "must be blocked this turn if able" (Magitek Scythe)
      for (const a of attackers) {
        if (!this.has(a, 'mustbeblocked') || ok.some(x => x[1] === a) || this.has(a, 'menace')) continue;
        const def = this.defOf(a); if (!def || !def.battlefield) continue;
        const free = def.battlefield.filter(b => !ok.some(x => x[0] === b) && this.canBlock(b, a)).sort((x, y) => this.power(x) + this.toughness(x) - this.power(y) - this.toughness(y));
        if (free.length) { ok.push([free[0], a]); this.msg(`${a.name} must be blocked: ${free[0].name} blocks it.`, 'info'); }
      }
      return ok;
    }
    dealsIn(c, phase) {
      const fs = this.has(c, 'first strike'), ds = this.has(c, 'double strike');
      if (phase === 'all') return true;
      if (phase === 'first') return fs || ds;
      return !fs || ds;
    }
    async combatDamage(p, o, byAtt, phase) {
      if (this.fog) { this.msg('Combat damage is prevented (Fog).', 'info'); return; }
      const events = [];
      for (const [a, blockers] of byAtt) {
        if (a.zone !== 'battlefield' || !a.attacking) continue;
        const liveB = blockers.filter(b => b.zone === 'battlefield');
        if (this.dealsIn(a, phase)) {
          let dmg = Math.max(0, this.power(a));
          const to = this.defOf(a) || o;
          if (!a.wasBlocked) events.push([a, to, dmg]);
          else if (liveB.length) {
            const sorted = liveB.slice().sort((x, y) => (this.toughness(x) - x.damage) - (this.toughness(y) - y.damage));
            const dt = this.has(a, 'deathtouch');
            sorted.forEach((b, i) => {
              const lethal = dt ? 1 : Math.max(0, this.toughness(b) - b.damage);
              const last = i === sorted.length - 1;
              const give = last && !this.has(a, 'trample') ? dmg : Math.min(dmg, lethal);
              if (give > 0) events.push([a, b, give]);
              dmg -= give;
            });
            if (dmg > 0 && this.has(a, 'trample')) events.push([a, to, dmg]);
          } else if (this.has(a, 'trample')) events.push([a, to, dmg]);
        }
        for (const b of liveB) if (this.dealsIn(b, phase)) events.push([b, a, Math.max(0, this.power(b))]);
      }
      await this.emit('combatDamage', { events });
      const hitBy = new Map();
      for (const [src, tgt, n] of events) {
        if (n <= 0) continue;
        const dealt = await this.dealDamage(src, tgt, n, true);
        if (tgt.isPlayer && dealt) {
          const h = hitBy.get(src) || { n: 0, hit: tgt }; h.n += n; hitBy.set(src, h);
          if (tgt.monarch) { await this.fx_monarch(src.controller); }
        }
      }
      const byCtl = new Map();
      for (const [src, h] of hitBy) {
        this.queueTrigger('combatDamagePlayer', src.controller, { only: src, amount: h.n, hit: h.hit });
        if (this.isRingBearer(src) && src.controller.ringLevel >= 4) this.pending.push({ src, ab: { effects: [{ e: 'drainEachLose', n: 3 }], text: 'The Ring — whenever your Ring-bearer deals combat damage to a player, each opponent loses 3 life.' }, controller: src.controller, info: {} });
        for (const eq of this.allPerms().filter(x => x.attachedTo === src && x.def.isEquipment)) this.queueTrigger('equippedDamagePlayer', eq.controller, { only: eq, attacker: src, hit: h.hit, amount: h.n });
        this.queueTrigger('allyDamagePlayer', src.controller, { card: src, hit: h.hit, amount: h.n });
        if (!byCtl.has(src.controller)) byCtl.set(src.controller, []); byCtl.get(src.controller).push(src);
      }
      for (const [ctl, sources] of byCtl) this.queueTrigger('alliesDamagePlayer', ctl, { sources, hit: hitBy.get(sources[0]).hit });
      const total = events.filter(e => e[1].isPlayer).reduce((s, e) => s + e[2], 0);
      for (const pl of this.players) { const t = events.filter(e => e[1] === pl).reduce((s, e) => s + e[2], 0); if (t) this.msg(`${pl.name} takes ${t} combat damage.`, 'damage'); }
    }

    // used by tutorial puzzles
    placeOnBattlefield(p, name, opts = {}) {
      const c = this.makeCard(name, p); if (!c) return null;
      c.zone = 'battlefield'; c.controller = p; p.battlefield.push(c);
      c.sick = !!opts.sick; c.tapped = !!opts.tapped;
      if (c.def.loyalty) c.counters.loyalty = c.def.loyalty;
      return c;
    }
    putInHand(p, name) { const c = this.makeCard(name, p); if (!c) return null; c.zone = 'hand'; p.hand.push(c); return c; }
  }

  function fixYou(text, IRR) {
    return text.replace(/\bYou's\b/g, 'your').replace(/\bYou doesn't\b/g, "You don't")
      .replace(/\bYou ([a-z]+)\b/g, (m, v) => 'You ' + (IRR[v] || (v.endsWith('s') && !v.endsWith('ss') ? v.slice(0, -1) : v)));
  }
  function pretty(t, name) { if (!t) return ''; return t.replace(/~/g, name.split(',')[0]).replace(/\{([a-z0-9/]+)\}/g, (m, x) => '{' + x.toUpperCase() + '}').replace(/(^|[.:] )([a-z])/g, (m, p1, c) => p1 + c.toUpperCase()); }
  function nameOf(t) { if (!t) return '?'; if (t.isPlayer) return t.name; if (t.isStackItem) return t.card ? t.card.name : 'ability'; return t.name; }
  function shortText(t) { t = (t || '').replace(/\n/g, ' '); return t.length > 90 ? t.slice(0, 88) + '…' : t; }
  function uniqueByName(list) { const s = new Set(); return list.filter(c => s.has(c.name) ? false : (s.add(c.name), true)); }
  function abilityLabel(a) {
    if (a.equip) return a.text || 'Equip';
    if (a.text) return shortText(pretty(a.text, 'this'));
    if (a.loyalty != null) return (a.loyalty > 0 ? '+' : '') + a.loyalty + ': ' + shortText((a.text || '').replace(/^[+-]?\d+:\s*/, ''));
    return shortText(a.text || 'Activate');
  }

  // remember which card is being cast, activated or resolved, so a choice can be shown on that card's own screen
  const during = (name, who) => {
    const fn = Game.prototype[name];
    Game.prototype[name] = async function (...a) { const was = this.acting; this.acting = who.call(this, ...a) || was; try { return await fn.apply(this, a); } finally { this.acting = was; } };
  };
  // remember what is being paid for, so "spend this mana only to ..." can be checked
  const wrapPay = (name, what) => {
    const fn = Game.prototype[name];
    Game.prototype[name] = /^can|^castable/.test(name) ? function (...a) { return this.payingSync(what.apply(this, a), () => fn.apply(this, a)); } : function (...a) { return this.paying(what.apply(this, a), () => fn.apply(this, a)); };
  };
  wrapPay('castable', (p, c) => ({ card: c })); wrapPay('cast', (p, c) => ({ card: c }));
  wrapPay('canActivate', (p, c, a) => ({ card: c, ability: true, equip: !!a.equip })); wrapPay('activate', (p, c, i) => ({ card: c, ability: true, equip: !!c.def.abilities[i].equip }));
  during('cast', (p, c) => c); during('activate', (p, c) => c); during('activateFromZone', (p, c) => c);
  during('resolveTop', function () { const x = this.stack[this.stack.length - 1]; return x && (x.card || x.src); });
  during('pickTargets', (p, spec, src) => src);
  during('flushTriggers', () => null);
  window.Engine = { Game, pretty, nameOf, shortText, abilityLabel, shuffle };
})();
