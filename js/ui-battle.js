// Battle screen: renders the game, animates every event, and turns your clicks into decisions.
(function () {
  const { $, el, esc, settings, cardEl, previewHTML, manaHTML, modal, ask, toast } = UI;
  const sleep = ms => new Promise(r => setTimeout(r, ms * settings.speed));
  const PHASES = [
    ['untap', 'Untap', ''], ['upkeep', 'Upkeep', 'Standby'], ['draw', 'Draw', 'Draw'], ['main1', 'Main 1', 'Main 1'],
    ['combat', 'Combat', 'Battle'], ['main2', 'Main 2', 'Main 2'], ['end', 'End', 'End']
  ];
  const PHONE = window.matchMedia('(max-width: 760px), (max-height: 520px), (max-width: 1100px) and (orientation: portrait)');
  // where something is on screen; a card on an opponent's board that isn't open on a phone counts as being at their tab
  const rectOf = n => {
    const r = n.getBoundingClientRect(); if (r.width) return r;
    const pod = n.closest('.opod'), a = pod && $('.avatar', pod); return a ? a.getBoundingClientRect() : r;
  };
  const COMBAT_STEPS = ['beginCombat', 'attackers', 'blockers', 'damage', 'endCombat'];

  class Battle {
    constructor(cfg) {
      this.cfg = cfg; this.nodes = new Map(); this.spawn = new Map(); this.mode = null; this.active = true;
      this.tipCount = {}; this.dissolved = new Set(); this.sel = new Set(); this.attackTo = new Map(); this.blockMap = new Map(); this.blockSel = null;
    }
    // ---------- setup ----------
    mount(root) {
      this.root = root;
      root.innerHTML = `
      <div class="board">
        <div class="pbar opp" id="obar"></div>
        <div class="opptabs hidden" id="otabs"></div>
        <div class="opods hidden" id="opods"></div>
        <div class="hand opp" id="ohand"></div>
        <div class="field opp mat" id="ofield">
          <div class="mat-zones" id="ozones"></div>
          <div class="mat-main"><button class="seetable" title="See this table bigger" aria-label="See this table bigger">🔍</button>
            <div class="lane creatures" id="ocre" data-label="⚔ Creatures"></div>
            <div class="mat-row"><div class="lane lands" id="olan" data-label="⛰ Lands"></div><div class="lane others" id="ooth" data-label="✦ Artifacts · Enchantments"></div></div>
          </div>
        </div>
        <div class="midbar">
          <div class="mcoach panel hidden" id="mcoach"></div>
          <button class="btn small" id="mmenu" title="Menu">☰</button>
          <button class="btn small mobile-only" id="mlog" title="Game log & tips">📜</button>
          <div class="phases" id="phases"></div>
          <div class="stack-zone" id="stack"></div>
          <div class="spacer"></div>
          <div class="prompt" id="prompt"></div>
          <div class="actions" id="actions"></div>
        </div>
        <div class="field me mat" id="mfield">
          <div class="mat-main"><button class="seetable" title="See this table bigger" aria-label="See this table bigger">🔍</button>
            <div class="lane creatures" id="mcre" data-label="⚔ Creatures"></div>
            <div class="mat-row"><div class="lane lands" id="mlan" data-label="⛰ Lands"></div><div class="lane others" id="moth" data-label="✦ Artifacts · Enchantments"></div></div>
          </div>
          <div class="mat-zones" id="mzones"></div>
        </div>
        <div class="hand me" id="mhand"></div>
        <div class="pbar me" id="mbar"></div>
      </div>
      <div class="side">
        <div class="panel preview"><div class="big" id="pvbig">Hover over any card<br>to see it up close.</div></div>
        <div class="panel info" id="pvinfo"><div class="coach"><div class="who">COACH</div>Hover a card to read it. Glowing cards can be played.</div></div>
        <div class="panel log" id="log"></div>
      </div>`;
      $('#phases', root).innerHTML = PHASES.map(([k, a, y]) => `<div class="phase" data-ph="${k}"${y ? ` title="Yu-Gi-Oh!: ${y} Phase"` : ''}>${a}<small>${y ? 'YGO: ' + y : '&nbsp;'}</small></div>`).join('');
      root.addEventListener('mouseover', e => {
        const n = e.target.closest('[data-cid]');
        if (n && !n.classList.contains('back')) { const c = this.g && this.g.findCard(+n.dataset.cid); if (c && !(c.zone === 'hand' && c.owner.id !== 0)) { this.hoverNode = n; this.preview(c); this.peek(n); } }
      });
      // when the pointer leaves the card you were reading, show any Coach tip that waited for you
      root.addEventListener('mouseout', e => {
        const n = e.target.closest('[data-cid]'); if (!n || n !== this.hoverNode || (e.relatedTarget && n.contains(e.relatedTarget))) return;
        this.hoverNode = null; this.unpeek();
        if (this.heldCoach) { const h = this.heldCoach; this.heldCoach = null; const box = $('#pvinfo', this.root); if (box) box.innerHTML = h; }
      });
      root.addEventListener('mousemove', e => { this.mouseXY = [e.clientX, e.clientY]; }, { passive: true });
      root.addEventListener('click', e => this.onClick(e));
      // touch: long-press a card to read it
      root.addEventListener('pointerdown', e => {
        if (e.pointerType !== 'touch') return;
        const n = e.target.closest('[data-cid]'); if (!n || n.classList.contains('back')) return;
        this.lpFired = false; clearTimeout(this.lpTimer);
        this.lpTimer = setTimeout(() => { const c = this.g && this.g.findCard(+n.dataset.cid); if (c) { this.lpFired = true; this.infoSheet(c); } }, 480);
      });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => root.addEventListener(t, () => clearTimeout(this.lpTimer)));
      $('#mlog', root).onclick = () => this.showLog();
      $('#mmenu', root).onclick = e => { e.stopPropagation(); document.body.classList.toggle('navshow'); };
      document.addEventListener('click', e => { if (!e.target.closest('.topbar, #mmenu')) document.body.classList.remove('navshow'); });
      $('#mcoach', root).onclick = () => $('#mcoach', root).classList.add('hidden');
      root.addEventListener('contextmenu', e => { e.preventDefault(); });
      window.addEventListener('resize', () => { if (!this.root || !this.root.isConnected) return; this.fitCoach(); clearTimeout(this._rz); this._rz = setTimeout(() => this.active && this.g && this.render(), 120); }); // turning the phone re-lays the table
    }
    // true while you're hovering a card to read it: automatic updates (spells being cast, Coach tips) wait
    reading() {
      let n = this.hoverNode; if (!n) return false;
      if (!n.isConnected && this.mouseXY) { // the card was redrawn (tapped, damaged...) under the pointer
        const u = document.elementFromPoint(this.mouseXY[0], this.mouseXY[1]); n = u && u.closest('[data-cid]');
        if (n && n.dataset.cid === this.hoverNode.dataset.cid) this.hoverNode = n; else return false;
      }
      return n.matches(':hover');
    }
    preview(c, auto) {
      if (auto && this.reading()) return;
      const big = $('#pvbig', this.root); big.innerHTML = '';
      big.appendChild(c.faceDown && c.hidden && c.controller && c.controller.id === 0 ? cardEl(c.hidden) : cardEl(c)); // you may look at your own face-down cards
      $('#pvinfo', this.root).innerHTML = previewHTML(c, this.g);
    }
    compact() { const side = $('.side', this.root); return !!side && (getComputedStyle(side).display === 'none' || getComputedStyle(side).position === 'fixed'); }
    // new table look: the big preview floats on the side of the screen away from the card you're pointing at
    peek(n) {
      if (!this.root || UI.TOUCH || !document.body.classList.contains('tv2')) return;
      clearTimeout(this._unpeek);
      const r = n.getBoundingClientRect();
      this.root.classList.toggle('peek-left', r.left + r.width / 2 > innerWidth * .55);
      this.root.classList.add('peek');
    }
    unpeek() { if (!this.root) return; clearTimeout(this._unpeek); this._unpeek = setTimeout(() => { if (!this.reading()) this.root.classList.remove('peek'); }, 60); }
    get adviceOn() { return !!(this.cfg.guided || (settings.advice && !this.cfg.puzzle)); }
    // opts.wait: pause the game until the player taps Continue (Training Duel)
    // opts.sticky: stay on screen until replaced or dismissed
    coach(html, key, force, opts = {}) {
      html = UI.plain(html);
      // switched off means off: only lessons, puzzles and the move suggestions you asked for still speak
      if (!settings.coach && !this.cfg.guided && !this.cfg.puzzle && !(force && this.adviceOn && key !== 'start')) return Promise.resolve();
      if (key) { this.tipCount[key] = (this.tipCount[key] || 0) + 1; if (this.tipCount[key] > (this.cfg.guided ? 3 : 1) && !force) return Promise.resolve(); }
      this.lastTip = html;
      const box = $('#pvinfo', this.root);
      const coachHTML = `<div class="coach"><div class="who">🃏 COACH</div>${html}</div>`;
      if (this.reading()) this.heldCoach = coachHTML; // don't swap out the card text you're reading
      else { box.innerHTML = coachHTML; this.heldCoach = null; }
      if (!this.heldCoach) box.animate([{ background: 'rgba(176,124,255,.35)' }, { background: 'transparent' }], { duration: 900 });
      const wait = !!(opts.wait && this.cfg.guided);
      // with the side panel on screen the advice lives there; a bubble would cover the opponent's creatures
      const bubble = this.compact() || this.cfg.guided;
      if (bubble && ['block', 'attack', 'target'].includes(this.mode) && !opts.wait) return Promise.resolve();
      if (!bubble) return Promise.resolve();
      const m = $('#mcoach', this.root);
      if (this._coachWait) this._coachWait(); // a newer message replaces an older one
      m.innerHTML = `<div class="ctext"><b class="cwho">🦉 Coach</b>${html}</div><div class="crow"><button class="btn small ghost more hidden" data-more>⤢ Read all</button>${this.cfg.guided || this.cfg.puzzle ? '' : '<button class="btn small ghost" data-off>Turn off tips</button>'}<span class="spacer"></span>${wait ? '<button class="btn small gold" data-c="go">Continue ▶</button>' : '<button class="btn small" data-c="x">Got it</button>'}</div>`;
      m.classList.remove('hidden', 'full');
      this.fitCoach();
      clearTimeout(this.tipTimer);
      if (!wait && !force && !opts.sticky && !this.cfg.guided) this.tipTimer = setTimeout(() => m.classList.add('hidden'), 8000 * settings.speed);
      return new Promise(res => {
        const done = () => { this._coachWait = null; m.classList.add('hidden'); m.onclick = null; res(); };
        m.onclick = e => {
          if (e.target.closest('[data-off]')) { settings.coach = settings.advice = false; UI.saveSettings(); this.clearSuggest(); done(); this.render(); return toast('Coach tips are off. You can turn them on again in ⚙ Settings.'); }
          if (e.target.closest('[data-more]')) { m.classList.toggle('full'); this.fitCoach(); return; }
          if ((wait || m.classList.contains('full') || m.classList.contains('long')) && !e.target.closest('[data-c]')) return;
          done();
        };
        if (wait) this._coachWait = done; else res();
      });
    }
    // Keep the coach bubble on screen; long tips get a "Read all" button that opens the whole text
    fitCoach() {
      const m = $('#mcoach', this.root); if (!m || m.classList.contains('hidden')) return;
      const full = m.classList.contains('full');
      const mb = $('.midbar', this.root).getBoundingClientRect();
      const app = $('#app') ? $('#app').getBoundingClientRect() : { top: 0 };
      m.style.maxHeight = full ? '' : Math.max(64, mb.top - app.top - 22) + 'px';
      const t = $('.ctext', m);
      t.style.maxHeight = ''; m.classList.remove('long');
      if (!full) {
        const room = Math.max(64, mb.top - app.top - 22) - $('.crow', m).offsetHeight - 24;
        if (t.scrollHeight > room + 2) { t.style.maxHeight = room + 'px'; m.classList.add('long'); }
      }
      const more = $('[data-more]', m);
      more.classList.toggle('hidden', !full && !m.classList.contains('long'));
      more.textContent = full ? '⤡ Show less' : '⤢ Read all';
    }
    async advise(work) {
      if (!this.adviceOn) return;
      let r = null;
      try { r = await work; } catch (e) { console.error(e); }
      if (!r || !this.active) return;
      this.suggest = r; this.suggestIds = new Set(r.ids || []);
      this.render();
      this.coach(r.html, null, true, { sticky: true });
    }
    helpersChanged() { // Settings: coach switched on or off during a duel
      if (!settings.coach && !this.cfg.guided) { const m = $('#mcoach', this.root); if (m) m.classList.add('hidden'); } else this.tipCount = {};
      if (!this.adviceOn) this.clearSuggest();
      if (this.g) this.render();
    }
    clearSuggest() { this.suggest = null; this.suggestIds = null; }
    infoSheet(c, acts) {
      const g = this.g; const me = g.players[0];
      const hidden = c.zone === 'hand' && c.owner.id !== 0;
      if (hidden) return;
      const actions = (acts || []).map(a => ({ label: a.type === 'land' && !a.perm ? 'Play land' : a.type === 'cast' ? (a.flashback || a.alt ? a.label : `Cast ${c.name}`) : a.label, fn: () => this.finish(a), cls: 'gold' }));
      let extra = '';
      if (!actions.length && (c.zone === 'hand' && c.owner === me || this.exilePlay(c)) && (this.mode === 'main' || this.mode === 'respond')) extra = `<div class="sheet-why">🚫 ${this.whyUnplayable(c)}</div>`;
      UI.cardSheet(c, { game: g, actions, extra });
    }
    showLog() {
      const box = el('div');
      box.innerHTML = `${this.lastTip ? `<div class="coach panel" style="margin-bottom:12px"><div class="who">🃏 LAST COACH TIP</div>${this.lastTip}</div>` : ''}<h2>📜 Game log</h2><div class="log" style="max-height:50vh;overflow:auto">${$('#log', this.root).innerHTML}</div><div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn" id="gl">📖 Glossary</button><button class="btn gold" id="ok">Close</button></div>`;
      const md = modal(box);
      const lg = $('.log', box); lg.scrollTop = lg.scrollHeight;
      $('#ok', box).onclick = () => md.close();
      $('#gl', box).onclick = () => { md.close(); UI.openGlossary(); };
    }
    logLine(text, kind) {
      const log = $('#log', this.root); if (!log) return;
      const d = el('div', kind || '', esc(text));
      log.appendChild(d); log.scrollTop = log.scrollHeight;
    }
    aiDelay() { return this.active ? sleep(280) : new Promise(() => { }); }
    abort() { this.active = false; this.closeMenus(); this.drawBlockLines(); this.renderPay(); this.renderPick(); this.renderVeil(); if (this.tableMd) this.tableMd.close(); }

    async start() {
      const cfg = this.cfg;
      const human = new HumanCtl(this);
      const ai = new AI(cfg.aiLevel || 2);
      const g = new Engine.Game({
        format: cfg.format, ui: this,
        players: [
          { name: cfg.me.name || 'You', deck: cfg.me.cards, commander: cfg.me.commander, partner: cfg.me.partner, ctl: human, avatar: cfg.me.avatar || '🧑', art: cfg.me.art, life: cfg.me.life, mods: cfg.me.mods },
          ...(cfg.opps || [cfg.opp]).map((o, i) => ({ name: o.name, deck: o.cards, commander: o.commander, partner: o.partner, ctl: i ? new AI(cfg.aiLevel || 2) : ai, avatar: o.avatar || '🤖', art: o.art, life: o.life, mods: o.mods }))
        ]
      });
      this.g = g;
      (cfg.opps || [cfg.opp]).forEach((o, i) => { g.players[i + 1].title = o.title || ''; });
      // normal life: what each player started with (a run tells us yours). Anyone can heal past it in a duel; the extra shows in gold.
      g.players.forEach((p, i) => { const c = i ? (cfg.opps || [cfg.opp])[i - 1] : cfg.me; p.normal = (c && c.normal) || p.life; p.cap = i ? 0 : cfg.me.cap; });
      this.multi = g.players.length > 2;
      if (this.multi) { g.endWhenLost = g.players[0]; human.keepsFocus = true; this.setView(g.players[1]); }
      g.players[0].manualMana = settings.manualMana !== false && !cfg.puzzle;
      this.review = cfg.puzzle ? null : new BattleReview(this);
      g.onPoolLost = (p, pool) => { if (this.review && p.id === 0 && p.manualMana) this.review.manaLost(pool); };
      if (cfg.puzzle) return this.runPuzzle();
      this.render();
      await this.coach(`Welcome! The duel starts with a coin flip (like YGO’s dice roll). You draw 7 cards. ${cfg.format === 'commander' ? `This is <b>Commander</b>: ${this.g.players[0].life} life, and your commander (Deck Master) waits in the gold slot on your mat.` : ''}${cfg.guided ? '<br><br>I’ll pause the game whenever I explain something; tap <b>Continue</b> when you’re ready. At every decision I’ll mark the best move with ★ and tell you why.' : ''}`, 'start', true, { wait: true });
      try { await g.run(); } catch (e) { console.error(e); this.logLine('Engine error: ' + e.message, 'bad'); }
    }

    async runPuzzle() {
      const g = this.g, P = this.cfg.puzzle;
      const [me, op] = g.players;
      [me, op].forEach(p => { p.library = []; for (let i = 0; i < 12; i++) { const c = g.makeCard(i % 2 ? 'Plains' : 'Island', p); c.zone = 'library'; p.library.push(c); } });
      const setup = (p, s) => {
        (s.battlefield || []).forEach(n => g.placeOnBattlefield(p, n));
        (s.hand || []).forEach(n => g.putInHand(p, n));
        (s.graveyard || []).forEach(n => { const c = g.makeCard(n, p); c.zone = 'graveyard'; p.graveyard.push(c); });
        if (s.life) p.life = s.life;
      };
      setup(me, P.me); setup(op, P.opp);
      g.turn = 3; g.active = 0; g.firstPlayer = 1; g.step = 'main1';
      this.puzzleDone = false;
      this.render();
      this.coach(`<b>${esc(P.title)}</b><br>🎯 ${esc(P.goal)}<br><br>💡 ${esc(P.hints[0])}`, null, true);
      this.hintIdx = 0;
      try { await g.runTurn('main1'); } catch (e) { console.error(e); }
      if (!this.active) return;
      if (!this.puzzleDone) {
        this.active = false;
        const r = await ask('Not quite!', `The turn ended before the goal was reached.<br><br>🎯 ${esc(P.goal)}<br>💡 ${P.hints.map(esc).join('<br>💡 ')}`, [{ label: 'Back to lesson', value: 'back' }, { label: 'Try again', value: 'retry', cls: 'gold' }]);
        if (r === 'retry') UI.startPuzzle(this.cfg.puzzleId, this.cfg.lessonId); else UI.go('academy', this.cfg.lessonId);
      }
    }
    checkPuzzle() {
      const P = this.cfg.puzzle; if (!P || this.puzzleDone) return;
      const g = this.g, me = g.players[0], op = g.players[1];
      let ok = false;
      if (P.check.type === 'win') ok = g.over && g.winner === me;
      if (P.check.type === 'control') ok = me.battlefield.some(c => c.name === P.check.name);
      if (P.check.type === 'oppLacks') ok = !op.battlefield.some(c => c.name === P.check.name) && op.graveyard.some(c => c.name === P.check.name);
      if (ok) {
        this.puzzleDone = true; this.active = false;
        const done = UI.store.get('lessons', {}); done[this.cfg.lessonId] = true; UI.store.set('lessons', done);
        setTimeout(async () => {
          this.banner('CLEAR!', 'Puzzle solved');
          await sleep(900);
          const r = await ask('🎉 Puzzle solved!', `Great job — you completed <b>${esc(P.title)}</b>.`, [{ label: 'Replay', value: 'retry' }, { label: 'Back to Academy', value: 'back', cls: 'gold' }]);
          if (r === 'retry') UI.startPuzzle(this.cfg.puzzleId, this.cfg.lessonId); else UI.go('academy');
        }, 300);
      }
    }

    // ---------- events from the engine (animations) ----------
    async event(type, d) {
      if (!this.active && !this.puzzleDone) return new Promise(() => { });
      const g = this.g; const me = g.players[0];
      if (this.cfg.rogue) try { this.noteFeat(type, d); } catch (e) { console.error('feats', e); }
      switch (type) {
        case 'coin': this.render(); await this.rollFirst(d.first); break;
        case 'cantUse': if (d.player && d.player.id === 0) toast(`<b>${esc(d.src.name)}</b>: can't use this ability, ${esc(d.why)}`, 6000); break;
        case 'turn':
          if (this.review) { this.review.turnEnded(); this.review.noteLife(); }
          this.skipToEnd = false; this.render();
          this.banner(d.player.id === 0 ? 'YOUR TURN' : this.multi ? (d.player.name + '’S TURN').toUpperCase() : "OPPONENT'S TURN", 'Turn ' + d.turn, d.player.id !== 0);
          await sleep(1000); break;
        case 'step': this.render(); await this.onStepCoach(d.step, d.player); await sleep(60); break;
        case 'draw':
          if (d.player.id === 0) this.spawn.set(d.card.id, $('#mzones .lib', this.root).getBoundingClientRect());
          else { const z = this.multi ? $(`#opods [data-pid="${d.player.id}"] .z-lib`, this.root) : $('#ozones .lib', this.root); if (z) this.spawn.set(d.card.id, rectOf(z)); }
          this.render(); await sleep(g.step === 'setup' ? 40 : 170); break;
        case 'cast': {
          const c = d.item.card;
          if (d.player.id !== 0) {
            this.spotlight(c, `${d.player.name} casts`);
            this.render(); await sleep(950);
            const it = d.item, tg = it.target;
            const what = c.def.isCreature ? `a ${c.def.power}/${c.def.toughness} creature` : c.def.isLand ? 'a land' : (/^[aeiou]/.test(c.def.types[0] || 'spell') ? 'an ' : 'a ') + (c.def.types[0] || 'spell');
            const aim = tg ? ` It targets <b>${esc(tg.isPlayer ? (tg.id === 0 ? 'you' : tg.name) : tg.isStackItem ? 'a spell' : tg.name)}</b>.` : '';
            await this.coach(`${this.multi ? esc(d.player.name) : 'Opponent'} cast <b>${esc(c.name)}</b>, ${what}.${aim} ${esc(UI.ygoType(c.def))} It’s on the <b>stack</b> (Chain Link ${g.stack.length}). ${g.playable(me).length ? 'You may respond with an instant!' : 'You have nothing to respond with, so it will resolve.'}`, this.cfg.guided ? null : 'oppcast', false, { wait: true });
          } else { this.render(); await sleep(260); }
          break;
        }
        case 'stack': this.render(); if (d.item.controller.id !== 0) await sleep(450); else await sleep(200); break;
        case 'resolve': this.render(); this.pulseStack(); await sleep(220); break;
        case 'enter': {
          this.render();
          const n = this.nodeFor(d.card);
          if (n && d.card.def.isCreature && !d.card.def.isLand) this.burstAt(n, d.from === 'graveyard' ? 'dark' : '');
          // in a run, big and legendary creatures land with weight
          const leg = /legendary/i.test(UI.typeLine(d.card.def) || ''), big = n && this.cfg.rogue && window.RogueFX && d.card.def.isCreature && !d.card.faceDown && (leg || g.power(d.card) >= 5);
          const ms = big ? RogueFX.slam(n, d.card.def.colors, leg) : 0;
          await sleep(ms || (d.card.def.isLand ? 120 : 260)); break;
        }
        case 'recard': this.nodes.delete(d.card.id); this.render(); break;
        case 'randomMode': this.render(); this.spotlight(d.src, '🎲 ' + d.text, 2); await sleep(1700); break;
        case 'impulse': // a card was exiled that its player may still play: show it big, then keep it next to the hand
          this.render();
          if (d.player.id === 0) await this.cardScreen(d.card, { title: `🌀 ${esc(d.card.name)} is exiled`, text: `${d.src ? '<b>' + esc(d.src.name) + '</b> exiled the top card of your library. ' : ''}You may play it ${esc(d.how)}. It waits at the left end of your hand.`, options: [{ label: 'Keep it for later', cls: 'gold', value: true }] });
          else { this.spotlight(d.card, `🌀 ${d.player.name} exiles ${d.card.name} and may play it`); await sleep(950); }
          break;
        case 'leave': case 'move': this.render(); await sleep(160); break;
        case 'destroy': {
          const n = this.nodeFor(d.card);
          if (n && n.isConnected) { this.burstAt(n, d.exile ? 'blue' : ''); this.shatter(n, d.exile); n.classList.add('dying'); this.dissolved.add(String(d.card.id)); await sleep(480); n.style.visibility = 'hidden'; n.classList.remove('dying'); }
          break;
        }
        case 'damage': {
          if (d.combat) break; // combat hits were already animated by 'combatDamage'
          const t = d.target.isPlayer ? this.avatarEl(d.target) : this.nodeFor(d.target);
          const src = d.source && (this.nodeFor(d.source) || $('#stack .card:last-child', this.root));
          const col = d.source && d.source.def ? ((d.source.def.colors || [])[0] || '') : '';
          await this.projectile(src, t, d.amount, { spell: true, color: col, player: d.target.isPlayer, me: d.target.isPlayer && d.target.id === 0 });
          break;
        }
        case 'combatDamage': {
          const anims = [], sp = settings.speed;
          const lunged = new Set();
          d.events.forEach(([src, tgt, n], i) => {
            if (n <= 0) return;
            const a = this.nodeFor(src); const t = tgt.isPlayer ? this.avatarEl(tgt) : this.nodeFor(tgt);
            if (!t) return;
            const opts = { player: tgt.isPlayer, me: tgt.isPlayer && tgt.id === 0 };
            const delay = i * 90 * sp;
            if (a && src.attacking && !lunged.has(src)) {
              // the attacker rears back, then charges into its target and recoils
              lunged.add(src);
              const p = this.center(a), q = this.center(t), dx = q.x - p.x, dy = q.y - p.y, k = tgt.isPlayer ? .78 : .62;
              a.style.zIndex = 60;
              anims.push(a.animate([
                { translate: '0 0', scale: 1 },
                { translate: `${-dx * .06}px ${-dy * .06}px`, scale: 1.06, offset: .22 },
                { translate: `${dx * k}px ${dy * k}px`, scale: 1.16, offset: .5 },
                { translate: `${dx * k * .9}px ${dy * k * .9}px`, scale: 1.1, offset: .6 },
                { translate: '0 0', scale: 1 }
              ], { duration: 760 * sp, delay, easing: 'cubic-bezier(.45,0,.25,1)', composite: 'add' }).finished.catch(() => { }).then(() => { a.style.zIndex = ''; }));
              setTimeout(() => this.impact(t, n, opts), delay + 380 * sp);
            } else setTimeout(() => this.impact(t, n, opts), delay + 420 * sp);
          });
          await Promise.race([Promise.all(anims), sleep(900 * sp + d.events.length * 90 * sp)]); await sleep(260 * sp); break;
        }
        case 'life': this.render(); { const n = d.player.id === 0 ? $('#mbar .life', this.root) : this.multi ? $(`#opods [data-pid="${d.player.id}"] .pod-life`, this.root) : $('#obar .life', this.root); if (n && d.delta > 0) this.floatAt(n, '+' + d.delta, 'heal'); if (n && d.delta && this.cfg.rogue && window.RogueFX) RogueFX.bump(n, d.delta > 0); } await sleep(120); break;
        case 'tap': this.render(); await sleep(110); break;
        case 'untap': this.render(); await sleep(150); break;
        case 'attack':
          { const ds = d.defenders || [d.defender];
          this.render(); this.banner(d.player.id === 0 ? (this.multi ? 'ATTACK ' + ds.map(x => x.name).join(' + ').toUpperCase() + '!' : 'ATTACK!') : !this.multi || ds.some(x => x.id === 0) ? 'INCOMING ATTACK!' : (d.player.name + ' attacks ' + ds.map(x => x.name).join(' + ')).toUpperCase(), 'Battle Phase', d.player.id !== 0); }
          // attackers flare up and surge forward into the attack line
          d.attackers.forEach((a, i) => { const n = this.nodeFor(a); if (!n) return;
            n.animate([{ scale: .92, filter: 'brightness(1)' }, { scale: 1.14, filter: 'brightness(1.5) drop-shadow(0 0 22px rgba(255,60,60,.95))', offset: .4 }, { scale: 1, filter: 'brightness(1)' }], { duration: 560 * settings.speed, delay: i * 80 * settings.speed, easing: 'ease-out' });
            const c = this.center(n), L = this.fxLayer(), w = el('div', 'fx atkflare'); w.style.left = c.x + 'px'; w.style.top = c.y + 'px'; w.style.animationDelay = i * 80 + 'ms'; L.appendChild(w); setTimeout(() => w.remove(), 900);
          });
          await sleep(850);
          if (d.player.id !== 0 && d.defender && d.defender.id === 0 && this.cfg.guided) await this.coach(`They attack with ${d.attackers.map(a => `<b>${esc(a.name)}</b> (${g.power(a)}/${g.toughness(a)})`).join(', ')}: ${d.attackers.reduce((s2, a) => s2 + Math.max(0, g.power(a)), 0)} damage if you don’t block. Next you choose your blockers, and I’ll suggest the best ones.`, null, false, { wait: true });
          break;
        case 'block': this.render();
          (d.blocks || []).forEach(([b]) => { const n = this.nodeFor(b); if (n) n.animate([{ scale: 1, filter: 'none' }, { scale: 1.12, filter: 'brightness(1.4) drop-shadow(0 0 20px rgba(90,168,255,1))', offset: .4 }, { scale: 1, filter: 'none' }], { duration: 520 * settings.speed }); });
          await sleep(d.blocks.length ? 650 : 200); break;
        case 'pump': this.render(); { const n = this.nodeFor(d.card); if (n) this.floatAt(n, `${d.p >= 0 ? '+' : ''}${d.p}/${d.t >= 0 ? '+' : ''}${d.t}`, 'buff'); } await sleep(260); break;
        case 'teamPump': this.render(); await sleep(300); break;
        case 'wrath': { const b = $('.board', this.root); this.burstAt(b, ''); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); await sleep(500); break; }
        case 'countered': this.burstAt($('#stack', this.root), 'blue'); await sleep(450); this.render(); break;
        case 'mill': this.render(); await sleep(260); break;
        case 'eliminated': this.render(); this.banner((d.player.id === 0 ? 'You are' : d.player.name + ' is').toUpperCase() + ' OUT', d.why, d.player.id === 0); toast(`💀 <b>${esc(d.player.name)}</b> is out of the game (${esc(d.why)}). Their cards leave the battlefield.`, 4000); if (d.player === this.view) this.setView(null); this.render(); await sleep(1200); break;
        case 'reveal': if (d.player.id !== 0) toast(`${this.multi ? esc(d.player.name) + '’s' : 'Opponent’s'} hand: <b>${d.cards.map(c => esc(c.name)).join(', ') || '(empty)'}</b>`, 4000); break;
        case 'gameover': this.render(); this.checkPuzzle(); if (!this.cfg.puzzle) await this.gameOver(d.winner); break;
        default: this.render();
      }
      if (this.cfg.puzzle) this.checkPuzzle();
    }

    onStepCoach(step, p) {
      const mine = p.id === 0; const W = { wait: true };
      if (!mine) {
        if (step === 'main1') return this.coach(`<b>${this.multi ? esc(p.name) + '’s' : 'Opponent’s'} turn.</b> Watch what they do.`+' If they cast something you can answer, a <b>Respond</b> bar will appear.', 'oppturn', false, W);
        return Promise.resolve();
      }
      if (step === 'upkeep') return this.coach('<b>Untap & Upkeep</b>: all your cards stood back up. Upkeep is YGO’s <b>Standby Phase</b>.', 'upkeep', false, W);
      if (step === 'draw' && this.cfg.guided && this.g.turn > 1) return this.coach('<b>Draw Phase</b>: you drew a card, same as YGO.', 'draw', false, W);
      if (step === 'main1') return this.coach('<b>Main Phase 1</b>: play ONE land (like your one Normal Summon per turn), then cast spells. <span style="color:var(--green)">Green-glowing</span> cards are playable; the app taps your lands for you.', 'main1', false, W);
      if (step === 'main2') return this.coach('<b>Main Phase 2</b>: cast anything you held back. Then press <b>End Turn</b>.', 'main2', false, W);
      if (step === 'end') return this.coach('<b>End Phase</b>: damage on creatures heals, and you discard down to 7 cards.', 'end', false, W);
      return Promise.resolve();
    }

    // ---------- visual helpers ----------
    // Visible "who goes first" roll: flicks through every player's name and stops on the random winner.
    async rollFirst(first) {
      const g = this.g, names = g.players.map(p => p.id === 0 ? 'YOU' : p.name.toUpperCase());
      const box = el('div', 'roll-first');
      box.innerHTML = `<small>🎲 Rolling for who goes first…</small><div class="rf-name"></div><div class="rf-seats">${g.players.map(p => `<span data-id="${p.id}">${esc(p.avatar || '')} ${esc(p.id === 0 ? 'You' : p.name)}</span>`).join('')}</div>`;
      document.body.appendChild(box);
      const nm = $('.rf-name', box), seats = [...box.querySelectorAll('.rf-seats span')];
      const spins = g.players.length * (g.players.length > 2 ? 3 : 6) + first.id; // always lands on first
      for (let i = 0; i <= spins; i++) {
        const k = i % g.players.length;
        nm.textContent = names[k]; seats.forEach(x => x.classList.toggle('on', +x.dataset.id === k));
        await sleep((50 + i * i * 1.2) * settings.speed);
      }
      nm.textContent = names[first.id]; seats.forEach(x => x.classList.toggle('on', +x.dataset.id === first.id));
      box.classList.add('done', first.id === 0 ? 'me' : 'opp');
      $('small', box).textContent = first.id === 0 ? '🎲 You go first!' : `🎲 ${first.name} goes first`;
      await sleep(1400 * settings.speed);
      box.remove();
    }
    banner(text, sub, opp) {
      const b = el('div', 'banner' + (opp ? ' opp' : ''), `<small>${esc(sub || '')}</small>${esc(text)}`);
      document.body.appendChild(b); setTimeout(() => b.remove(), 1200 * settings.speed);
    }
    spotlight(c, who, slow = 1) {
      const s = el('div', 'spotlight'); s.appendChild(cardEl(c)); s.appendChild(el('div', 'who', esc(who)));
      if (slow > 1) s.style.animationDuration = (.9 * slow * settings.speed) + 's';
      document.body.appendChild(s); setTimeout(() => s.remove(), 950 * slow * settings.speed);
      this.preview(c, true);
    }
    floatAt(n, text, cls) {
      const r = rectOf(n);
      const f = el('div', 'float ' + (cls || ''), esc(text));
      f.style.left = (r.left + r.width / 2 - 20) + 'px'; f.style.top = (r.top + r.height / 3) + 'px';
      document.body.appendChild(f); setTimeout(() => f.remove(), 1000 * settings.speed);
    }
    burstAt(n, cls) {
      if (!n) return;
      const r = rectOf(n);
      const b = el('div', 'burst ' + (cls || ''));
      b.style.left = (r.left + r.width / 2) + 'px'; b.style.top = (r.top + r.height / 2) + 'px';
      document.body.appendChild(b); setTimeout(() => b.remove(), 520 * settings.speed);
    }
    // ---------- Arena-style combat FX ----------
    fxLayer() { let l = document.getElementById('fxlayer'); if (!l) { l = el('div', ''); l.id = 'fxlayer'; document.body.appendChild(l); } return l; }
    center(n) { const r = rectOf(n); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; }
    // a hit lands on a card or a player: claw slash, big damage number, red flash, shake
    impact(t, amount, opts = {}) {
      if (!t || !t.isConnected) return;
      const sp = settings.speed, c = this.center(t), L = this.fxLayer();
      const put = (cls, html, life) => { const e = el('div', 'fx ' + cls, html || ''); e.style.left = c.x + 'px'; e.style.top = c.y + 'px'; L.appendChild(e); setTimeout(() => e.remove(), life * sp); return e; };
      put('slash' + (opts.spell ? ' spell' : ''), '<i></i><i></i><i></i>', 520);
      put('ring' + (opts.spell ? ' spell' : ''), '', 520);
      const big = amount >= 5 || opts.player;
      const num = put('dmgnum' + (big ? ' big' : ''), '−' + amount, 1250);
      if (opts.player && !opts.me) { num.style.top = (c.y + 70) + 'px'; num.style.left = (c.x + 90) + 'px'; } // keep it on screen below the opponent's portrait
      if (opts.player && opts.me) { num.style.top = (c.y - 40) + 'px'; num.style.left = (c.x + 90) + 'px'; }
      for (let i = 0; i < (big ? 14 : 8); i++) { const s = put('spark', '', 650); const a = Math.random() * Math.PI * 2, d = 50 + Math.random() * (big ? 110 : 70); s.style.setProperty('--dx', Math.cos(a) * d + 'px'); s.style.setProperty('--dy', Math.sin(a) * d + 'px'); }
      t.animate([{ filter: 'none' }, { filter: 'brightness(1.7) sepia(1) saturate(7) hue-rotate(-45deg)', offset: .25 }, { filter: 'none' }], { duration: 480 * sp });
      t.animate([{ translate: '0 0' }, { translate: '-9px 3px' }, { translate: '8px -3px' }, { translate: '-5px 2px' }, { translate: '3px 0' }, { translate: '0 0' }], { duration: 380 * sp, composite: 'add' });
      if (opts.player) {
        const life = $(opts.me ? '#mbar .life' : '#obar .life', this.root);
        if (life) life.animate([{ color: '#ff3b4f', transform: 'scale(1.45)', textShadow: '0 0 24px #f00' }, { transform: 'scale(1)' }], { duration: 700 * sp, easing: 'ease-out' });
        if (amount >= 3) { const b = $('.board', this.root); b.animate([{ translate: '0 0' }, { translate: '-10px 4px' }, { translate: '9px -4px' }, { translate: '-6px 2px' }, { translate: '0 0' }], { duration: 420 * sp, composite: 'add' }); }
        if (opts.me) { const v = el('div', 'fx vignette'); L.appendChild(v); setTimeout(() => v.remove(), 650 * sp); }
      }
    }
    // a glowing bolt flies from a spell / source to its target, then hits
    async projectile(from, to, amount, opts = {}) {
      const sp = settings.speed;
      if (!from || !from.isConnected || !to) { this.impact(to, amount, opts); await sleep(260 * sp); return; }
      const a = this.center(from), b = this.center(to), L = this.fxLayer();
      const orb = el('div', 'fx orb' + (opts.color ? ' ' + opts.color : '')); orb.style.left = a.x + 'px'; orb.style.top = a.y + 'px'; L.appendChild(orb);
      await orb.animate([{ translate: '0 0', scale: .4 }, { translate: `${b.x - a.x}px ${b.y - a.y}px`, scale: 1.2 }], { duration: 320 * sp, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' }).finished.catch(() => { });
      orb.remove(); this.impact(to, amount, opts); await sleep(280 * sp);
    }
    // the dying card shatters into embers
    shatter(n, exile) {
      const c = this.center(n), L = this.fxLayer(), sp = settings.speed;
      for (let i = 0; i < 18; i++) {
        const s = el('div', 'fx ember' + (exile ? ' blue' : '')); s.style.left = (c.x + (Math.random() - .5) * c.w) + 'px'; s.style.top = (c.y + (Math.random() - .5) * c.h) + 'px';
        s.style.setProperty('--dx', (Math.random() - .5) * 160 + 'px'); s.style.setProperty('--dy', (-40 - Math.random() * 120) + 'px'); s.style.animationDelay = (Math.random() * 120) + 'ms';
        L.appendChild(s); setTimeout(() => s.remove(), 900 * sp);
      }
    }
    // red lines tie each blocker to the attacker it blocks
    drawBlockLines() {
      let svg = document.getElementById('blocklines');
      const pairs = [];
      if (this.g && this.active && this.root.isConnected) { // the lines end with the duel
        this.g.players.forEach(p => p.battlefield.forEach(c => { if (c.blocking) pairs.push([c, c.blocking]); }));
        if (this.mode === 'block') this.blockMap.forEach((a, b) => pairs.push([b, a]));
      }
      if (!pairs.length) { if (svg) svg.innerHTML = ''; return; }
      if (!svg) { svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.id = 'blocklines'; document.body.appendChild(svg); }
      svg.setAttribute('viewBox', `0 0 ${innerWidth} ${innerHeight}`);
      svg.innerHTML = pairs.map(([b, a]) => {
        const nb = this.nodeFor(b), na = this.nodeFor(a); if (!nb || !na) return '';
        const p = this.center(nb), q = this.center(na);
        return `<line x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}" class="bl-glow"/><line x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}" class="bl"/><circle cx="${q.x}" cy="${q.y}" r="7" class="bl-dot"/>`;
      }).join('');
    }
    pulseStack() { const s = $('#stack', this.root); if (s) s.animate([{ filter: 'brightness(2)' }, { filter: 'none' }], { duration: 300 }); }
    nodeFor(c) { const e = this.nodes.get(c.id); return e && e.node.isConnected ? e.node : null; }

    // ---------- rendering ----------
    cardNode(c, face) {
      let e = this.nodes.get(c.id);
      const key = face + '|' + c.name + (c.faceDown ? '|fd' : ''); // a card that turns face down/up or transforms gets a fresh picture
      if (!e || e.key !== key) {
        const node = face === 'back' ? cardEl(c, { back: true }) : cardEl(c);
        node.dataset.cid = c.id;
        e = { node, face, key }; this.nodes.set(c.id, e);
      }
      return e.node;
    }
    decorate(n, c, zone) {
      const g = this.g;
      n.querySelectorAll('.pt,.badges,.sick,.counter,.dmg,.loy,.blocktag,.extag').forEach(x => x.remove());
      const cl = n.classList;
      ['tapped', 'attacking', 'blocking', 'playable', 'activatable', 'targetable', 'attack-sel', 'block-src', 'from-exile', 'attachment'].forEach(k => cl.remove(k));
      // the same node moves from hand to table: drop the spacing it had there, or lands stop stacking and cover the creatures
      n.style.rotate = n.style.margin = n.style.left = n.style.top = '';
      if (zone === 'battlefield') {
        if (c.tapped) cl.add('tapped');
        if (g.isCreature(c)) {
          const p = g.power(c), t = g.toughness(c);
          const bp = c.def.power || 0, bt = c.def.toughness || 0;
          const pt = el('div', 'pt' + (p > bp || t > bt ? ' up' : p < bp || t < bt ? ' down' : '') + (c.damage ? ' hurt' : ''), `${p}/${t - c.damage}`);
          n.appendChild(pt);
          if (c.sick && !g.has(c, 'haste') && g.active === c.controller.id) n.appendChild(el('div', 'sick', '💤'));
          if (c.attacking) cl.add('attacking');
          if (c.blocking) { cl.add('blocking'); n.appendChild(el('div', 'blocktag', '🛡 ' + esc(c.blocking.name))); }
        }
        if (c.def.types.includes('planeswalker') && !g.isCreature(c)) n.appendChild(el('div', 'loy', c.counters.loyalty));
        if (c.counters.p1 || c.counters.m1 || c.counters.stun) n.appendChild(el('div', 'counter', (c.counters.p1 || c.counters.m1 ? (c.counters.p1 - c.counters.m1 > 0 ? '+' : '') + (c.counters.p1 - c.counters.m1) : '') + (c.counters.stun ? '💫' + (c.counters.stun > 1 ? c.counters.stun : '') : '')));
        const kws = g.keywords(c).filter(k => ['flying', 'trample', 'deathtouch', 'lifelink', 'first strike', 'double strike', 'vigilance', 'haste', 'menace', 'hexproof', 'indestructible', 'reach', 'defender', 'unblockable'].includes(k));
        const extra = c.temp.length && g.isCreature(c);
        if (kws.length && g.isCreature(c)) {
          const ICONS = { flying: '🪽', trample: '🦶', deathtouch: '☠', lifelink: '❤', 'first strike': '⚔', 'double strike': '⚔⚔', vigilance: '👁', haste: '⚡', menace: '😈', hexproof: '🛡', indestructible: '💎', reach: '🕸', defender: '🧱', unblockable: '👻' };
          const b = el('div', 'badges'); kws.slice(0, 4).forEach(k => b.appendChild(el('span', '', ICONS[k] || k))); n.appendChild(b);
        }
        if (extra) { /* temp pumps already reflected in pt */ }
      }
      // interaction highlights
      const id = c.id;
      if (this.suggestIds && this.suggestIds.has(id)) cl.add('suggest'); else cl.remove('suggest');
      if (this.hl) {
        if (this.hl.playable.has(id)) cl.add('playable');
        if (this.hl.activatable.has(id)) cl.add('activatable');
        if (this.hl.targets.has(id)) cl.add('targetable');
      }
      if (this.mode === 'attack') { if (this.sel.has(c)) cl.add('attack-sel'); else if (this.attackCands && this.attackCands.includes(c)) cl.add('playable'); }
      if (this.multi) { const t = this.mode === 'attack' && this.sel.has(c) ? (this.attackTo.get(c) || this.vo()) : c.attacking && this.g.combat ? this.g.defOf(c) : null; if (t) n.dataset.to = '→ ' + (t.id === 0 ? 'YOU' : t.avatar + ' ' + t.name.split(/[ ,]/)[0]); else delete n.dataset.to; }
      if (this.mode === 'block') {
        if (this.blockSel === c) cl.add('block-src');
        else if (this.blockPossible.includes(c) && !this.blockMap.has(c)) cl.add('playable');
        if (this.blockMap.has(c)) { cl.add('blocking'); n.appendChild(el('div', 'blocktag', '🛡 ' + esc(this.blockMap.get(c).name))); }
        if (this.blockSel && this.blockAttackers.includes(c) && this.g.canBlock(this.blockSel, c)) cl.add('targetable');
      }
    }
    // ---------- multiplayer: which opponent is shown in the top area ----------
    vo() { const g = this.g; if (this.view && (!this.view.lost || !g.players.slice(1).some(p => !p.lost))) return this.view; return g.players.slice(1).find(p => !p.lost) || g.players[1]; }
    setView(p) {
      const g = this.g; if (!p || p.id === 0) p = null;
      this.view = p || g.players.slice(1).find(x => !x.lost) || g.players[1];
      if (this.multi) { g.players[0].focus = this.view; }
      if (this.mode === 'attack' && this.multi && this.attackCands) { // re-plan the attack against the new defender
        const w = Coach.attack(g, g.players[0], this.attackCands); if (this.review) this.review.expect('attack', w);
        this.advise(w.then(r => Object.assign({}, r, { html: r.html + '<br>Tap creatures to choose attackers, or press <b>★ Suggested</b>.' })));
      }
      if (this.root) this.render();
    }
    avatarEl(p) { if (p.id === 0) return $('#mbar .avatar', this.root); if (this.multi) return $(`#opods [data-pid="${p.id}"] .avatar`, this.root); return $('#obar .avatar', this.root); }
    phone() { return PHONE.matches && document.body.classList.contains('tv2'); }
    peekKey() { const g = this.g; return [g.turn, g.active, this.mode === 'target'].join(':'); }
    // phones show one opponent's board at a time: the one you tapped, else whoever matters right now
    shownOpp() {
      const g = this.g, opps = g.players.slice(1).filter(p => !p.lost);
      const has = p => this.targetLegal.some(t => t === p || (t && !t.isPlayer && t.controller === p));
      const peeked = this.peekPid && this._peekKey === this.peekKey() && opps.find(p => p.id === this.peekPid);
      if (peeked) return peeked;
      const cur = g.players[g.active], def = cur && cur.id !== 0 && !cur.lost ? cur : this.vo();
      if (this.mode === 'target' && this.targetLegal && !has(def)) return opps.find(has) || def;
      return def;
    }
    peekOpp(p) { this.peekPid = p.id; this._peekKey = this.peekKey(); this.render(); }
    renderPods() {
      const g = this.g, box = $('#opods', this.root), me = g.players[0], opps = g.players.slice(1);
      const v = this.vo(), cur = g.players[g.active], defs = g.combat ? g.players.filter(x => g.isAttacked(x)) : [];
      const who = x => x.id === 0 ? 'YOU' : x.name;
      if (!box._built) {
        box.dataset.n = opps.length;
        box.innerHTML = opps.map(p => `<div class="opod field opp mat" data-pid="${p.id}">
          <div class="pod-head">
            <div class="avatar${p.art ? ' art' : ''}" data-player="${p.id}"${p.art ? ` style="background-image:url('${esc(p.art)}')"` : ''}>${p.art ? '' : p.avatar}</div>
            <div class="pod-who"><div class="pod-name"><b></b><span class="pod-style"></span></div>
              <div class="pod-stats"><span class="zchip" title="Cards in hand">✋ <b class="v-hand"></b></span><span class="zchip v-cmd" title="Commander damage this player has taken (21 from one commander = out)"></span><span class="v-pool"></span></div></div>
            <div class="pod-tag"></div>
            <div class="pod-cmdbox" title="Command zone: their commander lives here"><div class="pod-cmdzone z-cmd"></div><span>Command</span></div>
            <div class="pod-life" title="Life"></div>
          </div>
          <div class="pod-body">
            <div class="pod-lanes"><button class="seetable" title="See this table bigger" aria-label="See this table bigger">🔍</button>
              <div class="mat-row"><div class="lane lands" data-label="⛰ Lands"></div><div class="lane others" data-label="✦ Artifacts · Ench."></div></div>
              <div class="lane creatures" data-label="⚔ Creatures"></div>
            </div>
            <div class="pod-zones">
              <div class="pzone z-lib" title="Library: cards left to draw"><b class="v-lib"></b><span>Library</span></div>
              <div class="pzone zchip click z-gy" data-z="graveyard" title="Graveyard (click to view)"><b class="v-gy"></b><span>Graveyard</span></div>
              <div class="pzone zchip click z-ex" data-z="exile" title="Exile (click to view)"><b class="v-ex"></b><span>Exile</span></div>
            </div>
          </div>
        </div>`).join('');
        box._built = true;
        const RGB = { W: '236,222,170', U: '92,158,255', B: '160,120,200', R: '255,98,82', G: '88,198,112' }, NONE = '170,172,190';
        for (const p of opps) {
          const pod = $(`[data-pid="${p.id}"]`, box);
          const ci = ['W', 'U', 'B', 'R', 'G'].filter(k => (p.commanderIdentity || []).includes(k));
          const cols = ci.length ? ci.map(k => RGB[k]) : [NONE];
          pod.style.setProperty('--mat', cols[0]);
          pod.style.setProperty('--ci-border', cols.length > 1 ? `linear-gradient(135deg, ${cols.map((c2, i) => `rgba(${c2},.75) ${Math.round(i * 100 / (cols.length - 1))}%`).join(', ')})` : `linear-gradient(rgba(${cols[0]},.7), rgba(${cols[0]},.7))`);
          pod.style.setProperty('--ci-tint', cols.length > 1 ? `linear-gradient(135deg, ${cols.map(c2 => `rgba(${c2},.07)`).join(', ')})` : `linear-gradient(rgba(${cols[0]},.07), rgba(${cols[0]},.03))`);
          pod.dataset.ci = ci.join('') || 'C';
        }
      }
      // which board is open on a phone (set before drawing, so card rows measure themselves at the right size)
      const inPlay = opps.filter(p => !p.lost), table = inPlay.length ? inPlay : opps, shown = this.shownOpp();
      table.forEach((p, i) => $(`[data-pid="${p.id}"]`, box).style.setProperty('--i', i + 1));
      box.style.setProperty('--alive', table.length);
      box.style.setProperty('--tabcols', table.map(p => p === shown ? 'minmax(0, 1.35fr)' : 'minmax(0, 1fr)').join(' '));
      for (const p of opps) {
        const pod = $(`[data-pid="${p.id}"]`, box), q = sel => $(sel, pod);
        pod.classList.toggle('shown', p === shown);
        pod.classList.toggle('hastarget', this.mode === 'target' && p !== shown && this.targetLegal.some(t => t && (t === p || (!t.isPlayer && t.controller === p))));
        q('.pod-name b').textContent = p.name + (p.monarch ? ' 👑' : '');
        q('.pod-style').textContent = p.title || '';
        q('.v-hand').textContent = p.hand.length; q('.v-lib').textContent = p.library.length; q('.v-gy').textContent = p.graveyard.length; q('.v-ex').textContent = p.exile.length;
        const cd = Object.values(p.cmdDamage); q('.v-cmd').textContent = cd.length ? '⚔ ' + Math.max(...cd) + '/21' : ''; q('.v-cmd').style.display = cd.length ? '' : 'none';
        q('.v-pool').innerHTML = Object.entries(p.pool).filter(([, x]) => x).map(([k, x]) => `<span class="pip ${k}">${x}</span>`).join('');
        const life = q('.pod-life'); life.textContent = p.lost ? '–' : p.life; life.classList.toggle('low', p.life <= 10); life.classList.toggle('over', !p.lost && p.life > (p.normal || Infinity));
        let tag = '', cls = '';
        if (p.lost) { tag = '💀 Out of the game'; cls = 'out'; }
        else if (cur === p) { if (defs.length) { tag = '⚔ Attacking ' + defs.map(who).join(' + '); cls = defs.some(x => x.id === 0) ? 'atkyou' : 'turn'; } else { tag = '⏳ Their turn'; cls = 'turn'; } }
        else if (defs.includes(p)) { tag = cur.id === 0 ? '⚔ You’re attacking them' : '🛡 Attacked by ' + cur.name; cls = 'defending'; }
        else if (g.active === 0 && v === p) { tag = '🎯 Your target'; cls = 'target'; }
        if (this.mode === 'attack' && !p.lost) { const mine = [...this.sel].filter(c => (this.attackTo.get(c) || v) === p); if (mine.length) { tag = `⚔ ${mine.length} attacker${mine.length > 1 ? 's' : ''} · ${mine.reduce((t2, c) => t2 + Math.max(0, g.power(c)), 0)} dmg` + (v === p ? ' 🎯' : ''); cls = 'target'; } }
        const idle = tag === '🎯 Your target'; if (this.phone()) tag = tag.replace(/ attackers? · (\d+) dmg/, ' → $1 dmg').replace('You’re attacking them', 'Attacked by you');
        const t = q('.pod-tag'); t.textContent = tag; t.className = 'pod-tag ' + cls + (idle ? ' idle' : '');
        ['turn', 'atkyou', 'defending', 'target', 'out'].forEach(k => pod.classList.toggle(k, cls === k));
        pod.classList.toggle('mytarget', !p.lost && v === p && g.active === 0);
        pod.title = g.active === 0 && !p.lost && v !== p ? 'Click an empty spot to make ' + p.name + ' your attack target' : '';
        $('.avatar', pod).classList.toggle('targetable', !!(this.hl && this.hl.players.has(p.id)));
        const top = p.graveyard[p.graveyard.length - 1], gz = q('.pzone.z-gy'), art = top && top.def.raw && top.def.raw.img ? `url("${top.def.raw.img}")` : '';
        if (gz._art !== art) { gz._art = art; gz.style.setProperty('--top', art || 'none'); gz.classList.toggle('has', !!art); }
        const slot = q('.pod-cmdzone');
        const want = p.command.map(c => { const n = this.cardNode(c, 'face'); this.decorate(n, c, 'command'); return n; });
        const have = [...slot.querySelectorAll('.card')];
        if (want.length !== have.length || want.some((n, i) => n !== have[i])) slot.replaceChildren(...want);
        this.renderField(p, q('.lane.creatures'), q('.lane.lands'), q('.lane.others'));
      }
      // players who lost leave the table: hide their area and let the others take the space
      const alive = opps.filter(p => !p.lost);
      opps.forEach(p => { const pod = $(`[data-pid="${p.id}"]`, box); if (pod) pod.style.display = p.lost && alive.length ? 'none' : ''; });
      box.dataset.n = alive.length || opps.length;
      let out = $('#outlist', this.root);
      const gone = opps.filter(p => p.lost);
      if (gone.length) {
        if (!out) { out = el('div', 'outlist'); out.id = 'outlist'; const ph = $('#phases', this.root); ph.parentNode.insertBefore(out, ph.nextSibling); }
        const html = '💀 Out: ' + gone.map(p => `<span>${esc(p.avatar || '')} ${esc(p.name)}</span>`).join(' ');
        if (out.innerHTML !== html) out.innerHTML = html;
      } else if (out) out.remove();
    }
    renderTabs() {
      const box = $('#otabs', this.root); if (!box) return;
      const g = this.g; box.classList.toggle('hidden', !this.multi); $('.board', this.root).classList.toggle('multi', !!this.multi); if (!this.multi) return;
      const v = this.vo(), cur = g.players[g.active];
      const key = g.players.slice(1).map(p => [p.id, p.life, p.lost, p.hand.length, p.battlefield.length, cur === p, v === p, Object.values(g.players[0].cmdDamage).join(','), g.combat && g.combat.defender && g.combat.defender.id, this.hl && this.hl.players.has(p.id)].join(':')).join('|') + '|' + g.players[0].lost;
      if (box._k === key) return; box._k = key;
      box.innerHTML = g.players.slice(1).map(p => {
        const cre = p.battlefield.filter(c => g.isCreature(c)).length;
        const atkMe = g.combat && cur === p && g.combat.defender && g.combat.defender.id === 0;
        const tag = p.lost ? '<span class="ot-tag out">💀 out</span>' : cur === p ? `<span class="ot-tag turn">${atkMe ? '⚔ attacking you' : '⏳ their turn'}</span>` : g.combat && g.combat.defender === p ? '<span class="ot-tag def">🛡 defending</span>' : '';
        return `<button class="otab${p === v ? ' on' : ''}${p.lost ? ' lost' : ''}" data-pid="${p.id}" title="Show ${esc(p.name)}’s battlefield"><span class="tav avatar${this.hl && this.hl.players.has(p.id) ? ' targetable' : ''}" data-player="${p.id}">${p.avatar}</span><span class="ot-main"><b>${esc(p.name)}</b><small>${esc(p.title || '')}</small></span><span class="ot-life${!p.lost && p.life > (p.normal || Infinity) ? ' over' : ''}">${p.lost ? '–' : p.life}</span><span class="ot-meta">✋${p.hand.length} · ⚔${cre}</span>${tag}</button>`;
      }).join('');
      box.querySelectorAll('.otab').forEach(b => b.onclick = e => {
        const p = g.players[+b.dataset.pid];
        if (this.mode === 'target' && e.target.closest('.tav') && this.targetLegal.includes(p)) return; // handled as a target click
        this.setView(p);
      });
    }
    render() {
      if (!this.root || !this.g) return;
      const g = this.g; const me = g.players[0], op = this.vo();
      const before = new Map();
      const zoneOf = n => { const z = n.parentElement && n.parentElement.closest('[id]'); return z ? z.id : ''; };
      this.root.querySelectorAll('[data-cid]').forEach(n => {
        if (n.offsetParent === null) return;
        const r = n.getBoundingClientRect(); // where the card is on screen right now (mid-animation included)
        before.set(n.dataset.cid, { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: n.offsetWidth, zone: zoneOf(n) });
      });
      this.hl = this.computeHighlights();

      $('.board', this.root).classList.toggle('multi', !!this.multi); $('#opods', this.root).classList.toggle('hidden', !this.multi);
      if (this.multi) this.renderPods();
      else { this.renderBar($('#obar', this.root), op); const oh = $('#ohand', this.root); oh.replaceChildren(...op.hand.map(c => this.cardNode(c, 'back'))); }
      this.renderBar($('#mbar', this.root), me);
      const mh = $('#mhand', this.root);
      // exiled cards you may still play (Lightning, Security Sergeant...) wait at the left end of your hand
      const fromEx = [...new Set(g.castPermsFor(me).filter(x => x.zone === 'exile').map(x => x.card))];
      const shown = fromEx.concat(me.hand);
      const hand = shown.map((c, i) => {
        const n = this.cardNode(c, 'face'); this.decorate(n, c, 'hand'); n.style.rotate = ((i - (shown.length - 1) / 2) * (this.phone() ? 1 : 2.2)) + 'deg';
        if (c.zone === 'exile') { n.classList.add('from-exile'); n.appendChild(el('div', 'extag', '🌀 EXILE')); }
        return n;
      });
      mh.replaceChildren(...hand);
      const cw = (hand[0] && hand[0].offsetWidth) || 112, n = Math.max(1, hand.length);
      const avail = Math.max(150, mh.clientWidth - (this.phone() ? 24 : this.compact() ? 10 : 460));
      const per = Math.min(cw - (cw > 80 ? 18 : 10), avail / n);
      hand.forEach(x => x.style.margin = `0 ${(per - cw) / 2}px`);
      // battlefields
      if (!this.multi) this.renderField(op, $('#ocre', this.root), $('#olan', this.root), $('#ooth', this.root));
      this.renderField(me, $('#mcre', this.root), $('#mlan', this.root), $('#moth', this.root));
      this.drawBlockLines(); clearTimeout(this._blT); this._blT = setTimeout(() => this.drawBlockLines(), 380);
      // stack
      const st = $('#stack', this.root);
      st.replaceChildren(...g.stack.map(it => {
        if (it.card) { const n = this.cardNode(it.card, 'face'); this.decorate(n, it.card, 'stack'); if (this.hl.stackTargets.has(it.id)) n.classList.add('targetable'); n.dataset.sid = it.id; return n; }
        const a = el('div', 'ab', '✦ ' + esc((it.src && it.src.name) || '') + '<br>' + esc(Engine.shortText(it.text).slice(0, 60)));
        return a;
      }));
      // phases
      const curPhase = COMBAT_STEPS.includes(g.step) ? 'combat' : g.step === 'cleanup' ? 'end' : g.step;
      this.root.querySelectorAll('.phase').forEach(p => { p.classList.toggle('on', p.dataset.ph === curPhase); p.classList.toggle('opp', g.active !== 0); });
      this.renderActions(); this.renderPay(); this.renderPick(); this.renderVeil(); if (this.drawTable) this.drawTable();
      // never cover creatures you need to click while choosing attackers, blockers or targets
      if (['block', 'attack', 'target'].includes(this.mode) && !this._coachWait) { const mc = $('#mcoach', this.root); if (mc && !mc.classList.contains('full')) mc.classList.add('hidden'); }

      // FLIP
      const present = new Set();
      // where a card rests in the layout, ignoring transforms and running animations
      const rest = n => {
        const op = n.offsetParent;
        if (!op) { const r = n.getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; }
        const pr = op.getBoundingClientRect();
        return { cx: pr.left + op.clientLeft - op.scrollLeft + n.offsetLeft + n.offsetWidth / 2, cy: pr.top + op.clientTop - op.scrollTop + n.offsetTop + n.offsetHeight / 2 };
      };
      this.root.querySelectorAll('[data-cid]').forEach(n => {
        const cid = n.dataset.cid; present.add(cid);
        n.style.visibility = '';
        if (n.offsetParent === null) return;
        const r1 = rest(n);
        const last = n._rest; n._rest = r1;
        const running = n._flip && n._flip.playState === 'running';
        // same resting spot as before: let any move in progress finish instead of restarting it
        if (last && Math.abs(last.cx - r1.cx) < 1 && Math.abs(last.cy - r1.cy) < 1 && (running || !this.spawn.has(+cid))) return;
        let r0 = before.get(cid);
        const sp = this.spawn.get(+cid);
        if (sp) r0 = { cx: sp.left + sp.width / 2, cy: sp.top + sp.height / 2, w: sp.width, zone: 'pile' };
        if (!r0) return;
        if (n._flip) { n._flip.cancel(); n._flip = null; }
        const dx = r0.cx - r1.cx, dy = r0.cy - r1.cy;
        const sameZone = r0.zone === zoneOf(n);
        if (Math.hypot(dx, dy) < (sameZone ? 14 : 2)) return; // tiny shuffle within a row: just snap
        const s = sameZone ? 1 : Math.max(0.3, Math.min(3, r0.w / (n.offsetWidth || r0.w)));
        n._flip = n.animate([{ translate: `${dx}px ${dy}px`, scale: s }, { translate: '0 0', scale: 1 }], { duration: 360 * settings.speed, easing: 'cubic-bezier(.2,.8,.2,1)' });
      });
      for (let [cid, r0] of before) {
        if (present.has(cid)) continue;
        if (this.dissolved.has(cid)) { this.dissolved.delete(cid); continue; }
        const c = g.findCard(+cid); if (!c && !this.nodes.get(+cid)) continue;
        const zone = c ? c.zone : 'gone';
        const owner = c ? c.owner : null;
        let target = null;
        if (owner && owner.id !== 0 && this.multi) target = $(`#opods [data-pid="${owner.id}"] .z-${zone === 'graveyard' ? 'gy' : zone === 'exile' ? 'ex' : zone === 'library' ? 'lib' : 'cmd'}`, this.root) || $(`#opods [data-pid="${owner.id}"]`, this.root);
        else if (owner && ['graveyard', 'exile', 'library', 'command'].includes(zone)) target = $(`#${owner.id === 0 ? 'mzones' : 'ozones'} .${zone === 'graveyard' ? 'gy' : zone === 'exile' ? 'ex' : zone === 'library' ? 'lib' : 'cmd'}`, this.root);
        const e = this.nodes.get(+cid); if (!e) continue;
        const ghost = e.node.cloneNode(true);
        const gw = r0.w || 80, gh = gw * 1.4;
        r0 = { left: r0.cx - gw / 2, top: r0.cy - gh / 2, width: gw, height: gh };
        ghost.style.cssText = `position:fixed;left:${r0.left}px;top:${r0.top}px;width:${r0.width}px;height:${r0.height}px;z-index:120;pointer-events:none;margin:0;rotate:0deg;translate:none;scale:none`;
        ghost.classList.remove('tapped');
        document.body.appendChild(ghost);
        const r1 = target ? rectOf(target) : { left: r0.left, top: r0.top - 40, width: r0.width, height: r0.height };
        ghost.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${r1.left - r0.left}px,${r1.top - r0.top}px) scale(${Math.max(.2, r1.width / r0.width)})`, opacity: target ? .9 : 0 }], { duration: 420 * settings.speed, easing: 'ease-in' }).finished.then(() => ghost.remove()).catch(() => ghost.remove());
      }
      this.spawn.clear();
    }
    renderBar(bar, p) {
      const g = this.g;
      const isMe = p.id === 0;
      if (!bar._built) {
        bar.innerHTML = `
          <div class="avatar${p.art ? ' art' : ''}" data-player="${p.id}"${p.art ? ` style="background-image:url('${esc(p.art)}')"` : ''}>${p.art ? '' : p.avatar}</div>
          <div><div class="pname"></div><div class="muted" style="font-size:12px">${isMe ? '' : esc(p.title || '')} ${!isMe && this.cfg.aiLevel ? '· AI level ' + this.cfg.aiLevel : ''}</div></div>
          <div class="life"></div>
          <div class="manapool"></div>
          <div class="spacer"></div>
          <div class="chip cmddmg" title="Commander damage taken"></div>
          <div class="chip handc" title="Cards in hand"></div>`;
        // the piles live in the playmat's zone column
        $(isMe ? '#mzones' : '#ozones', this.root).innerHTML = `
          <div class="pile lib" title="Library (deck)"><span class="cnt"></span><span class="lbl">Library</span></div>
          <div class="pile gy" title="Graveyard — click to view"><span class="cnt" style="position:relative"></span><span class="lbl">Graveyard</span></div>
          <div class="pile ex" title="Exile — click to view"><span class="cnt"></span><span class="lbl">Exile</span></div>
          ${g.format === 'commander' ? `<div class="pile cmd" title="Command zone"><span class="lbl">Command</span></div>` : ''}`;
        bar._built = true; bar._v = {};
      }
      const zones = $(isMe ? '#mzones' : '#ozones', this.root);
      const q = sel => $(sel, bar) || $(sel, zones);
      const set = (key, sel, val, html) => { if (bar._v[key] === val) return; bar._v[key] = val; const e = q(sel); if (html) e.innerHTML = val; else e.textContent = val; };
      set('name', '.pname', esc(p.name) + (p.monarch ? ' <span class="monarch" title="Monarch">👑</span>' : ''), true);
      if (this.cfg.rogue) set('life', '.life', UI.lifeVial(p.life, p.normal, p.cap) + `<b>${p.life}</b>`, true); else set('life', '.life', String(p.life));
      const lifeN = $('.life', bar); lifeN.classList.toggle('low', p.life <= (g.format === 'commander' ? 10 : 5)); lifeN.classList.toggle('vialed', !!this.cfg.rogue); lifeN.classList.toggle('over', p.life > (p.normal || Infinity));
      lifeN.title = p.life > p.normal ? `${p.life} life: ${p.life - p.normal} over normal (${p.normal})` : `${p.life} life`;
      set('pool', '.manapool', Object.entries(p.pool).filter(([, v]) => v).map(([k, v]) => `<span class="pip ${k}">${v}</span>`).join(''), true);
      const cd = Object.keys(p.cmdDamage).length ? `⚔ Cmdr dmg: ${Math.max(...Object.values(p.cmdDamage))}/21` : '';
      set('cmd', '.cmddmg', cd); $('.cmddmg', bar).style.display = cd ? '' : 'none';
      set('hand', '.handc', '✋ ' + p.hand.length);
      set('lib', '.lib .cnt', String(p.library.length));
      set('gyn', '.gy .cnt', String(p.graveyard.length));
      set('ex', '.ex .cnt', String(p.exile.length));
      // graveyard picture: only swap it when the top card actually changes
      const top = p.graveyard[p.graveyard.length - 1];
      const topId = top ? top.id : 0;
      if (bar._v.gyTop !== topId) {
        bar._v.gyTop = topId;
        const gy = q('.gy'); const old = $('img', gy); if (old) old.remove();
        const art = top && top.def.raw && top.def.raw.art;
        if (art) { const img = new Image(); img.src = art; img.onerror = () => img.remove(); gy.prepend(img); }
      }
      $('.avatar', bar).classList.toggle('targetable', !!(this.hl && this.hl.players.has(p.id)));
      if (g.format === 'commander') {
        const slot = q('.cmd');
        const want = p.command.map(c => { const n = this.cardNode(c, 'face'); this.decorate(n, c, 'command'); return n; });
        const have = [...slot.querySelectorAll('.card')];
        if (want.length !== have.length || want.some((n, i) => n !== have[i])) { have.forEach(n => n.remove()); want.forEach(n => slot.prepend(n)); }
      }
    }
    renderField(p, cre, lan, oth) {
      const g = this.g;
      const attached = new Map();
      p.battlefield.forEach(c => { if (c.attachedTo && c.attachedTo.zone === 'battlefield') { const k = c.attachedTo.id; if (!attached.has(k)) attached.set(k, []); attached.get(k).push(c); } });
      // attachments of permanents controlled by others still render next to target
      g.players.forEach(pl => pl !== p && pl.battlefield.forEach(c => { if (c.attachedTo && c.attachedTo.controller === p) { const k = c.attachedTo.id; if (!attached.has(k)) attached.set(k, []); attached.get(k).push(c); } }));
      const isAttachment = c => c.attachedTo && c.attachedTo.zone === 'battlefield';
      const creatures = [], others = [], lands = [];
      p.battlefield.forEach(c => {
        if (isAttachment(c)) return;
        if (c.def.isLand && !g.isCreature(c)) lands.push(c);
        else if (g.isCreature(c) || c.def.types.includes('planeswalker')) creatures.push(c);
        else others.push(c);
      });
      const wrap = c => {
        const n = this.cardNode(c, 'face'); this.decorate(n, c, 'battlefield');
        const at = attached.get(c.id);
        if (!at) return n;
        const w = el('div', 'attach-stack');
        at.forEach((a, i) => { const an = this.cardNode(a, 'face'); this.decorate(an, a, 'battlefield'); an.classList.add('attachment'); an.style.left = (12 + i * 10) + 'px'; an.style.top = (-14 - i * 8) + 'px'; w.appendChild(an); });
        w.appendChild(n);
        return w;
      };
      // Arena-style stacking: identical permanents (same name and same state) share one pile; each card stays clickable.
      const stateKey = c => [c.name, c.tapped ? 1 : 0, c.attacking ? 1 : 0, c.blocking ? c.blocking.id : 0, c.damage || 0, JSON.stringify(c.counters || {}),
        g.isCreature(c) ? g.power(c) + '/' + g.toughness(c) : '', (c.sick && !g.has(c, 'haste')) ? 1 : 0, c.token ? 1 : 0, g.keywords(c).join(',')].join('|');
      // a land only differs by being tapped (or by counters): one played this turn still joins its pile
      const landKey = c => g.isCreature(c) ? stateKey(c) : [c.name, c.tapped ? 1 : 0, JSON.stringify(c.counters || {}), c.token ? 1 : 0].join('|');
      const stackUp = (list, cls, key = stateKey) => {
        const out = [], piles = new Map();
        list.forEach(c => {
          if (attached.get(c.id)) { out.push(wrap(c)); return; }
          const k = key(c);
          let pile = piles.get(k);
          if (!pile) { pile = el('div', cls + (c.tapped ? ' tapped' : '')); piles.set(k, pile); out.push(pile); }
          pile.appendChild(wrap(c));
        });
        return out.map(n => {
          if (!n.classList.contains(cls)) return n;
          const cnt = n.children.length;
          if (cnt === 1) return n.firstChild;
          n.style.setProperty('--n', cnt); n.appendChild(el('div', 'pilecount', '×' + cnt));
          return n;
        });
      };
      cre.replaceChildren(...stackUp(creatures, 'cardpile'));
      oth.replaceChildren(...stackUp(others, 'cardpile'));
      oth.classList.toggle('empty', !others.length);
      // lands: same name + same state (tapped or untapped) stack into one pile
      const landNodes = stackUp(lands.sort((a, b) => a.name.localeCompare(b.name) || (a.tapped - b.tapped)), 'landpile', landKey);
      // an empty lands row keeps a hidden card's room, so the row is the same size from the first turn on
      lan.replaceChildren(...(landNodes.length ? landNodes : [el('div', 'card landghost')]));
      this.fitLane(cre); this.fitLane(lan); this.fitLane(oth);
    }
    // shrink cards in a row only when there are too many to fit side by side
    fitLane(lane) {
      lane.style.removeProperty('--fit'); lane.classList.remove('scrolls');
      const min = this.phone() ? (lane.classList.contains('creatures') ? 62 : 44) : 48;
      const items = [...lane.children]; if (!items.length || !lane.clientWidth) return;
      // measured from where cards rest: a card still sliding in must not make the row look too full
      const cs = getComputedStyle(lane), cw = lane.clientWidth, pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      const width = () => {
        let a = Infinity, b = -Infinity;
        items.forEach(n => {
          const m = getComputedStyle(n), l = n.offsetLeft; let w = n.offsetWidth;
          n.querySelectorAll(':scope > .attachment').forEach(x => { w = Math.max(w, x.offsetLeft + x.offsetWidth); });
          a = Math.min(a, l - (parseFloat(m.marginLeft) || 0)); b = Math.max(b, l + w + (parseFloat(m.marginRight) || 0));
        });
        return Math.ceil(b - a + pad);
      };
      if (width() <= cw + 1) return;
      const first = lane.querySelector('.card:not(.attachment)');
      let h = (first && first.offsetHeight) || 100;
      // gaps and badges don't shrink with the cards, so measure again until the row really fits
      for (let i = 0; i < 6; i++) {
        const sw2 = width(); if (sw2 <= cw + 1 || h <= min) break;
        h = Math.max(min, Math.floor(h * cw / sw2) - 3);
        lane.style.setProperty('--fit', h + 'px');
      }
      lane.classList.toggle('scrolls', width() > cw + 1);
    }
    computeHighlights() {
      const g = this.g; const me = g.players[0];
      const hl = { playable: new Set(), activatable: new Set(), targets: new Set(), players: new Set(), stackTargets: new Set() };
      if (this.mode === 'main' || this.mode === 'respond') {
        (this.acts || []).forEach(a => {
          if (a.type === 'activate' || a.type === 'crew') hl.activatable.add(a.card.id);
          else if (a.card.zone !== 'graveyard') hl.playable.add(a.card.id);
        });
      }
      if (this.mode === 'pay' && this.pay) {
        me.battlefield.forEach(c => { if (!this.pay.exclude.includes(c) && g.manaOptions(me, c, this.pay.exclude).length) hl.activatable.add(c.id); });
      }
      if (this.mode === 'target') {
        this.targetLegal.forEach(t => {
          if (t.isPlayer) hl.players.add(t.id);
          else if (t.isStackItem) hl.stackTargets.add(t.id);
          else hl.targets.add(t.id);
        });
      }
      return hl;
    }
    renderActions() {
      const g = this.g; const pr = $('#prompt', this.root), ac = $('#actions', this.root);
      ac.innerHTML = ''; pr.innerHTML = '';
      const btn = (label, cls, fn, title) => { const b = el('button', 'btn ' + (cls || ''), label); if (title) b.title = title; b.onclick = fn; ac.appendChild(b); return b; };
      const me = g.players[0];
      if (this.mode === 'main') {
        if (g.step === 'main1') {
          pr.innerHTML = me.landsPlayed < me.landLimit && me.hand.some(c => c.def.isLand) ? 'Your Main Phase — play a land and cast spells.' : 'Your Main Phase — cast spells, then go to combat.';
          const canAtk = me.battlefield.some(c => g.canAttackWith(c));
          btn(canAtk ? '⚔ To Battle' : '⏭ Skip Combat', 'gold', () => this.finish({ type: 'pass' }), 'Move to the Combat (Battle) Phase');
          btn('End Turn', '', () => { this.skipToEnd = true; this.finish({ type: 'pass' }); });
        } else {
          pr.innerHTML = 'Main Phase 2 — cast anything you held back.';
          btn('End Turn ⏭', 'gold', () => this.finish({ type: 'pass' }));
        }
      } else if (this.mode === 'respond') {
        pr.innerHTML = this.respondText || 'You may respond.';
        btn(g.stack.length ? 'Pass (let it resolve)' : 'Continue', 'gold', () => this.finish({ type: 'pass' }));
      }
      if (this.mode === 'main' || this.mode === 'respond') {
        // cards you may play from your graveyard or exile (Thor, Locke, flashback...) get their own button so they're easy to find
        const seen = new Set();
        (this.acts || []).filter(a => a.card && (a.card.zone === 'exile' || a.card.zone === 'graveyard') && a.card.owner === me && (a.type === 'cast' || a.type === 'land')).forEach(a => {
          if (seen.has(a.card)) return; seen.add(a.card);
          const label = a.via === 'perm' ? `${a.card.zone === 'exile' ? '🌀' : '⚰'} ${a.label}` : `${a.card.zone === 'exile' ? '🌀' : '⚰'} ${a.label} (${a.card.name})`;
          btn(label, 'small gold', () => this.finish(a), `${a.card.name} is in your ${a.card.zone}. You can play it right now.`);
        });
      }
      if (this.mode === 'main' || this.mode === 'respond') { /* buttons above */ } else if (this.mode === 'pay' && this.pay) {
        const left = this.payLeft();
        pr.innerHTML = `💧 Pay ${manaHTML(this.costStr(this.pay.cost))}${this.pay.what ? ' for <b>' + esc(this.pay.what) + '</b>' : ''}: click your lands and mana rocks to tap them. ${left ? 'Still need ' + manaHTML(left) + '.' : ''}`;
        if (this.pay.taps.length) btn('↶ Undo tap', 'small', () => this.undoTap(), 'Untap the last land you tapped');
        btn('Cancel', '', () => this.finishPay(false));
      } else if (this.mode === 'target') {
        pr.innerHTML = `🎯 ${esc(this.targetPrompt)}`;
        if (this.targetCancel) btn('Cancel', '', () => this.finishTarget(null));
      } else if (this.mode === 'attack') {
        if (this.multi) {
          const groups = g.players.slice(1).map(o => [o, [...this.sel].filter(c => (this.attackTo.get(c) || this.vo()) === o)]).filter(([, l]) => l.length);
          pr.innerHTML = `${this.phone() ? `⚔ Tap creatures to attack 🎯 <b>${esc(this.vo().name)}</b>.` : `⚔ Clicked creatures attack 🎯 <b>${esc(this.vo().name)}</b>. Click another opponent to split.`}${groups.length > 1 ? ' <b>' + groups.reduce((t2, [, l]) => t2 + l.reduce((t3, c) => t3 + Math.max(0, g.power(c)), 0), 0) + '</b> dmg total.' : ''}`;
        } else pr.innerHTML = `⚔ Click creatures to attack. ${this.sel.size ? `<b>${[...this.sel].reduce((s, c) => s + g.power(c), 0)}</b> damage if unblocked.` : ''}`;
        btn(`Attack (${this.sel.size})`, 'red', () => this.finishAttack(), 'Confirm attackers');
        if (this.suggest && this.suggest.attackers) btn('★ Suggested', 'small gold', () => { this.sel.clear(); this.attackTo.clear(); this.suggest.attackers.forEach(c => { this.sel.add(c); if (this.multi) this.attackTo.set(c, this.vo()); }); this.render(); });
        btn('All', 'small', () => { this.attackCands.forEach(c => { if (!this.sel.has(c)) { this.sel.add(c); if (this.multi) this.attackTo.set(c, this.vo()); } }); this.render(); });
        btn('No attack', 'small', () => { this.sel.clear(); this.attackTo.clear(); this.finishAttack(); });
      } else if (this.mode === 'block') {
        const unblocked = this.blockAttackers.filter(a => ![...this.blockMap.values()].includes(a));
        const dmg = unblocked.reduce((s, a) => s + Math.max(0, g.power(a)), 0);
        pr.innerHTML = this.blockSel ? `Now click the attacker for <b>${esc(this.blockSel.name)}</b> to block.` : `🛡 Click your creature, then an attacker. Unblocked damage: <b style="color:var(--red)">${dmg}</b>`;
        if (this.suggest && this.suggest.blocks) btn('★ Suggested', 'small gold', () => { this.blockMap.clear(); this.suggest.blocks.forEach(([bl, at]) => this.blockMap.set(bl, at)); this.blockSel = null; this.render(); });
        btn('Confirm blocks', 'blue', () => this.finishBlock());
        btn('No blocks', 'small', () => { this.blockMap.clear(); this.finishBlock(); });
      } else if (g.active !== 0) {
        pr.innerHTML = `<span class="muted">${this.multi ? esc(g.players[g.active].name) : 'Opponent'} is thinking…</span>`;
      }
    }

    // ---------- clicks ----------
    onClick(e) {
      if (!this.g) return;
      if (this.lpFired) { this.lpFired = false; return; }
      const owner = () => { const x = e.target.closest('.opod'); return x ? this.g.players[+x.dataset.pid] : e.target.closest('#ofield') ? this.vo() : e.target.closest('#mfield') ? this.g.players[0] : null; };
      if (e.target.closest('.seetable')) return this.openTable(owner());
      // clicks on a table open it bigger, unless you're busy choosing something on it
      const browse = !this.mode || this.mode === 'main' || this.mode === 'respond';
      const pile = e.target.closest('.pile');
      if (pile && (pile.classList.contains('gy') || pile.classList.contains('ex'))) {
        const pid = pile.closest('#mzones') ? 0 : 1; this.viewZone(this.g.players[pid], pile.classList.contains('gy') ? 'graveyard' : 'exile'); return;
      }
      const zc = e.target.closest('.zchip.click');
      if (zc) { this.viewZone(this.g.players[+zc.closest('[data-pid]').dataset.pid], zc.dataset.z); return; }
      const av = e.target.closest('.avatar');
      if (av && this.mode === 'target') { const p = this.g.players[+av.dataset.player]; if (this.targetLegal.includes(p)) { this.finishTarget(p); return; } if (!this.phone()) return; }
      const n = e.target.closest('[data-cid]');
      if (!n) { // multiplayer: click an opponent's area on your turn to make them your attack target
        const pod = e.target.closest('.opod'), own = browse && owner();
        // the names at the top of a phone are tabs: the first tap switches to that table, a tap on the open one makes it bigger
        const look = own && !own.lost && !(pod && this.phone() && e.target.closest('.pod-head') && !pod.classList.contains('shown'));
        // phone: tapping an opponent's tab opens their board. On your own turn it also makes them your attack target (below)
        if (pod && this.phone() && (this.g.active !== 0 || this.mode === 'target' || this.mode === 'pay')) { const p = this.g.players[+pod.dataset.pid]; if (!p.lost) this.peekOpp(p); if (look) this.openTable(own); return; }
        if (pod) this.peekPid = null;
        if (pod && this.g.active === 0 && this.mode !== 'target' && this.mode !== 'pay') { const p = this.g.players[+pod.dataset.pid]; if (!p.lost && p !== this.vo()) { this.setView(p); this.phone() ? null : toast(this.mode === 'attack' ? `🎯 Creatures you click now attack <b>${esc(p.name)}</b>. Ones already chosen keep their target, so you can split your attack.` : `🎯 Your attack target is now <b>${esc(p.name)}</b>.`, 2400); } }
        if (look) this.openTable(own);
        return;
      }
      const c = this.g.findCard(+n.dataset.cid); if (!c) return;
      // with several opponents their cards are small, so a click on one opens the whole table
      if (this.multi && browse && c.zone === 'battlefield' && c.controller.id !== 0 && n.closest('.opod') && !(this.acts || []).some(a => a.card === c)) return this.openTable(c.controller);
      if (UI.TOUCH && !this.mode && !n.classList.contains('back')) return this.infoSheet(c);
      if (this.mode === 'target') {
        const t = n.dataset.sid ? this.g.stack.find(x => x.id === +n.dataset.sid) : c;
        if (this.targetLegal.includes(t)) this.finishTarget(t);
        else if (this.targetLegal.includes(c)) this.finishTarget(c);
        return;
      }
      if (this.mode === 'pay') {
        if (c.zone === 'battlefield' && c.controller === this.g.players[0]) this.tapSource(c, e);
        return;
      }
      if (this.mode === 'attack') return this.clickAttack(c);
      if (this.mode === 'block') return this.clickBlock(c);
      if (this.mode === 'main' || this.mode === 'respond') {
        const acts = (this.acts || []).filter(a => a.card === c);
        const me = this.g.players[0];
        const manaOpts = me.manualMana && c.zone === 'battlefield' && c.controller === me ? this.g.manaOptions(me, c) : [];
        if (manaOpts.length && !UI.TOUCH) {
          if (!acts.length) return this.tapSource(c, e);
          return this.popMenu(e.clientX, e.clientY, manaOpts.map(o => ({ html: '💧 ' + manaHTML(esc(o.label)), fn: () => this.doTap(o) })).concat(acts.map(a => ({ label: a.label, fn: () => this.finish(a) }))));
        }
        if (manaOpts.length && UI.TOUCH && !acts.length) return this.tapSource(c, e);
        if (UI.TOUCH) {
          if (acts.length === 1 && acts[0].type === 'land') return this.finish(acts[0]);
          return this.infoSheet(c, acts);
        }
        if (!acts.length) {
          if (c.zone === 'hand' && c.owner.id === 0 || this.exilePlay(c)) this.explainUnplayable(c);
          return;
        }
        if (acts.length === 1 && (acts[0].type === 'land' || acts[0].type === 'cast')) return this.finish(acts[0]);
        this.cardScreen(c, { text: 'What do you want to do with it?', cancel: 'Cancel', options: acts.map(a => ({ html: manaHTML(esc(a.type === 'land' && !a.perm ? 'Play land' : a.type === 'cast' && !a.alt && !a.flashback ? `Cast ${c.name}` : a.label)), value: a })) }).then(a => { if (a && (this.acts || []).includes(a)) this.finish(a); });
      }
    }
    // choosing attackers and blockers: the same whether you click the table or the pop-up
    clickAttack(c) {
      if (!this.attackCands.includes(c)) return;
      if (this.sel.has(c) && this.multi && this.attackTo.get(c) !== this.vo()) this.attackTo.set(c, this.vo()); // send it at the new target instead
      else if (this.sel.has(c)) { this.sel.delete(c); this.attackTo.delete(c); }
      else { this.sel.add(c); if (this.multi) this.attackTo.set(c, this.vo()); }
      this.render();
    }
    clickBlock(c) {
      if (this.blockPossible.includes(c)) {
        if (this.blockMap.has(c)) { this.blockMap.delete(c); this.blockSel = null; }
        else this.blockSel = this.blockSel === c ? null : c;
        return this.render();
      }
      if (!this.blockAttackers.includes(c)) return;
      if (!this.blockSel) return toast('Pick one of your creatures first, then the attacker it should block.');
      if (this.g.canBlock(this.blockSel, c)) { this.blockMap.set(this.blockSel, c); this.blockSel = null; this.render(); }
      else toast(`${esc(this.blockSel.name)} can't block ${esc(c.name)}${this.g.has(c, 'flying') ? ' — it has <b>Flying</b> (only flyers/reach can block it).' : '.'}`);
    }
    // the table fades behind a pop-up. While picking, a click on the faded part puts the pop-up away
    renderVeil() {
      const on = this.payBox || this.pickBox;
      if (!on) { if (this.veil) { this.veil.remove(); this.veil = null; } return; }
      if (!this.veil) { this.veil = el('div', 'veil'); document.body.appendChild(this.veil); this.veil.onclick = () => { if (this.pickBox) { this.pickHide = true; this.render(); } }; }
      this.veil.classList.toggle('thru', !this.pickBox); // paying: you can still tap lands on the table
    }
    // ---------- picking cards: targets, attackers and blockers in one pop-up ----------
    renderPick() {
      const mode = this.mode, on = this.active && settings.picker !== false && ['target', 'attack', 'block'].includes(mode);
      const drop = () => { if (this.pickBox) { this.pickBox.remove(); this.pickBox = null; this.unpeek(); } };
      if (!on) return drop();
      const g = this.g, me = g.players[0], ac = $('#actions', this.root), pr = $('#prompt', this.root);
      if (this.pickHide) { // put away to see the table: one button brings it back
        drop(); const b = el('button', 'btn small', '🃏 Show list'); b.onclick = () => { this.pickHide = false; this.render(); }; ac.appendChild(b); return;
      }
      if (!this.pickBox) { this.pickBox = el('div', 'paybox pickbox panel'); this.pickBox.setAttribute('role', 'dialog'); document.body.appendChild(this.pickBox); }
      const box = this.pickBox, was = $('.paylist', box), y = was ? was.scrollTop : 0, foc = box.contains(document.activeElement) && document.activeElement.dataset.k;
      box.setAttribute('aria-label', mode === 'target' ? 'Choose a target' : mode === 'attack' ? 'Choose attackers' : 'Choose blockers');
      box.innerHTML = '<div class="payhead"><div class="pickq"></div><button class="btn small" data-hide>👁 See the table</button></div><div class="paylist"></div><div class="payfoot"></div>';
      const pl = $('.paylist', box);
      // the question and the buttons are the ones from the middle bar
      $('.pickq', box).append(...pr.childNodes); $('.payfoot', box).append(...ac.childNodes);
      $('[data-hide]', box).onclick = () => { this.pickHide = true; this.render(); };
      const tile = (c, { on, dim, label, tick, fn }) => {
        const t = el('div', 'payland' + (on ? ' on' : '') + (dim ? ' dim' : '')), b = el('button', 'pl');
        b.dataset.k = (c.isPlayer ? 'p' : 'c') + c.id; b.setAttribute('aria-pressed', !!on);
        if (c.isPlayer) { const a = el('div', 'pickface' + (c.art ? ' art' : ''), c.art ? '' : c.avatar); if (c.art) a.style.backgroundImage = `url("${c.art}")`; b.append(a, el('span', 'picklife', '❤ ' + c.life)); }
        else {
          const k = c.isStackItem ? c.card || c.src : c, n = cardEl(k); this.decorate(n, k, k.zone); delete n.dataset.to;
          n.classList.remove('tapped', 'targetable', 'playable', 'activatable', 'attack-sel', 'attacking', 'blocking', 'block-src'); n.querySelectorAll('.blocktag').forEach(x => x.remove());
          delete n.dataset.cid; b.appendChild(n); b.onmouseenter = () => { this.preview(k); this.peek(b); }; b.onmouseleave = () => this.unpeek();
        }
        if (tick) b.appendChild(el('span', 'tick', tick));
        const name = c.isPlayer ? (c === me ? 'You' : c.name) : c.isStackItem ? (c.card || c.src).name : c.name;
        b.setAttribute('aria-label', name + (label ? ', ' + label : '')); b.onclick = fn;
        t.append(b, el('span', 'pn', esc(name)), ...(label ? [el('span', 'pt2', esc(label))] : [])); return t;
      };
      const group = (title, tiles) => { if (!tiles.length) return; const w = el('div', 'pickgrp', '<b>' + esc(title) + '</b>'), row = el('div', 'pickrow'); row.append(...tiles); w.appendChild(row); pl.appendChild(w); };
      const state = c => c.tapped ? 'tapped' : '';
      if (mode === 'target') {
        const L = this.targetLegal, pick = t => tile(t, { label: t.isPlayer || t.isStackItem ? '' : state(t), fn: () => this.finishTarget(t) });
        group('On the stack', L.filter(t => t.isStackItem).map(pick));
        const sides = g.players.map(p => [p === me ? 'Yours' : p.name, L.filter(t => t === p || (!t.isPlayer && !t.isStackItem && (t.controller || t.owner) === p))]);
        if (this.targetFoe) sides.push(sides.shift()); // removal: their side first
        sides.forEach(([n, l]) => group(n, l.map(pick)));
      } else if (mode === 'attack') {
        if (this.multi) {
          const row = el('div', 'pickto', '<span>Attack:</span>');
          g.players.slice(1).filter(p => !p.lost).forEach(p => { const b = el('button', 'btn small' + (p === this.vo() ? ' gold' : ''), `${esc(p.name)} ❤ ${p.life}`); b.dataset.k = 'to' + p.id; b.setAttribute('aria-pressed', p === this.vo()); b.onclick = () => this.setView(p); row.appendChild(b); });
          pl.appendChild(row);
        }
        this.attackCands.forEach(c => { const sel = this.sel.has(c); pl.appendChild(tile(c, { on: sel, tick: sel && '⚔', label: sel && this.multi ? '→ ' + (this.attackTo.get(c) || this.vo()).name : '', fn: () => this.clickAttack(c) })); });
      } else {
        const by = a => [...this.blockMap].filter(([, x]) => x === a).map(([b]) => b.name);
        group('Attacking you', this.blockAttackers.map(a => tile(a, { dim: this.blockSel && !g.canBlock(this.blockSel, a), label: by(a).length ? '🛡 ' + by(a).join(', ') : 'not blocked', fn: () => this.clickBlock(a) })));
        group('Your creatures', this.blockPossible.map(c => tile(c, { on: this.blockMap.has(c) || this.blockSel === c, tick: this.blockMap.has(c) ? '🛡' : this.blockSel === c ? '?' : '', label: this.blockMap.has(c) ? 'blocks ' + this.blockMap.get(c).name : this.blockSel === c ? 'now pick an attacker' : '', fn: () => this.clickBlock(c) })));
      }
      pl.scrollTop = y;
      if (foc) { const n = box.querySelector(`[data-k="${foc}"]`); if (n) n.focus({ preventScroll: true }); }
    }
    // ---------- manual mana ----------
    costStr(cost) {
      let s = cost.generic ? '{' + cost.generic + '}' : '';
      ['W', 'U', 'B', 'R', 'G', 'C'].forEach(k => { s += ('{' + k + '}').repeat(cost[k] || 0); });
      (cost.hybrid || []).forEach(h => { s += '{' + h.join('/') + '}'; });
      return s || '{0}';
    }
    // what's still missing after the mana already in your pool (coloured first, then hybrid, then generic)
    payLeft() {
      const pool = Object.assign({}, this.g.players[0].pool), cost = this.pay.cost;
      const miss = { generic: 0, hybrid: [] };
      ['W', 'U', 'B', 'R', 'G', 'C'].forEach(k => { const n = cost[k] || 0, use = Math.min(n, pool[k] || 0); pool[k] -= use; miss[k] = n - use; });
      (cost.hybrid || []).forEach(h => { const k = h.find(x => pool[x] > 0); if (k) pool[k]--; else miss.hybrid.push(h); });
      const rest = Object.values(pool).reduce((a, b) => a + b, 0);
      miss.generic = Math.max(0, (cost.generic || 0) - rest);
      const str = this.costStr(miss); return str === '{0}' ? '' : str;
    }
    // paying for something: every land you can tap, in one panel
    renderPay() {
      if (this.mode !== 'pay' || !this.pay || !this.active) { if (this.payBox) { this.payBox.remove(); this.payBox = null; } return; }
      const g = this.g, me = g.players[0], pay = this.pay, ex = pay.exclude;
      if (!this.payBox) { this.payBox = el('div', 'paybox panel'); this.payBox.setAttribute('role', 'dialog'); this.payBox.setAttribute('aria-label', 'Choose what to tap for mana'); document.body.appendChild(this.payBox); }
      const left = this.payLeft(), mine = pay.taps.filter(Boolean), need = o => o.colors.filter(x => left.includes('{' + x) || left.includes('/' + x)).length;
      const list = me.battlefield.filter(c => !ex.includes(c)).map(c => ({ c, rec: mine.find(r => r.card === c), opts: g.manaOptions(me, c, ex) })).filter(x => x.rec || x.opts.length)
        .sort((a, b) => b.c.def.isLand - a.c.def.isLand || a.c.name.localeCompare(b.c.name) || a.c.id - b.c.id);
      const box = this.payBox, was = $('.paylist', box), y = was ? was.scrollTop : 0;
      box.innerHTML = `<div class="payhead"><div><b>Tap lands to pay${pay.what ? ' for ' + esc(pay.what) : ''}</b><div>Cost ${manaHTML(this.costStr(pay.cost))}<span class="payleft">Still need ${manaHTML(left || '{0}')}</span></div></div></div><div class="paylist"></div><div class="payfoot"><button class="btn" data-x>Cancel</button><button class="btn gold" data-auto>Pay for me</button></div>`;
      const pl = $('.paylist', box);
      list.forEach(({ c, rec, opts }) => {
        const t = el('div', 'payland' + (rec ? ' on' : '')), b = el('button', 'pl'), n = cardEl(c); delete n.dataset.cid; n.classList.remove('tapped');
        b.setAttribute('aria-label', rec ? `Untap ${c.name}` : `Tap ${c.name}`); b.appendChild(n); t.appendChild(b);
        if (rec) { b.appendChild(el('span', 'tick', '✔')); b.onclick = () => this.undoTap(rec); }
        else if (opts.length === 1) b.onclick = () => this.doTap(opts[0]);
        else { // more than one colour: pick it right under the land
          const row = el('div', 'plc'); opts.slice().sort((p, q) => need(q) - need(p)).forEach(o => { const k = el('button', '', o.colors.map(x => manaHTML('{' + x + '}')).join('')); k.title = o.label.replace(/[{}]/g, ''); k.setAttribute('aria-label', k.title); k.onclick = () => this.doTap(o); row.appendChild(k); });
          t.appendChild(row); b.onclick = () => { const best = opts.slice().sort((p, q) => need(q) - need(p)); if (need(best[0]) > need(best[1]) || !need(best[0])) this.doTap(best[0]); else { row.classList.remove('nudge'); void row.offsetWidth; row.classList.add('nudge'); } };
        }
        t.appendChild(el('span', 'pn', esc(c.name))); pl.appendChild(t);
      });
      pl.scrollTop = y;
      $('[data-x]', box).onclick = () => this.finishPay(false);
      $('[data-auto]', box).onclick = () => this.finishPay('auto');
    }
    tapSource(c, e) {
      const g = this.g, me = g.players[0];
      const ex = this.mode === 'pay' && this.pay ? this.pay.exclude : null;
      if (ex && ex.includes(c)) return toast(`You can't tap ${esc(c.name)} to pay for its own ability.`);
      let opts = g.manaOptions(me, c, ex);
      if (!opts.length) {
        if (c.tapped) return toast(`${esc(c.name)} is already tapped.`);
        return toast(`${esc(c.name)} can't make mana right now.`);
      }
      if (opts.length === 1) return this.doTap(opts[0]);
      // put the colours you still need first
      if (this.mode === 'pay') { const left = this.payLeft(); opts = opts.slice().sort((a, b) => b.colors.filter(x => left.includes(x)).length - a.colors.filter(x => left.includes(x)).length); }
      const x = e ? e.clientX : innerWidth / 2, y = e ? e.clientY : innerHeight / 2;
      this.popMenu(x, y, opts.map(o => ({ html: manaHTML(esc(o.label)), fn: () => this.doTap(o) })));
    }
    // Taps are queued, so a click made while an earlier tap is still animating (pain-land damage, mill...) isn't lost.
    doTap(opt) {
      const run = () => this.doTapNow(opt).catch(e => console.error(e));
      this.tapQueue = (this.tapQueue || Promise.resolve()).then(run, run);
      return this.tapQueue;
    }
    async doTapNow(opt) {
      const g = this.g, me = g.players[0];
      if (!this.active) return;
      const s = opt.src, c = s && s.card;
      // the world may have changed while this tap waited: re-check that the option still exists
      if (c) {
        const ex = this.mode === 'pay' && this.pay ? this.pay.exclude : null;
        const fresh = g.manaOptions(me, c, ex).find(o => o.src.idx === s.idx && o.colors.join() === opt.colors.join());
        if (!fresh) return this.render();
        opt = fresh;
      }
      this.tapping = true;
      try {
        const keep = this.mode === 'pay' && this.pay ? this.payLeft() : '';
        const rec = await g.tapForMana(me, opt, keep);
        if (rec === false) return;
        if (this.mode === 'pay' && this.pay) {
          this.pay.taps.push(rec);
          if (g.planPayment(me, this.pay.cost, this.pay.exclude, Object.assign({}, this.pay.opts, { poolOnly: true }))) return this.finishPay(true);
        } else if (this.mode === 'main' || this.mode === 'respond') this.acts = g.playable(me);
        this.render();
      } finally { this.tapping = false; }
    }
    undoTap(which) {
      const me = this.g.players[0], T = this.pay && this.pay.taps;
      if (which && T) { const i = T.indexOf(which); if (i < 0) return; T.splice(i, 1); T.push(which); }
      const rec = T && T.pop();
      if (rec === undefined) return;
      if (!rec || !this.g.untapForMana(me, rec)) toast(which ? 'That mana is already used.' : 'That one can’t be undone (it dealt damage, milled, sacrificed or used other mana).');
      else this.g.msg(`${me.name} untaps ${rec.card.name}.`, 'info');
      this.render();
    }
    finishPay(ok) {
      const me = this.g.players[0], p = this.pay; if (!p) return;
      if (!ok) { // put back every clean tap made for this payment; anything else stays as floating mana
        let kept = 0;
        for (const rec of p.taps.reverse()) if (!rec || !this.g.untapForMana(me, rec)) kept++;
        this.g.msg(kept ? 'Payment cancelled. Mana that couldn’t be taken back stays in your pool.' : 'Payment cancelled.', 'info');
      }
      this.pay = null; this.mode = null; this.closeMenus(); this.render();
      const r = this.resolvePay; this.resolvePay = null; r && r(ok);
    }
    exilePlay(c) { return c.zone === 'exile' && this.g.castPermsFor(this.g.players[0]).some(x => x.card === c); }
    explainUnplayable(c) { toast('🚫 ' + this.whyUnplayable(c)); }
    whyUnplayable(c) {
      const g = this.g, me = g.players[0], d = c.def;
      let why = '';
      if (d.isLand) why = me.landsPlayed >= me.landLimit ? 'You already played a land this turn (one per turn — like one Normal Summon).' : g.active !== 0 ? 'Lands can only be played on your own turn.' : 'Lands can only be played in your main phase with an empty stack.';
      else if (!d.isInstant && !g.isSorceryTime(me)) why = `${d.name} isn't an instant, so it can only be cast in your Main Phase (like a Normal Spell, Spell Speed 1).`;
      else if (!g.canPay(me, g.costOf(me, c, { x: 0 }))) why = `Not enough mana. It costs ${manaHTML(d.mc)} and you have ${g.maxManaAvailable(me)} available.`;
      else why = 'No legal targets right now.';
      return UI.plain(why);
    }
    // Which card is asking? Prompts start with the card's name; otherwise it's the card being cast, activated or resolved.
    askingCard(prompt, ctx) {
      const g = this.g, pool = g.allPerms().concat(g.stack.map(x => x.card || x.src), g.acting || [], (ctx && [ctx.card, ctx.src]) || []).filter(Boolean);
      const hit = pool.filter(c => prompt && c.name && prompt.startsWith(c.name)).sort((a, b) => b.name.length - a.name.length)[0];
      return hit || (ctx && ctx.card && ctx.card.def ? ctx.card : null) || g.acting || null;
    }
    // A card doing something gets its own screen: the card on top, its options stacked underneath.
    cardScreen(card, { title, text, options, extra, cancel }) {
      return new Promise(res => {
        this.closeMenus();
        const box = el('div', 'act');
        box.innerHTML = `<div class="act-card"></div><div class="act-title">${title || esc(card.name)}</div>${text ? `<div class="act-text">${text}</div>` : ''}<div class="act-opts"></div>`;
        $('.act-card', box).appendChild(card.faceDown && card.hidden && card.controller && card.controller.id === 0 ? cardEl(card.hidden) : cardEl(card));
        const list = $('.act-opts', box);
        if (extra) list.appendChild(extra);
        const done = v => { md.close(); res(v); };
        options.concat(cancel ? [{ label: cancel, value: null, cls: 'quiet' }] : []).forEach(o => {
          const b = el('button', 'btn ' + (o.cls || ''), o.html || esc(o.label));
          b.onclick = () => done(typeof o.value === 'function' ? o.value() : o.value); list.appendChild(b);
        });
        const md = modal(box, { dismiss: false }); md.ov.classList.add('acting');
      });
    }
    popMenu(x, y, items) {
      this.closeMenus();
      const m = el('div', 'popmenu panel');
      items.forEach(it => { const b = el('button', '', it.html || esc(it.label)); b.onclick = () => { this.closeMenus(); it.fn(); }; m.appendChild(b); });
      const cancel = el('button', 'muted', 'Cancel'); cancel.onclick = () => this.closeMenus(); m.appendChild(cancel);
      document.body.appendChild(m);
      const r = m.getBoundingClientRect();
      m.style.left = Math.min(x, innerWidth - r.width - 10) + 'px'; m.style.top = Math.min(y, innerHeight - r.height - 10) + 'px';
      this.menu = m;
      setTimeout(() => document.addEventListener('mousedown', this._close = ev => { if (!m.contains(ev.target)) this.closeMenus(); }), 0);
    }
    closeMenus() { if (this.menu) { this.menu.remove(); this.menu = null; } if (this._close) document.removeEventListener('mousedown', this._close); }
    // somebody's whole table in a big window: every card large enough to read. It keeps up while the duel goes on.
    openTable(p) {
      if (!p) return; if (this.tableMd) this.tableMd.close();
      this.closeMenus(); this.unpeek();
      const box = el('div', 'tableview');
      box.innerHTML = '<div class="tv-tabs"></div><div class="tv-head"></div><div class="tv-body"></div><div class="row mfoot"><button class="btn gold" data-x>Close</button></div>';
      const g = this.g; let sig = '';
      const draw = () => {
        const attach = p.battlefield.concat(...g.players.filter(x => x !== p).map(x => x.battlefield)).filter(c => c.attachedTo && c.attachedTo.zone === 'battlefield');
        const mine = p.battlefield.filter(c => !(c.attachedTo && c.attachedTo.zone === 'battlefield'));
        const key = c => [c.name, c.tapped, c.attacking ? 1 : 0, c.blocking ? c.blocking.id : 0, c.damage || 0, JSON.stringify(c.counters || {}), g.isCreature(c) ? g.power(c) + '/' + g.toughness(c) : '', g.isCreature(c) ? g.keywords(c).join() : '', attach.filter(a => a.attachedTo === c).map(a => a.id).join()].join('|');
        const now = [p.id, p.life, p.lost, p.hand.length, p.library.length, p.graveyard.length, p.exile.length, p.command.map(c => c.id), mine.map(c => c.id + key(c)), g.players.map(x => x.lost)].join('~');
        if (now === sig) return; sig = now;
        const tabs = g.players.filter(x => !x.lost || x === p);
        $('.tv-tabs', box).replaceChildren(...(tabs.length > 1 ? tabs.map(x => { const b = el('button', 'btn small' + (x === p ? ' gold' : ''), x.id === 0 ? 'You' : esc(x.name)); b.setAttribute('aria-pressed', x === p); b.onclick = () => { p = x; draw(); $('.tv-body', box).scrollTop = 0; }; return b; }) : []));
        const head = $('.tv-head', box);
        head.innerHTML = `<h2>${p.id === 0 ? 'Your table' : esc(p.name) + "'s table"}</h2><div class="tv-stats"><span>❤ <b>${p.life}</b></span><span>✋ ${p.hand.length} in hand</span><span>📚 ${p.library.length} in library</span><button class="btn small" data-z="graveyard">⚰ Graveyard (${p.graveyard.length})</button><button class="btn small" data-z="exile">🌀 Exile (${p.exile.length})</button></div>`;
        head.querySelectorAll('[data-z]').forEach(b => { b.onclick = () => this.viewZone(p, b.dataset.z); });
        const body = $('.tv-body', box), y = body.scrollTop; body.replaceChildren();
        const tile = (c, n) => {
          const b = el('button', 'tv-card'), card = cardEl(c); this.decorate(card, c, c.zone);
          card.classList.remove('tapped', 'playable', 'activatable', 'targetable', 'attack-sel', 'attacking', 'blocking', 'block-src'); card.querySelectorAll('.blocktag').forEach(x => x.remove()); delete card.dataset.cid; delete card.dataset.to;
          b.appendChild(card); if (n > 1) b.appendChild(el('span', 'pilecount', '×' + n));
          const at = attach.filter(a => a.attachedTo === c), st = [c.tapped && c.zone === 'battlefield' && 'Tapped', c.attacking && 'Attacking', c.blocking && 'Blocking ' + c.blocking.name].filter(Boolean).join(' · ');
          b.appendChild(el('span', 'tv-name', esc(c.faceDown ? 'Face down' : c.name))); if (st) b.appendChild(el('span', 'tv-state', esc(st)));
          b.onclick = () => this.infoSheet(c);
          if (!at.length) return b;
          const w = el('div', 'tv-with'); w.appendChild(b); at.forEach(a => { const k = tile(a, 1); k.appendChild(el('span', 'tv-state', 'on ' + esc(c.name))); w.appendChild(k); }); return w;
        };
        const part = (title, list) => {
          if (!list.length) return;
          const m = new Map(); list.forEach(c => { const k = key(c); m.has(k) ? m.get(k).n++ : m.set(k, { c, n: 1 }); });
          const row = el('div', 'tv-row'); row.append(...[...m.values()].map(x => tile(x.c, x.n))); body.append(el('h3', '', `${title} (${list.length})`), row);
        };
        const cre = mine.filter(c => g.isCreature(c)), pw = mine.filter(c => !cre.includes(c) && c.def.types.includes('planeswalker')), land = mine.filter(c => !cre.includes(c) && c.def.isLand);
        part('👑 Command zone', p.command); part('⚔ Creatures', cre); part('✨ Planeswalkers', pw);
        part('✦ Artifacts and enchantments', mine.filter(c => !cre.includes(c) && !pw.includes(c) && !land.includes(c))); part('⛰ Lands', land);
        if (!body.children.length) body.appendChild(el('div', 'empty', 'No cards on this table yet.'));
        body.scrollTop = y;
      };
      const md = modal(box, { width: 'min(1100px,96vw)', onClose: () => { if (this.tableMd === md) { this.tableMd = null; this.drawTable = null; } } });
      this.tableMd = md; this.drawTable = draw; draw();
      $('[data-x]', box).onclick = md.close;
    }
    viewZone(p, zone) {
      const box = el('div');
      const acts = (this.acts || []).filter(a => p[zone].includes(a.card));
      box.innerHTML = `<h2>${p.id === 0 ? 'Your' : esc(p.name) + "'s"} ${zone === 'graveyard' ? 'Graveyard ⚰' : 'Exile 🌀'} (${p[zone].length})</h2>${acts.length ? '<div class="muted">Cards you can use right now glow (Flashback, Unearth, Blitz, Pray, Edgar, Locke, Thor, The Falcon…) — click to use.</div>' : ''}<div class="cards"></div>`;
      const cards = $('.cards', box);
      p[zone].slice().reverse().forEach(c => {
        const n = cardEl(c); const mine = acts.filter(x => x.card === c);
        if (mine.length) {
          n.classList.add('playable');
          n.onclick = async () => {
            md.close();
            if (mine.length === 1) return this.finish(mine[0]);
            const pick = await ask(esc(c.name), 'Choose how to use this card.', mine.map((x, i) => ({ label: esc(x.label), value: i, cls: 'gold' })).concat([{ label: 'Cancel', value: -1 }]));
            if (pick != null && pick >= 0) this.finish(mine[pick]);
          };
        }
        n.onmouseenter = () => this.preview(c);
        cards.appendChild(n);
      });
      if (!p[zone].length) cards.innerHTML = '<div class="empty">Empty.</div>';
      const md = modal(box);
    }

    // ---------- decisions for the human controller ----------
    finish(act) { this.payingFor = act && act.card ? act.card.name : null; this.judge(() => { if (this.mode === 'main') this.review.main(act); else if (this.mode === 'respond') this.review.respond(act); }); this.clearSuggest(); this.closeMenus(); const r = this.resolveAction; this.resolveAction = null; this.mode = null; this.acts = null; this.render(); r && r(act); }
    finishTarget(t) { this.judge(() => this.review.target(t, this.targetSrc)); this.clearSuggest(); const r = this.resolveTarget; this.resolveTarget = null; this.mode = this.prevMode; this.targetLegal = []; this.render(); r && r(t); }
    finishAttack() { const me0 = this.g.players[0]; if (this.multi) { me0.attackTarget = this.vo(); me0.attackAssign = new Map([...this.sel].map(c => [c, this.attackTo.get(c) || this.vo()])); } const mainT = this.vo(); this.judge(() => this.review.attack([...this.sel].filter(c => !this.multi || (this.attackTo.get(c) || mainT) === mainT))); this.attackTo.clear(); this.clearSuggest(); const r = this.resolveAttack; this.resolveAttack = null; this.mode = null; const s = [...this.sel]; this.sel.clear(); this.render(); r && r(s); }
    finishBlock() { this.judge(() => this.review.block([...this.blockMap.entries()])); this.clearSuggest(); const r = this.resolveBlock; this.resolveBlock = null; this.mode = null; const b = [...this.blockMap.entries()]; this.blockMap.clear(); this.blockSel = null; this.render(); r && r(b); }
    judge(fn) { if (!this.review) return; try { fn(); } catch (e) { console.error('review', e); } }
    // Rogue Planeswalker bonus coins: notice special plays while the duel runs (the run pays for them afterwards)
    noteFeat(type, d) {
      const g = this.g, me = g.players[0], f = this.fs || (this.fs = { start: me.life, low: me.life, hurt: false, gained: 0, bigCast: false, countered: false, army: 0, turn: 0, hit: 0, bestHit: 0, kills: 0, bestKills: 0 });
      if (f.turn !== g.turn) { f.turn = g.turn; f.hit = 0; f.kills = 0; }
      const mine = c => c && c.controller === me;
      if (type === 'life' && d.player === me) { if (d.delta < 0) f.hurt = true; else f.gained += d.delta; f.low = Math.min(f.low, me.life); }
      if (type === 'damage' && d.target && d.target.isPlayer && d.target !== me && d.combat && mine(d.source)) { f.hit += d.amount; f.bestHit = Math.max(f.bestHit, f.hit); }
      if (type === 'destroy' && d.card && !mine(d.card) && d.card.def && (d.card.def.types || []).includes('creature')) { f.kills++; f.bestKills = Math.max(f.bestKills, f.kills); }
      if (type === 'cast' && d.player === me && d.item && d.item.card && (d.item.card.def.cmc || 0) >= 6) f.bigCast = true;
      if (type === 'countered' && d.item && d.item.controller && d.item.controller !== me) f.countered = true;
      if (type === 'step' || type === 'turn') f.army = Math.max(f.army, me.battlefield.filter(c => g.isCreature(c)).length);
    }
    // the special plays of a won duel: [id, name, base coins]
    feats(won) {
      const f = this.fs, me = this.g.players[0], ops = this.g.players.slice(1); if (!won || !f) return [];
      const rc = this.review ? this.review.counts : null, graded = rc ? rc.best + rc.good + rc.inacc + rc.mistake + rc.blunder : 0;
      const out = [];
      if (!f.hurt) out.push(['flawless', 'Flawless: took no damage', 20]);
      else if (f.low <= 5) out.push(['comeback', 'Comeback from ' + f.low + ' life', 15]);
      if (ops.some(o => o.life <= -5)) out.push(['overkill', 'Overkill', 8]);
      if (f.bestHit >= 10) out.push(['bighit', f.bestHit + ' combat damage in one turn', 8]);
      if (f.bestKills >= 3) out.push(['wipe', 'Destroyed ' + f.bestKills + ' creatures in one turn', 10]);
      if (f.army >= 6) out.push(['army', 'An army of ' + f.army + ' creatures', 8]);
      if (f.gained >= 10) out.push(['surge', 'Gained ' + f.gained + ' life', 8]);
      if (f.bigCast) out.push(['bigspell', 'Cast a 6+ mana spell', 6]);
      if (f.countered) out.push(['denied', 'Countered a spell', 6]);
      if (rc && graded >= 6 && !rc.mistake && !rc.blunder) out.push(['clean', 'Clean duel: no mistakes', 12]);
      if (rc && rc.best >= 8) out.push(['sharp', rc.best + ' best moves', 10]);
      return out;
    }
    async gameOver(winner) {
      this.active = false; this.drawBlockLines(); this.renderPay();
      const won = winner && winner.id === 0;
      this.banner(won ? 'VICTORY' : 'DEFEAT', won ? 'You win the duel!' : 'Better luck next time', !won);
      if (this.cfg.rogue && window.RogueFX) { RogueFX.finale(won); RogueMusic.play(won ? 'victory' : 'lament'); }
      await sleep(this.cfg.rogue ? 2000 : 1300);
      const me = this.g.players[0];
      let stars = 0;
      if (won) stars = me.life >= (this.g.format === 'commander' ? 30 : 15) ? 3 : me.life >= (this.g.format === 'commander' ? 15 : 8) ? 2 : 1;
      if (won && this.cfg.ladderId) { const lad = UI.store.get('ladder', {}); lad[this.cfg.ladderId] = Math.max(lad[this.cfg.ladderId] || 0, stars); UI.store.set('ladder', lad); }
      if (this.review) { this.review.turnEnded(); this.review.noteLife(); }
      if (this.cfg.onEnd) { // Rogue Planeswalker: the run decides what happens next
        for (;;) {
          const r = await ask(won ? '🏆 Victory!' : '💀 Defeat', won ? `You won in ${this.g.turn} turns with <b>${me.life}</b> life left.` : 'Your run ends here.', [...(this.review ? [{ label: '📋 Battle Review', value: 'review', cls: 'blue' }] : []), { label: won ? 'Collect rewards' : 'See run summary', value: 'go', cls: 'gold' }]);
          if (r !== 'review') break;
          await this.review.show(won);
        }
        return this.cfg.onEnd({ won, turns: this.g.turn, life: me.life, game: this.g, feats: this.feats(won) });
      }
      const acc = this.review && this.review.accuracy();
      let res;
      for (;;) {
      const oppNames = this.g.players.slice(1).map(p => esc(p.name)).join(this.multi ? ', ' : '');
      res = await ask(won ? '🏆 Victory!' : '💀 Defeat', `${won ? `You defeated <b>${oppNames}</b> in ${this.g.turn} turns. ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}` : winner ? `${esc(winner.name)} won this time (turn ${this.g.turn}).` : `You were knocked out on turn ${this.g.turn}${this.multi ? ` (${this.g.players.filter(p => !p.lost).length} players still standing)` : ''}.`}<br><br><span class="muted">${won ? 'Stars: 3★ = finish with lots of life left.' : 'Tip: check the Academy lessons on combat and the stack, or tweak your deck in the Deck Builder.'}</span>`,
        [{ label: 'Main menu', value: 'menu' }, ...(this.cfg.ladderId ? [{ label: 'Ladder', value: 'ladder' }] : []), ...(this.review ? [{ label: '📋 Battle Review' + (acc != null ? ' (' + acc + '%)' : ''), value: 'review', cls: 'blue' }] : []), { label: 'Rematch', value: 'again', cls: 'gold' }]);
      if (res !== 'review') break;
      await this.review.show(won);
      }
      if (res === 'again') UI.startBattle(this.cfg);
      else if (res === 'ladder') UI.go('ladder');
      else UI.go('home');
    }
  }

  class HumanCtl {
    constructor(b) { this.b = b; this.isHuman = true; }
    async mulligan(g, p) {
      const b = this.b; b.render();
      await sleep(400);
      const lands = p.hand.filter(c => c.def.isLand).length, next = 7 - (p.mulligans + 1 - (g.format === 'commander' ? 1 : 0)); // a new hand ends up smaller
      const box = el('div');
      box.innerHTML = UI.plain(`<h2>Keep this hand?</h2>${settings.coach || b.cfg.guided ? `<div class="muted">🦉 ${lands < 2 ? 'Very few lands. New cards are a good idea.' : lands > 5 ? 'Almost all lands. New cards are a good idea.' : 'A good mix of lands and spells. Keep it.'}</div>` : ''}<div class="cards"></div><div class="row" style="justify-content:flex-end"><button class="btn" id="mull">New hand${next < 7 ? ` (${next} cards)` : ''}</button><button class="btn gold" id="keep">Keep hand</button></div>`);
      p.hand.forEach(c => { const n = cardEl(c); n.onmouseenter = () => b.preview(c); $('.cards', box).appendChild(n); });
      return new Promise(res => {
        const md = modal(box, { dismiss: false });
        $('#keep', box).onclick = () => { md.close(); res(true); };
        $('#mull', box).onclick = () => { md.close(); res(false); };
        if (p.mulligans >= 2) $('#mull', box).disabled = true;
      });
    }
    async chooseAction(g, p, ctx) {
      const b = this.b;
      if (!b.active) return new Promise(() => { });
      let acts = g.playable(p);
      if (ctx.main) {
        if (b.skipToEnd) return { type: 'pass' };
        if (b.cfg.puzzle && b.hintIdx === 0 && b.cfg.puzzle.hints[1] && p.battlefield.some(c => !c.def.isLand) && b.cfg.puzzle.check.type !== 'control') { b.hintIdx = 1; b.coach('💡 ' + esc(b.cfg.puzzle.hints[1]), null, true); }
        b.mode = 'main'; b.acts = acts; b.render();
        const pr = new Promise(res => b.resolveAction = res);
        { const w = Coach.main(g, p, acts); if (b.review) b.review.expect('main', w); b.advise(w); }
        return pr;
      }
      const top = g.stack[g.stack.length - 1];
      if (top && top.controller === p) return { type: 'pass' };
      if (!settings.fullControl && !this.usefulResponses(g, p, acts, top).length) return { type: 'pass' };
      if (b.skipToEnd && g.active === 0 && !top) return { type: 'pass' };
      if (!top && g.active === 0 && g.step === 'end' ) return { type: 'pass' };
      // text for the respond bar
      let t;
      if (top) t = `<b>${esc(top.card ? top.card.name : (top.src && top.src.name) + ' ability')}</b> is on the stack (Chain Link ${g.stack.length}). Respond with an instant?`;
      else if (g.step === 'attackers' && g.active !== 0 && b.multi && g.combat && g.combat.defender) t = g.isAttacked(g.players[0]) ? `<b>${esc(g.players[g.active].name)}</b> is attacking <b>you</b>! Cast an instant before blocks?` : `<b>${esc(g.players[g.active].name)}</b> is attacking <b>${esc(g.players.filter(x => g.isAttacked(x)).map(x => x.name).join(' and '))}</b>. You can stay out of it, or cast an instant to change the fight.`;
      else if (g.step === 'attackers' && g.active !== 0) t = 'Opponent declared attackers. Cast an instant before blocks? (Like flipping a Trap during their Battle Phase.)';
      else if (g.step === 'attackers' && g.active === 0) t = 'Attack declared! Cast an instant now (before they block), or Continue to see their blocks.';
      else if (g.step === 'blockers') t = 'Blocks are set. Cast a combat trick? (Quick-Play during battle.)';
      else if (g.step === 'end' && g.active !== 0) t = (b.multi ? esc(g.players[g.active].name) + '’s' : 'Opponent’s') + ' End Phase — last chance to use instants this turn.';
      else t = 'You have priority. Cast an instant or continue.';
      b.respondText = t;
      if (b.cfg.puzzle && b.cfg.puzzle.stopAfterBlocks && g.step === 'blockers') b.coach('💡 ' + esc(b.cfg.puzzle.hints[1]), null, true);
      b.mode = 'respond'; b.acts = acts; b.render();
      const pr = new Promise(res => b.resolveAction = res);
      { const w = Coach.respond(g, p, acts); if (b.review) b.review.expect('respond', w); b.advise(w); }
      return pr;
    }
    // Responses worth stopping the game for. Minor instant-speed things (sacrifice Mind Stone to draw, crack Evolving
    // Wilds, cycling...) don't count, so you're only asked when you can really change what's happening.
    usefulResponses(g, p, acts, top) {
      const myTurn = g.active === p.id;
      const tg = top ? (top.targets || [top.target]).filter(Boolean) : [];
      const threatened = !!top && top.controller !== p && (tg.some(t => t === p || t.controller === p) || /destroy|exile|damage|sacrifice|each creature|all creatures/i.test(top.text || ''));
      const REMOVAL = /"e":"(destroy|exile|damage|damageAll|bounce|tap|counter|fight|bite|pump|teamPump|fog|wrath|edict|threaten|jailerExile)"|indestructible|hexproof|protection/;
      const VALUE = /"e":"(reanimate|regrow|massReanimate|returnSelf|token)"/;
      return acts.filter(a => {
        if (a.type === 'cast') return true; // an instant, a flash spell, or a card you may cast from exile/graveyard
        if (a.type === 'crew') return !myTurn && g.step === 'attackers' && g.isAttacked(p);
        if (a.type === 'ninjutsu') return true;
        if (a.type === 'activate' && a.card.def.abilities[a.idx] && a.card.def.abilities[a.idx].effects && a.card.def.abilities[a.idx].effects.some(e => e.e === 'regen')) return threatened || (g.combat && g.step === 'blockers');
        if (a.type !== 'activate') return false; // cycling, graveyard abilities, lands
        const ab = a.card.def.abilities[a.idx]; if (!ab) return false;
        if (threatened && ab.cost && (ab.cost.sacSelf || ab.cost.sacCreature || ab.cost.sacArtifact || ab.cost.sacPerm)) return true; // save value from removal
        // check each mode on its own, and only if it has something real to target right now
        const parts = ab.modes && ab.modes.length ? ab.modes : [ab];
        return parts.some(m => {
          const ef = JSON.stringify(m.effects || []);
          if (m.target && !g.legalTargets(p, m.target, a.card).length) return false;
          if (/unblock|cantBlock/i.test(ef)) return myTurn && (g.step === 'main1' || g.step === 'beginCombat');
          if (m.target && REMOVAL.test(ef)) return true;
          if (VALUE.test(ef)) return !myTurn && g.step === 'end'; // bring things back at the end of an opponent's turn
          return false;
        });
      });
    }
    async chooseTarget(g, p, spec, legal, src, item) {
      const b = this.b;
      if (spec.kind === 'gycard') {
        const ch = await this.pickCards(legal, 1, `Choose a target for ${src.name}`, true);
        return ch && ch[0] || null;
      }
      if (legal.length === 1 && item && item.kind === 'trigger' && !legal[0].isPlayer && legal[0].controller === p && src === legal[0]) return legal[0];
      b.prevMode = b.mode; b.mode = 'target'; b.targetLegal = legal; b.targetCancel = true; b.pickHide = false;
      const ef = item && item.effects || [], foe = g.players[1].ctl, aura = src && src.def && src.def.isAura && (src.def.abilities || []).some(a => a.static === 'attached' && (a.p < 0 || a.t < 0 || (a.kw || []).some(k => /^cant|^nountap/.test(k))));
      b.targetFoe = !!(aura || (foe.harmful && foe.harmful(ef)));
      const what = spec.kind === 'any' ? 'any target (creature, planeswalker or player)' : spec.kind === 'player' ? 'a player' : spec.kind === 'spell' ? 'a spell on the stack' : (spec.raw || ((spec.types || []).length ? (/^[aeiou]/.test(spec.types[0]) ? 'an ' : 'a ') + spec.types.join(' or ') + (spec.you ? ' you control' : '') : 'a target'));
      b.targetPrompt = `Choose ${what} for ${src.name}.`;
      if (!b.adviceOn) b.coach(`<b>Targeting</b>: gold-pulsing things are legal targets. Click your opponent’s portrait to hit them directly (like a direct-damage card).`, 'target');
      b.render();
      const pr = new Promise(res => b.resolveTarget = res);
      const tw = Promise.resolve(Coach.target(g, p, spec, legal, src, item)); b.targetSrc = src; if (b.review) b.review.expect('target', tw);
      b.advise(tw.then(r => r && Object.assign({}, r, { html: r.html + '<br>Gold-pulsing things are legal targets; tap your opponent’s portrait to hit them directly.' })));
      return pr;
    }
    async payManually(g, p, cost, exclude, opts) {
      const b = this.b;
      if (!b.active) return new Promise(() => { });
      const top = g.stack[g.stack.length - 1];
      b.pay = { cost, exclude: exclude || [], opts, taps: [], what: b.payingFor || '' };
      b.payingFor = null;
      b.mode = 'pay'; b.closeMenus();
      if (!b.payHelped) { b.payHelped = true; b.coach('<b>Pay the cost</b>: tap the lands you want to use. Tap one again to take it back. The spell is cast as soon as you have enough. <b>Pay for me</b> lets the game choose. (You can turn this off in ⚙ Settings.)', 'pay'); }
      b.render();
      return new Promise(res => b.resolvePay = res);
    }
    async chooseX(g, p, card, max) {
      const row = el('div', 'act-x');
      row.innerHTML = `<input type="range" min="0" max="${max}" value="${max}"><b>${max}</b>`;
      const r = $('input', row); r.oninput = () => $('b', row).textContent = r.value;
      return this.b.cardScreen(card, { title: 'Choose X for ' + esc(card.name), text: `You can afford up to X = ${max}.`, extra: row, options: [{ label: 'Confirm', cls: 'gold', value: () => +r.value }], cancel: 'Cancel' });
    }
    async chooseMode(g, p, modes, src, forced) {
      return this.b.cardScreen(src, { title: esc(src.name) + ': choose one', options: modes.map((m, i) => ({ html: manaHTML(esc(Engine.pretty(m.text, src.name))), value: i })), cancel: forced ? null : 'Cancel' });
    }
    async chooseSplit(g, p, src, targets, n) { // "3 damage divided as you choose"
      const val = targets.map((t, i) => i ? 1 : n - targets.length + 1), box = el('div', 'act-split');
      const left = () => n - val.reduce((a, b) => a + b, 0);
      const draw = () => {
        box.replaceChildren(...targets.map((t, i) => {
          const r = el('div', 'row', `<span>${esc(t.name)}${t.isPlayer ? ' (' + t.life + ' life)' : ' (' + (g.toughness(t) - t.damage) + ' toughness left)'}</span><button class="btn small">−</button><b>${val[i]}</b><button class="btn small">+</button>`);
          const [a, b] = r.querySelectorAll('button'); a.onclick = () => { if (val[i] > 1) { val[i]--; draw(); } }; b.onclick = () => { if (left() > 0) { val[i]++; draw(); } }; return r;
        }), el('div', 'muted', left() ? `${left()} damage left to hand out` : 'All damage handed out'));
        const ok = box.parentNode && $('.gold', box.parentNode); if (ok) ok.disabled = left() > 0;
      };
      draw();
      await this.b.cardScreen(src, { text: `Divide ${n} damage`, extra: box, options: [{ label: 'Confirm', cls: 'gold', value: true }] });
      val[0] += left(); return new Map(targets.map((t, i) => [t, val[i]]));
    }
    async chooseYesNo(g, p, prompt, ctx) {
      const card = this.b.askingCard(prompt, ctx);
      const opts = [{ label: 'Yes', value: true, cls: 'gold' }, { label: 'No', value: false }];
      if (!card) return ask('Decision', esc(prompt), opts.slice().reverse());
      const own = ctx && ctx.ab && ctx.ab.text ? Engine.pretty(ctx.ab.text, card.name) : '';
      let q = prompt.startsWith(card.name + ': ') ? prompt.slice(card.name.length + 2) : prompt;
      if (own) q = ctx.ab.payCost ? `Pay ${ctx.ab.payCost}?` : 'Use this ability?';
      q = q[0].toUpperCase() + q.slice(1);
      return this.b.cardScreen(card, { text: (own ? `<div class="act-rule">${manaHTML(esc(own))}</div>` : '') + manaHTML(esc(q)), options: opts });
    }
    async chooseCards(g, p, cards, n, prompt, purpose) {
      if (purpose === 'searchLand' && cards.length === 1) return cards;
      const optional = n === -1 || purpose === 'upTo';
      return this.pickCards(cards, n, prompt, false, optional, purpose, purpose === 'upTo' ? n : Infinity);
    }
    pickCards(cards, n, prompt, cancelable, optional, purpose, cap = Infinity) {
      const b = this.b;
      return new Promise(res => {
        const box = el('div');
        const need = optional ? (cap < Infinity ? 'up to ' + cap : 'any number') : n;
        box.innerHTML = `<h2>${esc(prompt)}</h2><div class="muted">${optional ? `Select ${need} (or none), then confirm.` : `Select ${need}.`} ${purpose === 'scry' ? 'Unselected cards stay on TOP of your library.' : ''} <span class="hint">${UI.TOUCH ? 'Hold a card to read it.' : 'Right-click a card to read it.'}</span></div><div class="cards"></div><div class="row mfoot" style="justify-content:flex-end">${cancelable ? '<button class="btn" id="c">Cancel</button>' : ''}<button class="btn gold" id="o">Confirm</button></div>`;
        const src = b.askingCard('', null), own = src && !cards.includes(src);
        if (own) { const top = el('div', 'act-card small'); top.appendChild(cardEl(src)); box.prepend(top); box.className = 'act pick'; }
        const chosen = new Set();
        const ok = $('#o', box);
        const upd = () => { ok.disabled = !optional && chosen.size !== Math.min(n, cards.length); ok.textContent = `Confirm (${chosen.size})`; };
        cards.forEach(c => {
          const node = cardEl(c);
          node.onmouseenter = () => b.preview(c);
          node.onclick = () => {
            if (chosen.has(c)) chosen.delete(c);
            else { if (!optional && n === 1) chosen.clear(); if (optional && cap === 1) chosen.clear(); if ((optional && chosen.size < cap) || chosen.size < n) chosen.add(c); }
            [...$('.cards', box).children].forEach((x, i) => x.classList.toggle('chosen', chosen.has(cards[i])));
            upd();
            if (n === 1 && !optional && chosen.size === 1 && cards.length > 1 && purpose !== 'discard') { /* wait for confirm */ }
          };
          $('.cards', box).appendChild(node);
        });
        upd();
        const md = modal(box, { dismiss: false }); if (own) md.ov.classList.add('acting');
        ok.onclick = () => { md.close(); res([...chosen]); };
        const c = $('#c', box); if (c) c.onclick = () => { md.close(); res(null); };
      });
    }
    async declareAttackers(g, p, cands) {
      const b = this.b;
      if (b.skipToEnd) return [];
      b.mode = 'attack'; b.attackCands = cands; b.sel.clear(); b.pickHide = false;
      if (b.cfg.puzzle && b.cfg.puzzle.hints[1]) b.coach('💡 ' + esc(b.cfg.puzzle.hints[1]), null, true);
      else if (!b.adviceOn) b.coach('<b>Battle Phase</b>: click creatures to attack. In MTG you always attack the <b>player</b>; your opponent then decides which creatures block. Attacking taps your creature, so it can’t block next turn (unless it has Vigilance).', 'attack');
      b.render();
      const pr = new Promise(res => b.resolveAttack = res);
      if (!b.cfg.puzzle) { const w = Coach.attack(g, p, cands); if (b.review) b.review.expect('attack', w); b.advise(w.then(r => Object.assign({}, r, { html: r.html + '<br>Tap creatures to choose attackers, or press <b>★ Suggested</b>.' }))); }
      return pr;
    }
    async declareBlockers(g, p, attackers, possible) {
      const b = this.b;
      b.mode = 'block'; b.blockAttackers = attackers; b.blockPossible = possible; b.blockMap.clear(); b.blockSel = null; b.pickHide = false;
      if (!b.adviceOn) b.coach('<b>You’re being attacked!</b> Unlike YGO, <b>you</b> choose which of your untapped creatures block. Click your creature, then the attacker. Unblocked attackers hit your life total (a Direct Attack). Damage on creatures heals at end of turn.', 'block');
      b.render();
      const pr = new Promise(res => b.resolveBlock = res);
      const bw = Coach.block(g, p, attackers, possible); if (b.review) b.review.expect('block', bw);
      b.advise(bw.then(r => Object.assign({}, r, { html: r.html + '<br>Unlike YGO, <b>you</b> choose the blockers: tap your creature, then the attacker, or press <b>★ Suggested</b>.' })));
      return pr;
    }
  }

  UI.Battle = Battle;
  UI.startBattle = function (cfg) {
    if (UI.battle) UI.battle.abort();
    const app = $('#app'); app.innerHTML = '';
    const s = el('div', 'screen'); s.id = 'battle'; app.appendChild(s); document.body.dataset.screen = 'battle'; document.body.classList.remove('navshow');
    // run duels use the workshop table; bosses get a purple one, the Champion a gold one
    document.body.classList.toggle('rgduel', !!cfg.rogue); document.body.dataset.foe = cfg.rogue && cfg.foe || '';
    const b = new Battle(cfg); UI.battle = b;
    b.mount(s);
    UI.screens.battle = () => { };
    b.start();
  };
  UI.startPuzzle = function (pid, lessonId) {
    const P = PUZZLES[pid];
    UI.startBattle({ puzzle: P, puzzleId: pid, lessonId, format: P.format || 'standard', aiLevel: P.aiLevel || 2, me: { name: 'You', cards: [], commander: P.me.commander, life: P.me.life }, opp: { name: 'Practice Dummy', title: 'Academy', cards: [], avatar: '🎯', life: P.opp.life } });
  };
})();
