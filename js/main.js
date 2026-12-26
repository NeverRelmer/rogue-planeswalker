// starts the game
  UI.standalone = true;
  document.body.classList.add('standalone');
  // friends may not know Yu-Gi-Oh!, so hide the old-school comparisons in tooltips and the glossary
  (window.GLOSSARY || []).forEach(g => g.ygo = '');
  // no lessons, puzzles or ladder here: just the game, plus the short "New to Magic" walkthrough
  ['home', 'academy', 'ladder', 'setup'].forEach(k => UI.screens[k] = s => UI.screens.rogue(s));
  // hints during duels are off unless the player turns them on (in New to Magic or Settings)
  if (!UI.store.get('sa.hintsInit', 0)) { UI.settings.coach = false; UI.saveSettings(); UI.store.set('sa.hintsInit', 1); }
  document.title = 'Rogue Planeswalker';
  UI.go('rogue');
// look for a newer version when the page opens or comes back into view
(function () {
  var BUILD = 'f2e87ee8', busy = function () { return !!(window.UI && UI.battle && UI.battle.active); };
  function check() {
    fetch('version.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (v) {
      if (!v || !v.build || v.build === BUILD) return;
      // reload only once for each new version, so a slow web cache can never cause a reload loop
      try { if (sessionStorage.getItem('rp.reloadedFor') === v.build) return; } catch (e) { }
      var go = function () { try { sessionStorage.setItem('rp.reloadedFor', v.build); } catch (e) { } location.reload(); };
      if (!busy()) { go(); return; }
      var wait = setInterval(function () { if (!busy()) { clearInterval(wait); go(); } }, 4000);
    }).catch(function () { });
  }
  check(); document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
  setInterval(check, 15 * 60 * 1000);
})();
