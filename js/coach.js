// Coach: works out the best move for the current board (using the strongest AI's judgement)
// and explains why, in plain words with Yu-Gi-Oh! comparisons.
(function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const quietAI = () => { const a = new AI(5); a.noRandom = true; a.castDelay = () => Promise.resolve(); return a; };
  const KWN = ['flying', 'trample', 'deathtouch', 'lifelink', 'first strike', 'double strike', 'vigilance', 'haste', 'menace', 'reach', 'hexproof', 'indestructible'];
  const b = s => `<b>${esc(s)}</b>`;

  function stats(g, c) {
    const d = c.def;
    const p = c.zone === 'battlefield' ? g.power(c) : d.power, t = c.zone === 'battlefield' ? g.toughness(c) : d.toughness;
    const kws = (c.zone === 'battlefield' ? g.keywords(c) : [...d.kw]).filter(k => KWN.includes(k));
    return `${p}/${t}${kws.length ? ' with ' + kws.join(', ') : ''}`;
  }
  function manaLeft(g, p) { return g.maxManaAvailable(p); }

  function reasonFor(g, p, a, ai) {
    const c = a.card, d = c.def;
    if (a.type === 'land') {
      const need = {};
      p.hand.forEach(h => { if (!h.def.isLand) ['W', 'U', 'B', 'R', 'G'].forEach(k => need[k] = (need[k] || 0) + (h.def.cost[k] || 0)); });
      const helps = (d.landColors || []).filter(k => need[k]);
      const names = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
      return `Lands come first: your one land per turn is free, like your one Normal Summon, and every land is mana for the rest of the game.${helps.length ? ` ${esc(d.name)} makes ${helps.map(k => names[k]).join('/')} mana, which the cards in your hand need.` : ''}${d.etbTapped ? ' It enters tapped, so play it now while you have spare mana.' : ''}`;
    }
    if (a.type === 'activate') {
      const ab = d.abilities[a.idx];
      if (ab.equip) { const best = g.myBest(p); return `Equipment does nothing sitting alone. Equip it${best ? ' to ' + b(best.name) : ''} to make a stronger attacker (like activating an Equip Spell).`; }
      if (ab.loyalty != null) return `Use one planeswalker ability every turn. ${ab.loyalty > 0 ? 'A plus ability grows its loyalty (its life points) so it survives attacks.' : 'This minus ability spends loyalty for a big effect.'}`;
      return `This ability turns spare mana into value: ${esc(Engine.shortText(ab.text || a.label))}.`;
    }
    if (a.type === 'cycle') return 'You need lands. Cycling trades this card for a land, like discarding to search with a searcher monster.';
    if (a.type === 'unearth') return 'Unearth brings it back to attack once with haste. Free damage from the graveyard!';
    if (a.type === 'crew') return 'Crewing turns the vehicle into a creature this turn so it can attack.';
    if (a.type === 'handActivate') return `You can discard this card for its ability instead of casting it: ${esc(Engine.shortText(a.label))}.`;
    if (a.type === 'gyActivate') return `This card can come back from your graveyard: ${esc(Engine.shortText(a.label))}.`;
    if (a.type === 'cast' && a.via === 'blitz') return 'Blitz: it gets haste, draws you a card when it dies, and is sacrificed at end of turn — a hit-and-run from your hand or graveyard.';
    const effs = (d.spell && (d.spell.effects || (d.spell.modes && d.spell.modes[0] && d.spell.modes[0].effects))) || [];
    const spec = g.castTargetSpec(c) || (d.spell && d.spell.modes && d.spell.modes[0] && d.spell.modes[0].target);
    const cost = `It costs ${d.cmc} of your ${manaLeft(g, p)} available mana.`;
    if (d.isAura && spec) {
      const harm = d.abilities.some(x => x.static === 'attached' && (x.kw.includes('cantattack') || x.kw.includes('nountap') || x.p < 0));
      const bt = ai.bestTargetValue(g, p, { kind: 'permanent', types: ['creature'], aura: true }, c, []);
      return harm ? `It locks down ${bt.t ? b(bt.t.name) : 'their best creature'} so it can't attack or block, like Swords of Revealing Light for one monster. ${cost}` : `It makes ${bt.t ? b(bt.t.name) : 'your creature'} much stronger, like an Equip Spell. ${cost}`;
    }
    if (d.isCreature) {
      const haste = d.kw.has('haste');
      const fly = d.kw.has('flying') && !g.opp(p).battlefield.some(x => g.isCreature(x) && (g.has(x, 'flying') || g.has(x, 'reach')));
      return `${b(d.name)} is a ${stats(g, c)} and your strongest play right now. ${cost} ${haste ? 'It has Haste, so it can attack this turn!' : 'Summon it now so it can attack next turn (summoning sickness).'}${fly ? ' Their side has nothing that can block a flyer.' : ''}`;
    }
    if (d.isPermanent) return `${b(d.name)} stays on the field and keeps working every turn, like a Continuous Spell. ${cost}`;
    if (spec) {
      const bt = ai.bestTargetValue(g, p, spec, c, effs);
      const t = bt.t;
      const dmg = effs.find(e => e.e === 'damage');
      if (t && t.isPlayer && t !== p) return `Aim it at ${b(t.name)}'s face${dmg && typeof dmg.n === 'number' && dmg.n >= t.life ? ` for the win: they're at ${t.life} life!` : '. There is no creature worth killing, so the damage goes straight to their life (a direct-damage card like Ookazi).'}`;
      if (t && !t.isPlayer && t.zone === 'battlefield' && t.controller !== p) return `Use it on ${b(t.name)} (${stats(g, t)}), their most dangerous card. Removing threats early is like a well-timed Trap Hole. ${cost}`;
      if (t && t.zone === 'graveyard') return `Bring back ${b(t.name)}, the best card in the graveyard, like Monster Reborn. ${cost}`;
      return `${esc(d.name)} gets good value on the current board. ${cost}`;
    }
    if (effs.some(e => e.e === 'draw')) return `More cards means more options. That's card advantage, the MTG version of Pot of Greed. ${cost}`;
    if (effs.some(e => e.e === 'wrath')) return 'A board wipe (like Dark Hole) hurts them more than you right now.';
    if (effs.some(e => e.e === 'searchLand' || e.e === 'cultivate')) return 'Ramp: an extra land now lets you cast your big cards turns earlier.';
    if (effs.some(e => e.e === 'token')) return 'It creates extra creatures (like Scapegoat) to attack or block with.';
    return `${esc(d.name)} is the best value for your mana right now. ${cost}`;
  }

  // Explain cards you're holding back
  function holdNotes(g, p, acts) {
    const notes = [];
    for (const c of p.hand) {
      if (c.def.isLand) continue;
      const castable = acts.some(a => a.card === c);
      const effs = (c.def.spell && c.def.spell.effects) || [];
      if (castable && effs.some(e => e.e === 'pump' || e.e === 'teamPump')) notes.push(`keep ${b(c.name)} for combat, after blocks (like a face-down Quick-Play)`);
      else if (castable && effs.some(e => e.e === 'counter')) notes.push(`keep mana open for ${b(c.name)} on their turn (like Solemn Judgment)`);
      else if (castable && c.def.isInstant) notes.push(`${b(c.name)} is an instant, so you can use it on their turn instead`);
      else if (!castable && !c.def.isInstant && g.costOf(p, c, { x: 0 }) && c.def.cmc > manaLeft(g, p)) notes.push(`${b(c.name)} needs ${c.def.cmc} mana (you have ${manaLeft(g, p)})`);
    }
    return [...new Set(notes)].slice(0, 3);
  }

  // ---------- situational analysis ----------
  const seen = {};
  // teach a general lesson the first couple of times only, so tips don't repeat
  const once = (key, text, n = 2) => ((seen[key] = (seen[key] || 0) + 1) <= n ? text : '');
  const canBlockF = (g, bl, at) => !g.has(at, 'unblockable') && (!g.has(at, 'flying') || g.has(bl, 'flying') || g.has(bl, 'reach'));
  const pwr = (g, c) => Math.max(0, g.power(c)) * (g.has(c, 'double strike') ? 2 : 1);

  const CMD_RULE = `(Commander rule: 21 combat damage from a single commander defeats you, no matter how much life you have.)`;
  function cmdLine(cb) { const h = cb.cmdHit; return `${b(h.card.name)} would reach <b>${h.before + h.hit}/21</b> commander damage (it has dealt ${h.before} to you already)`; }
  function threatText(cb, p) { return cb.cmdHit && cb.dmg < p.life ? cmdLine(cb) : `their counterattack could deal ${cb.dmg} and you only have ${p.life} life`; }
  // pretend a card from hand is already on our side (summoning sick) while fn runs
  function withTemp(g, p, card, fn) {
    const t = g.makeCard(card.def, p); t.zone = 'battlefield'; t.sick = true; t.controller = p;
    p.battlefield.push(t);
    try { return fn(t); } finally { const i = p.battlefield.indexOf(t); if (i >= 0) p.battlefield.splice(i, 1); }
  }
  // pretend one of their permanents is gone while fn runs
  function without(g, c, fn) {
    const arr = c.controller.battlefield, i = arr.indexOf(c);
    if (i < 0) return fn();
    arr.splice(i, 1);
    try { return fn(); } finally { arr.splice(i, 0, c); }
  }

  // Who wins the damage race if nothing changes?
  function race(g, p, ai) {
    const o = g.opp(p);
    const mine = p.battlefield.filter(c => g.isCreature(c) && g.power(c) > 0 && !g.has(c, 'defender') && !g.has(c, 'cantattack'));
    const blockers = o.battlefield.filter(c => g.isCreature(c) && !g.has(c, 'cantblock'));
    const evasive = mine.filter(c => !blockers.some(bl => canBlockF(g, bl, c)));
    const rest = mine.filter(c => !evasive.includes(c)).map(c => pwr(g, c)).sort((a, b) => b - a);
    const myDmg = evasive.reduce((s, c) => s + pwr(g, c), 0) + rest.slice(blockers.length).reduce((s, x) => s + x, 0);
    const theirDmg = ai.crackBack(g, p, []).dmg;
    const turns = (life, d) => d > 0 ? Math.ceil(life / d) : Infinity;
    const r = { myDmg, theirDmg, myTurns: turns(o.life, myDmg), theirTurns: turns(p.life, theirDmg) };
    // commander damage can end the game sooner than life loss
    const cb = ai.crackBack(g, p, []);
    if (cb.cmdHit) r.theirTurns = 1;
    for (const x of cb.attackers.filter(c => c.isCommander && !cb.blocked.some(bk => bk[0] === c))) r.theirTurns = Math.min(r.theirTurns, turns(21 - ((p.cmdDamage || {})[x.id] || 0), pwr(g, x)));
    r.role = r.myTurns === Infinity && r.theirTurns === Infinity ? 'quiet' : r.myTurns < r.theirTurns ? 'beatdown' : r.myTurns > r.theirTurns ? 'control' : 'even';
    return r;
  }
  function raceLine(r) {
    const t = n => n === Infinity ? 'never' : n === 1 ? 'next attack' : `~${n} turns`;
    if (r.role === 'quiet') return `🏁 Nobody can get damage through yet. Build your board and your mana.`;
    if (r.role === 'beatdown') return `🏁 Race: you push about ${r.myDmg} damage a turn (they fall in ${t(r.myTurns)}); ${r.theirTurns === Infinity ? "they can't get past your blockers at all" : `they'd need ${t(r.theirTurns)} to beat you`}. <b>You're the attacker</b>: keep the pressure on.`;
    if (r.role === 'control') return `🏁 Race: they're faster (${t(r.theirTurns)} to beat you${r.myTurns === Infinity ? "; your attacks can't get through yet" : ` vs ${t(r.myTurns)} for you`}). <b>You're the defender</b>: blockers and removal first; attack only when it's safe.`;
    return `🏁 Race: dead even (${t(r.myTurns)} each). Every point of damage and every blocker counts.`;
  }

  // A short read of the board: life totals, what their side threatens, whether we can win now
  function boardCheck(g, p, ai) {
    const o = g.opp(p);
    const cb = ai.crackBack(g, p, []);
    const myAtk = p.battlefield.filter(c => g.canAttackWith(c));
    const lethal = g.step === 'main1' && myAtk.length > 0 && ai.lethalOnBoard(g, p, myAtk);
    const rc = race(g, p, ai);
    let t = `<span class="cbx">📋 You <b>${p.life}</b> life · ${esc(o.name)} <b>${o.life}</b> life. `;
    if (lethal) t += `<b>You can win this turn:</b> they can't block enough of your attackers to survive.`;
    else if (!cb.attackers.length) t += `They have no creatures that can attack you.`;
    else if (cb.cmdHit && cb.dmg < p.life) t += `⚠ <b>Commander damage!</b> If ${cmdLine(cb)}, you lose even with ${p.life} life. ${CMD_RULE} Keep a blocker that can stop it, or remove it.`;
    else if (cb.lethal) t += `⚠ <b>Danger:</b> their creatures (${cb.attackers.slice(0, 3).map(c => esc(c.name) + ' ' + g.power(c)).join(', ')}) could hit you for <b>${cb.dmg}</b> next turn even after your blocks. That's enough to defeat you, so this turn is about <b>defense</b>.`;
    else if (cb.dmg && p.life - cb.dmg <= 3) t += `⚠ <b>Careful:</b> their attack next turn could get ${cb.dmg} damage past your blockers, leaving you at just ${p.life - cb.dmg}.`;
    else if (cb.dmg) t += `If your creatures stay home, their counterattack could still deal about ${cb.dmg}.`;
    else t += `Your blockers can handle everything they have right now.`;
    const tally = (cb.cmdTally || []).filter(x => !(cb.cmdHit && cb.cmdHit.card === x.card));
    if (tally.length) t += `<br>⚔ Commander damage you've taken: ${tally.map(x => `${esc(x.card.name)} <b>${x.total}/21</b>`).join(', ')}.`;
    const mine = p.battlefield.filter(c => c.isCommander && (o.cmdDamage || {})[c.id]);
    if (mine.length) t += `<br>⚔ Your commander damage on them: ${mine.map(c => `${esc(c.name)} <b>${o.cmdDamage[c.id]}/21</b>`).join(', ')}.`;
    if (!lethal) t += `<br>${raceLine(rc)}`;
    return { html: t + '</span>', lethal, cb, race: rc, danger: cb.lethal || (cb.dmg > 0 && p.life - cb.dmg <= 3) };
  }

  // How a creature from hand lines up against their board
  function creatureReasons(g, p, a, ai, bc) {
    const o = g.opp(p), d = a.card.def, out = [];
    withTemp(g, p, a.card, t => {
      const theirs = o.battlefield.filter(c => g.isCreature(c));
      const theirAtk = theirs.filter(c => g.power(c) > 0 && !g.has(c, 'defender'));
      const blockable = theirAtk.filter(x => canBlockF(g, t, x));
      const uniq = arr => arr.filter((x, i) => arr.findIndex(y => y.name === x.name) === i);
      const eats = uniq(blockable.filter(x => ai.survives(g, t, x) && ai.kills(g, t, x)));
      const walls = blockable.filter(x => ai.survives(g, t, x));
      const trades = blockable.filter(x => !ai.survives(g, t, x) && ai.kills(g, t, x));
      const def = [];
      if (eats.length) def.push(`if ${esc(eats[0].name)} (${stats(g, eats[0])}) attacks, ${esc(d.name)} can block it, destroy it and survive${eats.length > 1 ? `, and the same goes for ${eats.slice(1, 3).map(x => esc(x.name)).join(' and ')}` : ''}`);
      else if (walls.length) def.push(`it can block ${esc(walls[0].name)} (${stats(g, walls[0])}) every turn without dying, like a high-DEF wall`);
      else if (trades.length) def.push(`it can block and trade with ${esc(trades[0].name)} (${stats(g, trades[0])})`);
      else if (theirAtk.length && !blockable.length) def.push(`it can't block their creatures (they fly), so it's mainly an attacker`);
      else if (theirAtk.length) def.push(`their creatures beat it in a fight, so it's only a chump blocker in an emergency`);
      const fly = theirAtk.filter(x => g.has(x, 'flying'));
      if (fly.length && (g.has(t, 'flying') || g.has(t, 'reach')) && !p.battlefield.some(c => c !== t && g.isCreature(c) && (g.has(c, 'flying') || g.has(c, 'reach'))))
        def.push(`it's the only creature you'd have that can block their flyer ${esc(fly[0].name)}`);
      if (def.length) out.push(`<b>On defense:</b> ${def.join('; ')}.`);
      if (bc.danger) {
        const after = ai.crackBack(g, p, []);
        if (bc.cb.cmdHit && !after.cmdHit) out.push(`With it at home, you can block ${esc(bc.cb.cmdHit.card.name)} so it can't reach 21 commander damage.`);
        else if (after.dmg < bc.cb.dmg) out.push(`With it at home, their best attack drops from <b>${bc.cb.dmg}</b> to <b>${after.dmg}</b> damage${!after.lethal ? ', so you survive' : after.cmdHit ? `, but ${cmdLine(after)}` : `. That's still lethal, so you'll need another blocker or removal too`}.`);
      }
      const able = theirs.filter(x => !g.has(x, 'cantblock') && canBlockF(g, x, t));
      const stops = able.filter(x => !ai.survives(g, t, x));
      const when = g.has(t, 'haste') ? 'starting this turn (Haste!)' : 'from next turn';
      if (g.power(t) > 0 && !g.has(t, 'defender')) {
        if (!able.length) out.push(`<b>On offense:</b> nothing they have can block it${g.has(t, 'flying') ? ' (it flies)' : ''}, so that's ${pwr(g, t)} free damage a turn ${when}.`);
        else if (!stops.length) out.push(`<b>On offense:</b> none of their creatures can destroy it in a fight, so it can attack safely ${when}.`);
        else if (bc.race.role !== 'control') out.push(`<b>On offense:</b> their ${esc(stops[0].name)} (${stats(g, stops[0])}) would win that fight, so it attacks only when ${esc(stops[0].name)} is tapped or gone.`);
      }
    });
    const etb = d.abilities.find(x => x.trig === 'etb');
    if (etb) out.push(`<b>When it enters:</b> ${esc(Engine.shortText(etb.text || ''))}`);
    if (!d.kw.has('haste') && g.step === 'main1') { const l = once('sick', `Summoning sickness means it can't attack this turn (like a monster that can't attack the turn it's summoned).`); if (l) out.push(l); }
    return out;
  }

  // Why this removal target, and what it changes
  function removalReasons(g, p, a, ai, bc, t) {
    const o = g.opp(p), out = [];
    if (!t || t.isPlayer || t.zone !== 'battlefield' || t.controller === p) return out;
    const why = [];
    const theirs = o.battlefield.filter(c => g.isCreature(c)).sort((x, y) => ai.val(g, y) - ai.val(g, x));
    if (g.isCreature(t)) {
      if (theirs[0] === t && theirs.length > 1) why.push(`it's their strongest creature (${stats(g, t)})`);
      else why.push(`it's a ${stats(g, t)}`);
      const beats = p.battlefield.filter(c => g.isCreature(c) && !ai.survives(g, c, t));
      if (beats.length) why.push(`it wins fights against your ${beats.slice(0, 2).map(c => esc(c.name)).join(' and ')}`);
      if (g.has(t, 'flying') && !p.battlefield.some(c => g.isCreature(c) && (g.has(c, 'flying') || g.has(c, 'reach')))) why.push(`none of your creatures can block it`);
      if (t.isCommander) why.push(`it's their commander`);
      if (g.power(t) > 0) why.push(`it threatens ${pwr(g, t)} damage a turn (${Math.round(100 * pwr(g, t) / Math.max(1, p.life))}% of your life)`);
    } else why.push(`it keeps generating value for them every turn`);
    out.push(`<b>Why ${esc(t.name)}:</b> ${why.join(', ')}.`);
    if (g.isCreature(t)) {
      const after = without(g, t, () => ai.crackBack(g, p, []).dmg);
      if (bc.cb.dmg && after < bc.cb.dmg) out.push(`Without it, their best attack drops from <b>${bc.cb.dmg}</b> to <b>${after}</b>.`);
      const cands = p.battlefield.filter(c => g.canAttackWith(c));
      if (g.step === 'main1' && cands.length) {
        const dmg = l => l.reduce((s, c) => s + pwr(g, c), 0);
        const now = ai.planAttack(g, p, cands), then = without(g, t, () => ai.planAttack(g, p, cands));
        if (dmg(then) > dmg(now)) out.push(`<b>Timing:</b> do it <i>before</i> combat. With ${esc(t.name)} gone, you can safely attack with ${then.map(c => esc(c.name)).join(', ')}.`);
      }
    }
    if (a.card.def.isInstant && !bc.danger) { const l = once('instRemoval', `It's an instant, so you <i>could</i> wait for their turn, but using it now keeps ${esc(t.name)} from doing anything first.`, 1); if (l) out.push(l); }
    return out;
  }

  function manaLine(g, p, a, acts, ai, ctx) {
    if (a.type !== 'cast') return '';
    const M = manaLeft(g, p), cost = a.card.def.cmc, left = M - cost;
    const more = acts.filter(x => x.type === 'cast' && x.card !== a.card && !x.card.def.isInstant && x.card.def.cmc <= left && ai.scoreAction(g, p, x, ctx) > 0)
      .sort((x, y) => y.card.def.cmc - x.card.def.cmc);
    const inst = p.hand.filter(c => c !== a.card && c.def.isInstant && !c.def.isLand && c.def.cmc <= left);
    if (more.length) return `<b>Mana:</b> it costs ${cost} of your ${M}, leaving ${left}, enough to also cast ${b(more[0].card.name)} afterwards.`;
    if (left <= 0) return `<b>Mana:</b> it uses all ${M} of your mana, so nothing goes to waste.`;
    if (inst.length) return `<b>Mana:</b> it leaves ${left} open for ${b(inst[0].name)} on their turn (a face-down trap).`;
    return `<b>Mana:</b> ${cost} of your ${M}.`;
  }

  function whyNot(g, p, best, alt, ai, bc) {
    if (!alt) return '';
    const bd = best.card.def, ad = alt.card.def;
    const aeffs = (ad.spell && ad.spell.effects) || [];
    const name = b(ad.name);
    if (aeffs.some(e => e.e === 'draw') && !ad.isCreature) return bc.danger ? `${name} draws cards, but surviving comes first.` : `${name} draws cards; that can wait until your board is developed.`;
    const spec = !ad.isCreature && g.castTargetSpec(alt.card);
    if (spec) {
      const bt = ai.bestTargetValue(g, p, spec, alt.card, aeffs);
      if (bt.t && !bt.t.isPlayer && bt.t.controller !== p) return `${name} could hit ${esc(bt.t.name)}, but ${bd.isCreature ? 'building your board matters more right now' : 'this is the bigger problem'}. Keep it for their next threat.`;
    }
    if (ad.isCreature && bd.isCreature) {
      const sb = `${bd.power}/${bd.toughness}`, sa = `${ad.power}/${ad.toughness}`;
      if (ad.cmc > bd.cmc && ad.cmc <= manaLeft(g, p)) return `${name} (${sa}) is the other option, but ${esc(bd.name)} matches up better against their creatures.`;
      if ((ad.power || 0) + (ad.toughness || 0) < (bd.power || 0) + (bd.toughness || 0)) return `${name} (${sa}) is weaker than ${esc(bd.name)} (${sb}).`;
      return `${name} (${sa}) is the other option, but ${esc(bd.name)} does more on this board (see the reasons above).`;
    }
    if (ad.isCreature) return `${name} is the other option, but ${esc(bd.name)} does more on this board.`;
    return `${name} is the runner-up, but ${esc(bd.name)} has more impact right now.`;
  }

  function main(g, p, acts) {
    const ai = quietAI();
    const ctx = { main: true, step: g.step };
    const bc = boardCheck(g, p, ai);
    const tap = UI.TOUCH ? '<br><i>Tap the glowing card.</i>' : '<br><i>Click the card marked ★.</i>';
    const list = arr => arr.filter(Boolean).map(x => `• ${x}`).join('<br>');
    const lands = acts.filter(a => a.type === 'land');
    if (lands.length) {
      const l = ai.pickLand(g, p, lands);
      const M = manaLeft(g, p) + (l.card.def.etbTapped ? 0 : 1);
      const unlock = p.hand.filter(c => !c.def.isLand && c.def.cmc === M).map(c => b(c.name));
      const why = [once('land', `Your one land a turn is free, like your Normal Summon, and every land is mana for the rest of the game.`, 2)];
      if (unlock.length) why.push(`It brings you to ${M} mana, exactly enough for ${unlock.slice(0, 2).join(' or ')} this turn.`);
      else if (M > 0) why.push(`It brings you to ${M} mana this turn.`);
      const need = {}; p.hand.forEach(h => { if (!h.def.isLand) ['W', 'U', 'B', 'R', 'G'].forEach(k => need[k] = (need[k] || 0) + (h.def.cost[k] || 0)); });
      const names = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
      const helps = (l.card.def.landColors || []).filter(k => need[k]);
      if (helps.length && lands.length > 1) why.push(`Out of your lands, it makes the ${helps.map(k => names[k]).join('/')} mana your hand needs most.`);
      if (l.card.def.etbTapped) why.push(`It enters tapped, so it won't help until next turn.`);
      return { html: `${bc.html}<br><b>Best move: play ${esc(l.card.name)}.</b><br>${list(why)}`, ids: [l.card.id], rec: 'land', card: l.card };
    }
    const canAtk = g.step === 'main1' && p.battlefield.some(c => g.canAttackWith(c));
    if (bc.lethal) return { html: `${bc.html}<br><b>Best move: press ⚔ To Battle and attack with everything.</b><br>Don't give them another turn: winning now beats any card you could cast.`, ids: [], rec: 'lethal' };
    const scored = acts.filter(a => a.type !== 'land').map(a => ({ a, s: ai.scoreAction(g, p, a, ctx) })).sort((x, y) => y.s - x.s);
    const warn = [];
    for (const { a } of scored) {
      const loss = ai.selfLoss(g, p, a);
      if (!loss) continue;
      if (loss >= p.life) warn.push(`don't use ${b(a.card.name)}: it costs ${loss} life and you only have ${p.life}`);
      else if (p.life - loss <= bc.cb.dmg) warn.push(`avoid ${b(a.card.name)} for now: paying ${loss} life would leave you at ${p.life - loss}, in range of their attack (${bc.cb.dmg})`);
    }
    const warnHtml = warn.length ? `<br>⚠ ${[...new Set(warn)].slice(0, 2).join('; ')}.` : '';
    if (scored.length && scored[0].s > 0) {
      const a = scored[0].a, d = a.card.def;
      const verb = a.type === 'cast' ? 'cast' : a.type === 'activate' || a.type === 'handActivate' || a.type === 'gyActivate' ? 'use' : a.type;
      const alt = scored.find(x => x.s > 0 && x.a.card !== a.card);
      let why = [];
      // Play order: a creature that can't attack this turn is usually best cast after combat
      const cands = p.battlefield.filter(c => g.canAttackWith(c));
      if (g.step === 'main1' && cands.length && a.type === 'cast' && d.isCreature && !d.kw.has('haste')) {
        const now = ai.planAttack(g, p, cands);
        const then = withTemp(g, p, a.card, () => ai.planAttack(g, p, cands));
        const etbHits = d.abilities.some(x => x.trig === 'etb' && x.target);
        if (then.length > now.length) why.push(`<b>Order:</b> cast it <i>before</i> combat. With it at home as a blocker, it becomes safe to attack with ${then.filter(c => !now.includes(c)).map(c => esc(c.name)).join(', ')} too.`);
        else if (now.length && !etbHits && !bc.danger) {
          const r = creatureReasons(g, p, a, ai, bc).filter(x => !x.startsWith('Summoning'));
          return { html: `${bc.html}<br><b>Best move: attack first, then cast ${esc(d.name)} after combat.</b><br>${list([
            `It can't attack this turn anyway (summoning sickness), and it isn't needed to make your attack safe.`,
            `Waiting until Main Phase 2 hides it from your opponent while they decide how to block, and your untapped mana makes them worry about a trick (like keeping a card face-down).`,
            ...r.slice(0, 2)])}<br><i>Press ⚔ To Battle now; I'll remind you to cast it after combat.</i>${warnHtml}`, ids: [], rec: 'attackFirst', card: a.card, act: a, score: scored[0].s };
        }
      }
      if (a.type === 'cast' && d.isCreature) why = why.concat(creatureReasons(g, p, a, ai, bc));
      else if (a.type === 'cast' && !d.isPermanent && g.castTargetSpec(a.card)) {
        const effs = (d.spell && d.spell.effects) || [];
        const bt = ai.bestTargetValue(g, p, g.castTargetSpec(a.card), a.card, effs);
        const rr = removalReasons(g, p, a, ai, bc, bt.t);
        why = why.concat(rr.length ? rr : [reasonFor(g, p, a, ai)]);
      } else {
        const base = reasonFor(g, p, a, ai);
        why.push(base.replace(/ It costs \d+ of your \d+ available mana\./, ''));
        const effs = (d.spell && d.spell.effects) || [];
        if (effs.some(e => e.e === 'draw')) why.push(bc.race.role === 'control' ? `Their attack is under control (${bc.cb.dmg} damage at most), so this is a safe moment to refill your hand.` : `Nothing better to do with the mana, and more cards means more answers later.`);
      }
      if (bc.danger && !d.isCreature && !why.some(x => /drops from/.test(x))) why.push(`Most importantly, it helps you survive their next attack.`);
      const loss = ai.selfLoss(g, p, a);
      if (loss) why.push(`It costs ${loss} life (you'd be at ${p.life - loss}), which is still safe.`);
      why.push(manaLine(g, p, a, acts, ai, ctx));
      const wn = whyNot(g, p, a, alt && alt.a, ai, bc);
      if (wn && !(manaLine(g, p, a, acts, ai, ctx).includes(alt && alt.a.card.name))) why.push(`<b>Why not ${esc(alt.a.card.name)}?</b> ${wn}`);
      return { html: `${bc.html}<br><b>Best move: ${verb} ${esc(d.name)}.</b><br>${list(why)}${warnHtml}${tap}`, ids: [a.card.id], rec: 'cast', card: a.card, act: a, score: scored[0].s };
    }
    return { html: `${bc.html}<br>${stuck(g, p, acts, ai, bc, canAtk).html}${warnHtml}`, ids: [], rec: 'none' };
  }

  // Nothing worth casting: explain why, what's coming, and what to do next turn
  function stuck(g, p, acts, ai, bc, canAtk) {
    const list = arr => arr.filter(Boolean).map(x => `• ${x}`).join('<br>');
    const myCre = p.battlefield.filter(c => g.isCreature(c));
    const lands = p.battlefield.filter(c => c.def.isLand);
    const tapped = lands.filter(c => c.tapped).length;
    const M = manaLeft(g, p);
    const spells = p.hand.filter(c => !c.def.isLand);
    const castable = new Set(acts.filter(a => a.type === 'cast').map(a => a.card));
    const pricey = spells.filter(c => !castable.has(c)).sort((x, y) => x.def.cmc - y.def.cmc);
    const lines = [];
    let head;
    if (canAtk) { head = `press <b>⚔ To Battle</b> to see the attack plan`; lines.push(`Nothing in your hand improves the board right now, so your attack is the best use of this turn.`); }
    else {
      head = 'press <b>End Turn</b>';
      if (!myCre.length) lines.push(`You have no creatures on the battlefield, so there's nothing to attack with${bc.cb.attackers.length ? ' and nothing to block with' : ''}.`);
      else if (g.step === 'main1') lines.push(`Your creatures can't attack this turn (they're tapped or just arrived).`);
    }
    // why nothing can be cast
    if (pricey.length && !castable.size) {
      let m = `You have <b>${M}</b> mana available`;
      if (tapped) m += ` (${tapped} of your ${lands.length} lands are already tapped this turn)`;
      else m += ` from ${lands.length} land${lands.length === 1 ? '' : 's'}`;
      m += `, and your cheapest spell, ${b(pricey[0].name)}, costs ${pricey[0].def.cmc}. So there's nothing you can cast right now.`;
      lines.push(m);
    } else if (castable.size) {
      const notes = holdNotes(g, p, acts);
      if (notes.length) lines.push(`Holding back is right here: ${notes.join('; ')}.`);
    }
    // honest read when their next attack is lethal
    const inst = p.hand.filter(c => c.def.isInstant && !c.def.isLand && c.def.cmc <= M + tapped);
    if (bc.cb.lethal) {
      const how = bc.cb.cmdHit && bc.cb.dmg < p.life ? cmdLine(bc.cb) : `their creatures can deal ${bc.cb.dmg} and you have ${p.life} life`;
      lines.push(`<b>Honest read:</b> next turn ${how}, and nothing you can cast right now stops it. ${inst.length ? `Your best hope is ${b(inst[0].name)}: you can cast it during their turn.` : `Your outs are the cards you draw: a cheap blocker, removal, or a way to gain life.`}`);
    }
    // plan for next turn
    const nextM = M + tapped + (p.hand.some(c => c.def.isLand) ? 1 : 0);
    const effsOf = c => (c.def.spell && c.def.spell.effects) || [];
    const role = c => {
      const e = effsOf(c), d = c.def;
      if (e.some(x => x.e === 'wrath')) return [10, `wipes the board, and they have far more creatures than you`];
      if (!d.isCreature && !d.isPermanent && c.def.spell && c.def.spell.target && e.some(x => ['destroy', 'exile', 'damage', 'bounce'].includes(x.e))) return [8, `removes one of their attackers`];
      if (d.isCreature && bc.cb.attackers.length) return [6 + Math.min(3, d.toughness || 0) * 0.5, `gives you a ${d.power}/${d.toughness} blocker`];
      if (d.abilities.some(a => a.mana) || e.some(x => ['addMana', 'searchLand', 'cultivate', 'treasure'].includes(x.e))) return [bc.danger ? 3 : 7, `adds mana, so your bigger cards come sooner`];
      if (d.isCreature) return [5, `adds a ${d.power}/${d.toughness} to your board`];
      return [2, `adds value`];
    };
    const plan = spells.filter(c => c.def.cmc <= nextM && !c.def.isInstant).map(c => ({ c, r: role(c) })).sort((x, y) => y.r[0] - x.r[0]);
    if (plan.length) {
      const first = plan[0];
      const also = plan.slice(1).filter(x => x.c.def.cmc <= nextM - first.c.def.cmc)[0];
      lines.push(`<b>Next turn:</b> ${p.hand.some(c => c.def.isLand) ? 'play a land, then ' : ''}you'll have about ${nextM} mana. Cast ${b(first.c.name)} first: it ${first.r[1]}.${also ? ` You'd still have mana for ${b(also.c.name)}.` : ''}`);
    } else if (pricey.length) {
      lines.push(`<b>Next turn:</b> you'll have about ${nextM} mana, still short of ${b(pricey[0].name)} (${pricey[0].def.cmc}). You need to draw a land.`);
    }
    // the lesson: mana screw
    const myTurns = Math.ceil(g.turn / 2);
    if (myTurns >= 4 && lands.length < Math.min(myTurns, 6) - 1 && !p.hand.some(c => c.def.isLand)) {
      const l = once('screw', `<b>Lesson, mana screw:</b> after about ${myTurns} turns you only have ${lands.length} land${lands.length === 1 ? '' : 's'}, so your hand is stuck, like holding high-Level monsters with nothing to Tribute. To avoid it, mulligan opening hands with fewer than 3 lands, and play cheap mana makers like ${p.hand.find(c => c.def.abilities.some(a => a.mana)) ? esc(p.hand.find(c => c.def.abilities.some(a => a.mana)).name) : 'Mind Stone'} as early as you can.`, 2);
      if (l) lines.push(l);
    }
    return { html: `<b>Best move: ${head}.</b><br>${list(lines)}` };
  }

  async function attack(g, p, cands) {
    const ai = quietAI(); const o = g.opp(p);
    const rec = await ai.declareAttackers(g, p, cands);
    const held = ai.lastHeld || [];
    const allIn = rec.length > 0 && ai.lethalOnBoard(g, p, rec);
    const blockers = o.battlefield.filter(c => g.canBlockWith(c));
    const lines = cands.map(a => {
      const can = blockers.filter(x => g.canBlock(x, a));
      const killers = can.filter(x => !ai.survives(g, a, x));
      if (rec.includes(a)) {
        if (!can.length) return `⚔ ${b(a.name)}: nothing of theirs can block it${g.has(a, 'flying') ? ' (Flying)' : ''}, so it's a free Direct Attack.`;
        if (!killers.length) return `⚔ ${b(a.name)}: none of their blockers can destroy it, so attacking is safe.`;
        return `⚔ ${b(a.name)}: if they block with ${esc(killers[0].name)}, it's a fair trade.`;
      }
      if (held.includes(a)) { const cb = ai.crackBack(g, p, rec.concat(a)); return `🛡 ${b(a.name)} stays home as a blocker: if it attacks too, ${threatText(cb, p)}.`; }
      if (killers.length) return `🛡 ${b(a.name)} stays home: their ${esc(killers[0].name)} (${stats(g, killers[0])}) would block and destroy it for nothing.`;
      return `🛡 ${b(a.name)} stays home: attacking would just lose it.`;
    });
    const dmg = rec.reduce((s, c) => s + Math.max(0, g.power(c)), 0);
    const head = rec.length ? `<b>Best move: attack with ${rec.map(c => esc(c.name)).join(', ')}.</b>${allIn ? ' That\'s lethal: they can\'t block enough to survive!' : ` Up to ${dmg} damage if unblocked (they're at ${o.life}).`}` : '<b>Best move: don\'t attack this turn.</b>';
    const cb = ai.crackBack(g, p, rec);
    const safety = allIn ? '' : !cb.attackers.length ? '<br>They have no creatures to hit back with.' : cb.lethal ? `<br>⚠ Even holding back, ${threatText(cb, p)}. Look for blockers or removal after combat.` : !cb.dmg ? `<br>The creatures staying home can block everything they have, so you're safe.` : p.life - cb.dmg <= 3 ? `<br>⚠ Their counterattack could still deal ${cb.dmg} (you'd be at ${p.life - cb.dmg}). Cast blockers after combat if you can.` : `<br>After this, their counterattack could deal about ${cb.dmg} (you'd be at ${p.life - cb.dmg}). That's safe.`;
    return { html: `${head}<br>${lines.join('<br>')}${safety}<br><i>Remember: attacking taps them, so they can't block on the opponent's turn.</i>`, ids: rec.map(c => c.id), attackers: rec, allIn, lines: cands.map((c, i) => [c, lines[i]]) };
  }

  async function block(g, p, attackers, possible) {
    const ai = quietAI();
    const rec = await ai.declareBlockers(g, p, attackers, possible);
    const blocked = new Set(rec.map(x => x[1]));
    const pw = a => Math.max(0, g.power(a)) * (g.has(a, 'double strike') ? 2 : 1);
    const unblocked = attackers.filter(a => !blocked.has(a)).reduce((s, a) => s + pw(a), 0);
    const cmdNotes = attackers.filter(a => a.isCommander && !blocked.has(a)).map(a => {
      const tot = ((p.cmdDamage || {})[a.id] || 0) + pw(a);
      return tot >= 21 ? `⚠ ${b(a.name)} is unblocked and would reach <b>${tot}/21</b> commander damage: that defeats you! ${CMD_RULE}` : `${b(a.name)} is your opponent's commander: this hit brings its commander damage to <b>${tot}/21</b>.`;
    });
    const cmdBlocked = attackers.filter(a => a.isCommander && blocked.has(a) && ((p.cmdDamage || {})[a.id] || 0) + pw(a) >= 21);
    const lines = rec.map(([bl, at]) => {
      const kills = ai.kills(g, bl, at), lives = ai.survives(g, bl, at);
      if (kills && lives) return `🛡 ${b(bl.name)} blocks ${b(at.name)}: it destroys the attacker and survives. A perfect block.`;
      if (lives) return `🛡 ${b(bl.name)} blocks ${b(at.name)}: it survives and stops the damage.`;
      if (kills) return `🛡 ${b(bl.name)} blocks ${b(at.name)}: both are destroyed, a trade in your favor.`;
      if (cmdBlocked.includes(at)) return `🛡 ${b(bl.name)} chump-blocks ${b(at.name)}: it will be destroyed, but that hit would have been your 21st point of commander damage.`;
      return `🛡 ${b(bl.name)} chump-blocks ${b(at.name)}: it will be destroyed, but it keeps you alive.`;
    });
    const head = rec.length ? '<b>Best move: block like this.</b>' : '<b>Best move: don\'t block.</b>';
    const dead = unblocked >= p.life || cmdNotes.some(x => x.startsWith('⚠'));
    const why = rec.length ? '' : dead ? '<br>⚠ None of your creatures can stop this.' : '<br>None of your creatures wins these fights, and you can afford the damage.';
    return { html: `${head}${why}<br>${lines.join('<br>')}${lines.length ? '<br>' : ''}You'll take <b>${unblocked}</b> damage (life ${p.life} → ${p.life - unblocked}).${cmdNotes.length ? '<br>' + cmdNotes.join('<br>') : ''}`, ids: rec.map(x => x[0].id), blocks: rec, unblocked, dead };
  }

  async function respond(g, p, acts) {
    const ai = quietAI();
    const act = await ai.chooseAction(g, p, { main: false, step: g.step });
    const top = g.stack[g.stack.length - 1];
    if (act && act.type !== 'pass') {
      const why = top && act.card.def.spell && (act.card.def.spell.effects || []).some(e => e.e === 'counter') ? `Counter ${b(top.card ? top.card.name : 'it')} before it resolves, like chaining Magic Jammer.` : act.forceTarget ? `Use it on ${b(act.forceTarget.name)} right now; the timing is perfect.` : reasonFor(g, p, act, ai);
      return { html: `<b>Best move: ${esc(act.card.name)}.</b><br>${why}`, ids: [act.card.id], act };
    }
    return { html: `<b>Best move: Pass.</b><br>${top ? 'Nothing you have is worth spending on this. Save your cards for a bigger moment.' : 'Save your instants for a better moment.'}`, ids: [] };
  }

  function target(g, p, spec, legal, src, item) {
    const ai = quietAI();
    const t = ai.pickTarget(g, p, spec, legal, src, item);
    if (!t) return null;
    const name = t.isPlayer ? (t === p ? 'yourself' : t.name + "'s face") : t.isStackItem ? (t.card ? t.card.name : 'that ability') : t.name;
    return { html: `<b>Best target: ${esc(name)}.</b>${t.isPlayer ? '' : t.zone === 'battlefield' ? ` (${stats(g, t)})` : ''}`, ids: t.isPlayer || t.isStackItem ? [] : [t.id], target: t };
  }

  // helpers for the post-game Battle Review
  const score = (g, p, a) => { try { return quietAI().scoreAction(g, p, a, { main: true, step: g.step }); } catch (e) { return 0; } };
  const lethal = (g, p, list) => { try { return quietAI().lethalOnBoard(g, p, list); } catch (e) { return false; } };
  const fight = (g, bl, at) => { const ai = quietAI(); return { kills: ai.kills(g, bl, at), lives: ai.survives(g, bl, at) }; };
  window.Coach = { main, attack, block, respond, target, score, lethal, fight };
})();
