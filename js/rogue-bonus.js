// Foil and full-art cards of Rogue Planeswalker. Each carries one bonus.
// A special copy is stored under its own name: "Serra Angel✦sharp". Cards.def() understands those names, so deck lists,
// saves and the rules engine all work with them; on screen and in the rules the card is still called "Serra Angel".
(function () {
  const MARK = '✦';
  const base = key => { const i = String(key).indexOf(MARK); return i < 0 ? key : key.slice(0, i); };
  const bonusId = key => { const i = String(key).indexOf(MARK); return i < 0 ? '' : key.slice(i + MARK.length); };
  const spell = d => d.types.includes('instant') || d.types.includes('sorcery');
  const body = d => !!d.isCreature, other = d => !d.isCreature && !d.isLand;
  const has = (d, k) => d.kw.has(k);
  const buff = (p, t, kw) => d => { d.abilities.push({ static: 'selfPTif', gy: 0, p, t, kw: [] }); (kw || []).forEach(k => d.kw.add(k)); };
  const less = n => d => { d.costsLess = n; };
  // permanents do it when they enter, instants and sorceries when you cast them
  const trigger = (e, txt) => d => { const cast = spell(d); d.abilities.push({ trig: cast ? 'cast' : 'etb', effects: [e], text: `${cast ? 'When you cast this' : 'When this enters'}, ${txt}.` }); };
  const when = txt => d => `${spell(d) ? 'When you cast this' : 'When this enters'}, ${txt}.`;
  const grow = n => ({ id: 'grow' + n, full: true, name: 'Growing', tag: `+${n}/+${n}`, text: n < 3 ? `Gets +${n}/+${n}. Grows by +1/+1 each time you win a duel with it in your deck (up to +3/+3).` : 'Gets +3/+3. Fully grown!', ok: body, hidden: n > 1, do: buff(n, n) });

  // id, name, tag (shown on the card), text (what it does), ok (which cards can have it), do (how it changes the card)
  const LIST = [
    // foils: a small extra
    { id: 'sharp', name: 'Sharp', tag: '+1/+0', text: 'Gets +1/+0.', ok: body, do: buff(1, 0) },
    { id: 'sturdy', name: 'Sturdy', tag: '+0/+2', text: 'Gets +0/+2.', ok: body, do: buff(0, 2) },
    { id: 'swift', name: 'Swift', tag: 'Haste', text: 'Has haste: it can attack right away.', ok: d => body(d) && !has(d, 'haste') && !has(d, 'defender'), do: buff(0, 0, ['haste']) },
    { id: 'alert', name: 'Alert', tag: 'Vigilance', text: 'Has vigilance: attacking doesn\'t tap it.', ok: d => body(d) && !has(d, 'vigilance') && !has(d, 'defender'), do: buff(0, 0, ['vigilance']) },
    { id: 'charge', name: 'Charging', tag: 'Trample', text: 'Has trample: extra damage goes through blockers.', ok: d => body(d) && !has(d, 'trample') && d.power >= 3, do: buff(0, 0, ['trample']) },
    { id: 'cheap', name: 'Cheap', tag: '1 less mana', text: 'Costs {1} less to cast.', ok: d => !d.isLand && d.cost.generic >= 1, do: less(1) },
    { id: 'kind', name: 'Healing', tag: 'Gain 2 life', text: when('gain 2 life'), ok: () => true, do: trigger({ e: 'gain', n: 2 }, 'gain 2 life') },
    { id: 'sting', name: 'Stinging', tag: '1 damage', text: when('deal 1 damage to each opponent'), ok: other, do: trigger({ e: 'damageAll', n: 1, who: 'each opponent' }, 'it deals 1 damage to each opponent') },
    { id: 'seer', name: 'Seeing', tag: 'Scry 1', text: when('scry 1 (look at your top card; you may put it on the bottom)'), ok: () => true, do: trigger({ e: 'scry', n: 1 }, 'scry 1') },
    { id: 'gild', name: 'Gilded', tag: '+3 coins', text: 'Earn 3 more coins each time you win a duel with this in your deck.', ok: () => true, coins: 3, do() { } },
    // full art: rare, and clearly stronger
    { id: 'mighty', full: true, name: 'Mighty', tag: '+2/+2', text: 'Gets +2/+2.', ok: body, do: buff(2, 2) },
    grow(1), grow(2), grow(3),
    { id: 'winged', full: true, name: 'Winged', tag: 'Flying +1/+1', text: 'Gets +1/+1 and has flying.', ok: d => body(d) && !has(d, 'flying') && !has(d, 'defender'), do: buff(1, 1, ['flying']) },
    { id: 'vital', full: true, name: 'Vital', tag: 'Lifelink +1/+1', text: 'Gets +1/+1 and has lifelink: its damage also heals you.', ok: d => body(d) && !has(d, 'lifelink'), do: buff(1, 1, ['lifelink']) },
    { id: 'leader', full: true, name: 'Leading', tag: 'Team +1/+0', text: 'Your other creatures get +1/+0.', ok: body, do: d => d.abilities.push({ static: 'anthem', other: true, filter: null, color: null, p: 1, t: 0, kw: [] }) },
    { id: 'wise', full: true, name: 'Wise', tag: 'Draw a card', text: when('draw a card'), ok: d => !d.isLand, do: trigger({ e: 'draw', n: 1, who: 'you' }, 'draw a card') },
    { id: 'bargain', full: true, name: 'Bargain', tag: '2 less mana', text: 'Costs {2} less to cast.', ok: d => !d.isLand && d.cost.generic >= 2, do: less(2) },
    { id: 'ready', full: true, name: 'Ready', tag: 'Opening hand', text: 'Always starts in your opening hand.', ok: () => true, do: d => { d.startsInHand = true; } },
    { id: 'blaze', full: true, name: 'Blazing', tag: '3 damage', text: when('deal 3 damage to each opponent'), ok: other, do: trigger({ e: 'damageAll', n: 3, who: 'each opponent' }, 'it deals 3 damage to each opponent') },
    { id: 'haunt', full: true, name: 'Haunted', tag: '1/1 Spirit', text: when('create a 1/1 Spirit with flying'), ok: d => other(d), do: trigger({ e: 'token', n: 1, p: 1, t: 1, colors: ['W'], sub: ['Spirit'], kw: ['flying'] }, 'create a 1/1 white Spirit creature token with flying') },
    { id: 'rich', full: true, name: 'Golden', tag: '+8 coins', text: 'Earn 8 more coins each time you win a duel with this in your deck.', ok: d => d.isLand, coins: 8, do() { } }
  ];
  const BY = Object.fromEntries(LIST.map(b => [b.id, b]));
  const text = (b, d) => typeof b.text === 'function' ? b.text(d) : b.text;

  // build the special version of a card on top of the normal one
  const plainDef = Cards.def, plainRaw = Cards.raw, made = {};
  function def(key) {
    if (typeof key !== 'string' || !key.includes(MARK)) return plainDef(key);
    if (made[key]) return made[key];
    const d = plainDef(base(key)), b = BY[bonusId(key)];
    if (!d || !b) return d;
    const x = Object.assign({}, d, { key, finish: b.full ? 'full' : 'foil', kw: new Set(d.kw), abilities: d.abilities.slice(), _rating: null });
    x.bonus = { id: b.id, name: b.name, tag: b.tag, text: text(b, d) };
    b.do(x);
    return made[key] = x;
  }
  Cards.def = def;
  Cards.raw = key => plainRaw(typeof key === 'string' ? base(key) : key);

  const pick = a => a[Math.floor(Math.random() * a.length)];
  // give a card a random bonus it can use; full = full art
  function upgrade(name, full) {
    const d = plainDef(base(name)); if (!d || d.basic) return name;
    const l = LIST.filter(b => !!b.full === !!full && !b.hidden && b.ok(d));
    return l.length ? base(name) + MARK + pick(l).id : name;
  }
  // a growing card after a win
  const grown = key => { const m = /^grow([12])$/.exec(bonusId(key)); return m ? base(key) + MARK + 'grow' + (+m[1] + 1) : key; };
  const coins = key => (BY[bonusId(key)] || {}).coins || 0;
  const finish = key => { const b = BY[bonusId(key)]; return b ? b.full ? 'full' : 'foil' : ''; };
  const label = key => ({ foil: 'Foil ', full: 'Full-art ' }[finish(key)] || '') + base(key);
  window.RogueBonus = { LIST, BY, base, bonusId, upgrade, grown, coins, finish, label, text };
})();
