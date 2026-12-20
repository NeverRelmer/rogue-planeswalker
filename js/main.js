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
