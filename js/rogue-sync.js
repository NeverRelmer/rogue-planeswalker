// Sync: keep a player's runs the same on every device.
// - Sign in (a name and a password, no email) and the save follows you to any phone or computer that uses the play link.
// - A short code moves a save once, without an account.
// - Save text moves a save by copy and paste. It needs no internet, so it also works in the Claude phone copy.
// The online parts use a free Supabase project (tools/sync-setup.sql holds its database setup). Until one is set below, only save text shows.
(function () {
  // the Supabase project URL and its publishable (anon) key. Both are meant to be public: the database only lets each
  // player reach their own save. window.ROGUE_CLOUD can stand in for a test server.
  const CLOUD = window.ROGUE_CLOUD || { url: 'https://laxaycxdirunmzcymopf.supabase.co', key: 'sb_publishable_vkSsDw2pgpllmpGu5ugwnw_NzpyZbg3' };
  const NAME_DOMAIN = 'players.rogueplaneswalker.invalid'; // names become fake addresses, so no email is ever asked for or sent
  const online = !!(CLOUD.url && CLOUD.key) && !window.ARTIFACT_MODE; // the phone copy can't reach other sites
  const P = 'mtgda.', AUTH = P + 'sync.auth', META = P + 'sync.meta';
  const synced = k => k.startsWith(P) && !k.startsWith(P + 'bak.') && !k.startsWith(P + 'sync.');
  const UIx = () => window.UI;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const jget = k => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch (e) { return null; } };
  const jset = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
  const meta = () => Object.assign({ base: null, dirty: false, device: null, at: 0 }, jget(META));
  const setMeta = m => jset(META, Object.assign(meta(), m));
  if (!meta().device) setMeta({ device: Math.random().toString(36).slice(2, 10) });
  const busy = () => !!(UIx() && UIx().battle && UIx().battle.active);

  // ---- the save itself: every game key in this browser ----
  function snapshot() {
    const keys = {};
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (synced(k)) keys[k.slice(P.length)] = localStorage.getItem(k); }
    return { v: 1, at: Date.now(), keys };
  }
  function apply(snap) {
    if (!snap || !snap.keys) throw new Error('bad save');
    const old = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (synced(k)) old.push(k); }
    old.forEach(k => localStorage.removeItem(k));
    for (const [k, v] of Object.entries(snap.keys)) {
      localStorage.setItem(P + k, v);
      if (/^rogue\.(run|profile)$/.test(k)) localStorage.setItem(P + 'bak.' + k, v); // keep the backup copy in step
    }
  }
  // a short line about a save, so a player can tell two of them apart
  function describe(snap) {
    const g = k => { try { return JSON.parse(snap.keys[k]); } catch (e) { return null; } };
    const p = g('rogue.profile') || {}, r = g('rogue.run');
    const heroes = (window.Rogue && Array.isArray(Rogue.CHARS)) ? Rogue.CHARS : [];
    const hero = r && (r.mode === 'cmd' ? r.cmdName : (heroes.find(h => h.id === r.char) || {}).name);
    const bits = [`${p.runs || 0} run${p.runs === 1 ? '' : 's'}, ${p.wins || 0} duel${p.wins === 1 ? '' : 's'} won`];
    bits.push(r ? `a run going${hero ? ' with ' + hero : ''} (${r.wins || 0} won, ${r.coins || 0} coins)` : 'no run going');
    return bits.join(' · ');
  }
  const hasProgress = snap => { try { const p = JSON.parse(snap.keys['rogue.profile'] || '{}'); return !!(snap.keys['rogue.run'] && snap.keys['rogue.run'] !== 'null') || (p.runs || 0) > 0 || (p.xp || 0) > 0; } catch (e) { return false; } };
  const ago = t => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : Math.round(s / 86400) + ' days ago'; };

  // ---- save text: the whole save as one block of text (squeezed when the browser can) ----
  const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const pipe = async (bytes, T) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new T('deflate-raw'))).arrayBuffer());
  async function toText(snap) {
    const raw = new TextEncoder().encode(JSON.stringify(snap));
    if (window.CompressionStream) try { return 'RPZ1:' + b64(await pipe(raw, CompressionStream)); } catch (e) { }
    return 'RP1:' + b64(raw);
  }
  async function fromText(text) {
    const t = String(text || '').replace(/\s+/g, ''), m = t.match(/^(RPZ1|RP1):(.+)$/);
    if (!m) throw new Error('That does not look like save text. It should start with RP.');
    let bytes = unb64(m[2]);
    if (m[1] === 'RPZ1') { if (!window.DecompressionStream) throw new Error('This browser is too old to read that save text.'); bytes = await pipe(bytes, DecompressionStream); }
    const snap = JSON.parse(new TextDecoder().decode(bytes)); if (!snap.keys) throw new Error('bad save'); return snap;
  }

  // ---- talking to the cloud ----
  async function call(path, body, { auth = true, method = 'POST', keepalive = false } = {}) {
    const h = { apikey: CLOUD.key, 'Content-Type': 'application/json' };
    if (auth) { const a = await token(); if (!a) throw Object.assign(new Error('Signed out'), { signedOut: true }); h.Authorization = 'Bearer ' + a; }
    const r = await fetch(CLOUD.url.replace(/\/$/, '') + path, { method, headers: h, body: body == null ? undefined : JSON.stringify(body), keepalive });
    const txt = await r.text(); let j = null; try { j = txt ? JSON.parse(txt) : null; } catch (e) { }
    if (!r.ok) { const msg = (j && (j.msg || j.message || j.error_description || j.error)) || ('Error ' + r.status); throw Object.assign(new Error(msg), { status: r.status }); }
    return j;
  }
  const session = () => jget(AUTH);
  function keep(j) { jset(AUTH, { access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in || 3600) * 1000, name: (((j.user || {}).email || '').split('@')[0]) || (session() || {}).name }); }
  async function token() {
    const s = session(); if (!s) return null;
    if (s.exp - Date.now() > 60000) return s.access;
    try { keep(await call('/auth/v1/token?grant_type=refresh_token', { refresh_token: s.refresh }, { auth: false })); return session().access; }
    catch (e) { if (e.status >= 400 && e.status < 500) { signOutLocal(); toast('☁ You were signed out. Sign in again to keep syncing.', 6000); } return null; }
  }
  const signOutLocal = () => { jset(AUTH, null); setMeta({ base: null, dirty: false, at: 0 }); };
  const cleanName = n => String(n || '').trim().toLowerCase();
  const emailOf = n => cleanName(n) + '@' + NAME_DOMAIN;
  function checkName(n, pw) {
    if (!/^[a-z0-9_]{3,20}$/.test(cleanName(n))) return 'Pick a name with 3 to 20 letters, numbers or _.';
    if (String(pw || '').length < 6) return 'The password needs at least 6 characters.';
    return '';
  }
  function friendly(e) {
    const m = String(e && e.message || e);
    if (/invalid login|invalid_credentials|invalid grant/i.test(m)) return 'That name and password don\'t match.';
    if (/already (been )?registered|already exists/i.test(m)) return 'Someone already has that name. Try another, or sign in if it is yours.';
    if (/failed to fetch|network/i.test(m)) return 'Could not reach the sync server. Check your internet and try again.';
    if (/too big/i.test(m)) return 'This save is too big to sync.';
    return m;
  }

  // ---- keeping things in sync ----
  let pushT = 0, pushing = null, pulling = null;
  function markDirty() { if (!session()) return; setMeta({ dirty: true }); clearTimeout(pushT); pushT = setTimeout(() => push().catch(() => { }), 4000); }
  async function push(force) {
    if (!online || !session()) return;
    if (pushing) return pushing;
    pushing = (async () => {
      const m = meta(), snap = snapshot();
      const r = await call('/rest/v1/rpc/put_save', { p_data: snap, p_device: m.device, p_base: force ? null : m.base, p_force: !!force });
      if (r && r.conflict) { pushing = null; return pull(true); }
      setMeta({ base: r.updated_at, dirty: false, at: Date.now() }); refreshPanel();
    })().finally(() => { pushing = null; });
    return pushing;
  }
  // look at the cloud copy. A newer one from another device is loaded; if both changed, the player picks.
  async function pull(afterConflict) {
    if (!online || !session()) return;
    if (pulling) return pulling;
    pulling = (async () => {
      const rows = await call('/rest/v1/rpc/get_save', {}), row = Array.isArray(rows) ? rows[0] : rows, m = meta();
      if (!row || !row.data) { await pushSafe(); return; } // nothing in the cloud yet: send this device's save up
      if (row.updated_at === m.base) { if (m.dirty) await pushSafe(); else { setMeta({ at: Date.now() }); refreshPanel(); } return; }
      const here = snapshot();
      if ((!m.dirty && m.base) || !hasProgress(here)) return load(row, `☁ Loaded your latest save from your account.`);
      if (busy()) return; // never interrupt a duel; it is checked again after
      const pick = await choose('Which save do you want to keep?', afterConflict || m.base ? 'Your save changed on this device and on another one.' : 'This device already has a save, and so does your account.', here, row);
      if (pick === 'cloud') load(row, '☁ Loaded the save from your account.');
      else if (pick === 'here') { setMeta({ base: row.updated_at }); await push(true); toast('☁ This device\'s save is now on your account.'); }
    })().finally(() => { pulling = null; });
    return pulling;
  }
  const pushSafe = () => push().catch(e => { if (!e.signedOut) console.warn('sync', e); });
  function load(row, msg) {
    const go = () => { apply(row.data); setMeta({ base: row.updated_at, dirty: false, at: Date.now() }); try { sessionStorage.setItem('rp.syncMsg', msg); } catch (e) { } location.reload(); };
    if (!busy()) return go();
    const w = setInterval(() => { if (!busy()) { clearInterval(w); go(); } }, 3000);
  }
  function choose(title, why, here, row) {
    return UIx().ask(title, `${why}<br><br><b>This device:</b> ${esc(describe(here))}<br><b>Your account</b> (saved ${esc(ago(Date.parse(row.updated_at)))}): ${esc(describe(row.data))}<br><br>The other one will be replaced.`,
      [{ label: 'Cancel', value: null, cls: 'ghost' }, { label: 'Keep this device', value: 'here' }, { label: 'Use my account', value: 'cloud', cls: 'gold' }]);
  }
  const toast = (t, ms) => { try { UIx().toast(t, ms); } catch (e) { } };

  // ---- the Sync window ----
  let panel = null;
  function refreshPanel() { if (panel && document.body.contains(panel.box)) panel.draw(); }
  function open() {
    const U = UIx(), box = document.createElement('div'); box.className = 'rg-credits rg-sync';
    const md = U.modal(box, { width: 'min(560px,96vw)', onClose: () => { panel = null; } });
    panel = { box, draw };
    const say = (sel, t, bad) => { const e = box.querySelector(sel); if (e) { e.textContent = t; e.classList.toggle('bad', !!bad); } };
    function draw() {
      const s = session(), m = meta();
      const account = !online ? '' : s ? `<h3>☁ Your account</h3>
          <p>Signed in as <b>${esc(s.name)}</b>. Your runs sync by themselves on any phone or computer where you sign in with the play link.</p>
          <p class="muted" id="sy-state">${m.dirty ? 'Changes waiting to sync…' : m.at ? 'Synced ' + ago(m.at) + '.' : 'Not synced yet.'}</p>
          <div class="row"><button class="btn" data-a="now">Sync now</button><button class="btn ghost" data-a="out">Sign out</button></div>`
        : `<h3>☁ Sign in to sync</h3>
          <p>Sign in and your runs follow you to any phone or computer that uses the play link.</p>
          <form class="sy-form" autocomplete="on"><input id="sy-name" name="username" autocomplete="username" placeholder="Name" maxlength="20" autocapitalize="off" spellcheck="false">
          <input id="sy-pass" name="password" type="password" autocomplete="current-password" placeholder="Password"></form>
          <div class="row"><button class="btn gold" data-a="in">Sign in</button><button class="btn" data-a="up">Make an account</button></div>
          <p class="muted small">No email needed. Pick a password you'll remember, because there's no way to reset it.</p>
          <p class="sy-msg" id="sy-acc"></p>`;
      const code = !online ? '' : `<h3>🔑 Move it with a code</h3>
          <p>No account? Get a short code here and type it on your other device. It works once, for an hour.</p>
          <div class="row"><button class="btn" data-a="mk">Get a code</button><input id="sy-code" placeholder="Code" maxlength="8" autocapitalize="characters" spellcheck="false"><button class="btn" data-a="use">Use code</button></div>
          <p class="sy-msg" id="sy-c"></p>`;
      box.innerHTML = `<h2>Sync your save</h2>
        ${window.ARTIFACT_MODE ? '<p>This copy runs inside Claude, which can\'t go online, so here you move your save with save text. To sync by yourself, play with the play link and sign in there.</p>' : ''}
        ${account}${code}
        <h3>📋 Save text</h3>
        <p>Copy your save as text, then paste it on the other device${online ? ' or in the phone copy' : ' or in the play link version'}.</p>
        <div class="row"><button class="btn" data-a="copy">Copy save text</button><button class="btn" data-a="paste">Paste save text</button></div>
        <textarea id="sy-text" rows="3" placeholder="Paste save text here" hidden></textarea>
        <p class="sy-msg" id="sy-t"></p>
        <div class="row end"><button class="btn ghost" data-a="close">Close</button></div>`;
      box.querySelectorAll('[data-a]').forEach(b => b.onclick = () => act(b.dataset.a, b));
      const f = box.querySelector('.sy-form'); if (f) f.onsubmit = e => { e.preventDefault(); act('in'); };
    }
    async function act(a, btn) {
      const wait = async (fn) => { if (btn) btn.disabled = true; try { await fn(); } finally { if (btn && document.body.contains(btn)) btn.disabled = false; } };
      if (a === 'close') return md.close();
      if (a === 'in' || a === 'up') return wait(async () => {
        const n = box.querySelector('#sy-name').value, pw = box.querySelector('#sy-pass').value, bad = checkName(n, pw);
        if (bad) return say('#sy-acc', bad, true);
        say('#sy-acc', a === 'up' ? 'Making your account…' : 'Signing in…');
        try {
          const j = a === 'up' ? await call('/auth/v1/signup', { email: emailOf(n), password: pw }, { auth: false })
            : await call('/auth/v1/token?grant_type=password', { email: emailOf(n), password: pw }, { auth: false });
          if (!j || !j.access_token) throw new Error('The sync server wants an email check. The game owner needs to turn off "Confirm email".');
          keep(j); setMeta({ base: null, dirty: true, at: 0 }); draw(); await pull();
          toast(a === 'up' ? '☁ Account made. Your runs will now sync.' : '☁ Signed in. Your runs will now sync.'); refreshPanel();
        } catch (e) { say('#sy-acc', friendly(e), true); }
      });
      if (a === 'out') { const s = session(); if (s) call('/auth/v1/logout', {}, {}).catch(() => { }); signOutLocal(); toast('Signed out. Your save stays on this device too.'); return draw(); }
      if (a === 'now') return wait(async () => { say('#sy-state', 'Syncing…'); try { await pull(); if (meta().dirty) await push(); refreshPanel(); } catch (e) { say('#sy-state', friendly(e), true); } });
      if (a === 'mk') return wait(async () => {
        say('#sy-c', 'Making a code…');
        try { const c = await call('/rest/v1/rpc/make_code', { p_data: snapshot() }, { auth: false }); say('#sy-c', `Your code: ${c}  ·  type it on your other device within an hour.`); }
        catch (e) { say('#sy-c', friendly(e), true); }
      });
      if (a === 'use') return wait(async () => {
        const c = box.querySelector('#sy-code').value.trim().toUpperCase(); if (!c) return say('#sy-c', 'Type the code first.', true);
        try {
          const d = await call('/rest/v1/rpc/take_code', { p_code: c }, { auth: false });
          if (!d || !d.keys) return say('#sy-c', 'That code didn\'t work. It may be used up or more than an hour old.', true);
          await replaceWith(d, 'the code');
        } catch (e) { say('#sy-c', friendly(e), true); }
      });
      if (a === 'copy') return wait(async () => {
        const t = await toText(snapshot()), ta = box.querySelector('#sy-text');
        ta.hidden = false; ta.value = t; ta.readOnly = true; ta.select();
        try { await navigator.clipboard.writeText(t); say('#sy-t', 'Copied! Paste it on your other device.'); } catch (e) { say('#sy-t', 'Copy the text in the box above (select it all and copy).'); }
      });
      if (a === 'paste') {
        const ta = box.querySelector('#sy-text');
        if (ta.hidden || ta.readOnly) { ta.hidden = false; ta.readOnly = false; ta.value = ''; ta.focus(); btn.textContent = 'Load this save'; return say('#sy-t', 'Paste your save text in the box, then press Load this save.'); }
        return wait(async () => { try { await replaceWith(await fromText(ta.value), 'the save text'); } catch (e) { say('#sy-t', e.message === 'bad save' ? 'That save text is damaged.' : friendly(e), true); } });
      }
    }
    async function replaceWith(snap, from) {
      const ok = await UIx().ask('Replace this save?', `<b>This device:</b> ${esc(describe(snapshot()))}<br><b>From ${from}:</b> ${esc(describe(snap))}<br><br>This device's save will be replaced.`,
        [{ label: 'Cancel', value: false, cls: 'ghost' }, { label: 'Replace it', value: true, cls: 'gold' }]);
      if (!ok) return;
      apply(snap); if (session()) setMeta({ dirty: true });
      try { sessionStorage.setItem('rp.syncMsg', '✅ Save loaded.' + (session() ? ' It will sync to your account.' : '')); } catch (e) { }
      location.reload();
    }
    draw();
  }

  // ---- start up ----
  function boot() {
    const U = UIx(); if (!U || !U.store || U.store._synced) return;
    // only a real change counts (the game re-saves its settings on every load)
    const set = U.store.set; U.store.set = function (k) { let was = null; try { was = localStorage.getItem(P + k); } catch (e) { } const r = set.apply(this, arguments); let now = null; try { now = localStorage.getItem(P + k); } catch (e) { } if (!/^sync\./.test(k) && was !== now) markDirty(); return r; }; U.store._synced = true;
    try { const msg = sessionStorage.getItem('rp.syncMsg'); if (msg) { sessionStorage.removeItem('rp.syncMsg'); setTimeout(() => toast(msg, 4000), 600); } } catch (e) { }
    if (!online || !session()) return;
    const check = () => { if (!busy()) pull().catch(e => { if (!e.signedOut) console.warn('sync', e); }); };
    setTimeout(check, 1200);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return check();
      if (meta().dirty) { clearTimeout(pushT); pushSafe(); } // leaving the page: send changes right away
    });
    setInterval(() => { if (meta().dirty && !pushing) pushSafe(); else check(); }, 3 * 60 * 1000);
  }
  window.RogueSync = { open, online, signedIn: () => !!session(), name: () => (session() || {}).name || '', boot, _: { snapshot, apply, toText, fromText, describe, CLOUD } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else setTimeout(boot, 0);
})();
