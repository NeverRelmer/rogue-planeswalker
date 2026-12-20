// Deck Advisor: tells you whether adding a card is a good idea, and why.
(function () {
  const COLOR_NAME = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };

  function deckStats(deck) {
    const defs = deck.cards.map(n => Cards.def(n)).filter(Boolean);
    const nonland = defs.filter(d => !d.isLand);
    const roles = {};
    nonland.forEach(d => Cards.roles(d).forEach(r => roles[r] = (roles[r] || 0) + 1));
    const curve = {}; nonland.forEach(d => { const k = Math.min(7, d.cmc); curve[k] = (curve[k] || 0) + 1; });
    const colors = new Set(); nonland.forEach(d => d.colors.forEach(c => colors.add(c)));
    const types = {}; defs.forEach(d => d.subtypes.forEach(s => types[s] = (types[s] || 0) + 1));
    const counts = {}; deck.cards.forEach(n => counts[n] = (counts[n] || 0) + 1);
    const lands = defs.filter(d => d.isLand).length;
    const avg = nonland.length ? nonland.reduce((s, d) => s + d.cmc, 0) / nonland.length : 0;
    return { defs, nonland, roles, curve, colors, types, counts, lands, avg, size: deck.cards.length };
  }

  function evaluate(deck, name) {
    const d = Cards.def(name);
    if (!d) return { verdict: 'Unknown', score: 0, reasons: ['Card data not found.'] };
    const st = deckStats(deck);
    const cmdr = deck.format === 'commander' && deck.commander ? Cards.def(deck.commander) : null;
    const reasons = []; let score = 0; let illegal = false;
    const plus = (s, t) => { score += s; reasons.push({ good: true, t }); };
    const minus = (s, t) => { score -= s; reasons.push({ good: false, t }); };
    const note = t => reasons.push({ note: true, t });
    const big = deck.format === 'commander';

    // ---- legality ----
    const leg = d.raw.leg || {};
    if (big) {
      const ident = Decks.identity(deck);
      if (cmdr && !d.identity.every(c => ident.includes(c))) { illegal = true; minus(10, `Outside your commander's color identity (${d.identity.join('') || 'colorless'} vs ${ident.join('') || 'colorless'}). Like using a card your Deck Master isn't allowed to command.`); }
      if (!d.basic && (st.counts[name] || 0) >= 1) { illegal = true; minus(10, 'Commander is singleton: you already have a copy. Only basic lands can have duplicates.'); }
      if (leg.commander === 'banned') { illegal = true; minus(10, 'Banned in Commander (Forbidden, like a card on the Forbidden list).'); }
    } else {
      if (!d.basic && (st.counts[name] || 0) >= 4) { illegal = true; minus(10, 'Max 4 copies of a card in a 60-card deck (YGO allowed 3).'); }
      if (leg.standard === 'not_legal') note('Not legal in real Standard tournaments right now — fine for casual play here.');
      if (leg.standard === 'banned') note('Banned in real Standard.');
    }

    // ---- quality ----
    const r = Cards.rate(d);
    if (!d.isLand) {
      if (r >= 7.5) plus(3, `Very efficient for ${d.cmc} mana (rating ${r}/10).`);
      else if (r >= 5.5) plus(1.5, `Solid card for its cost (rating ${r}/10).`);
      else if (r < 3.5) minus(1.5, `Below average for ${d.cmc} mana (rating ${r}/10). There are usually stronger options.`);
      if (big && d.raw.edh && d.raw.edh < 400) plus(1.5, `A Commander staple (EDHREC rank #${d.raw.edh}) — it’s in tons of decks.`);
      else if (big && d.raw.edh && d.raw.edh > 12000) note(`Rarely played in Commander (EDHREC rank #${d.raw.edh}).`);
    }

    // ---- colors ----
    if (!d.isLand && st.colors.size && d.colors.length) {
      const newCols = d.colors.filter(c => !st.colors.has(c));
      if (newCols.length && !big) minus(2.5, `Adds a new color (${newCols.map(c => COLOR_NAME[c]).join(', ')}). Every extra color makes your mana less reliable — like needing a specific Tribute you may not draw.`);
      else if (!newCols.length) plus(0.5, 'Matches your deck’s colors.');
    }
    if (d.isLand) {
      const target = big ? 37 : (deck.cards.length >= 55 ? 24 : Math.round(deck.cards.length * 0.4));
      if (st.lands >= target + 2) minus(2, `You already have ${st.lands} lands. More risks “flooding” (drawing lands instead of action).`);
      else if (st.lands < target - 3) plus(2, `You need more lands (${st.lands} now, aim for ~${target}).`);
      if (!d.basic && d.landColors.length > 1) {
        const fixes = d.landColors.filter(c => st.colors.has(c));
        if (fixes.length >= 2) plus(1.5, 'Dual land that makes two of your colors — great mana fixing.');
        else if (!fixes.length && st.colors.size) minus(1.5, 'This land doesn’t make any of your colors.');
      }
      if (d.etbTapped) note('Enters tapped: slows you down by a turn when played.');
    }

    // ---- curve ----
    if (!d.isLand) {
      const high = Object.entries(st.curve).filter(([k]) => +k >= 6).reduce((s, [, v]) => s + v, 0);
      const low = Object.entries(st.curve).filter(([k]) => +k <= 2).reduce((s, [, v]) => s + v, 0);
      const limitHigh = big ? 14 : 6;
      if (d.cmc >= 6 && high >= limitHigh) minus(2, `Your deck is already top-heavy (${high} cards at 6+ mana). Too many “boss monsters” means slow starts.`);
      if (d.cmc <= 2 && low < (big ? 12 : 10)) plus(1.5, 'Cheap card — your curve needs more early plays.');
      if (d.cmc >= 7 && !big) minus(1, '7+ mana is very expensive for a 60-card deck.');
    }

    // ---- roles ----
    const roles = Cards.roles(d);
    const want = big ? { ramp: 10, draw: 10, removal: 8, sweeper: 2 } : { removal: 6, draw: 4 };
    for (const [role, n] of Object.entries(want)) {
      if (!roles.has(role)) continue;
      const have = st.roles[role] || 0;
      const label = { ramp: 'ramp (extra mana)', draw: 'card draw', removal: 'removal', sweeper: 'board wipes' }[role];
      if (have < n) plus(2, `Fills a need: you have ${have} ${label}; good decks run ~${n}.` + (role === 'draw' ? ' (Pot of Greed energy!)' : role === 'removal' ? ' (Your Trap Hole / Fissure.)' : ''));
      else if (have >= n + 4) note(`You already have plenty of ${label} (${have}).`);
    }
    if (roles.has('counter') && !st.colors.has('U') && !big) note('Counterspells need blue mana.');

    // ---- synergy ----
    const tribal = d.subtypes.filter(s => st.types[s] >= 3 && !['Human', 'Soldier', 'Warrior', 'Wizard'].includes(s));
    if (tribal.length && d.isCreature) plus(1.5, `Tribal synergy: you have ${st.types[tribal[0]]} other ${tribal[0]}s.`);
    const anthems = st.defs.filter(x => x.abilities.some(a => a.static === 'anthem' && a.filter && d.subtypes.some(s => s.toLowerCase() === a.filter || s.toLowerCase() + 's' === a.filter)));
    if (anthems.length) plus(1.5, `Gets buffed by your ${anthems[0].name}.`);
    if (roles.has('recursion') && ((st.roles['self-mill'] || 0) >= 2 || st.nonland.filter(x => x.isCreature).length >= 15)) plus(1.5, 'Graveyard synergy: you have lots of creatures/self-mill to bring back (Monster Reborn deck!).');
    if (roles.has('self-mill') && (st.roles.recursion || 0) >= 3) plus(1.5, `Fuels your ${st.roles.recursion} reanimation/recursion cards.`);
    if ((d.isEquipment || d.isAura) && st.nonland.filter(x => x.isCreature).length < (big ? 20 : 12)) minus(1.5, 'Equipment/Auras need creatures to work, and your deck is light on them.');
    if (roles.has('tokens') && st.defs.some(x => x.abilities.some(a => a.static === 'anthem'))) plus(1, 'Tokens + your anthem effects = a strong team (like Scapegoat with a United We Stand).');
    if (cmdr) {
      const rean = cmdr.abilities.find(a => a.target && a.target.kind === 'gycard');
      if (rean && d.isCreature && rean.target.powerMax != null) {
        if ((d.power || 0) <= rean.target.powerMax) plus(2, `${cmdr.name.split(',')[0]} can bring this back (power ${d.power} ≤ ${rean.target.powerMax}).`);
        else note(`${cmdr.name.split(',')[0]} can’t revive this one (power ${d.power} > ${rean.target.powerMax}), but other reanimation can.`);
      }
      if (cmdr.subtypes.some(s => d.subtypes.includes(s)) && d.isCreature && !['Human'].includes(d.subtypes[0])) plus(1, `Shares a creature type with your commander.`);
    }

    // ---- simulation support ----
    if (d.support === 'partial') { minus(0.5, 'Heads up: part of this card’s text isn’t simulated in this app (see the card’s notes).'); }

    let verdict;
    if (illegal) verdict = 'Illegal';
    else if (score >= 5) verdict = 'Great pick';
    else if (score >= 2.5) verdict = 'Good pick';
    else if (score >= 0.5) verdict = 'Okay';
    else if (score >= -2) verdict = 'Questionable';
    else verdict = 'Poor fit';
    return { verdict, score: Math.round(score * 10) / 10, reasons, illegal };
  }

  // Overall deck health check
  function checkDeck(deck) {
    const st = deckStats(deck);
    const big = deck.format === 'commander';
    const issues = []; const good = [];
    const want = big ? 100 : 60;
    if (big) {
      const total = st.size + (deck.commander ? 1 : 0) + (deck.partner ? 1 : 0);
      if (!deck.commander) issues.push('Pick a commander (a legendary creature).');
      if (total !== 100) issues.push(`Commander decks are exactly 100 cards including the commander (you have ${total}).`);
      const dup = Object.entries(st.counts).filter(([n, c]) => c > 1 && !(Cards.def(n) || {}).basic);
      if (dup.length) issues.push('Duplicates not allowed: ' + dup.map(x => x[0]).join(', '));
      if (deck.commander) { const ident = Decks.identity(deck); const off = st.defs.filter(d => !d.identity.every(c => ident.includes(c))); if (off.length) issues.push('Outside color identity: ' + [...new Set(off.map(d => d.name))].join(', ')); }
    } else {
      if (st.size < 60) issues.push(`Need at least 60 cards (you have ${st.size}).`);
      const over = Object.entries(st.counts).filter(([n, c]) => c > 4 && !(Cards.def(n) || {}).basic);
      if (over.length) issues.push('More than 4 copies: ' + over.map(x => x[0]).join(', '));
    }
    const landTarget = big ? [34, 39] : [21, 26];
    const scaled = big ? st.lands : Math.round(st.lands * 60 / Math.max(st.size, 1));
    if (st.size >= want * 0.8) {
      if (scaled < landTarget[0]) issues.push(`Low land count (${st.lands}). Aim for ${landTarget[0]}–${landTarget[1]}.`);
      else if (scaled > landTarget[1]) issues.push(`High land count (${st.lands}). Aim for ${landTarget[0]}–${landTarget[1]}.`);
      else good.push(`Land count looks right (${st.lands}).`);
    }
    if (st.avg > (big ? 3.8 : 3.4)) issues.push(`Average mana value is high (${st.avg.toFixed(2)}). Add cheaper cards.`);
    else if (st.nonland.length) good.push(`Average mana value ${st.avg.toFixed(2)}.`);
    if ((st.roles.removal || 0) < (big ? 6 : 4)) issues.push(`Only ${st.roles.removal || 0} removal spells — you may struggle against big threats.`);
    if (big && (st.roles.ramp || 0) < 8) issues.push(`Only ${st.roles.ramp || 0} ramp cards; Commander decks like ~10.`);
    if ((st.roles.draw || 0) < (big ? 6 : 2)) issues.push(`Little card draw (${st.roles.draw || 0}).`);
    if (!big && st.colors.size > 3) issues.push(`${st.colors.size} colors in a 60-card deck is hard to cast consistently.`);
    return { stats: st, issues, good };
  }

  window.Advisor = { evaluate, checkDeck, deckStats };
})();
