// AI opponent. Level 1 = clumsy beginner ... Level 5 = careful combat math, holds counters & removal.
(function () {
  const HARM = new Set(['damage', 'destroy', 'exile', 'bounce', 'counter', 'tap', 'edict', 'fight', 'bite', 'selfBite', 'threaten', 'chooseDiscard', 'discard', 'exileTgtGY', 'tuckBoth', 'lose', 'tgtControllerLose', 'mill', 'flayer', 'tuck', 'goad', 'setBase', 'exileIfDies', 'tapAll', 'handExile']);
  const rnd = () => Math.random();

  class AI {
    constructor(level = 2) { this.level = level; this.isAI = true; this.fails = new Map(); }
    // ---------- helpers ----------
    val(g, c) {
      if (!c) return 0;
      if (c.isPlayer) return 0;
      if (c.isStackItem) return c.card ? Cards.rate(c.card.def) + c.card.def.cmc : 2;
      let v = Cards.rate(c.def);
      if (c.zone === 'battlefield' && g.isCreature(c)) v += g.power(c) * 1.2 + g.toughness(c) * 0.6 + (g.has(c, 'flying') ? 2 : 0) + (c.isCommander ? 4 : 0);
      else v += c.def.cmc * 0.5;
      if (c.isToken && !g.isCreature(c)) v = 1;
      return v;
    }
    harmful(effects, spec) {
      if (spec && spec.aura) return false;
      return (effects || []).some(e => HARM.has(e.e) || (e.e === 'pump' && ((+e.p < 0) || (+e.t < 0) || (e.kw || []).includes('cantblock'))));
    }
    effectsOf(item, src) {
      if (item && item.effects) return item.effects;
      const d = src && src.def; if (!d) return [];
      if (d.spell && d.spell.effects) return d.spell.effects;
      return [];
    }
    castDelay(g) { return g.ui && g.ui.aiDelay ? g.ui.aiDelay() : Promise.resolve(); }

    // ---------- mulligan ----------
    async mulligan(g, p) {
      const lands = p.hand.filter(c => c.def.isLand).length;
      if (p.mulligans >= 1) return lands >= 1;
      return lands >= 2 && lands <= 5;
    }

    // ---------- main decision ----------
    async chooseAction(g, p, ctx) {
      const acts = g.playable(p);
      if (!acts.length) return { type: 'pass' };
      const key = g.turn + ':' + g.step;
      const failed = this.fails.get(key) || new Set();
      const ok = a => !failed.has(a.type + ':' + a.card.id + ':' + (a.idx || 0));
      const mark = a => { failed.add(a.type + ':' + a.card.id + ':' + (a.idx || 0)); this.fails.set(key, failed); };
      const myTurn = g.active === p.id;
      const o = g.opp(p);

      // Responding to something on the stack
      if (g.stack.length) {
        const top = g.stack[g.stack.length - 1];
        if (top.controller === p) return { type: 'pass' };
        if (this.level >= 2) {
          // counterspells
          const counters = acts.filter(a => a.type === 'cast' && ok(a) && a.card.def.spell && (a.card.def.spell.effects || []).some(e => e.e === 'counter'));
          for (const a of counters) {
            const spec = a.card.def.spell.target;
            if (!g.legalTargets(p, spec, a.card).includes(top)) continue;
            const threat = top.kind === 'spell' ? Cards.rate(top.card.def) + top.card.def.cmc : 0;
            const bar = this.level >= 4 ? 6 : 8;
            if (threat >= bar || (top.kind === 'spell' && (top.card.def.spell && (top.card.def.spell.effects || []).some(e => e.e === 'wrath')))) { mark(a); return a; }
          }
          // save a creature targeted by removal? (level 4+: kill attacker in response to pump)
          if (this.level >= 4 && top.kind === 'spell' && top.target && !top.target.isPlayer && top.target.controller === o && !this.harmful(top.effects)) {
            const kill = this.bestRemovalAgainst(g, p, acts.filter(ok), top.target);
            if (kill) { mark(kill); return kill; }
          }
        }
        return { type: 'pass' };
      }

      if (ctx.main && myTurn) {
        await this.castDelay(g);
        // 1) land
        const lands = acts.filter(a => a.type === 'land' && ok(a));
        if (lands.length) { const l = this.pickLand(g, p, lands); mark(l); return l; }
        // 2) best spell / ability
        let best = null, bestScore = 0;
        for (const a of acts) {
          if (!ok(a) || a.type === 'land') continue;
          let s = this.scoreAction(g, p, a, ctx);
          if (this.level === 1) s = s > 0 ? s + rnd() * 4 : s;
          if (s > bestScore) { bestScore = s; best = a; }
        }
        if (best) { mark(best); return best; }
        return { type: 'pass' };
      }

      // Opponent attacking us: use removal on the biggest attacker / fog if lethal
      if (!myTurn && g.step === 'attackers' && g.combat && g.isAttacked(p) && this.level >= 2) {
        const atk = g.combat.attackers.filter(a => a.zone === 'battlefield' && g.defOf(a) === p);
        const incoming = atk.reduce((s, a) => s + g.power(a), 0);
        const fog = acts.find(a => a.type === 'cast' && ok(a) && (a.card.def.spell && (a.card.def.spell.effects || []).some(e => e.e === 'fog')));
        const cmdLethal = atk.some(a => a.isCommander && g.power(a) * (g.has(a, 'double strike') ? 2 : 1) >= 21 - ((p.cmdDamage || {})[a.id] || 0));
        if (fog && (incoming >= p.life || cmdLethal)) { mark(fog); return fog; }
        const big = atk.sort((a, b) => this.val(g, b) - this.val(g, a))[0];
        if (big && this.val(g, big) >= 7) { const k = this.bestRemovalAgainst(g, p, acts.filter(ok), big); if (k) { mark(k); return k; } }
      }
      // Our attack after blocks: pump spells to win combats
      if (myTurn && g.step === 'blockers' && g.combat) {
        const nin = acts.find(a => a.type === 'ninjutsu' && ok(a));
        if (nin && g.combat.attackers.some(a => a.zone === 'battlefield' && a.attacking && !a.wasBlocked && this.val(g, a) < this.val(g, nin.card))) { mark(nin); return nin; }
        const pump = this.combatTrick(g, p, acts.filter(ok));
        if (pump) { mark(pump); return pump; }
      }
      // Defensive tricks after blocks (opponent's attack)
      if (!myTurn && g.step === 'blockers' && g.combat && g.isAttacked(p) && this.level >= 3) {
        const pump = this.combatTrick(g, p, acts.filter(ok), true);
        if (pump) { mark(pump); return pump; }
      }
      // End of opponent's turn: use instant-speed stuff
      if (!myTurn && g.step === 'end' && this.level >= 2) {
        for (const a of acts) {
          if (!ok(a)) continue;
          if (a.type === 'cast' && a.card.def.isCreature) { mark(a); return a; }
          if (a.type === 'cast' && a.card.def.spell && (a.card.def.spell.effects || []).some(e => e.e === 'draw')) { mark(a); return a; }
          if (a.type === 'cast' && this.level >= 3) { const s = this.scoreAction(g, p, a, ctx); if (s >= 6 && !(a.card.def.spell && (a.card.def.spell.effects || []).some(e => e.e === 'counter'))) { mark(a); return a; } }
          if (a.type === 'activate') { const s = this.scoreAction(g, p, a, ctx); if (s >= 3) { mark(a); return a; } }
        }
      }
      return { type: 'pass' };
    }

    pickLand(g, p, lands) {
      // prefer lands that give colors our hand needs, untapped first
      const need = {};
      p.hand.forEach(c => { if (!c.def.isLand) ['W', 'U', 'B', 'R', 'G'].forEach(k => need[k] = (need[k] || 0) + (c.def.cost[k] || 0)); });
      const have = {};
      p.battlefield.forEach(c => (c.def.landColors || []).forEach(k => have[k] = (have[k] || 0) + 1));
      const score = a => {
        const d = a.card.def; let s = 0;
        (d.landColors || []).forEach(k => s += (need[k] || 0) / ((have[k] || 0) + 1));
        if (d.etbTapped) s -= 0.5;
        if (d.abilities.some(x => x.cost && x.cost.sacSelf)) s += 0.3;
        return s;
      };
      return lands.sort((a, b) => score(b) - score(a))[0];
    }

    bestTargetValue(g, p, spec, src, effects) {
      if (!spec) return { t: null, v: this.noTargetValue(g, p, effects || [], src) };
      const legal = g.legalTargets(p, spec, src);
      if (!legal.length) return { t: null, v: -1 };
      const t = this.pickTarget(g, p, spec, legal, src, { effects });
      return { t, v: this.targetGain(g, p, t, effects) };
    }
    targetGain(g, p, t, effects) {
      if (!t) return -1;
      const harm = this.harmful(effects);
      const o = g.opp(p);
      if (t.isPlayer) {
        if (!harm) return t === p ? 2 : -2;
        if (t === p) return -5;
        const dmg = (effects.find(e => e.e === 'damage') || {}).n;
        if (typeof dmg === 'number' && dmg >= o.life) return 100;
        return typeof dmg === 'number' ? dmg * 0.8 : 1;
      }
      if (t.isStackItem) return this.val(g, t);
      if (t.zone === 'graveyard') return this.val(g, t);
      if (harm) {
        if (t.controller === p) return -this.val(g, t);
        const dmg = effects.find(e => e.e === 'damage');
        if (dmg && typeof dmg.n === 'number' && g.isCreature(t) && g.toughness(t) - t.damage > dmg.n && !g.has(t, 'indestructible')) return 0.3;
        if (effects.some(e => e.e === 'destroy') && g.has(t, 'indestructible')) return 0;
        return this.val(g, t);
      }
      return t.controller === p ? this.val(g, t) * 0.4 + 1 : -3;
    }

    scoreAction(g, p, a, ctx) {
      const s = this.baseScore(g, p, a, ctx);
      if (this.level < 5 || a.type === 'land') return s;
      return s + this.threatAdjust(g, p, a, s);
    }
    threatAdjust(g, p, a, s) {
      const d = a.card.def;
      const loss = this.selfLoss(g, p, a);
      const cb = this.crackBack(g, p, []);
      if (loss && loss >= p.life) return -100;                       // would defeat us outright
      if (loss && p.life - loss <= cb.dmg) return -20;               // puts us in range of their attack
      if (loss) return -loss * 0.4 * (p.life <= 10 ? 2 : 1);
      if (!cb.lethal && cb.dmg < p.life * 0.6) return 0;
      if (s <= 0) return 0;
      // We're in danger: favour plays that block or remove attackers, and plays that gain life
      let bonus = 0;
      if (d.isCreature && a.type === 'cast') {
        const theirFly = cb.attackers.some(x => g.has(x, 'flying'));
        const canStopFly = d.kw.has('flying') || d.kw.has('reach');
        bonus += 2 + Math.min(4, d.toughness || 0) * 0.5 + (theirFly && canStopFly ? 2 : 0);
        if (d.kw.has('defender')) bonus += 1;
      }
      const effs = a.type === 'activate' ? ((d.abilities[a.idx] || {}).effects || []) : (d.spell && d.spell.effects) || [];
      if (effs.some(e => e.e === 'gain')) bonus += 2;
      if (effs.some(e => e.e === 'token')) bonus += 2;
      if (effs.some(e => ['destroy', 'exile', 'bounce', 'damage', 'edict', 'tap', 'fight', 'bite'].includes(e.e))) bonus += 3;
      if (effs.some(e => e.e === 'wrath')) bonus += 5;
      return cb.lethal ? bonus * 1.5 : bonus * 0.6;
    }
    baseScore(g, p, a, ctx) {
      const c = a.card; const d = c.def; const o = g.opp(p);
      if (a.type === 'cycle') return p.battlefield.filter(x => x.def.isLand).length < 5 && !p.hand.some(x => x.def.isLand) ? 4 : 0;
      if (a.type === 'unearth') return g.step === 'main1' ? 5 : 0;
      if (a.type === 'handActivate') return o.battlefield.some(x => g.isCreature(x)) && g.maxManaAvailable(p) < d.cmc + 2 ? 5 : 0;
      if (a.type === 'gyActivate') return g.step === 'main2' || g.step === 'main1' ? 4 : 0;
      if (a.type === 'cast' && a.via === 'blitz') return c.zone === 'hand' && g.castable(p, c) ? 1 : (g.step === 'main1' ? 6 : 0);
      if (a.type === 'crew') return g.step === 'main1' && g.canAttackWith && (d.power || 0) >= 3 ? 3 : 0;
      if (a.type === 'castPrepared') return a.card.prepCopy ? this.baseScore(g, p, { type: 'cast', card: a.card.prepCopy }, ctx) : 0;
      if (a.type === 'cast' && a.via === 'faceDown') { const real = c.hidden || d; return g.castable(p, c) ? 1 : 3 + Math.min(3, real.cmc * 0.4); }
      if (a.type === 'turnUp') return ['main1', 'blockers', 'damage'].includes(g.step) || (g.combat && (c.attacking || c.blocking)) ? 6.5 : (g.step === 'main2' ? 5 : 0);
      if (a.type === 'cast' && a.via === 'bestow') return p.battlefield.some(x => g.isCreature(x)) ? Cards.rate(d) + 3.5 + d.cmc * 0.4 : -1;
      if (a.type === 'plot') return g.step === 'main2' && !g.castable(p, c) ? 2.5 : 0;
      if (a.type === 'foretell') return g.step === 'main2' && g.maxManaAvailable(p) <= 3 ? 2.5 : 0;
      if (a.type === 'ninjutsu') return 0;
      if (a.type === 'cast' && a.via === 'overload') return this.noTargetValue(g, p, d.overload.effects || [], c) + 1;
      if (a.type === 'cast' && a.kicked) { const base = this.baseScore(g, p, Object.assign({}, a, { kicked: false }), ctx); return base > 0 ? base + 1.5 : base; }
      if (a.type === 'activate') {
        const ab = d.abilities[a.idx];
        const effs = ab.effects || (ab.modes && ab.modes[0] && ab.modes[0].effects) || [];
        if (ab.modes) {
          const best = Math.max(...ab.modes.map(m => m.target ? this.bestTargetValue(g, p, m.target, c, m.effects).v : this.noTargetValue(g, p, m.effects, c)));
          return best > 3 ? best : 0;
        }
        if (ab.equip) { if (c.attachedTo) return 0; const best = g.myBest(p); return best ? 4 : 0; }
        if (effs.some(e => e.e === 'krenko')) return 6;
        if (ab.loyalty != null) {
          const pw = c.counters.loyalty;
          let s = effs.reduce((t, e) => t + 2, 0) + (ab.loyalty > 0 ? (pw <= 3 ? 4 : 2) : (pw + ab.loyalty >= 2 ? 3 : -1));
          if (ab.target) { const bt = this.bestTargetValue(g, p, ab.target, c, effs); if (bt.v <= 0) return 0; s += bt.v * 0.3; }
          return s;
        }
        if (ab.cost && ab.cost.sacCreature && !effs.some(e => e.e === 'damage')) return 0;
        if (ab.cost && ab.cost.sacPerm) return g.step === 'main2' && p.battlefield.some(x => x.isToken && !g.isCreature(x) && x.name === 'Treasure') ? 3 : 0;
        if (effs.some(e => e.e === 'connive')) return g.step === 'main2' && p.life > 15 ? 3 : 0;
        if (ab.cost && ab.cost.sacSelf && effs.some(e => e.e === 'damage')) {
          const bt = this.bestTargetValue(g, p, ab.target, c, effs);
          return bt.v >= this.val(g, c) + 1 ? bt.v : 0;
        }
        if (effs.some(e => ['searchLand', 'draw', 'gain', 'token', 'treasure', 'reanimate', 'counters'].includes(e.e))) {
          if (effs.some(e => e.e === 'reanimate')) { const bt = this.bestTargetValue(g, p, ab.target, c, effs); return bt.v > 3 ? bt.v : 0; }
          return g.step === 'main2' ? 3 : 0;
        }
        if (ab.target) { const bt = this.bestTargetValue(g, p, ab.target, c, effs); return g.step === 'main2' || this.level === 1 ? bt.v : (bt.v > 6 ? bt.v : 0); }
        return 0;
      }
      if (a.type !== 'cast') return 0;
      // permanents
      if (d.legendary && p.battlefield.some(x => x.name === d.name)) return -10;
      if (d.isAura) {
        const harm = d.abilities.some(x => x.static === 'attached' && (x.kw.includes('cantattack') || x.kw.includes('nountap') || x.p < 0));
        const legal = g.legalTargets(p, { kind: 'permanent', types: ['creature'] }, c).filter(t => harm ? t.controller !== p : t.controller === p);
        return legal.length ? Cards.rate(d) + (harm ? Math.max(...legal.map(t => this.val(g, t))) * 0.5 : 1) : -1;
      }
      if (d.isPermanent) {
        let s = Cards.rate(d) + 2 + d.cmc * 0.4;
        if (d.isEquipment && !p.battlefield.some(x => g.isCreature(x))) s -= 3;
        if (d.isCreature && g.step === 'main2') s += 0.5;
        if (d.abilities.some(x => x.trig === 'etb' && x.target)) {
          const ab = d.abilities.find(x => x.trig === 'etb' && x.target);
          const bt = this.bestTargetValue(g, p, ab.target, c, ab.effects);
          if (bt.v < 0 && this.harmful(ab.effects)) s -= 2; else s += Math.max(0, bt.v) * 0.3;
        }
        return s;
      }
      // instants / sorceries
      const sp = d.spell || {};
      const effs = sp.effects || [];
      if (sp.modes) {
        let best = 0;
        for (const m of sp.modes) {
          let v = m.target ? this.bestTargetValue(g, p, m.target, c, m.effects).v : this.noTargetValue(g, p, m.effects, c);
          if (m.effects.some(e => e.e === 'teamPump' || e.e === 'pump') && !(g.combat)) v = Math.min(v, 0);
          best = Math.max(best, v);
        }
        return best;
      }
      if (effs.some(e => e.e === 'counter' || e.e === 'fog')) return -1;
      if (effs.some(e => (e.e === 'pump' && !(+e.p < 0)) || e.e === 'teamPump') && !effs.some(e => HARM.has(e.e))) return this.level === 1 && g.step === 'main1' ? 1 : -1;
      if (effs.some(e => e.e === 'addMana')) return -1;
      if (sp.target) {
        const bt = this.bestTargetValue(g, p, sp.target, c, effs);
        if (bt.v <= 0) return this.level === 1 ? 0.5 : -1;
        // hold removal for better targets at high level (unless cheap & decent)
        if (this.level >= 4 && bt.v < 5 && d.isInstant && g.turn < 10) return 0;
        return bt.v + (d.isInstant ? 0 : 0.5);
      }
      return this.noTargetValue(g, p, effs, c);
    }
    noTargetValue(g, p, effs, c) {
      const o = g.opp(p);
      let s = 0;
      for (const e of effs) {
        switch (e.e) {
          case 'wrath': {
            const mine = p.battlefield.filter(x => g.isCreature(x) && (e.what === 'creatures' || /nonland permanents$/.test(e.what))).reduce((t, x) => t + this.val(g, x), 0);
            const theirs = o.battlefield.filter(x => g.isCreature(x) || (/nonland/.test(e.what) && !x.def.isLand)).reduce((t, x) => t + this.val(g, x), 0);
            s += (/opponents/.test(e.what) ? theirs : theirs - mine) - 6; break;
          }
          case 'damageAll': {
            if (/each opponent/.test(e.who)) s += (typeof e.n === 'number' ? e.n : 2) + (o.life <= e.n ? 100 : 0);
            if (/creature/.test(e.who)) { const n = typeof e.n === 'number' ? e.n : 2; const kill = cs => cs.filter(x => g.isCreature(x) && g.toughness(x) <= n).reduce((t, x) => t + this.val(g, x), 0); s += kill(o.battlefield) - kill(p.battlefield) - 2; }
            break;
          }
          case 'draw': s += (typeof e.n === 'number' ? e.n : 2) * 2; break;
          case 'gain': s += 0.8; break;
          case 'lose': if (e.who !== 'you') s += (typeof e.n === 'number' ? e.n : 2) + (o.life <= e.n ? 100 : 0); break;
          case 'retrieve': s += 4; break;
          case 'token': s += (typeof e.n === 'number' ? e.n : 2) * (e.p + e.t) * 0.7; break;
          case 'treasure': s += 1.5; break;
          case 'searchLand': case 'cultivate': s += g.turn < 12 ? 5 : 1; break;
          case 'discard': if (e.who !== 'you') s += o.hand.length ? 2.5 : 0; break;
          case 'mill': s += 0.8; break;
          case 'edict': s += o.battlefield.some(x => g.isCreature(x)) ? 4 : -2; break;
          case 'massReanimate': s += g.players.flatMap(x => x.graveyard).filter(x => x.def.isCreature).length * 2; break;
          case 'reanimateWorst': s += p.graveyard.some(x => x.def.isCreature) ? 4 : -1; break;
          case 'tragic': s += 3; break;
          case 'snort': s += p.hand.length <= 3 ? 5 : 1; break;
          case 'wheel': s += p.hand.length <= 2 ? 5 : -1; break;
          case 'exileOppGY': s += o.graveyard.length ? 2 : 0; break;
          case 'destroyAll': case 'destroyAllMV': {
            const hit = x => !x.phased && (e.e === 'destroyAllMV' ? g.isCreature(x) && (e.max == null || x.def.cmc <= e.max) && (e.min == null || x.def.cmc >= e.min) : (!e.tapped || x.tapped) && (!e.types || e.types.some(t => g.permIs(x, t))));
            const theirs = g.opps(p).flatMap(q => q.battlefield).filter(hit).reduce((t, x) => t + this.val(g, x), 0);
            const mine = e.opp ? 0 : p.battlefield.filter(hit).reduce((t, x) => t + this.val(g, x), 0);
            s += theirs - mine - 2; break;
          }
          default: s += e.ai != null ? e.ai : 0.5;
        }
      }
      return s;
    }

    bestRemovalAgainst(g, p, acts, target) {
      for (const a of acts) {
        if (a.type !== 'cast' && a.type !== 'activate') continue;
        const d = a.card.def;
        const ab = a.type === 'activate' ? d.abilities[a.idx] : null;
        const spec = ab ? ab.target : d.spell && d.spell.target;
        const effs = ab ? ab.effects : d.spell && d.spell.effects;
        if (!spec || !effs || !this.harmful(effs)) continue;
        if (!(a.type === 'cast' ? d.isInstant : !ab.sorcery)) continue;
        if (!g.legalTargets(p, spec, a.card).includes(target)) continue;
        const dmg = effs.find(e => e.e === 'damage');
        if (dmg && typeof dmg.n === 'number' && g.toughness(target) - target.damage > dmg.n) continue;
        if (effs.some(e => e.e === 'destroy') && g.has(target, 'indestructible')) continue;
        a.forceTarget = target;
        return a;
      }
      return null;
    }
    combatTrick(g, p, acts, defending) {
      if (this.level < 2) return null;
      for (const a of acts) {
        if (a.type !== 'cast' || !a.card.def.isInstant) continue;
        const sp = a.card.def.spell; if (!sp || !sp.effects) continue;
        const pump = sp.effects.find(e => e.e === 'pump' && +e.p > 0);
        if (!pump) continue;
        for (const [att, blockers] of g.combat.blocks) {
          const mine = defending ? blockers.filter(b => b.controller === p) : (att.controller === p ? [att] : []);
          for (const m of mine) {
            const foes = defending ? [att] : blockers;
            if (!foes.length) continue;
            const foePower = foes.reduce((s, x) => s + g.power(x), 0);
            const dies = foePower >= g.toughness(m) - m.damage;
            const survives = foePower < g.toughness(m) - m.damage + (+pump.t || 0);
            const kills = foes.some(f => g.power(m) + (+pump.p || 0) >= g.toughness(f) - f.damage);
            if ((dies && survives) || (kills && g.power(m) < Math.min(...foes.map(f => g.toughness(f) - f.damage)))) {
              if (sp.target && g.legalTargets(p, sp.target, a.card).includes(m)) { a.forceTarget = m; return a; }
            }
          }
        }
      }
      return null;
    }

    // ---------- targeting ----------
    async chooseTarget(g, p, spec, legal, src, item) {
      for (const k of ['forceTarget']) {
        // forced choices from planning
      }
      const forced = (g._aiForce && legal.includes(g._aiForce)) ? g._aiForce : null;
      if (forced) { g._aiForce = null; return forced; }
      return this.pickTarget(g, p, spec, legal, src, item);
    }
    pickTarget(g, p, spec, legal, src, item) {
      const effects = (item && item.effects) || this.effectsOf(item, src);
      if (effects.some(e => e.e === 'flicker')) { // only own cards that do something when they enter (and never in an endless circle)
        return legal.filter(t => t.controller === p && t.owner === p && !t.isToken && t.def.abilities.some(a => a.trig === 'etb') && !t.def.abilities.some(a => (a.effects || []).some(e => e.e === 'flicker'))).sort((a, b) => Cards.rate(b.def) - Cards.rate(a.def))[0] || null;
      }
      if (spec && spec.aura) {
        const harm = src.def.abilities.some(x => x.static === 'attached' && (x.kw.includes('cantattack') || x.kw.includes('nountap') || x.p < 0));
        const pool = legal.filter(t => harm ? t.controller !== p : t.controller === p);
        return (pool.length ? pool : legal).sort((a, b) => this.val(g, b) - this.val(g, a))[0];
      }
      const harm = this.harmful(effects);
      const o = g.opp(p);
      if (harm) {
        const dmgE = effects.find(e => e.e === 'damage');
        const n = dmgE ? (typeof dmgE.n === 'number' ? dmgE.n : (item && item.x) || 0) : null;
        if (n != null && legal.includes(o) && o.life <= n) return o;
        let cands = legal.filter(t => !t.isPlayer && t.controller !== p && !(t.isStackItem && t.controller === p));
        if (spec.kind === 'spell') cands = legal.filter(t => t.controller !== p);
        if (n != null) {
          const killable = cands.filter(t => t.zone === 'battlefield' && (g.toughness(t) - t.damage <= n || t.def.types.includes('planeswalker')));
          if (killable.length) return killable.sort((a, b) => this.val(g, b) - this.val(g, a))[0];
          if (legal.includes(o)) return o;
        }
        if (cands.length) return cands.sort((a, b) => this.val(g, b) - this.val(g, a))[0];
        if (legal.includes(o)) return o;
        // forced to hit own stuff: pick the least valuable
        return legal.filter(t => !t.isPlayer).sort((a, b) => this.val(g, a) - this.val(g, b))[0] || legal[0];
      }
      // beneficial
      if (spec.kind === 'gycard') return legal.sort((a, b) => this.val(g, b) - this.val(g, a))[0];
      const mine = legal.filter(t => t === p || (!t.isPlayer && t.controller === p));
      if (mine.length) {
        if (g.combat) { const inCombat = mine.filter(t => t.attacking || t.blocking); if (inCombat.length) return inCombat[0]; }
        return mine.sort((a, b) => this.val(g, b) - this.val(g, a))[0];
      }
      return legal[0];
    }
    async chooseX(g, p, card, max) { return max; }
    async chooseSplit(g, p, src, targets, n) { return g.aiSplit(p, targets, n, targets.length); }
    async chooseMode(g, p, modes, src) {
      let best = 0, bestV = -Infinity;
      modes.forEach((m, i) => {
        let v = m.target ? this.bestTargetValue(g, p, m.target, src, m.effects).v : this.noTargetValue(g, p, m.effects, src);
        if (m.effects.some(e => e.e === 'reanimate')) v += 2;
        if (v > bestV) { bestV = v; best = i; }
      });
      return best;
    }
    async chooseYesNo(g, p, prompt, ctx) {
      if (ctx && ctx.kind === 'shock') return p.life > 7 && g.active === p.id && p.hand.some(c => !c.def.isLand && c.def.cmc <= p.battlefield.filter(x => x.def.isLand).length + 1);
      if (ctx && ctx.kind === 'wheel') return p.hand.length <= 2;
      if (ctx && ctx.kind === 'snort') return ctx.self ? p.hand.length <= 3 : (p.hand.length <= 1 && p.life > 12);
      if (ctx && ctx.kind === 'gearhulk') return p.life <= 12;
      if (ctx && ctx.kind === 'shadow') return ctx.options.some(c => c.isToken || this.val(g, c) <= 3) || g.opp(p).life <= Math.max(...ctx.options.map(c => c.def.cmc));
      if (ctx && ctx.kind === 'paramecia') return ctx.options.length > 0;
      // sacrifice-to-draw (Sephiroth): only cheap fodder — tokens, or creatures about to die anyway
      if (ctx && ctx.kind === 'sacDraw') return ctx.options.some(c => c.isToken || this.val(g, c) <= 2.5);
      if (ctx && ctx.kind === 'payLifeDraw') return p.life > 8;
      if (ctx && ctx.ab && (ctx.ab.effects || []).some(e => e.e === 'optLoot')) { const lands = p.battlefield.filter(x => x.def.isLand).length; return p.hand.some(c => c.def.isLand ? lands >= 5 : c.def.cmc > lands + 3); }
      if (ctx && ctx.kind === 'exploreGY') { const lands = p.battlefield.filter(x => x.def.isLand).length; return ctx.card.def.cmc > lands + 2 || this.val(g, ctx.card) < 3; }
      if (ctx && ctx.kind === 'riot') return !(g.active === p.id && (g.step === 'main1' || g.step === 'upkeep' || g.step === 'draw'));
      if (ctx && ctx.kind === 'falcon') return ctx.options.some(c => this.val(g, c) >= 7);
      if (ctx && ctx.kind === 'teamwork') return Math.max(...ctx.bigger.map(c => this.val(g, c))) > Math.max(0, ...ctx.normal.map(c => this.val(g, c)));
      if (ctx && ctx.kind === 'loot') { const lands = p.battlefield.filter(x => x.def.isLand).length; return p.hand.some(c => c.def.isLand ? lands >= 6 : c.def.cmc > lands + 3); }
      return true;
    }
    async chooseCards(g, p, cards, n, prompt, purpose) {
      const v = c => this.val(g, c);
      const landCount = p.battlefield.filter(x => x.def.isLand).length;
      if (purpose === 'discard' || purpose === 'mulliganBottom' || purpose === 'putBack') {
        const handLands = cards.filter(c => c.def.isLand).length;
        const s = c => c.def.isLand ? (landCount + handLands > 5 ? -2 : 8) : v(c) - Math.max(0, c.def.cmc - landCount - 2);
        return cards.slice().sort((a, b) => s(a) - s(b)).slice(0, Math.max(1, n));
      }
      if (purpose === 'sacrificeAny') return cards.filter(c => c.isToken || this.val(g, c) <= 2.5).sort((a, b) => v(a) - v(b)).slice(0, Math.max(0, p.hand.length >= 6 ? 1 : 3));
      if (purpose === 'sacrifice') return cards.slice().sort((a, b) => v(a) - v(b)).slice(0, n);
      if (purpose === 'celesDiscard') { const lands = cards.filter(c => c.def.isLand); return landCount + 1 >= 6 ? lands : lands.slice(1); }
      if (purpose === 'keep' || purpose === 'valiExile' || purpose === 'castExiled' || purpose === 'copy') return cards.slice().sort((a, b) => v(b) - v(a)).slice(0, Math.max(1, n));
      if (purpose === 'oppGives') return cards.slice().sort((a, b) => v(a) - v(b)).slice(0, 1);
      if (purpose === 'teamwork') return [];
      if (purpose === 'searchLand') {
        const need = {};
        p.hand.concat(p.library.slice(0, 10)).forEach(c => ['W', 'U', 'B', 'R', 'G'].forEach(k => need[k] = (need[k] || 0) + (c.def.cost[k] || 0)));
        p.battlefield.forEach(c => (c.def.landColors || []).forEach(k => need[k] = (need[k] || 0) - 1.5));
        return cards.slice().sort((a, b) => (need[(b.def.landColors || [])[0]] || 0) - (need[(a.def.landColors || [])[0]] || 0)).slice(0, 1);
      }
      if (purpose === 'tutor' || purpose === 'opponentDiscard') return cards.slice().sort((a, b) => v(b) - v(a)).slice(0, 1);
      if (purpose === 'scry' || purpose === 'surveil') {
        return cards.filter(c => c.def.isLand ? landCount >= 6 : c.def.cmc > landCount + 2);
      }
      return cards.slice(0, Math.max(0, n));
    }

    // ---------- reading the board ----------
    // How much damage the opponent can push through on their next turn, if `away` (our attackers) end up tapped
    // and we then block as well as we can. Every creature of theirs counts (sick ones will be ready by then).
    crackBack(g, p, away = []) {
      const o = g.opp(p);
      // Commander rule: 21 combat damage from one commander loses the game, whatever your life
      const pw0 = a => g.power(a) * (g.has(a, 'double strike') ? 2 : 1);
      const cmdNeed = a => a.isCommander ? 21 - ((p.cmdDamage || {})[a.id] || 0) : Infinity;
      const cmdKill = a => pw0(a) >= cmdNeed(a);
      const atk = o.battlefield.filter(c => g.isCreature(c) && g.power(c) > 0 && !g.has(c, 'defender') && !g.has(c, 'cantattack') && !(c.tapped && g.has(c, 'nountap')))
        .sort((a, b) => (cmdKill(b) - cmdKill(a)) || (g.power(b) - g.power(a)));
      const ready = c => g.isCreature(c) && !g.has(c, 'cantblock') && !c.tapped && (!away.includes(c) || g.has(c, 'vigilance'));
      const free = p.battlefield.filter(ready);
      const able = (bl, a) => !g.has(a, 'flying') || g.has(bl, 'flying') || g.has(bl, 'reach');
      const unblockable = a => g.has(a, 'unblockable') || g.has(a, 'shadow');
      let dmg = 0, cmdHit = null; const blocked = [];
      const hitCmd = (a, n) => { if (a.isCommander && n >= cmdNeed(a) && !cmdHit) cmdHit = { card: a, before: 21 - cmdNeed(a), hit: n }; };
      for (const a of atk) {
        const pw = pw0(a);
        const can = unblockable(a) ? [] : free.filter(bl => able(bl, a));
        const need = g.has(a, 'menace') ? 2 : 1;
        if (can.length < need) { dmg += pw; hitCmd(a, pw); continue; }
        // use the blocker that could stop the fewest other attackers
        can.sort((x, y) => atk.filter(z => able(x, z)).length - atk.filter(z => able(y, z)).length);
        const used = can.slice(0, need);
        used.forEach(bl => free.splice(free.indexOf(bl), 1));
        blocked.push([a, used]);
        if (g.has(a, 'trample')) { const thru = Math.max(0, pw - used.reduce((t, bl) => t + Math.max(0, g.toughness(bl) - bl.damage), 0)); dmg += thru; hitCmd(a, thru); }
      }
      // commanders that already dealt damage (shown even when not lethal yet)
      const cmdTally = atk.filter(a => a.isCommander && (p.cmdDamage || {})[a.id]).map(a => ({ card: a, total: p.cmdDamage[a.id] }));
      return { dmg, attackers: atk, blocked, life: p.life, cmdHit, cmdTally, lethal: dmg >= p.life || !!cmdHit };
    }
    // Life you lose just by doing this action (life costs, "you lose N life" effects)
    selfLoss(g, p, a) {
      const d = a.card.def; let n = 0;
      const add = effs => (effs || []).forEach(e => { if (e.e === 'lose' && (e.who === 'you' || e.who === 'each') && typeof e.n === 'number') n += e.n; });
      if (a.type === 'activate') { const ab = d.abilities[a.idx] || {}; if (ab.cost && ab.cost.life) n += ab.cost.life; add(ab.effects); }
      else if (a.type === 'cast') {
        add(d.spell && d.spell.effects);
        if (d.isPermanent) d.abilities.forEach(ab => { if (ab.trig === 'etb') add(ab.effects); });
      }
      return n;
    }
    // Can we win with this attack no matter how they block?
    lethalOnBoard(g, p, cands) {
      const o = g.opp(p);
      const blockers = o.battlefield.filter(c => g.canBlockWith(c));
      const pow = c => Math.max(0, g.power(c)) * (g.has(c, 'double strike') ? 2 : 1);
      const evasive = cands.filter(c => !blockers.some(b => g.canBlock(b, c)));
      const evasiveDmg = evasive.reduce((s, c) => s + pow(c), 0);
      if (evasive.some(c => c.isCommander && pow(c) >= 21 - ((o.cmdDamage || {})[c.id] || 0))) return true; // 21 commander damage
      const rest = cands.filter(c => !evasive.includes(c)).map(pow).sort((a, b) => b - a);
      const unblocked = rest.slice(blockers.length).reduce((s, x) => s + x, 0);
      return evasiveDmg + unblocked >= o.life;
    }

    // ---------- combat ----------
    kills(g, a, b) { return g.has(a, 'deathtouch') && g.power(a) > 0 || g.power(a) >= g.toughness(b) - b.damage; }
    survives(g, a, b) {
      // does a survive fighting b?
      if (g.has(a, 'indestructible')) return true;
      const aFirst = g.has(a, 'first strike') || g.has(a, 'double strike');
      const bFirst = g.has(b, 'first strike') || g.has(b, 'double strike');
      if (aFirst && !bFirst && this.kills(g, a, b)) return true;
      return !this.kills(g, b, a);
    }
    async declareAttackers(g, p, cands) {
      await this.castDelay(g);
      const out = this.planAttack(g, p, cands);
      if (g.players.length > 2 && this.level >= 2) return this.splitAttack(g, p, cands, out);
      return out;
    }
    // Multiplayer: creatures that would bounce off the main target's blockers can go at a different
    // opponent, and now and then a safe attacker is sent elsewhere to spread the pressure around the table.
    splitAttack(g, p, cands, out) {
      const main = g.opp(p), others = g.opps(p).filter(o => o !== main);
      if (!others.length) return out;
      const assign = new Map(), held = this.lastHeld || [];
      const blockersOf = (a, o) => o.battlefield.filter(b => g.canBlockWith(b) && g.canBlock(b, a));
      const unblockable = (a, o) => !blockersOf(a, o).length;
      const safeVs = (a, o) => g.power(a) > 0 && blockersOf(a, o).every(b => this.survives(g, a, b));
      const mainDmg = out.reduce((t, c) => t + Math.max(0, g.power(c)), 0);
      const goingForKill = mainDmg >= main.life;
      const pickFor = a => others.filter(o => safeVs(a, o)).sort((x, y) => x.life - y.life + (rnd() - .5) * 8)[0];
      // 1) creatures that stayed home only because the main target's blockers are scary
      for (const a of cands) {
        if (out.includes(a) || held.includes(a)) continue;
        if (this.level === 3 && !g.has(a, 'vigilance') && p.life <= 15) continue;
        const t = pickFor(a); if (t) { out.push(a); assign.set(a, t); }
      }
      // 2) sometimes send a safe attacker at someone else (never when it would cost a kill)
      if (!goingForKill && !this.noRandom) for (const a of out.slice()) {
        if (assign.has(a) || rnd() > 0.3) continue;
        const t = pickFor(a); if (t && (unblockable(a, t) || !unblockable(a, main))) assign.set(a, t);
      }
      if (assign.size) { p.attackTarget = main; p.attackAssign = assign; }
      return out;
    }
    planAttack(g, p, cands) {
      const o = g.opp(p);
      const blockers = o.battlefield.filter(c => g.canBlockWith(c));
      if (this.level === 1) return cands.filter(() => rnd() < 0.75);
      const totalPower = cands.reduce((s, c) => s + Math.max(0, g.power(c)), 0);
      // alpha strike if they can't block enough to survive
      const sortedPow = cands.map(c => g.power(c)).sort((a, b) => b - a);
      const unblockedIfAll = sortedPow.slice(blockers.length).reduce((s, x) => s + x, 0);
      const evasive = cands.filter(c => !blockers.some(b => g.canBlock(b, c)));
      const evasiveDmg = evasive.reduce((s, c) => s + g.power(c), 0);
      this.lastHeld = [];
      if (unblockedIfAll >= o.life || evasiveDmg >= o.life || (this.level >= 4 && this.lethalOnBoard(g, p, cands))) return cands;
      const out = [];
      for (const a of cands) {
        const can = blockers.filter(b => g.canBlock(b, a));
        if (!can.length) { out.push(a); continue; }
        if (g.power(a) <= 0) continue;
        const dangerous = can.filter(b => !this.survives(g, a, b));
        if (!dangerous.length) { out.push(a); continue; }
        // trade acceptable?
        const trade = dangerous.every(b => this.kills(g, a, b) && this.val(g, b) >= this.val(g, a) - 1);
        if (trade && this.level <= 3) { out.push(a); continue; }
        if (o.life <= totalPower && this.level >= 3 && !this.noRandom && rnd() < 0.3) out.push(a);
      }
      // keep defenders back if their counterattack is lethal
      if (this.level >= 4) {
        // keep enough blockers home that their counterattack can't finish us
        const danger = list => { const cb = this.crackBack(g, p, list); return cb.lethal ? 1000 + cb.dmg : cb.dmg; };
        let cur = danger(out);
        while (out.length && cur >= 1000) {
          let best = null, bestD = cur;
          for (const c of out) { if (g.has(c, 'vigilance')) continue; const d = danger(out.filter(x => x !== c)); if (d < bestD) { bestD = d; best = c; } }
          if (!best) break;
          out.splice(out.indexOf(best), 1); this.lastHeld.push(best); cur = bestD;
        }
      } else if (this.level >= 3) {
        const theirPower = o.battlefield.filter(c => g.isCreature(c) && !g.has(c, 'defender')).reduce((s, c) => s + Math.max(0, g.power(c)), 0);
        let stay = p.battlefield.filter(c => g.isCreature(c) && !out.includes(c)).length;
        while (out.length && theirPower - stay * 2 >= p.life) {
          const keep = out.filter(c => !g.has(c, 'vigilance')).sort((a, b) => g.toughness(b) - g.toughness(a))[0];
          if (!keep) break;
          out.splice(out.indexOf(keep), 1); stay++;
        }
      }
      return out;
    }
    async declareBlockers(g, p, attackers, possible) {
      await this.castDelay(g);
      const blocks = []; const used = new Set();
      const free = () => possible.filter(b => !used.has(b));
      if (this.level === 1) {
        for (const a of attackers) { const b = free().find(b => g.canBlock(b, a)); if (b && rnd() < 0.45) { blocks.push([b, a]); used.add(b); } }
        return blocks;
      }
      const cmdLethal = a => a.isCommander && g.power(a) * (g.has(a, 'double strike') ? 2 : 1) >= 21 - ((p.cmdDamage || {})[a.id] || 0);
      // commanders about to reach 21 commander damage get blockers first
      const atk = attackers.slice().sort((a, b) => (cmdLethal(b) - cmdLethal(a)) || (g.power(b) - g.power(a)));
      for (const a of atk) {
        if (g.has(a, 'menace')) continue;
        const can = free().filter(b => g.canBlock(b, a));
        const good = can.filter(b => this.kills(g, b, a) && this.survives(g, b, a)).sort((x, y) => this.val(g, x) - this.val(g, y));
        if (good.length) { blocks.push([good[0], a]); used.add(good[0]); continue; }
        const safe = can.filter(b => this.survives(g, b, a)).sort((x, y) => this.val(g, x) - this.val(g, y));
        if (safe.length && this.level >= 2) { blocks.push([safe[0], a]); used.add(safe[0]); continue; }
        const trade = can.filter(b => this.kills(g, b, a) && this.val(g, b) <= this.val(g, a)).sort((x, y) => this.val(g, x) - this.val(g, y));
        if (trade.length) { blocks.push([trade[0], a]); used.add(trade[0]); continue; }
        if (cmdLethal(a) && this.level >= 2) { const ch = can.sort((x, y) => this.val(g, x) - this.val(g, y))[0]; if (ch) { blocks.push([ch, a]); used.add(ch); } }
      }
      // chump if lethal
      const blockedSet = new Set(blocks.map(x => x[1]));
      let dmg = attackers.filter(a => !blockedSet.has(a)).reduce((s, a) => s + Math.max(0, g.power(a)), 0)
        + attackers.filter(a => blockedSet.has(a) && g.has(a, 'trample')).reduce((s, a) => s + Math.max(0, g.power(a) - 2), 0);
      const margin = this.level >= 4 ? 3 : 0;
      // a commander about to reach 21 commander damage must be blocked whatever the life total
      const cmdThreat = a => a.isCommander && !blockedSet.has(a) && g.power(a) * (g.has(a, 'double strike') ? 2 : 1) >= 21 - ((p.cmdDamage || {})[a.id] || 0);
      const order = this.level >= 2 ? atk.filter(cmdThreat).concat(atk.filter(a => !cmdThreat(a))) : atk;
      for (const a of order) {
        if (!cmdThreat(a) && dmg < p.life - margin && dmg < p.life) break;
        if (blockedSet.has(a)) continue;
        if (g.has(a, 'menace')) {
          const two = free().filter(b => g.canBlock(b, a)).slice(0, 2);
          if (two.length === 2) { two.forEach(b => { blocks.push([b, a]); used.add(b); }); dmg -= g.power(a); blockedSet.add(a); }
          continue;
        }
        const c = free().filter(b => g.canBlock(b, a)).sort((x, y) => this.val(g, x) - this.val(g, y))[0];
        if (c) { blocks.push([c, a]); used.add(c); dmg -= g.has(a, 'trample') ? Math.min(g.power(a), g.toughness(c)) : g.power(a); blockedSet.add(a); }
      }
      return blocks;
    }
  }

  // AI picks targets via pickTarget, but planned "forceTarget" actions must be honored
  const origPerform = Engine.Game.prototype.perform;
  Engine.Game.prototype.perform = async function (p, act) {
    if (act && act.forceTarget) this._aiForce = act.forceTarget;
    try { return await origPerform.call(this, p, act); } finally { this._aiForce = null; }
  };

  window.AI = AI;
})();
