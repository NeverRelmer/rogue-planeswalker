// Shared UI helpers: screens, settings, card rendering, modals, previews.
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const BACKUP = /^rogue\.(run|profile)$/;
  let warned = false; // the browser refused to save (storage full or blocked): say so once
  function saveFailed() { if (warned) return; warned = true; setTimeout(() => { try { UI.toast('⚠ Your browser would not save progress (storage is full or blocked). Free some space or leave private browsing.', 9000); } catch (e) { } }, 0); }
  const store = {
    // a run and a profile also keep a backup copy, read back if the main copy is ever damaged
    get(k, d) {
      try { const v = localStorage.getItem('mtgda.' + k); if (v != null) return JSON.parse(v); } catch (e) { }
      if (BACKUP.test(k)) try { const b = localStorage.getItem('mtgda.bak.' + k); if (b != null) return JSON.parse(b); } catch (e) { }
      return d;
    },
    set(k, v) {
      const s = JSON.stringify(v);
      try { localStorage.setItem('mtgda.' + k, s); } catch (e) { saveFailed(); return; }
      if (BACKUP.test(k)) try { localStorage.setItem('mtgda.bak.' + k, s); } catch (e) { }
    }
  };
  const settings = Object.assign({ speed: 1, coach: true, advice: false, images: true, fullControl: false, manualMana: true, picker: true }, store.get('settings', {}));
  function saveSettings() { store.set('settings', settings); document.documentElement.style.setProperty('--speed', settings.speed); document.body.classList.toggle('tv2', settings.table !== 'classic'); }
  saveSettings();

  const KW_TIPS = {};
  GLOSSARY.forEach(g => KW_TIPS[g.term.toLowerCase()] = g);

  function manaHTML(mc) {
    if (!mc) return '';
    return mc.replace(/\{([^}]+)\}/g, (m, s) => {
      if (/^[WUBRGC]$/.test(s)) return `<span class="pip ${s}">${s === 'C' ? '◇' : ''}</span>`;
      if (s.includes('/')) { const [a, b] = s.split('/'); return `<span class="pip ${a}" style="background:linear-gradient(135deg,var(--${a}) 50%,var(--${b}) 50%)"></span>`; }
      return `<span class="pip N">${s}</span>`;
    });
  }
  function frameClass(d) {
    if (d.isLand) return 'fL';
    const cs = d.colors || d.tokenColors || [];
    if (cs.length > 1) return 'fM';
    if (cs.length === 1) return 'f' + cs[0];
    return 'fC';
  }
  function typeLine(d) { return d.raw ? d.raw.t : (d.types || []).map(t => t[0].toUpperCase() + t.slice(1)).join(' ') + (d.subtypes && d.subtypes.length ? ' — ' + d.subtypes.join(' ') : ''); }
  const ICON = { creature: '🐾', instant: '⚡', sorcery: '📜', enchantment: '✨', artifact: '⚙️', land: '⛰️', planeswalker: '🌀' };

  // Render a card face. `c` can be a game card object or a def.
  function cardEl(c, opts = {}) {
    const d = c.def || c;
    const e = el('div', 'card');
    if (opts.back) { e.classList.add('back'); return e; }
    if (c.faceDown && c.hidden) { // morph / disguise: a 2/2 card back; you can see what yours really is
      e.classList.add('back', 'facedown'); if (c.id) e.dataset.cid = c.id; e._card = c;
      const mine = c.controller && c.controller.id === 0;
      e.appendChild(el('div', 'fd-tag', mine ? `🎭 ${esc(c.hidden.name)}` : '🎭 Face down'));
      return e;
    }
    if (c.id) e.dataset.cid = c.id;
    if (c.def) e._card = c;
    const img = d.raw && d.raw.img;
    if (d.finish === 'full' && settings.images && !opts.noImg) e.appendChild(fullArtEl(d));
    else if (img && settings.images && !opts.noImg) {
      const i = new Image(); i.loading = 'lazy'; i.decoding = 'async'; i.src = img; i.alt = d.name; i.draggable = false;
      i.onerror = () => { i.remove(); e.prepend(frameEl(d)); };
      e.appendChild(i);
    } else e.appendChild(frameEl(d));
    // foil: the commander's surge foil from the precon, plus rare/mythic Final Fantasy printings
    const raw = d.raw || {};
    // Rogue Planeswalker: a shiny card always has a bonus there, so only special copies shine
    const rogue = UI.standalone || document.body.dataset.screen === 'rogue' || document.body.classList.contains('rgduel');
    if (d.finish) { e.appendChild(el('div', 'foil')); e.classList.add('fin-' + d.finish); e.appendChild(el('div', 'fin', `<span>✦<b> ${esc(d.bonus.tag)}</b></span>`)); return e; }
    const foil = rogue ? '' : raw.foil || (raw.ff && (raw.r === 'rare' || raw.r === 'mythic') ? 'foil' : '');
    if (foil && !d.token) { e.appendChild(el('div', 'foil' + (foil === 'surge' ? ' surge' : ''))); e.classList.add(foil === 'surge' ? 'surge-foiled' : 'foiled'); }
    return e;
  }
  // full-art cards: the painting fills the card, with the text laid over it
  function fullArtEl(d) {
    const f = el('div', 'fullart ' + frameClass(d)), r = d.raw || {};
    const tx = (r.o || '').replace(/\([^)]*\)/g, '').trim(), len = tx.length;
    if (r.art) f.style.setProperty('--art', `url("${r.art}")`);
    if (window.RogueLiving) queueMicrotask(() => RogueLiving.card(f, d)); // moving light over the painting
    f.innerHTML = `<div class="fa"><div class="nm"><b style="font-size:${Math.min(6.6, 108 / d.name.length).toFixed(1)}cqw">${esc(d.name)}</b><span>${manaHTML(d.mc || '')}</span></div><div class="lo"><div class="tl">${esc(typeLine(d))}</div><div class="tx${len > 260 ? ' xs' : len > 130 ? ' s' : ''}">${manaHTML(esc(tx)).replace(/\n/g, '<br>')}</div></div>${d.isCreature ? `<div class="fpt">${esc(r.p != null ? r.p : d.power)}/${esc(r.tg != null ? r.tg : d.toughness)}</div>` : ''}</div>`;
    return f;
  }
  function frameEl(d) {
    const f = el('div', 'frame ' + frameClass(d));
    const tx = (d.raw ? d.raw.o : d.text || '').replace(/\([^)]*\)/g, '');
    const icon = ICON[(d.types || []).find(t => ICON[t])] || '🃏';
    f.innerHTML = `<div class="nm"><span>${esc(d.name)}</span><span>${manaHTML(d.mc || '')}</span></div><div class="artbox"${d.raw && d.raw.art && settings.images && !d.token ? ` style="background:url('${d.raw.art}') center/cover"></div>` : `>${d.token ? '🪙' : icon}</div>`}<div class="tl">${esc(typeLine(d))}</div><div class="tx">${esc(tx).slice(0, 220)}</div>`;
    return f;
  }

  // YGO-speak for a card's type
  function ygoType(d) {
    if (d.isLand) return 'Land — your mana source. No YGO equivalent: think of it as reusable Tribute fuel. One per turn.';
    if (d.types.includes('creature')) return 'Creature = Monster Card. ' + (d.kw.has('flash') ? 'Flash: can be summoned at Quick-Play speed. ' : '') + (d.legendary ? 'Legendary: only one on your field at a time.' : '');
    if (d.types.includes('instant')) return 'Instant = Quick-Play / Trap Card (Spell Speed 2) — no need to Set it first.';
    if (d.types.includes('sorcery')) return 'Sorcery = Normal Spell Card (Spell Speed 1, your Main Phase only).';
    if (d.isAura) return 'Aura = Equip Spell Card (like Axe of Despair). Goes to the graveyard if the creature leaves.';
    if (d.isEquipment) return 'Equipment = reusable Equip Spell: stays when the monster dies; pay Equip to move it.';
    if (d.types.includes('enchantment')) return 'Enchantment = Continuous Spell Card.';
    if (d.types.includes('artifact')) return 'Artifact = a Continuous Spell/Equip any deck can use. Many make mana.';
    if (d.types.includes('planeswalker')) return 'Planeswalker = an ally with its own life (loyalty). Use one ability per turn.';
    return '';
  }

  function previewHTML(c, game) {
    if (c.faceDown && c.hidden) {
      const mine = c.controller && c.controller.id === 0, m = c.hidden.morph || {};
      return `<div><b>🎭 Face-down creature</b></div><div class="muted">Creature — 2/2${c.def.ward ? ', ward {2}' : ''}${game && game.isCreature(c) ? ` (now ${game.power(c)}/${game.toughness(c)})` : ''}</div><div>${mine ? `It's really <b>${esc(c.hidden.name)}</b>. ${game && game.upCost(c) ? `Turn it face up any time you could cast an instant by paying ${m.word ? 'its ' + m.word + ' cost ' : ''}${manaHTML(game.upCost(c))}. Turning it face up doesn't use the stack, so it can't be responded to.` : 'It was manifested and isn\'t a creature card, so it stays face down.'}` : 'This card was cast face down. Its owner can turn it face up at any time by paying a cost, which reveals what it really is.'}</div>`;
    }
    const d = c.def || c;
    let h = `<div><b>${esc(d.name)}</b> ${manaHTML(d.mc)}</div><div class="muted">${esc(typeLine(d))}</div>${d.bonus ? `<div class="finbox ${d.finish}"><b>✦ ${d.finish === 'full' ? 'Full art' : 'Foil'}: ${esc(d.bonus.name)}</b>${manaHTML(esc(d.bonus.text))}</div>` : ''}`;
    if (game && c.zone === 'battlefield' && game.isCreature(c)) {
      h += `<div>Current: <b>${game.power(c)}/${game.toughness(c)}</b>${c.damage ? ` (${c.damage} damage)` : ''}${c.counters.p1 ? ` · +1/+1 ×${c.counters.p1}` : ''}${c.counters.stun ? ` · 💫 stunned (stays tapped for ${c.counters.stun} more untap${c.counters.stun > 1 ? 's' : ''})` : ''}</div>`;
    }
    const kws = game && c.zone === 'battlefield' ? game.keywords(c) : [...(d.kw || [])];
    const shown = kws.filter(k => !k.startsWith('landwalk') && KW_TIPS[k]);
    if (shown.length) h += '<div style="margin-top:4px">' + shown.map(k => `<span class="kw" title="${esc(KW_TIPS[k].def + ' YGO: ' + KW_TIPS[k].ygo)}">${esc(k)}</span>`).join('') + '</div>';
    const tx = d.raw ? d.raw.o : d.text;
    if (tx && !(d.raw && d.raw.img && settings.images)) h += `<div style="margin-top:6px;white-space:pre-wrap">${esc(tx)}</div>`;
    h += `<div class="ygo">🃏 ${esc(ygoType(d))}</div>`;
    if (shown.length) h += shown.map(k => `<div class="ygo" style="font-size:11.5px">• <b>${esc(k)}</b>: ${esc(KW_TIPS[k].ygo)}</div>`).join('');
    if (d.notes && d.notes.length) h += `<div class="warn">⚠ Simulation notes: ${d.notes.map(esc).join('<br>')}</div>`;
    if (c.isCommander) h += `<div class="ygo">👑 Your Commander (Deck Master). Tax so far: +${2 * ((c.owner && c.owner.commanderTax[c.id]) || 0)}</div>`;
    return h;
  }

  // ----- modal helpers -----
  function modal(inner, opts = {}) {
    const ov = el('div', 'overlay');
    const m = el('div', 'modal panel');
    if (opts.width) m.style.width = opts.width;
    if (typeof inner === 'string') m.innerHTML = inner; else m.appendChild(inner);
    ov.appendChild(m);
    if (opts.dismiss !== false) ov.addEventListener('mousedown', e => { if (e.target === ov) close(); });
    document.body.appendChild(ov);
    function close() { ov.remove(); opts.onClose && opts.onClose(); }
    return { ov, m, close };
  }
  function ask(title, body, buttons) {
    return new Promise(res => {
      const box = el('div');
      box.innerHTML = `<h2>${title}</h2><div style="font-size:15px;line-height:1.55">${plain(body || '')}</div>`;
      const row = el('div', 'row'); row.style.marginTop = '18px'; row.style.justifyContent = 'flex-end';
      buttons.forEach(b => { const btn = el('button', 'btn ' + (b.cls || ''), b.label); btn.onclick = () => { md.close(); res(b.value); }; row.appendChild(btn); });
      box.appendChild(row);
      const md = modal(box, { dismiss: false, width: '560px' });
    });
  }
  // Big card view with action buttons (used on touch screens instead of hover)
  function cardSheet(c, opts = {}) {
    const box = el('div', 'sheet');
    box.innerHTML = `<div class="sheet-card"></div><div class="sheet-side"><div class="sheet-info">${previewHTML(c, opts.game)}</div>${opts.extra || ''}<div class="sheet-acts"></div></div>`;
    $('.sheet-card', box).appendChild(cardEl(c));
    const md = modal(box, { width: 'min(660px,96vw)' });
    const acts = $('.sheet-acts', box);
    (opts.actions || []).forEach(a => { const b = el('button', 'btn ' + (a.cls || 'gold'), esc(a.label)); b.onclick = () => { md.close(); a.fn(); }; acts.appendChild(b); });
    const x = el('button', 'btn', opts.actions && opts.actions.length ? 'Cancel' : 'Close'); x.onclick = () => md.close(); acts.appendChild(x);
    return md;
  }
  const TOUCH = window.matchMedia && matchMedia('(hover: none)').matches;

  // Inside pop-ups (sacrifice, discard, search, graveyard...): hold a card (or right-click it) to read it.
  (function holdToRead() {
    let timer = null, start = null, fired = false;
    const target = e => {
      const n = e.target.closest && e.target.closest('.overlay .card');
      if (!n || n.closest('.sheet-card') || !n._card) return null;
      return n;
    };
    const open = n => { fired = true; cardSheet(n._card, { game: UI.battle && UI.battle.g }); };
    document.addEventListener('pointerdown', e => {
      const n = target(e); if (!n || e.pointerType === 'mouse') return;
      fired = false; start = [e.clientX, e.clientY]; clearTimeout(timer);
      timer = setTimeout(() => open(n), 450);
    }, true);
    document.addEventListener('pointermove', e => { if (start && Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 10) clearTimeout(timer); }, true);
    ['pointerup', 'pointercancel'].forEach(t => document.addEventListener(t, () => { clearTimeout(timer); start = null; }, true));
    // the tap that ends a hold must not also select the card
    document.addEventListener('click', e => { if (fired && target(e)) { fired = false; e.stopPropagation(); e.preventDefault(); } }, true);
    document.addEventListener('contextmenu', e => { const n = target(e); if (!n) return; e.preventDefault(); if (e.pointerType !== 'touch' && !fired) { open(n); fired = false; } });
  })();

  // Removes Yu-Gi-Oh! comparisons from a hint (the shareable Rogue Planeswalker file is for people who never played it)
  function noYgo(h) {
    if (!h || typeof h !== 'string' || !/YGO|Yu-Gi-Oh|Normal Summon|Deck Master|Standby|Spell Speed|Tribute|Quick-Play/.test(h)) return h;
    return h
      .replace(/\s*\((?:[^()]|\([^()]*\))*?(?:YGO|Yu-Gi-Oh|Deck Master|Normal Summon|Spell Speed|Tribute|Quick-Play)(?:[^()]|\([^()]*\))*?\)/g, '')
      .replace(/is like skipping your Normal Summon:/g, 'means')
      .replace(/,? (?:just )?like (?:skipping )?your (?:one )?Normal Summon(?: per turn)?,?/g, m => m.startsWith(',') && m.endsWith(',') ? ',' : '')
      .replace(/Unlike YGO, (<b>)?(\w)/g, (m, b, c) => (b || '') + c.toUpperCase())
      .replace(/,? same as YGO/g, '')
      .replace(/\s*[^.!?]*?(?:YGO|Yu-Gi-Oh|Standby Phase)[^.!?]*[.!?]/g, '')
      .replace(/\s{2,}/g, ' ').trim();
  }
  const plain = h => (window.UI && UI.standalone) ? noYgo(h) : h;
  function toast(html, ms = 2600) {
    const t = el('div', 'toast panel', plain(html));
    document.body.appendChild(t);
    setTimeout(() => t.remove(), ms);
  }

  function openGlossary(filter) {
    const box = el('div');
    box.innerHTML = `<div class="row"><h2 style="margin:0">📖 Glossary</h2><span class="muted">Every term with its Yu-Gi-Oh! equivalent</span><div class="spacer"></div><input type="search" placeholder="Search terms…" style="width:240px"></div><div class="row" id="gcats" style="margin:12px 0"></div><div class="gloss-list"></div>`;
    const md = modal(box, { width: 'min(1100px,96vw)' });
    const list = $('.gloss-list', box), inp = $('input', box), cats = $('#gcats', box);
    let cat = null;
    const allCats = [...new Set(GLOSSARY.map(g => g.cat))];
    ['All', ...allCats].forEach(cn => { const b = el('button', 'btn small' + (cn === 'All' ? ' gold' : ''), cn); b.onclick = () => { cat = cn === 'All' ? null : cn; [...cats.children].forEach(x => x.classList.remove('gold')); b.classList.add('gold'); draw(); }; cats.appendChild(b); });
    function draw() {
      const q = inp.value.toLowerCase();
      list.innerHTML = '';
      GLOSSARY.filter(g => (!cat || g.cat === cat) && (!q || (g.term + g.def + g.ygo).toLowerCase().includes(q))).forEach(g => {
        list.appendChild(el('div', 'gloss', `<h4>${esc(g.term)} <span class="cat">${esc(g.cat)}</span></h4><p>${esc(g.def)}</p><div class="y">${esc(g.ygo)}</div>`));
      });
      if (!list.children.length) list.innerHTML = '<div class="empty">No matches.</div>';
    }
    inp.oninput = draw; if (filter) inp.value = filter; draw(); setTimeout(() => inp.focus(), 50);
  }

  // The health vial: the same flask the merchant sells. Red fills up to normal life;
  // gold rises inside it for life over normal (measured against the most you can keep, or against normal life when there is no limit).
  let vialN = 0;
  function lifeVial(life, normal, cap) {
    const id = 'lv' + (++vialN), n = Math.max(1, normal || 20), top = 30, bot = 76, h = bot - top;
    const f = Math.max(0, Math.min(1, life / n));
    const span = cap && isFinite(cap) && cap > n ? cap - n : n;
    const o = Math.max(0, Math.min(1, (life - n) / span));
    const body = 'M24 4h12v7h-3v15c12 4 20 13 20 26 0 14-10 24-23 24S7 66 7 52c0-13 8-22 20-26V11h-3z';
    return `<svg class="lifevial" viewBox="0 0 60 80" aria-hidden="true"><defs><clipPath id="${id}"><path d="${body}"/></clipPath></defs><path d="${body}" fill="rgba(190,225,255,.16)"/><g clip-path="url(#${id})"><rect x="0" y="${(bot - h * f).toFixed(1)}" width="60" height="${(h * f + 4).toFixed(1)}" fill="#d8283c"/>${o > 0 ? `<rect class="lv-over" x="0" y="${(bot - h * o).toFixed(1)}" width="60" height="${(h * o + 4).toFixed(1)}" fill="#ffc83d"/>` : ''}<path d="M14 40c6-3 10 2 16 0" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="3" stroke-linecap="round"/></g><path d="${body}" fill="none" stroke="#d8c08a" stroke-width="3"/><rect x="23" y="0" width="14" height="8" rx="2" fill="#8a5a30"/></svg>`;
  }
  function openSettings() {
    const box = el('div');
    box.innerHTML = `<h2>⚙ Settings</h2>
      <div style="display:grid;gap:16px;font-size:15px">
        <label>Animation speed: <select id="sp"><option value="0.5">Fast</option><option value="1">Normal</option><option value="1.6">Slow (easier to follow)</option></select></label>
        ${window.RogueMusic ? `<label>Rogue Planeswalker music: <input type="range" id="mv" min="0" max="100" step="5" value="${RogueMusic.settings.on ? Math.round(RogueMusic.settings.vol * 100) : 0}" style="vertical-align:middle;width:190px"></label>` : ''}
        <fieldset class="helpers"><legend>🦉 Helpers</legend>
        ${window.Rogue ? `<label>Tips on a run: <select id="owl"><option value="new">All tips (I'm new to Magic)</option><option value="vet">Only what is new in this game</option><option value="off">Off</option></select></label>` : ''}
        <label class="switch"><input type="checkbox" id="co"> Coach tips during duels${UI.standalone ? '' : ' (Yu-Gi-Oh! comparisons)'}</label>
        <label class="switch"><input type="checkbox" id="adv"> Coach marks the best move (★)${UI.standalone ? '' : ' in every duel, not just the Training Duel'}</label>
        <button class="btn small" id="nohelp">Turn all helpers off</button></fieldset>
        <label class="switch"><input type="checkbox" id="tb"> New table look (full-width table, card preview pops up when you hover)</label>
        <label class="switch"><input type="checkbox" id="im"> Show real card images (needs internet)</label>
        <label class="switch"><input type="checkbox" id="fc"> Full control: always stop to let me respond, even with nothing to cast</label>
        <label class="switch"><input type="checkbox" id="mm"> Tap my own lands to pay for spells (practice like paper Magic). Turn off to let the game tap for you.</label>
        <label class="switch"><input type="checkbox" id="pk"> Pop-up list for picking targets, attackers and blockers. Press See the table to click the cards there instead.</label>
        <div class="muted" style="font-size:13px">Saved decks, ladder progress and settings are stored in this browser.</div>
        <div class="row"><button class="btn small red" id="reset">Reset ladder & lesson progress</button></div>
      </div><div class="row" style="justify-content:flex-end;margin-top:18px"><button class="btn gold" id="ok">Done</button></div>`;
    const md = modal(box, { width: '560px' });
    const mv = $('#mv', box); if (mv) mv.oninput = () => RogueMusic.change({ vol: mv.value / 100, on: +mv.value > 0 });
    $('#sp', box).value = String(settings.speed); $('#co', box).checked = settings.coach; $('#adv', box).checked = settings.advice; $('#im', box).checked = settings.images; $('#fc', box).checked = settings.fullControl; $('#mm', box).checked = settings.manualMana !== false; $('#pk', box).checked = settings.picker !== false; $('#tb', box).checked = settings.table !== 'classic';
    const owl = $('#owl', box); if (owl) owl.value = Rogue.helper();
    const helpers = () => {
      if (owl && owl.value !== Rogue.helper()) Rogue.setHelper(owl.value);
      settings.coach = $('#co', box).checked; settings.advice = $('#adv', box).checked; saveSettings();
      if (UI.battle && UI.battle.active) UI.battle.helpersChanged();
    };
    [owl, $('#co', box), $('#adv', box)].forEach(n => { if (n) n.onchange = helpers; });
    $('#nohelp', box).onclick = () => { if (owl) owl.value = 'off'; $('#co', box).checked = $('#adv', box).checked = false; helpers(); toast('All helpers are off.'); };
    $('#ok', box).onclick = () => {
      settings.speed = +$('#sp', box).value; settings.coach = $('#co', box).checked; settings.advice = $('#adv', box).checked; settings.images = $('#im', box).checked; settings.fullControl = $('#fc', box).checked; settings.manualMana = $('#mm', box).checked; settings.picker = $('#pk', box).checked; settings.table = $('#tb', box).checked ? 'v2' : 'classic';
      if (UI.battle && UI.battle.g) UI.battle.g.players[0].manualMana = settings.manualMana && !UI.battle.cfg.puzzle;
      saveSettings(); md.close();
      if (UI.battle && UI.battle.active && UI.battle.mode) UI.battle.render();
    };
    $('#reset', box).onclick = async () => { store.set('ladder', {}); store.set('lessons', {}); toast('Progress reset.'); };
  }

  // ----- full card library + official precons, loaded on demand (about 10 MB) -----
  let libPromise = null;
  const libReady = () => !!(window.LIBRARY_RAW && window.PRECONS);
  function ensureLibrary() {
    if (libReady()) return Promise.resolve();
    if (!libPromise) {
      const load = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.appendChild(s); });
      libPromise = Promise.all([load('js/data/precons.js'), load('js/data/backfaces.js'), load('js/data/library.js')]).catch(e => { libPromise = null; throw e; });
    }
    return libPromise;
  }
  async function withLibrary(fn) {
    if (libReady()) return fn();
    const ov = el('div', 'overlay', `<div class="panel" style="padding:22px 26px;text-align:center;max-width:340px"><div style="font-size:34px" class="spin">🃏</div><h3 style="margin:8px 0 4px">Loading the card library…</h3><div class="muted" style="font-size:13px">32,596 cards and 826 official precon decks. This happens once per visit.</div></div>`);
    ov.style.alignItems = 'center';
    document.body.appendChild(ov);
    try { await ensureLibrary(); } catch (e) { ov.remove(); toast('Couldn’t load the card library. Check your connection and try again.'); return; }
    ov.remove();
    return fn();
  }

  const screens = {};
  let current = null;
  function go(name, arg) {
    const hp = document.getElementById('hoverPrev'); if (hp) hp.style.display = 'none';
    document.querySelectorAll('.overlay').forEach(o => o.remove());
    const bl = document.getElementById('blocklines'); if (bl && name !== 'battle' && !(UI.battle && UI.battle.active)) bl.innerHTML = '';
    if ($('#battle') && UI.battle && UI.battle.active && name !== 'battle') {
      ask('Leave the duel?', 'Your current duel will be abandoned.', [{ label: 'Stay', value: false }, { label: 'Leave', value: true, cls: 'red' }]).then(y => { if (y) { UI.battle.abort(); current = null; go(name, arg); } });
      return;
    }
    if ((name === 'builder' || name === 'setup' || name === 'rogue') && !libReady()) return withLibrary(() => go(name, arg));
    const app = $('#app');
    app.innerHTML = '';
    current = name; document.body.dataset.screen = name; document.body.classList.remove('navshow');
    if (name === 'home') setTimeout(() => ensureLibrary().catch(() => { }), 1500);
    const s = el('div', 'screen'); s.id = name;
    app.appendChild(s);
    screens[name](s, arg);
  }

  window.UI = { ensureLibrary, withLibrary, libReady, cardSheet, TOUCH, $, el, esc, store, settings, saveSettings, cardEl, frameEl, manaHTML, previewHTML, ygoType, noYgo, plain, modal, ask, toast, openGlossary, openSettings, screens, go, KW_TIPS, typeLine, lifeVial };
})();
