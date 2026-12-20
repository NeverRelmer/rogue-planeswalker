// Menu screens: home, academy, ladder, duel setup.
(function () {
  const { $, el, esc, store, settings, cardEl, modal, ask, toast, screens } = UI;
  const art = n => { const r = Cards.raw(n); return r && r.art ? `url('${r.art}')` : 'none'; };
  const pips = cols => (cols || '').split('').map(c => `<span class="pip ${c}"></span>`).join('');
  const deckColors = d => { if (d.colors) return d.colors; const s = new Set(); (d.commander ? [d.commander] : d.cards).forEach(n => { const x = Cards.def(n); if (x) (d.commander ? x.identity : x.colors).forEach(c => s.add(c)); }); return ['W', 'U', 'B', 'R', 'G'].filter(c => s.has(c)).join(''); };
  const deckArt = d => d.commander || (d.cards.find(n => { const x = Cards.def(n); return x && x.isCreature && x.cmc >= 3; }) || d.cards[0]);

  screens.home = s => {
    const lad = store.get('ladder', {}); const les = store.get('lessons', {});
    const beaten = LADDER.filter(l => lad[l.id]).length;
    s.innerHTML = `
      <div class="hero"><h1>MTG Duel Academy</h1><p>Learn Magic: The Gathering the way you learned to duel — with Yu-Gi-Oh! comparisons every step of the way.</p></div>
      <div class="tiles">
        <div class="tile feature" data-go="academy"><div class="bgart" style="background-image:${art('Serra Angel')}"></div><div class="ico">🎓</div><h3>Academy — Start Here</h3><p>Pick any lesson: mana, phases, combat, the stack (it’s the Chain!), graveyard tricks, Commander… Each ends with a hands-on puzzle. ${Object.keys(les).length}/${LESSONS.filter(l => l.practice).length} puzzles cleared.</p></div>
        <div class="tile" data-go="guided"><div class="bgart" style="background-image:${art('Grizzly Bears')}"></div><div class="ico">🧭</div><h3>Training Duel</h3><p>A full, easy game with the Coach explaining every phase and decision.</p></div>
        <div class="tile" data-go="ladder"><div class="bgart" style="background-image:${art('Shivan Dragon')}"></div><div class="ico">🏆</div><h3>Duel Ladder</h3><p>Nine opponents, each tougher than the last. ${beaten}/${LADDER.length} defeated.</p></div>
        <div class="tile rogue" data-go="rogue"><div class="bgart" style="background-image:${art("Cloud, Planet's Champion")}"></div><div class="ico">🧭</div><h3>Rogue Planeswalker</h3><p>Roguelike runs: open boosters, build a deck from what you find, collect relics and beat the bosses. Your life carries over!</p></div>
        <div class="tile" data-go="setup:standard"><div class="bgart" style="background-image:${art('Lightning Bolt')}"></div><div class="ico">⚔️</div><h3>Standard Duel</h3><p>60-card decks, 20 life. Choose your deck, opponent and difficulty.</p></div>
        <div class="tile" data-go="setup:commander"><div class="bgart" style="background-image:${art('Terra, Herald of Hope')}"></div><div class="ico">👑</div><h3>Commander Duel</h3><p>100-card singleton with a Deck Master. Bring your Revival Trance deck!</p></div>
        <div class="tile" data-go="builder"><div class="bgart" style="background-image:${art('Sol Ring')}"></div><div class="ico">🧰</div><h3>Deck Builder</h3><p>Mix and match any of 32,596 cards or start from one of 826 official precons, save decks, and get advice on every card you add.</p></div>
        <div class="tile" data-go="glossary"><div class="bgart" style="background-image:${art('Counterspell')}"></div><div class="ico">📖</div><h3>Glossary</h3><p>${GLOSSARY.length} terms with Yu-Gi-Oh! equivalents. Also available any time from the top bar.</p></div>
      </div>`;
    s.querySelectorAll('[data-go]').forEach(t => t.onclick = () => {
      const g = t.dataset.go;
      if (g === 'glossary') return UI.openGlossary();
      if (g === 'guided') return startGuided();
      if (g.startsWith('setup:')) return UI.go('setup', { format: g.slice(6) });
      UI.go(g);
    });
  };

  function startGuided() {
    const me = Decks.fromPreset('monster-mash'), op = Decks.fromPreset('monster-mash');
    UI.startBattle({ guided: true, format: 'standard', aiLevel: 1, me: { name: 'You', cards: me.cards }, opp: { name: 'Pip the Apprentice', title: 'Training partner', avatar: '🧒', cards: op.cards } });
  }

  // ---------- Academy ----------
  screens.academy = (s, openId) => {
    const done = store.get('lessons', {});
    s.innerHTML = `<div class="section-title"><h2>🎓 Academy</h2><span class="muted">Choose any stage to learn — in any order. Each lesson compares MTG to classic Yu-Gi-Oh!</span><div class="spacer"></div><button class="btn" id="gl">📖 Glossary</button><button class="btn gold" id="tr">🧭 Training Duel</button></div><div class="lessons"></div>`;
    const list = $('.lessons', s);
    LESSONS.forEach((l, i) => {
      const t = el('div', 'lesson' + (done[l.id] ? ' done' : ''), `<span class="n">Stage ${i + 1}</span><div class="ico">${l.icon}</div><h4>${esc(l.title)}</h4><div class="muted" style="font-size:13px">${esc(l.sub)}</div><div class="muted" style="font-size:12px;margin-top:6px">${l.slides.length} pages${l.practice ? ' · 🎯 practice puzzle' : ''}</div>`);
      t.onclick = () => openLesson(s, l);
      list.appendChild(t);
    });
    $('#gl', s).onclick = () => UI.openGlossary();
    $('#tr', s).onclick = startGuided;
    if (openId) { const l = LESSONS.find(x => x.id === openId); if (l) openLesson(s, l, l.slides.length - 1); }
  };
  function openLesson(s, l, start = 0) {
    let i = start;
    const draw = () => {
      const sl = l.slides[i];
      s.innerHTML = `<div class="row"><button class="btn small" id="bk">← All lessons</button><div class="spacer"></div><span class="muted">${l.icon} ${esc(l.title)}</span></div>
        <div class="slide panel"><h2>${esc(sl.h)}</h2><div class="body">${sl.b}</div><div class="ygo-box"><span class="lbl">🃏 IN YU-GI-OH! TERMS</span>${sl.y}</div>
        <div class="dots">${l.slides.map((_, k) => `<span class="${k === i ? 'on' : ''}"></span>`).join('')}</div>
        <div class="row"><button class="btn" id="pv" ${i === 0 ? 'disabled' : ''}>← Back</button><div class="spacer"></div>${i === l.slides.length - 1 ? (l.practice ? `<button class="btn gold" id="pr">🎯 Practice: ${esc(PUZZLES[l.practice].title)}</button>` : '') + '<button class="btn" id="fin">Finish lesson ✔</button>' : '<button class="btn gold" id="nx">Next →</button>'}</div></div>`;
      $('#bk', s).onclick = () => UI.go('academy');
      const pv = $('#pv', s); if (pv) pv.onclick = () => { i--; draw(); };
      const nx = $('#nx', s); if (nx) nx.onclick = () => { i++; draw(); };
      const pr = $('#pr', s); if (pr) pr.onclick = () => UI.startPuzzle(l.practice, l.id);
      const fin = $('#fin', s); if (fin) fin.onclick = () => { if (!l.practice) { const d = store.get('lessons', {}); d[l.id] = true; store.set('lessons', d); } UI.go('academy'); };
    };
    draw();
  }

  // ---------- Ladder ----------
  screens.ladder = s => {
    const lad = store.get('ladder', {});
    s.innerHTML = `<div class="section-title"><h2>🏆 Duel Ladder</h2><span class="muted">Beat each duelist to unlock the next. Difficulty rises as you climb.</span></div><div class="ladder"></div>`;
    const box = $('.ladder', s);
    LADDER.forEach((l, i) => {
      const open = i === 0 || lad[LADDER[i - 1].id];
      const d = PRESET_DECKS.find(x => x.id === l.deck);
      const r = el('div', 'rung ' + (open ? 'open' : 'locked') + (lad[l.id] ? ' beaten' : ''), `
        <div class="ava">${l.avatar}</div>
        <div style="flex:1"><div style="font-family:Cinzel,serif;font-size:19px;font-weight:800">${esc(l.name)} <span class="muted" style="font-size:13px;font-family:Inter">· ${esc(l.title)}</span></div>
        <div class="muted" style="font-size:13px;font-style:italic">“${esc(l.quote)}”</div>
        <div class="row" style="margin-top:6px;gap:8px"><span class="chip">${pips(d.colors)} ${esc(d.name)}</span><span class="lvl">AI level ${l.ai}</span></div></div>
        <div style="text-align:right"><div class="muted" style="font-size:12px">Rank ${i + 1}</div><div class="stars">${lad[l.id] ? '★'.repeat(lad[l.id]) + '☆'.repeat(3 - lad[l.id]) : open ? 'Ready' : '🔒'}</div></div>`);
      if (open) r.onclick = () => UI.go('setup', { format: 'standard', ladder: l });
      box.appendChild(r);
    });
  };

  // ---------- Duel setup ----------
  screens.setup = (s, arg = {}) => {
    const format = arg.format || 'standard';
    const lad = arg.ladder;
    const st = { format, my: store.get('lastDeck.' + format, null), opp: lad ? 'preset:' + lad.deck : null, level: lad ? lad.ai : store.get('lastLevel', 2), players: format === 'commander' && !lad ? store.get('lastPlayers', 2) : 2 };
    s.innerHTML = `<div class="section-title"><h2>${lad ? '🏆 ' + esc(lad.name) : format === 'commander' ? '👑 Commander Duel' : '⚔️ Standard Duel'}</h2>
      ${lad ? '' : `<div class="seg"><button data-f="standard" class="${format === 'standard' ? 'on' : ''}">Standard (60)</button><button data-f="commander" class="${format === 'commander' ? 'on' : ''}">Commander (100)</button></div>`}
      <div class="spacer"></div><button class="btn" id="bld">🧰 Edit decks</button><button class="btn gold" id="go">Start Duel ▶</button></div>
      <h3>Your deck</h3><div class="grid" id="mine"></div>${format === 'standard' ? '<h3 class="subhead">🃏 Put-together decks <span class="muted">themed decks built from mixed sets, like one a friend would bring</span></h3><div class="grid" id="minehome"></div>' : ''}
      ${lad ? `<div class="panel" style="padding:16px;margin-top:20px"><b>Opponent:</b> ${lad.avatar} ${esc(lad.name)} — ${esc(PRESET_DECKS.find(x => x.id === lad.deck).name)} · AI level ${lad.ai}</div>` : `
      ${format === 'commander' ? `<h3 style="margin-top:28px">Players</h3><div class="row"><div class="diff" id="np">${[2, 3, 4].map(n => `<button data-n="${n}" class="${n === st.players ? 'on' : ''}">${n === 2 ? '1 vs 1' : n + ' players'}</button>`).join('')}</div><span class="muted" id="npl"></span></div>` : ''}
      <h3 style="margin-top:28px" id="othead">Opponent deck</h3><div class="grid" id="theirs"></div>${format === 'standard' ? '<h3 class="subhead">🃏 Put-together decks</h3><div class="grid" id="theirshome"></div>' : ''}
      <h3 style="margin-top:28px">Difficulty</h3><div class="row"><div class="diff" id="diff">${[1, 2, 3, 4, 5].map(n => `<button data-l="${n}" class="${n === st.level ? 'on' : ''}">${n}</button>`).join('')}</div><span class="muted" id="dl"></span></div>`}`;
    const DIFF = { 1: 'Rookie: random plays, bad blocks.', 2: 'Casual: sensible attacks and blocks.', 3: 'Skilled: combat tricks, keeps defenders back.', 4: 'Expert: counters threats, saves removal, kills attackers.', 5: 'Master: everything above with careful math.' };
    s.querySelectorAll('[data-f]').forEach(b => b.onclick = () => UI.go('setup', { format: b.dataset.f }));
    $('#bld', s).onclick = () => UI.go('builder');
    const { presets, saved } = Decks.allDecks(format);
    const myList = [...saved.map(d => Object.assign({ saved: true }, d)), ...presets];
    if (format === 'commander') GENERATED_COMMANDERS.forEach(c => myList.push({ id: 'gen:' + c.name, name: c.name.split(',')[0], commander: c.name, cards: [], blurb: 'Auto-built deck: ' + c.theme, generated: true, format }));
    else myList.push({ id: 'mix:random', name: 'Chaos Mix', cards: [], blurb: 'A random two-color deck built from the whole card pool. Different every time!', generated: true, format });
    const oppList = [{ id: null, name: '🎲 Random real deck', cards: [], blurb: 'A random official precon of any style: aggro, control, tokens, ramp, spells, equipment… Different every time, and the style is revealed before the duel.', generated: true }, ...myList];
    // remembered official precons go to the front of the list
    if (st.my && st.my.startsWith('precon:')) { const d = Decks.get(st.my); if (d && d.format === format) myList.unshift(d); }
    if (st.opp && st.opp.startsWith('precon:') && !oppList.some(d => d.id === st.opp)) { const d = Decks.get(st.opp); if (d) oppList.splice(1, 0, d); }
    if (!st.my || !myList.some(d => d.id === st.my)) st.my = (format === 'commander' ? 'preset:revival-trance' : myList[0].id);
    const browseTile = which => {
      const count = (window.PRECONS || []).filter(p => p.fmt === format).length;
      const n = el('div', 'deck-card', `<h4>📚 Official precons</h4><div class="row" style="gap:6px"><span class="chip">${count} ${format === 'commander' ? 'Commander' : '60-card'} decks</span></div><p>Every preconstructed deck Wizards has sold${format === 'commander' ? ', including Revival Trance' : ': Planeswalker, Challenger, Starter, Intro, Theme and Duel Decks'}. Tap to browse.</p>`);
      n.style.borderStyle = 'dashed';
      n.onclick = async () => {
        const id = await UI.pickPrecon(format); if (!id) return;
        const d = Decks.get('precon:' + id); const list = which === 'my' ? myList : oppList;
        if (!list.some(x => x.id === d.id)) list.splice(which === 'my' ? 0 : 1, 0, d);
        st[which] = d.id; if (which === 'my') store.set('lastDeck.' + format, d.id); redraw();
      };
      return n;
    };
    const card = (d, which) => {
      const sel = (which === 'my' ? st.my : st.opp) === d.id;
      const cols = d.generated && d.commander ? Cards.def(d.commander).identity.join('') : d.generated ? '' : deckColors(d);
      const a = d.commander || (d.cards.length ? deckArt(d) : 'Chaos Warp');
      const n = el('div', 'deck-card' + (sel ? ' sel' : ''), `<div class="art" style="background-image:${art(a)}"></div><h4>${esc(d.name)}</h4><div class="row" style="gap:6px">${pips(cols)} ${d.saved ? '<span class="chip">💾 Saved</span>' : d.generated ? '<span class="chip">🎲 Generated</span>' : `<span class="chip">${esc(d.level || 'Preset')}</span>`} ${d.cards.length ? `<span class="chip">${d.cards.length + (d.commander ? 1 : 0) + (d.partner ? 1 : 0)} cards</span>` : ''}</div><p>${esc(d.blurb || (d.commander ? 'Commander: ' + d.commander : 'Your custom deck'))}</p>`);
      n.onclick = () => { st[which] = d.id; if (which === 'my') store.set('lastDeck.' + format, d.id); redraw(); };
      if (d.swaps && which === 'my') { // upgraded decks: show what was taken out and put in
        const b = el('button', 'btn small ghost', `🔁 See the ${d.swaps.length} changes`); b.style.marginTop = '8px';
        b.onclick = e => { e.stopPropagation(); ask('🔁 ' + esc(d.name), `<div style="max-height:56vh;overflow:auto"><table class="swaptable"><tr><th>Take out</th><th>Put in</th></tr>${d.swaps.map(([o, i]) => `<tr><td>${esc(o)}</td><td><b>${esc(i)}</b></td></tr>`).join('')}</table></div>`, [{ label: 'Close', value: true, cls: 'gold' }]); };
        n.appendChild(b);
      }
      return n;
    };
    // put-together decks get their own group, led by a "pick one for me" tile
    const homes = myList.filter(d => d.home);
    const surprise = { id: 'home:random', name: '🎲 Surprise me', cards: [], blurb: `One of these ${homes.length} decks at random. A different pick every time you start.`, generated: true };
    const randomHome = not => { const pool = homes.filter(d => d.id !== not); return pool[Math.floor(Math.random() * pool.length)]; };
    if (homes.length && store.get('lastDeck.' + format, null) === surprise.id) st.my = surprise.id;
    function redraw() {
      const main = l => l.filter(d => !d.home);
      $('#mine', s).replaceChildren(browseTile('my'), ...main(myList).map(d => card(d, 'my')));
      const th = $('#theirs', s); if (th) th.replaceChildren(browseTile('opp'), ...main(oppList).map(d => card(d, 'opp')));
      const mh = $('#minehome', s); if (mh) mh.replaceChildren(card(surprise, 'my'), ...homes.map(d => card(d, 'my')));
      const oh2 = $('#theirshome', s); if (oh2) oh2.replaceChildren(card(surprise, 'opp'), ...homes.map(d => card(d, 'opp')));
      const dl = $('#dl', s); if (dl) dl.textContent = DIFF[st.level];
      const npl = $('#npl', s); if (npl) npl.textContent = st.players === 2 ? 'A classic duel against one opponent.' : `Free-for-all against ${st.players - 1} opponents, like a real Commander table. Last player standing wins.`;
      const oh = $('#othead', s); if (oh) oh.textContent = st.players > 2 ? `Opponent decks (you pick the first; the other ${st.players - 2 === 1 ? 'one is a random real deck' : st.players - 2 + ' are random real decks'})` : 'Opponent deck';
    }
    redraw();
    s.querySelectorAll('#np button').forEach(b => b.onclick = () => { st.players = +b.dataset.n; store.set('lastPlayers', st.players); s.querySelectorAll('#np button').forEach(x => x.classList.toggle('on', x === b)); redraw(); });
    s.querySelectorAll('#diff button').forEach(b => b.onclick = () => { st.level = +b.dataset.l; store.set('lastLevel', st.level); s.querySelectorAll('#diff button').forEach(x => x.classList.toggle('on', x === b)); $('#dl', s).textContent = DIFF[st.level]; });
    $('#go', s).onclick = async () => {
      const mine = st.my === surprise.id ? Decks.get(randomHome(st.opp).id) : Decks.get(st.my === 'mix:random' ? 'mix:' + ['W', 'U', 'B', 'R', 'G'].sort(() => Math.random() - .5).slice(0, 2).join('') : st.my);
      if (!mine) return toast('Could not load deck.');
      let oppId = st.opp, theirs = null;
      if (oppId === surprise.id) oppId = randomHome(mine.id).id;
      if (!oppId && !lad) { // a real deck of a random style from the official precons
        let ok = true; await UI.withLibrary(() => { }); if (!UI.libReady()) ok = false;
        if (ok) { theirs = Decks.randomOpponent(format, [mine.id, mine.commander, mine.partner].filter(Boolean)); }
      }
      if (!theirs) {
        if (!oppId) { const pool = myList.filter(d => !d.saved && d.id !== st.my && !d.id.startsWith('precon:')); oppId = pool[Math.floor(Math.random() * pool.length)].id; }
        if (oppId === 'mix:random') oppId = 'mix:' + ['W', 'U', 'B', 'R', 'G'].sort(() => Math.random() - .5).slice(0, 2).join('');
        theirs = Decks.get(oppId);
      }
      if (!theirs) return toast('Could not load deck.');
      const sty = theirs.styleInfo || (theirs.cards.length ? Decks.deckStyle(theirs) : null);
      // multiplayer Commander: the other seats get random real decks of different styles
      const extra = [];
      if (st.players > 2) {
        await UI.withLibrary(() => { });
        const avoid = [mine.id, mine.commander, mine.partner, theirs.id, theirs.commander].filter(Boolean);
        for (let i = 2; i < st.players; i++) { const d = UI.libReady() && Decks.randomOpponent(format, avoid); if (!d) break; extra.push(d); avoid.push(d.id, d.commander); }
      }
      const seat = d => { const y = d.styleInfo || (d.cards.length ? Decks.deckStyle(d) : null); return { name: d.name, title: y ? y.icon + ' ' + y.name : 'AI Duelist', avatar: y ? y.icon : '👑', cards: d.cards, commander: d.commander, partner: d.partner }; };
      const all = [theirs, ...extra];
      const chk = Advisor.checkDeck(mine);
      const go = () => {
        const opp = lad ? { name: lad.name, title: lad.title, avatar: lad.avatar, cards: theirs.cards, commander: theirs.commander, partner: theirs.partner } : { name: theirs.name, title: sty ? sty.icon + ' ' + sty.name : 'AI Duelist', avatar: sty ? sty.icon : theirs.commander ? '👑' : '🤖', cards: theirs.cards, commander: theirs.commander, partner: theirs.partner };
        if (extra.length) {
          const row = d => { const y = d.styleInfo || Decks.deckStyle(d); return `<div class="opprow"><span class="oav">${y.icon}</span><div><b>${esc(d.name)}</b>${d.commander ? ' · ' + esc(d.commander) : ''}<br><span class="muted">${esc(y.name)}: this deck ${esc(y.desc)}</span></div></div>`; };
          return ask(`👑 ${st.players}-player Commander`, `<div class="muted" style="margin-bottom:10px">Free-for-all: everyone starts at 40 life, and the last player standing wins. Each turn you choose which opponent to attack (the one shown at the top of the board).</div>${all.map(row).join('')}`, [{ label: 'Back', value: false }, { label: 'Reroll decks', value: 'again' }, { label: '⚔ Start!', value: true, cls: 'gold' }])
            .then(y => { if (y === 'again') $('#go', s).onclick(); else if (y) UI.startBattle({ format, aiLevel: st.level, me: { name: 'You', cards: mine.cards, commander: mine.commander, partner: mine.partner }, opp: seat(theirs), opps: all.map(seat) }); });
        }
        if (theirs.styleInfo) {
          const cols = Decks.identity(theirs).length ? Decks.identity(theirs) : [...new Set(theirs.cards.flatMap(n => { const d = Cards.def(n); return d && !d.isLand ? d.identity || [] : []; }))];
          return ask(`${sty.icon} You’re facing: ${esc(theirs.name)}`, `<div class="muted" style="margin-bottom:8px">${esc(theirs.blurb || '')}${theirs.commander ? ' · Commander: <b>' + esc(theirs.commander) + '</b>' : ''} · ${['W', 'U', 'B', 'R', 'G'].filter(c => cols.includes(c)).map(c => '{' + c + '}').join('') ? UI.manaHTML(['W', 'U', 'B', 'R', 'G'].filter(c => cols.includes(c)).map(c => '{' + c + '}').join('')) : ''}</div><b>Style: ${esc(sty.name)}.</b> This deck ${esc(sty.desc)}`, [{ label: 'Back', value: false }, { label: 'Another deck', value: 'again' }, { label: '⚔ Duel!', value: true, cls: 'gold' }])
            .then(y => { if (y === 'again') $('#go', s).onclick(); else if (y) UI.startBattle({ format, aiLevel: st.level, me: { name: 'You', cards: mine.cards, commander: mine.commander, partner: mine.partner }, opp }); });
        }
        UI.startBattle({ format, aiLevel: st.level, ladderId: lad && lad.id, me: { name: 'You', cards: mine.cards, commander: mine.commander, partner: mine.partner }, opp });
      };
      if (mine.format === 'commander' && !mine.commander) return toast('That deck has no commander. Pick one in the Deck Builder.');
      if (chk.issues.length && mine.saved !== false && !mine.preset && !mine.generated) {
        ask('Deck check', 'Your deck has some issues:<ul>' + chk.issues.map(i => `<li>${esc(i)}</li>`).join('') + '</ul>You can still play it in a casual duel.', [{ label: 'Back', value: false }, { label: 'Play anyway', value: true, cls: 'gold' }]).then(y => y && go());
      } else go();
    };
  };

  // ---------- official precon browser ----------
  function preconColors(p) {
    if (p._cols != null) return p._cols;
    const set = new Set();
    if (p.cmd.length) p.cmd.forEach(n => { const r = Cards.raw(n); if (r) (r.ci || []).forEach(c => set.add(c)); });
    else p.cards.forEach(([, n]) => { const r = Cards.raw(n); if (r && !/Land/.test(r.t)) (r.c || []).forEach(c => set.add(c)); });
    return (p._cols = ['W', 'U', 'B', 'R', 'G'].filter(c => set.has(c)).join(''));
  }
  UI.pickPrecon = function (format) {
    return new Promise(res => {
      const box = el('div');
      const types = [...new Set(PRECONS.filter(p => !format || p.fmt === format).map(p => p.type))].sort();
      box.innerHTML = `<div class="row"><h2 style="margin:0">📚 Official precons</h2><div class="spacer"></div><button class="btn small" id="x">Close</button></div>
        <div class="row" style="margin-top:10px"><input type="search" id="pq" placeholder="Search deck, commander, set or year…" style="flex:1;min-width:0"><select id="pt" style="max-width:46%"><option value="">All types</option>${types.map(t => `<option>${esc(t)}</option>`).join('')}</select></div>
        <div class="muted" id="pcount" style="font-size:12px;margin-top:6px"></div><div class="precon-list" id="pl"></div>`;
      const md = modal(box, { width: 'min(760px,96vw)', onClose: () => res(null) });
      const pick = id => { res(id); md.close(); };
      $('#x', box).onclick = () => md.close();
      const draw = () => {
        const q = $('#pq', box).value.trim().toLowerCase(), t = $('#pt', box).value;
        const list = PRECONS.filter(p => (!format || p.fmt === format) && (!t || p.type === t) && (!q || (p.n + ' ' + p.set + ' ' + p.date + ' ' + p.cmd.join(' ') + ' ' + p.type).toLowerCase().includes(q)));
        $('#pcount', box).textContent = `${list.length} deck${list.length === 1 ? '' : 's'} · newest first`;
        const pl = $('#pl', box); pl.innerHTML = '';
        list.slice(0, 250).forEach(p => {
          const r = el('button', 'prow', `<span>${pips(preconColors(p)) || '<span class="pip C">◇</span>'}</span><span style="min-width:0"><div class="pn">${esc(p.n)}</div><div class="pm">${p.cmd.length ? '👑 ' + esc(p.cmd.join(' + ')) + ' · ' : ''}${esc(p.type)} · ${esc(p.set)} · ${esc((p.date || '').slice(0, 4))}</div></span><span class="pc">${p.cards.reduce((s2, c) => s2 + c[0], 0) + p.cmd.length} cards</span>`);
          r.onclick = () => pick(p.id);
          pl.appendChild(r);
        });
        if (list.length > 250) pl.appendChild(el('div', 'muted', `<div style="padding:8px;font-size:12px">Showing the newest 250. Search to find older decks.</div>`));
        if (!list.length) pl.innerHTML = '<div class="empty">No decks match.</div>';
      };
      $('#pq', box).oninput = draw; $('#pt', box).onchange = draw;
      draw();
    });
  };

  screens.glossary = s => { UI.go('home'); UI.openGlossary(); };
  UI.startGuided = startGuided;
})();
