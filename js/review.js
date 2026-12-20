// Battle Review: a chess-style "blunder tracker" for the human player.
// During the duel it quietly records what the Coach recommended at each decision and what you actually did,
// grades every difference (Best / Good / Inaccuracy / Mistake / Blunder) and shows "things to learn" after the match.
(function () {
  const { $, el, esc, cardEl, manaHTML, modal } = UI;
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const SEV = {
    best: { icon: '★', label: 'Best', cls: 'best', w: 1, tip: 'Exactly what the Coach would do.' },
    good: { icon: '✓', label: 'Good', cls: 'good', w: 0.95, tip: 'A different play, but just as reasonable.' },
    inacc: { icon: '?!', label: 'Inaccuracy', cls: 'inacc', w: 0.7, tip: 'A small slip: a slightly better play was available.' },
    mistake: { icon: '?', label: 'Mistake', cls: 'mistake', w: 0.3, tip: 'Cost you real value: a card, a turn of mana, or a lot of life.' },
    blunder: { icon: '??', label: 'Blunder', cls: 'blunder', w: 0, tip: 'Could have decided the game: missed a win or walked into a loss.' }
  };
  // [title, icon, lesson text, "next time" checklist tip]
  const LESSONS = {
    land: ['Play a land every turn', '🏔', 'Skipping a land drop is like skipping your Normal Summon: you stay a whole turn behind on mana for the rest of the game.', 'Make it a habit: play your land first in Main Phase 1, even when you have nothing to cast yet.'],
    missedPlay: ['Use your mana every turn', '💧', 'Mana you don’t use is gone at the end of the turn. A good card left in hand is a turn of tempo given to your opponent.', 'Before you end the turn, look at your untapped lands and your hand: can you still cast something useful?'],
    choice: ['Pick the strongest play', '🎯', 'Another card would have changed the board more than the one you chose.', 'Before casting, ask: “Which card changes the fight the most right now?” Removal on a real threat or a big creature usually beats a small one.'],
    order: ['Cast creatures after combat', '⏱', 'A creature that can’t attack this turn is usually better cast in Main Phase 2. Your opponent must block without knowing about it, and your open mana keeps them guessing.', 'Attack first, then cast creatures in Main Phase 2 (unless the creature helps the attack, like a lord or haste).'],
    lethal: ['Look for lethal first', '⚔', 'You had enough damage on the board to win that turn. Giving the opponent another turn lets them draw an answer.', 'Every turn, add up your attackers’ power and compare it with their life before you do anything else.'],
    attackRisk: ['Don’t attack into bad blocks', '🛡', 'Attacking with a creature their blockers can destroy for free just loses the card, and tapped creatures can’t block on their turn.', 'Before attacking, check each of their untapped creatures: can it block yours and survive? If yes, keep yours home.'],
    attackMissed: ['Attack when it’s safe', '🗡', 'Creatures that can attack without dying, and without leaving you open, are free damage. Holding them back gives your opponent extra turns.', 'If no blocker can destroy your creature and you’re safe from the counterattack, send it in.'],
    block: ['Block smart', '🧱', 'Good blocks destroy the attacker or save lots of life. Bad blocks lose a creature for nothing.', 'Look for a blocker that survives the fight, or one that trades with something bigger. Don’t throw away creatures when the damage isn’t dangerous.'],
    blockLethal: ['Never take lethal damage', '💀', 'When unblocked damage would defeat you (or reach 21 commander damage), you must block, even if it costs a creature.', 'When they attack, add up the incoming damage first. If it’s lethal, block until it isn’t.'],
    response: ['Use instants at the right moment', '⚡', 'Your instant was the right answer during that turn, but the turn ended without you using it.', 'Instants are best at the end of the opponent’s turn or when they attack. Don’t let a turn pass with an answer still in hand.'],
    target: ['Choose targets carefully', '🔍', 'Removal and damage are best spent on the threat that hurts you most.', 'Hit the biggest attacker, the commander, or the card that keeps generating value. Never target your own creature by accident.'],
    mana: ['Don’t waste tapped mana', '🪙', 'Mana you tap but don’t spend disappears when the step ends.', 'Tap lands only while paying for something, and pick the ones that make the colours you need.']
  };
  const plain = h => String(h || '').replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  const names = list => { const n = list.map(c => c.name); return n.length <= 2 ? n.join(' and ') : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1]; };

  class BattleReview {
    constructor(b) { this.b = b; this.moments = []; this.counts = { best: 0, good: 0, inacc: 0, mistake: 0, blunder: 0 }; this.pend = {}; this.heldInstants = new Map(); this.lifeLog = []; this.castThisTurn = new Set(); this.stage = null; this.catSeen = {}; this.heldFlagged = new Set(); }
    get g() { return this.b.g; }
    get me() { return this.g.players[0]; }
    get op() { return this.g.opp(this.me); }
    // remember the Coach's advice for the decision that is open right now
    expect(kind, work) {
      const slot = { kind, value: null, turn: this.g.turn, step: this.g.step };
      if (work && typeof work.then === 'function') work.then(v => { slot.value = v; }).catch(() => { });
      else slot.value = work;
      this.pend[kind] = slot;
    }
    take(kind) { const s = this.pend[kind]; delete this.pend[kind]; return s && s.value && s.turn === this.g.turn ? s.value : null; }
    snap() { const [me, op] = this.g.players; return { turn: this.g.turn, step: this.g.step, life: [me.life, op.life], myTurn: this.g.active === 0 }; }
    // m: { cat, title, you, best, why, html, cards, ... }
    // A cast or land you choose is only judged once it actually happens: if you cancel it while paying
    // (or never finish choosing targets), its grades are thrown away.
    add(sev, m) {
      if (this.stage) { this.stage.entries.push([sev, m, this.snap()]); return; }
      this._add(sev, m);
    }
    beginStage(act) {
      this.stage = act && act.card && (act.type === 'cast' || act.type === 'land') ? { act, card: act.card, zone: act.card.zone, entries: [] } : null;
    }
    commit() {
      const st = this.stage; if (!st) return; this.stage = null;
      if (st.card.zone === st.zone) return; // still in hand / command zone: the cast was cancelled
      for (const [sev, m, snap] of st.entries) this._add(sev, m, snap);
    }
    _add(sev, m, snap) {
      snap = snap || this.snap();
      if (sev !== 'best' && sev !== 'good' && this.moments.some(x => x.turn === snap.turn && x.title === m.title)) return; // same moment retried
      // small habits (casting before combat, floating mana) are taught once; repeats don't keep lowering your score
      if (sev === 'inacc' && m && (m.cat === 'order' || m.cat === 'mana') && this.catSeen[m.cat]) sev = 'good';
      this.counts[sev]++;
      if (sev === 'best' || sev === 'good') return;
      this.catSeen[m.cat] = (this.catSeen[m.cat] || 0) + 1;
      const L = LESSONS[m.cat] || [];
      this.moments.push(Object.assign(snap, { sev, tip: L[3] || '' }, m, {
        html: (m.html || '').replace(/<br><i>(Click|Tap|Press|Remember)[\s\S]*?<\/i>/g, ''),
        cards: (m.cards || []).filter(Boolean)
      }));
    }
    actText(a) {
      if (!a || a.type === 'pass') return this.g.step === 'main2' || this.b.skipToEnd ? 'Ended the turn' : 'Moved on';
      if (a.type === 'land') return 'Played ' + a.card.name;
      if (a.type === 'cast') return 'Cast ' + a.card.name;
      return (a.label || 'Used') + (a.card ? ' (' + a.card.name + ')' : '');
    }
    lands() { return this.me.battlefield.filter(c => c.def.isLand).length; }
    untapped() { return this.me.battlefield.filter(c => !c.tapped && c.def.isLand).length; }

    // ---------- main phase ----------
    main(act) {
      this.commit(); this.beginStage(act);
      const r = this.take('main'); if (!r || !r.rec) return;
      const g = this.g, me = this.me;
      const pass = !act || act.type === 'pass';
      const final = pass && (g.step === 'main2' || this.b.skipToEnd);
      if (act && act.card && act.type !== 'land') { this.heldInstants.delete(act.card); this.castThisTurn.add(act.card); }
      if (r.rec === 'land') {
        if (act && act.type === 'land') return this.add(act.card === r.card ? 'best' : 'good');
        if (final && me.landsPlayed < me.landLimit && me.hand.includes(r.card)) {
          const n = this.lands();
          return this.add('mistake', { cat: 'land', title: 'Missed land drop', you: `${this.actText(act)} without playing a land`, best: `Play ${r.card.name}`,
            why: `You had ${r.card.name} in hand but ended turn ${g.turn} with ${n} land${n === 1 ? '' : 's'}. Next turn you’ll have ${n + 1} mana instead of ${n + 2}, so every expensive card in your deck arrives a turn late.`,
            html: r.html, cards: [r.card] });
        }
        return;
      }
      if (r.rec === 'lethal') { if (pass && g.step === 'main1') this.add('best'); return; }
      if (pass) {
        if (!final || r.rec !== 'cast' || r.card.zone !== 'hand' && r.card.zone !== 'command' && !(r.act && r.act.type === 'activate' && r.card.zone === 'battlefield')) return;
        const big = r.score >= 6;
        const free = this.untapped();
        return this.add(big ? 'mistake' : 'inacc', { cat: 'missedPlay', title: `Didn’t use ${r.card.name}`, you: this.actText(act) + (free ? ` with ${free} land${free === 1 ? '' : 's'} untapped` : ''), best: `${r.act.type === 'cast' ? 'Cast' : 'Use'} ${r.card.name}`,
          why: `You could afford ${r.card.name} this turn, but the turn ended without it.${free ? ` ${free} untapped land${free === 1 ? ' was' : 's were'} wasted.` : ''} ${big ? 'It was a strong play, so skipping it gave your opponent a free turn.' : 'Not a disaster, but unused mana never comes back.'}`,
          html: r.html, cards: [r.card] });
      }
      if (act.type === 'land') return;
      const sU = Coach.score(g, me, act);
      if (r.rec === 'cast') {
        if (act.card === r.card || (act.card && r.card && act.card.name === r.card.name)) return this.add('best');
        if (sU >= r.score * 0.6 || r.score - sU < 3) return this.add('good');
        // judged at end of turn: if you cast the better card later this turn as well, the order doesn't matter
        return this.add(sU > 0 ? 'inacc' : 'mistake', { cat: 'choice', title: sU > 0 ? `Weaker play: ${act.card.name}` : `Poor play: ${act.card.name}`, you: this.actText(act), best: `Cast ${r.card.name} instead`,
          why: sU > 0 ? `${r.card.name} would have had a bigger effect on the board than ${act.card.name}. Both were affordable, so the stronger card should come first.` : `${act.card.name} did almost nothing useful in this situation, while ${r.card.name} would have improved your position.`,
          html: r.html, cards: [act.card, r.card], better: r.card });
      }
      if (r.rec === 'attackFirst') {
        if (act.card === r.card) return this.add('inacc', { cat: 'order', title: `Cast ${r.card.name} before combat`, you: this.actText(act) + ' in Main Phase 1', best: `Attack first, cast ${r.card.name} in Main Phase 2`,
          why: `${r.card.name} couldn’t attack this turn anyway. Casting it first showed your opponent an extra blocker-to-be before they chose blocks, and tapped mana you could have used as a bluff.`,
          html: r.html, cards: [r.card] });
        return;
      }
      if (r.rec === 'none' && sU < 0) this.add('inacc', { cat: 'choice', title: `Unneeded play: ${act.card.name}`, you: this.actText(act), best: 'Hold it for a better moment',
        why: `${act.card.name} had no good target or use right now. Saving it would keep it ready for when it matters.`, html: r.html, cards: [act.card] });
    }

    // ---------- instant-speed responses ----------
    respond(act) {
      this.commit(); this.beginStage(act);
      const r = this.take('respond'); if (!r) return;
      const pass = !act || act.type === 'pass';
      if (!pass && act.card) { this.heldInstants.delete(act.card); this.castThisTurn.add(act.card); }
      if (r.act && pass) { // remember it; only judged if the whole turn passes without using it
        // only a real "answer it now" moment counts: you're being attacked, or an opponent's spell targets you or your stuff.
        // End-step "you could use it now" suggestions are optional (holding up an answer is a fine plan).
        const g = this.g, me = this.me, top = g.stack[g.stack.length - 1];
        const urgent = (g.active !== 0 && g.isAttacked(me)) || (top && top.controller !== me && top.target && (top.target === me || top.target.controller === me));
        if (urgent && r.act.type === 'cast' && !this.heldInstants.has(r.act.card)) this.heldInstants.set(r.act.card, Object.assign(this.snap(), { html: r.html, card: r.act.card }));
        return;
      }
      if (r.act && !pass) return this.add(act.card === r.act.card ? 'best' : 'good');
      if (!r.act && !pass && Coach.score(this.g, this.me, act) < 1) this.add('inacc', { cat: 'response', title: `Used ${act.card.name} too early`, you: this.actText(act), best: 'Pass and save it',
        why: `Nothing worth answering was happening yet. ${act.card.name} would have been more valuable saved for a real threat or a big attack.`, html: r.html, cards: [act.card] });
    }
    turnEnded() {
      this.commit();
      for (const [card, m] of this.heldInstants) {
        if (card.zone !== 'hand' && card.zone !== 'command') continue;
        if (this.heldFlagged.has(card.name)) continue; // flagged once per game is enough
        this.heldFlagged.add(card.name);
        if (this.moments.some(x => x.cat === 'response' && x.cards[0] && x.cards[0].name === card.name && x.turn === m.turn)) continue;
        this.counts.inacc++;
        this.moments.push(Object.assign({}, m, { sev: 'inacc', cat: 'response', title: `Held ${card.name} all turn`, you: 'Let the turn pass with it in hand', best: `Cast ${card.name} during that turn`,
          why: `${card.name} was the right answer at that moment (the Coach’s reasoning is below), but the turn ended without it. Instants don’t carry over value: the threat is still there next turn.`,
          tip: LESSONS.response[3], cards: [card] }));
      }
      this.heldInstants.clear();
      // "Weaker play" is forgiven if you cast the better card later in the same turn: only the order differed
      const t = this.g.turn;
      this.moments = this.moments.filter(m => {
        if (m.cat !== 'choice' || !m.better || m.turn !== t) return true;
        if (!this.castThisTurn.has(m.better) && m.better.zone === 'hand') return true;
        this.counts[m.sev]--; this.counts.good++; return false;
      });
      this.castThisTurn.clear();
    }

    // ---------- combat ----------
    attack(sel) {
      this.commit();
      const r = this.take('attack'); if (!r || !r.attackers) return;
      const g = this.g, me = this.me, op = this.op;
      const rec = new Set(r.attackers), mine = new Set(sel);
      const youTxt = sel.length ? `Attacked with ${names(sel)}` : 'Didn’t attack';
      const pw = list => list.reduce((s, c) => s + Math.max(0, g.power(c)) * (g.has(c, 'double strike') ? 2 : 1), 0);
      if (r.allIn && !Coach.lethal(g, me, sel))
        return this.add('blunder', { cat: 'lethal', title: 'Missed lethal!', you: youTxt, best: `Attack with ${names(r.attackers)} and win`,
          why: `Your opponent was at ${op.life} life and your attackers had ${pw(r.attackers)} power. They couldn’t block enough to survive, so attacking with everything would have won the game right there.`,
          html: r.html, cards: r.attackers.slice(0, 3) });
      const extra = sel.filter(c => !rec.has(c)), missing = r.attackers.filter(c => !mine.has(c));
      if (!extra.length && !missing.length) return this.add('best');
      const lineOf = c => ((r.lines || []).find(x => x[0] === c) || [])[1] || '';
      if (extra.length) {
        const bad = extra.filter(c => /for nothing|just lose|⚠|could deal|counterattack/.test(lineOf(c)));
        if (!bad.length && extra.length === 1 && !missing.length && pw(extra) <= 2) return this.add('good');
        const reason = plain(lineOf((bad[0] || extra[0])));
        return this.add(bad.length ? 'mistake' : 'inacc', { cat: 'attackRisk', title: `Risky attack with ${names(extra)}`, you: youTxt, best: r.attackers.length ? `Attack with ${names(r.attackers)} only` : 'Don’t attack this turn',
          why: (reason ? reason + ' ' : '') + (bad.length ? 'Losing a creature for no damage is a free card for your opponent.' : 'The attack didn’t gain much and left you with fewer untapped blockers for their turn.'),
          html: r.html, cards: extra.slice(0, 3) });
      }
      const lost = pw(missing);
      if (lost < 2) return this.add('good');
      this.add(lost >= 5 ? 'mistake' : 'inacc', { cat: 'attackMissed', title: `Held back ${names(missing)}`, you: youTxt, best: `Also attack with ${names(missing)}`,
        why: `${names(missing)} could have attacked safely for ${lost} more damage (they were at ${op.life}). None of their blockers could destroy ${missing.length > 1 ? 'them' : 'it'} for free, and you weren’t in danger from the counterattack.`,
        html: r.html, cards: missing.slice(0, 3) });
    }
    block(pairs) {
      this.commit();
      const r = this.take('block'); if (!r || !r.blocks) return;
      const g = this.g, me = this.me;
      const key = list => list.map(([bl, at]) => bl.id + '>' + at.id).sort().join(',');
      if (key(pairs) === key(r.blocks)) return this.add('best');
      const atk = this.g.players.flatMap(x => x.battlefield).filter(c => c.attacking && g.defOf(c) === me);
      const blocked = new Set(pairs.map(x => x[1]));
      const pw = a => Math.max(0, g.power(a)) * (g.has(a, 'double strike') ? 2 : 1);
      const dmg = atk.filter(a => !blocked.has(a)).reduce((s, a) => s + pw(a), 0);
      const cmdDead = atk.some(a => a.isCommander && !blocked.has(a) && ((me.cmdDamage || {})[a.id] || 0) + pw(a) >= 21);
      const desc = pairs.length ? pairs.map(([bl, at]) => `${bl.name} blocked ${at.name}`).join('; ') : 'No blocks';
      const best = r.blocks.length ? r.blocks.map(([bl, at]) => `${bl.name} blocks ${at.name}`).join('; ') : 'Don’t block';
      if ((dmg >= me.life || cmdDead) && !r.dead) return this.add('blunder', { cat: 'blockLethal', title: 'Took lethal damage', you: desc, best,
        why: cmdDead ? `An unblocked commander reached 21 commander damage, which defeats you no matter your life total. Blocking it would have kept you alive.` : `${dmg} damage was coming in and you were at ${me.life} life. The Coach’s blocks would have kept you alive.`,
        html: r.html, cards: atk.slice(0, 3) });
      const skipped = r.blocks.filter(([bl, at]) => !pairs.some(([b2, a2]) => b2 === bl && a2 === at)).filter(([bl, at]) => Coach.fight(g, bl, at).kills && Coach.fight(g, bl, at).lives);
      const chumps = pairs.filter(([bl, at]) => { const f = Coach.fight(g, bl, at); return !f.lives && !f.kills; }).filter(([bl]) => !r.blocks.some(([b2]) => b2 === bl));
      const extraDmg = dmg - (r.unblocked || 0);
      const lowLife = me.life - dmg <= 5;
      if (skipped.length) return this.add('mistake', { cat: 'block', title: `Missed a free block with ${skipped[0][0].name}`, you: desc, best,
        why: `${skipped[0][0].name} could have blocked ${skipped[0][1].name}, destroyed it and survived. That’s a free card off their board, and you’d have taken less damage too.`,
        html: r.html, cards: [skipped[0][0], skipped[0][1]] });
      if (extraDmg >= 6 || (extraDmg >= 3 && lowLife)) return this.add(extraDmg >= 6 ? 'mistake' : 'inacc', { cat: 'block', title: `Took ${extraDmg} extra damage`, you: desc, best,
        why: `You took ${dmg} damage (life ${me.life} → ${me.life - dmg}) when better blocks would have let only ${r.unblocked || 0} through.${lowLife ? ' At this life total, every point matters.' : ''}`,
        html: r.html, cards: atk.slice(0, 2) });
      if (chumps.length) {
        const [bl, at] = chumps[0];
        return this.add('inacc', { cat: 'block', title: `Lost ${bl.name} in a bad block`, you: desc, best,
          why: `${bl.name} couldn’t survive blocking ${at.name} and couldn’t destroy it either, so you lost a creature just to save ${pw(at)} damage you could afford to take.`,
          html: r.html, cards: [bl, at] });
      }
      this.add('good');
    }
    target(t, src) {
      const r = this.take('target'); if (!r || !r.target || !t) return;
      if (t === r.target || (!t.isPlayer && !r.target.isPlayer && t.name === r.target.name)) return this.add('best');
      const nm = x => x.isPlayer ? (x.id === 0 ? 'yourself' : x.name) : x.isStackItem ? (x.card ? x.card.name : 'an ability') : x.name;
      const own = !t.isPlayer && !t.isStackItem && t.controller === this.me && r.target.controller !== this.me;
      // two of the opponent's permanents of similar value are both fine choices
      if (!own && !t.isPlayer && !r.target.isPlayer && !t.isStackItem && !r.target.isStackItem && t.controller === r.target.controller) {
        try { const ai = new AI(5); if (ai.val(this.g, t) >= ai.val(this.g, r.target) * 0.75) return this.add('good'); } catch (e) { }
      }
      this.add(own ? 'mistake' : 'inacc', { cat: 'target', title: `Target choice${src ? ' for ' + src.name : ''}`, you: 'Targeted ' + nm(t), best: 'Target ' + nm(r.target),
        why: own ? `You targeted your own ${t.name}, which helps your opponent. ${nm(r.target)} was the right target.` : `${nm(r.target)} was the bigger threat. Spending ${src ? src.name : 'the effect'} on ${nm(t)} left the more dangerous card on the battlefield.`,
        html: r.html, cards: [t.isPlayer || t.isStackItem ? null : t, r.target.isPlayer || r.target.isStackItem ? null : r.target] });
    }
    manaLost(pool) {
      this.commit();
      if (this.catSeen.mana) return; // taught once per game
      const n = Object.values(pool).reduce((a, b) => a + Math.max(0, b), 0);
      const s = Object.entries(pool).filter(([, v]) => v > 0).map(([k, v]) => ('{' + k + '}').repeat(v)).join('');
      if (!s || n < 2) return; // 1 extra mana (e.g. Sol Ring paying for a 1-drop) isn't worth flagging
      if (this.moments.some(m => m.cat === 'mana' && m.turn === this.g.turn)) return;
      this.counts.inacc++; this.catSeen.mana = 1;
      this.moments.push(Object.assign(this.snap(), { sev: 'inacc', cat: 'mana', title: `${n} tapped mana went unused`, you: `Tapped for ${s} and didn’t spend it`, best: 'Only tap what you need',
        why: `Mana you tap goes into your mana pool, and the pool empties at the end of every step. Those ${n} mana did nothing (and pain lands would have cost you life for it).`,
        tip: LESSONS.mana[3], html: '', manaStr: s, cards: [] }));
    }
    noteLife() { const [me, op] = this.g.players; const t = this.g.turn; const last = this.lifeLog[this.lifeLog.length - 1]; if (!last || last.turn !== t) this.lifeLog.push({ turn: t, me: me.life, op: op.life }); else { last.me = me.life; last.op = op.life; } }

    // ---------- results ----------
    total() { return Object.values(this.counts).reduce((a, b) => a + b, 0); }
    accuracy() {
      const n = this.total();
      if (!n) return null;
      return Math.round(100 * Object.entries(this.counts).reduce((s, [k, v]) => s + SEV[k].w * v, 0) / n);
    }
    lessons() {
      const by = {};
      this.moments.forEach(m => { const w = m.sev === 'blunder' ? 5 : m.sev === 'mistake' ? 3 : 1; by[m.cat] = (by[m.cat] || { n: 0, w: 0 }); by[m.cat].n++; by[m.cat].w += w; });
      return Object.entries(by).sort((a, b) => b[1].w - a[1].w).slice(0, 3).map(([cat, v]) => ({ cat, n: v.n, title: LESSONS[cat][0], icon: LESSONS[cat][1], text: LESSONS[cat][2], tip: LESSONS[cat][3] }));
    }
    show(won) {
      this.commit();
      const acc = this.accuracy(), total = this.total(), c = this.counts;
      const box = el('div', 'review');
      const stepName = s => ({ main1: 'Main Phase 1', main2: 'Main Phase 2', attackers: 'Attack', blockers: 'Blocks', damage: 'Damage', end: 'End step', upkeep: 'Upkeep', draw: 'Draw' }[s] || s || '');
      const grade = acc == null ? '–' : acc >= 92 ? 'Excellent' : acc >= 82 ? 'Great' : acc >= 70 ? 'Good' : acc >= 55 ? 'Learning' : 'Rough game';
      const ringCol = acc == null ? '#888' : acc >= 82 ? 'var(--best)' : acc >= 70 ? 'var(--good)' : acc >= 55 ? 'var(--inacc)' : 'var(--mistake)';
      const ms = this.moments.slice().sort((a, b) => a.turn - b.turn);
      const serious = ms.filter(m => m.sev !== 'inacc');
      const lessons = this.lessons();
      const matched = c.best + c.good;
      const summary = !total ? 'Not enough decisions were recorded to judge this game.'
        : `You made <b>${total}</b> key decisions: <b>${matched}</b> matched the Coach or were just as good${ms.length ? `, and <b>${ms.length}</b> could have been better` : ''}.` +
        (lessons.length ? ` Biggest thing to work on: <b>${esc(lessons[0].title.toLowerCase())}</b>.` : won ? ' A clean game!' : '');
      const chip = k => `<button class="rv-chip ${k}" data-f="${k}" title="${esc(SEV[k].tip)}"><b>${SEV[k].icon}</b> ${SEV[k].label} <span>${c[k]}</span></button>`;
      box.innerHTML = `
        <div class="rv-hero">
          <div class="rv-ring" style="--p:${acc || 0};--rc:${ringCol}"><div><b>${acc == null ? '–' : acc + '%'}</b><small>accuracy</small></div></div>
          <div class="rv-sum">
            <h2>📋 Battle Review <span class="rv-result ${won ? 'won' : 'lost'}">${won ? 'Victory' : 'Defeat'} · turn ${this.g.turn}</span></h2>
            <div class="rv-grade" style="color:${ringCol}">${grade}</div>
            <p>${summary}</p>
          </div>
        </div>
        <div class="rv-chips">${['best', 'good', 'inacc', 'mistake', 'blunder'].map(chip).join('')}</div>
        ${this.lifeLog.length > 1 ? `<div class="rv-chart">${this.chart()}</div>` : ''}
        <h3>📚 Things to learn from this battle</h3>
        <div class="rv-lessons">${lessons.length ? lessons.map((l, i) => `<div class="rv-lesson" data-cat="${l.cat}"><div class="rv-lnum">${i + 1}</div><div><div class="rv-ltitle">${l.icon} ${esc(l.title)} <span class="rv-times">${l.n}×</span></div><p>${esc(UI.plain(l.text))}</p><div class="rv-next">💡 <b>Next time:</b> ${esc(UI.plain(l.tip))}</div><a class="rv-see">Show ${l.n === 1 ? 'this moment' : 'these ' + l.n + ' moments'} →</a></div></div>`).join('')
          : `<div class="rv-lesson"><div class="rv-lnum">★</div><div><p>${won ? 'Clean game! You matched the Coach on every key decision.' : 'No clear mistakes found: sometimes the cards just don’t go your way. Try a rematch!'}</p></div></div>`}</div>
        <div class="rv-mhead"><h3>🔎 Key moments</h3><div class="rv-filter"></div></div>
        <div class="rv-list"></div>
        <div class="rv-foot"><span class="muted">Hover a card to see it large. Grades are a learning aid: the Coach can be wrong, and some “mistakes” are just a different plan.</span><button class="btn gold" id="rvok">Close</button></div>`;
      const list = $('.rv-list', box), filt = $('.rv-filter', box);
      let filter = serious.length && serious.length < ms.length ? 'serious' : 'all';
      const rows = [];
      let lastTurn = null;
      ms.forEach((m, i) => {
        if (m.turn !== lastTurn) { const h = el('div', 'rv-turn'); h.dataset.turn = m.turn; h.innerHTML = `<span>Turn ${m.turn}</span><small>${m.myTurn ? 'your turn' : 'opponent’s turn'} · life ${m.life[0]} vs ${m.life[1]}</small>`; list.appendChild(h); lastTurn = m.turn; }
        const s = SEV[m.sev];
        const row = el('div', 'rv-moment ' + s.cls); row.dataset.i = i; row.dataset.turn = m.turn;
        row.innerHTML = `<div class="rv-head"><span class="rv-badge ${s.cls}">${s.icon}</span><div class="rv-title"><b>${esc(m.title)}</b><div class="rv-short">${esc(m.why || '')}</div></div><span class="rv-sev ${s.cls}">${s.label}<small>${stepName(m.step)}</small></span><span class="rv-chev">▾</span></div>
          <div class="rv-body">
            <div class="rv-cmp"><div class="you"><small>❌ What you did</small>${m.manaStr ? 'Tapped for ' + manaHTML(m.manaStr) + ' and didn’t spend it' : esc(m.you)}</div><div class="arrow">→</div><div class="better"><small>✅ Better move</small>${esc(m.best)}</div></div>
            <div class="rv-cards"></div>
            ${m.tip ? `<div class="rv-next">💡 <b>Next time:</b> ${esc(UI.plain(m.tip))}</div>` : ''}
            ${m.html ? `<details class="rv-coach"><summary>🧠 What the Coach saw at that moment</summary><div>${m.html}</div></details>` : ''}
          </div>`;
        const cards = $('.rv-cards', row);
        (m.cards || []).forEach((cd, j) => {
          try {
            const wrap = el('div', 'rv-cardwrap');
            const tag = m.cards.length > 1 && (m.cat === 'choice' || m.cat === 'target') ? (j === 0 ? '<i class="you">yours</i>' : '<i class="better">better</i>') : '';
            const n = cardEl(cd); n.onmouseenter = () => this.b.preview && this.b.preview(cd);
            wrap.appendChild(n); if (tag) wrap.insertAdjacentHTML('beforeend', tag); cards.appendChild(wrap);
          } catch (e) { }
        });
        $('.rv-head', row).onclick = () => row.classList.toggle('open');
        list.appendChild(row); rows.push({ row, m });
      });
      if (!ms.length) list.innerHTML = '<div class="rv-empty">Nothing to flag. Well played!</div>';
      const apply = (f, cat) => {
        filter = f;
        rows.forEach(({ row, m }) => { row.style.display = (cat ? m.cat === cat : f === 'all' || (f === 'serious' ? m.sev !== 'inacc' : m.sev === f)) ? '' : 'none'; });
        $$('.rv-turn', list).forEach(h => { h.style.display = rows.some(({ row, m }) => String(m.turn) === h.dataset.turn && row.style.display !== 'none') ? '' : 'none'; });
        $$('.rv-chip', box).forEach(b => b.classList.toggle('on', b.dataset.f === f));
        const shown = rows.filter(x => x.row.style.display !== 'none').length;
        filt.innerHTML = ms.length ? `<button data-v="serious" class="${!cat && f === 'serious' ? 'on' : ''}" ${serious.length ? '' : 'disabled'}>Important (${serious.length})</button><button data-v="all" class="${!cat && f === 'all' ? 'on' : ''}">All (${ms.length})</button>${cat || !['serious', 'all'].includes(f) ? `<span class="muted">Showing ${shown}${cat ? ': ' + esc(LESSONS[cat][0]) : ''}</span>` : ''}` : '';
        $$('button', filt).forEach(b => b.onclick = () => apply(b.dataset.v));
      };
      const jump = (f, cat) => { apply(f, cat); const first = rows.find(x => x.row.style.display !== 'none'); if (first) { first.row.classList.add('open'); first.row.scrollIntoView({ behavior: 'smooth', block: 'center' }); } };
      $$('.rv-chip', box).forEach(b => b.onclick = () => { const k = b.dataset.f; if (k === 'best' || k === 'good') return; jump(filter === k ? 'all' : k); });
      $$('.rv-lesson[data-cat]', box).forEach(l => $('.rv-see', l).onclick = () => jump('all', l.dataset.cat));
      $$('.rv-dot', box).forEach(d => d.onclick = () => { const i = +d.dataset.i; const x = rows.find(r => r.row.dataset.i == i); if (!x) return; apply('all'); x.row.classList.add('open'); x.row.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
      apply(filter);
      const first = rows.find(x => x.row.style.display !== 'none' && x.m.sev !== 'inacc') || rows.find(x => x.row.style.display !== 'none'); if (first) first.row.classList.add('open');
      return new Promise(res => { const md = modal(box, { width: 'min(920px,96vw)', onClose: () => res() }); md.m.classList.add('rv-modal'); $('#rvok', box).onclick = () => { md.close(); res(); }; });
    }
    chart() {
      const L = this.lifeLog, W = 860, H = 120, P = 26, max = Math.max(...L.map(x => Math.max(x.me, x.op)), 1);
      const x = i => P + i * (W - P - 10) / Math.max(1, L.length - 1), y = v => H - 18 - Math.max(0, v) * (H - 30) / max;
      const path = k => L.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join(' ');
      const grid = [0, Math.round(max / 2), max].map(v => `<line x1="${P}" x2="${W - 10}" y1="${y(v)}" y2="${y(v)}" class="rv-grid"/><text x="${P - 5}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('');
      const step = Math.ceil(L.length / 14);
      const xl = L.map((p, i) => i % step === 0 || i === L.length - 1 ? `<text x="${x(i)}" y="${H - 3}" text-anchor="middle">T${p.turn}</text>` : '').join('');
      const order = this.moments.slice().sort((a, b) => a.turn - b.turn);
      const dots = order.map((m, k) => ({ m, k })).filter(({ m }) => m.sev === 'blunder' || m.sev === 'mistake').map(({ m, k }) => { const i = L.findIndex(p => p.turn >= m.turn); return i < 0 ? '' : `<circle cx="${x(i)}" cy="${y(L[i].me)}" r="6" class="rv-dot ${m.sev}" data-i="${k}"><title>Turn ${m.turn}: ${esc(m.title)} (click to see)</title></circle>`; }).join('');
      return `<svg viewBox="0 0 ${W} ${H}">${grid}${xl}<path d="${path('op')}" class="rv-op"/><path d="${path('me')}" class="rv-me"/>${dots}</svg><div class="rv-legend"><span class="me">● Your life</span><span class="op">● Opponent</span><span><i class="rv-leg mistake"></i>Mistake <i class="rv-leg blunder"></i>Blunder (click a dot)</span></div>`;
    }
  }
  window.BattleReview = BattleReview;
})();
