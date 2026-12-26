// Rogue Planeswalker — a roguelike run mode: open boosters, build a deck from what you find,
// win duels for coins and cards, buy relics in the shop, beat a boss every third duel.
// Your life total carries over from duel to duel. Play more to raise your Planeswalker rank and
// unlock new planes (groups of real Magic sets) with their own boosters and heroes.
// Two modes: Classic (60-card style, 20 life) and the Commander Gauntlet (singleton, a commander, 30 life).
(function () {
  const { $, el, esc, store, cardEl, modal, ask, toast, screens } = UI;
  const FX = window.RogueFX, MUSIC = window.RogueMusic, BON = window.RogueBonus;
  const COLS = ['W', 'U', 'B', 'R', 'G'];
  const CNAME = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green', M: 'Multicolor', A: 'Artifact', X: 'Mixed', '*': 'Mixed' };
  const BASIC = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' };
  const pips = cols => (cols || '').split('').map(c => `<span class="pip ${c}"></span>`).join('');
  const rnd = n => Math.floor(Math.random() * n);
  const pick = a => a[rnd(a.length)];
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const sum = o => Object.values(o).reduce((s, v) => s + v, 0);

  // ---------------- characters ----------------
  // Starter archetypes use the simple Foundations and Core Set boosters. Pack = { p: plane or '*' (any unlocked), c: colour or '*' }.
  const CHARS = [
    { id: 'stompy', name: 'Green Stompy', diff: 1, colors: 'G', art: 'Steel Leaf Champion', sig: ['Llanowar Elves', 'Steel Leaf Champion', 'Giant Growth'], packs: [{ p: 'found', c: 'G' }, { p: 'core', c: 'G' }, { p: 'found', c: '*' }], relic: 'titan', blurb: 'Fast mana into creatures that are simply bigger than theirs. Attack, attack, attack.' },
    { id: 'weenie', name: 'White Weenie', diff: 1, colors: 'W', art: 'Savannah Lions', sig: ['Savannah Lions', "Ajani's Pridemate", 'Soul Warden'], packs: [{ p: 'found', c: 'W' }, { p: 'core', c: 'W' }, { p: 'found', c: '*' }], relic: 'tiny', blurb: 'Lots of cheap creatures that gain life and grow. Go wide before they can block.' },
    { id: 'burn', name: 'Red Burn', diff: 1, colors: 'R', art: 'Lightning Bolt', sig: ['Goblin Guide', 'Lightning Bolt', 'Lightning Strike'], packs: [{ p: 'found', c: 'R' }, { p: 'core', c: 'R' }, { p: 'found', c: '*' }], relic: 'flame', blurb: 'Point burn spells at their face. Every turn is a race you mean to win.' },
    { id: 'zombies', name: 'Zombie Horde', diff: 2, colors: 'B', art: 'Gravedigger', sig: ['Diregraf Ghoul', 'Gravedigger', 'Doom Blade'], packs: [{ p: 'found', c: 'B' }, { p: 'core', c: 'B' }, { p: 'core', c: '*' }], relic: 'zombie', blurb: 'Kill their best creature, then bring your own dead back to fight again.', unlock: { rank: 1 } },
    { id: 'skies', name: 'Blue Skies', diff: 2, colors: 'U', art: 'Air Elemental', sig: ['Cloud Sprite', 'Air Elemental', 'Counterspell'], packs: [{ p: 'found', c: 'U' }, { p: 'core', c: 'U' }, { p: 'core', c: '*' }], relic: 'eye', blurb: 'Fly over their blockers and say "no" to their best spell.', unlock: { rank: 1 } },
    { id: 'lifegain', name: 'Selesnya Lifegain', diff: 2, colors: 'GW', art: 'Aerith, Last Ancient', sig: ['Kitchen Finks', "Ajani's Pridemate", "Ajani's Welcome"], packs: [{ p: 'found', c: 'G' }, { p: 'found', c: 'W' }, { p: '*', c: '*' }], relic: 'spring', blurb: 'Gain life every turn and turn it into bigger creatures.', unlock: { rank: 2 } },
    { id: 'izzet', name: 'Izzet Spellslinger', diff: 3, colors: 'UR', art: 'Young Pyromancer', sig: ['Young Pyromancer', 'Electrolyze', 'Izzet Charm'], packs: [{ p: '*', c: 'U' }, { p: '*', c: 'R' }, { p: '*', c: '*' }], relic: 'ward', blurb: 'Instants and sorceries everywhere. Tricky, but each spell pays you back.', unlock: { rank: 3 } },
    { id: 'rainbow', name: 'Five-Color Fusion', diff: 5, colors: 'WUBRG', art: 'Fusion Elemental', sig: ['Fusion Elemental', 'Sliver Queen', 'Birds of Paradise'], packs: [{ p: '*', c: 'M' }, { p: '*', c: 'M' }, { p: '*', c: '*' }], relic: 'satchel', blurb: 'Every color at once. The strongest cards, if you can get the mana right.', unlock: { rank: 6, champs: 1 } },
    // plane heroes: unlocked together with their plane
    { id: 'bilbo', plane: 'middle', name: "Bilbo's Company", diff: 2, colors: 'UW', art: 'Bilbo, Luckwearer', sig: ['Bilbo, Luckwearer', 'Bofur, Reliable Guardian', 'Prince Imrahil the Fair'], packs: [{ p: 'middle', c: '*' }, { p: 'middle', c: '*' }, { p: 'found', c: 'U' }], relic: 'satchel', blurb: 'Hobbits, dwarves and men of the West. A small company with big luck.' },
    { id: 'sauron', plane: 'middle', name: 'The Dark Lord', diff: 3, colors: 'BR', art: 'Sauron, the Lidless Eye', sig: ['Sauron, the Lidless Eye', 'Lash of the Balrog', 'Doom Blade'], packs: [{ p: 'middle', c: '*' }, { p: 'middle', c: 'B' }, { p: '*', c: 'R' }], relic: 'orbB', blurb: 'Armies of Mordor. Destroy what stands in your way and take the rest.' },
    { id: 'cloud', plane: 'ff', name: 'Boros Limit Break', diff: 3, colors: 'RW', art: "Cloud, Planet's Champion", sig: ["Cloud, Planet's Champion", "Cloud's Limit Break", 'Phoenix Down'], packs: [{ p: 'ff', c: '*' }, { p: 'ff', c: '*' }, { p: 'found', c: 'R' }], relic: 'orbR', blurb: 'Cloud leads an equipped strike force. Big swords, bold attacks.' },
    { id: 'sephiroth', plane: 'ff', name: 'Dimir Control', diff: 4, colors: 'UB', art: 'Sephiroth, Fabled SOLDIER', sig: ['Sephiroth, Fabled SOLDIER', "Sephiroth's Intervention", 'Vampire Nighthawk'], packs: [{ p: 'ff', c: '*' }, { p: 'ff', c: 'B' }, { p: '*', c: 'U' }], relic: 'orbB', blurb: 'Sephiroth answers everything, then takes over. Patient and powerful.' },
    { id: 'avengers', plane: 'marvel', name: 'Mighty Heroes', diff: 2, colors: 'R', art: 'Thor, God of Thunder', sig: ['Thor, God of Thunder', 'Iron Man, Tony Stark', 'Repulsor Rays'], packs: [{ p: 'marvel', c: '*' }, { p: 'marvel', c: 'R' }, { p: 'found', c: 'R' }], relic: 'orbR', blurb: 'Gods, armor and lasers. Hit hard and keep hitting.' },
    { id: 'avatar', plane: 'avatar', name: 'Team Avatar', diff: 2, colors: 'W', art: 'Aang, Air Nomad', sig: ['Aang, Air Nomad', "Sokka, Wolf Cove's Protector", 'Katara, Heroic Healer'], packs: [{ p: 'avatar', c: '*' }, { p: 'avatar', c: 'W' }, { p: 'found', c: 'W' }], relic: 'feather', blurb: 'Friends who protect each other. Heal up and outlast the Fire Nation.' },
    { id: 'starfleet', plane: 'space', name: 'Away Team', diff: 3, colors: 'RW', art: 'Worf, Son of Mogh', sig: ['Worf, Son of Mogh', 'Commander William Riker', 'Tricorder'], packs: [{ p: 'space', c: '*' }, { p: 'space', c: '*' }, { p: 'found', c: 'W' }], relic: 'soldier', blurb: 'Officers and gadgets from the final frontier. Boldly attack.' },
    { id: 'fracture', plane: 'fra', name: 'Fractured Heroes', diff: 3, colors: 'RW', art: "Samut, Hazoret's Champion", sig: ["Samut, Hazoret's Champion", 'Danitha, Sword of Hope', 'Secure the Wastes'], packs: [{ p: 'fra', c: '*' }, { p: 'fra', c: '*' }, { p: '*', c: 'R' }], relic: 'sword', blurb: 'Champions torn from broken worlds. Fast, fierce and a little strange.' },
    { id: 'keld', plane: 'dominaria', name: 'Keldon Warband', diff: 2, colors: 'GR', art: 'Radha, Heir to Keld', sig: ['Radha, Heir to Keld', 'Jeska, Warrior Adept', 'Krenko, Mob Boss'], packs: [{ p: 'dominaria', c: '*' }, { p: 'dominaria', c: 'R' }, { p: 'found', c: 'G' }], relic: 'goblin', blurb: 'Warriors of Dominaria. Ramp, then crash in.' },
    { id: 'selesnya', plane: 'ravnica', name: 'Selesnya Conclave', diff: 3, colors: 'GW', art: 'Trostani, Three Whispers', sig: ['Trostani, Three Whispers', 'Haazda Exonerator', 'Kitchen Finks'], packs: [{ p: 'ravnica', c: '*' }, { p: 'ravnica', c: 'G' }, { p: 'ravnica', c: 'W' }], relic: 'shield', blurb: 'The guild of harmony. Many creatures, one voice.' },
    { id: 'glissa', plane: 'phyrexia', name: 'Phyrexian Hunt', diff: 4, colors: 'BG', art: 'Glissa, the Traitor', sig: ['Glissa, the Traitor', 'Thrun, the Last Troll', 'Grave Titan'], packs: [{ p: 'phyrexia', c: '*' }, { p: 'phyrexia', c: '*' }, { p: '*', c: 'B' }], relic: 'titan', blurb: 'Glistening oil and deathtouch. Every trade goes your way.' },
    { id: 'talrand', plane: 'sagas', name: 'Talrand\'s Storm', diff: 4, colors: 'U', art: 'Talrand, Sky Summoner', sig: ['Talrand, Sky Summoner', 'Harrier Strix', 'Consider'], packs: [{ p: 'sagas', c: '*' }, { p: 'sagas', c: 'U' }, { p: '*', c: 'U' }], relic: 'eye', blurb: 'Every spell summons a drake. Fill the sky with wings.' },
    { id: 'wort', plane: 'lorwyn', name: 'Boggart Mob', diff: 3, colors: 'BR', art: 'Wort, Boggart Auntie', sig: ['Wort, Boggart Auntie', 'Grave Titan', 'Krenko, Mob Boss'], packs: [{ p: 'lorwyn', c: '*' }, { p: 'lorwyn', c: '*' }, { p: '*', c: 'R' }], relic: 'goblin', blurb: 'Goblins that never stay dead. Chaos, but the fun kind.' },
    { id: 'ryusei', plane: 'masters', name: 'Masters of Fire', diff: 5, colors: 'R', art: 'Ryusei, the Falling Star', sig: ['Ryusei, the Falling Star', 'Goblin Guide', 'Sword of Fire and Ice'], packs: [{ p: 'masters', c: '*' }, { p: 'masters', c: 'R' }, { p: 'vintage', c: '*' }], relic: 'dragon', blurb: 'The strongest cards ever printed, all at once. For experts.' },
    // explorer: pick your own boosters from any planes you have unlocked
    { id: 'explorer', name: 'Planar Explorer', diff: 3, colors: '', art: 'Jace Beleren', sig: [], packs: null, relic: 'lucky', blurb: 'Choose three boosters from any planes you have unlocked. Build whatever you find.', unlock: { rank: 2 } }
  ];
  const ICONS = { stompy: '🦖', weenie: '🦁', burn: '🔥', zombies: '🧟', skies: '🦅', lifegain: '🌸', izzet: '⚡', rainbow: '🌈', bilbo: '💍', sauron: '👁️', cloud: '⚔️', sephiroth: '🗡️', avengers: '🔨', avatar: '🌀', starfleet: '🖖', fracture: '💥', keld: '🪓', selesnya: '🌳', glissa: '🦠', talrand: '🐉', wort: '👺', ryusei: '☄️', explorer: '🧭' };
  CHARS.forEach(c => c.icon = ICONS[c.id]);
  const DIFF = ['', 'Easy', 'Medium', 'Tricky', 'Hard', 'Expert'];
  // Challenge levels (per character): beat the Champion to unlock the next one. Effects stack.
  const LEVELS = ['Normal', 'Opponents start with full life from the first duel.', 'Your normal life is 3 lower.', 'Bosses bring one more curse.', 'Opponents\' creatures get +0/+1.', 'Shop prices are 20% higher.'];

  // ---------------- progression ----------------
  const START_PLANES = ['found', 'core'];
  const profile = () => Object.assign({ xp: 0, runs: 0, wins: 0, bosses: 0, stage: 0, champs: 0, champChars: {}, level: {}, planes: START_PLANES.slice(), picks: 0, tips: {}, cmdRuns: 0 }, store.get('rogue.profile', {}));
  const setProfile = p => store.set('rogue.profile', p);
  const rankXP = r => 5 * r * r + 25 * r; // 30, 70, 120, 180, 250, 330 …
  const rankOf = xp => { let r = 0; while (xp >= rankXP(r + 1)) r++; return r; };
  const RANK_NAMES = ['Apprentice', 'Spark', 'Wanderer', 'Adept', 'Planeswalker', 'Archmage', 'Gatewatch', 'Legend', 'Elder Dragon', 'Myth'];
  const rankName = r => RANK_NAMES[Math.min(r, RANK_NAMES.length - 1)] + (r >= RANK_NAMES.length ? ' ' + (r - RANK_NAMES.length + 2) : '');
  const tierAllowed = r => r >= 6 ? 4 : r >= 3 ? 3 : r >= 2 ? 2 : 1;
  function gainXP(n) {
    const p = profile(), before = rankOf(p.xp);
    p.xp += n; const after = rankOf(p.xp);
    if (after > before) p.picks += after - before;
    setProfile(p);
    return after > before ? after : 0;
  }
  const planeById = id => window.ROGUE_POOL.planes.find(x => x.id === id);
  const unlockedPlanes = () => profile().planes;
  function unlocked(ch, p = profile()) {
    if (ch.plane) return p.planes.includes(ch.plane);
    const u = ch.unlock; if (!u) return true;
    return (u.rank == null || rankOf(p.xp) >= u.rank) && (u.champs == null || p.champs >= u.champs);
  }
  const lockText = ch => ch.plane ? `Unlock the ${planeById(ch.plane).name} plane` : [ch.unlock.rank != null ? `Reach rank ${ch.unlock.rank} (${rankName(ch.unlock.rank)})` : '', ch.unlock.champs ? 'beat the Champion' : ''].filter(Boolean).join(' and ');
  const lvl = () => run.level || 0;

  // ---------------- tips (the roguelike tutorial) ----------------
  const TIPS = {
    welcome: ['Welcome, Planeswalker!', 'This is a <b>roguelike</b>: every run starts fresh. You open boosters, build a deck from what you find and win as many duels as you can. Your <b>life carries over</b> between duels, so every point matters.<br><br>Good decks to start with are <b>Green Stompy</b>, <b>White Weenie</b> and <b>Red Burn</b>: simple and strong.'],
    packs: ['Boosters', 'Each booster has 8 cards: 5 commons, 2 uncommons and 1 rare or mythic (gold glow). Everything you open goes into your collection for this run.'],
    deck: ['Building your deck', 'Click cards in your <b>collection</b> to add them. Basic lands are free: press <b>Auto lands</b> and the game adds the right mix. A good deck is about 40% lands. Aim for cheap creatures (1–3 mana) plus a few big ones. Watch the <b>mana curve</b> bars.'],
    map: ['Choosing a duel', 'Pick your next opponent. The reward line tells you which booster colour the next shop will have. Every third duel is a <b>boss</b> with curses (shown in purple). Beat 3 bosses, then the <b>Champion</b>, to win the run.'],
    reward: ['Rewards', 'Winning gives coins (more for fast wins and high life) and cards. Special plays, like taking no damage or a clean duel with no mistakes, give bonus coins (✨). Doing the same one every duel makes it pay less, so mix it up. You keep every card. Don’t like one? Reroll it for coins.'],
    shop: ['The merchant', 'Spend coins on cards, boosters, <b>relics</b> (permanent bonuses for this run) and healing. Some relics are pieces of a bigger one: the diamonds under them show how many pieces you have. Own them all and they fuse.'],
    shadow: ['Shadow relics', 'Bosses drop shadow relics: strong, but each one has a drawback. Read both lines before you choose, or skip it.'],
    rank: ['Planeswalker rank', 'Every win gives XP. Each new rank lets you <b>unlock a plane</b>: new boosters full of cards from those sets, and often a new hero to play. Simple planes come first; the more involved ones (Middle-earth, Final Fantasy, Marvel, Reality Fracture…) open up as your rank grows.'],
    foil: ['Foil cards', 'Shiny cards carry a <b>bonus</b>, written at the bottom of the card. <b>Foils</b> have a small one, like +1/+0. <b>Full-art foils</b> are much rarer and have a strong one, like drawing a card. Tap a card to read it. Every bonus is listed in the Relic Gallery.'],
    cmd: ['Commander Gauntlet', 'Pick a <b>commander</b> (a legendary creature). It waits in the command zone and you can cast it any time; if it dies it returns there, costing 2 more each time. Your deck is <b>singleton</b> (one copy of each card) and only uses your commander’s colours. Everyone starts at 30 life, and 21 combat damage from one commander also wins. The final duel is a three-player free-for-all!']
  };
  // People who already play Magic only hear about what this game adds. A tip that is not listed here is skipped for them.
  const VET_TIPS = {
    welcome: ['How a run works', 'You open boosters, build a deck and duel. Three things are different from normal Magic:<ul><li>Your <b>life carries over</b> from duel to duel.</li><li>You buy <b>relics</b>: bonuses that last the whole run.</li><li>Lose once and the run is over.</li></ul>'],
    map: ['Bosses and curses', 'Every third duel is a <b>boss</b>. Bosses have <b>curses</b>: extra rules against you, listed on their poster. Early opponents start with less life, later ones with full life.'],
    shop: TIPS.shop, shadow: TIPS.shadow, rank: TIPS.rank, foil: TIPS.foil
  };
  const helper = () => { const p = profile(); return p.tipsOff ? 'off' : p.exp || 'new'; };
  function setHelper(v) { // 'new' = every tip, 'vet' = only what this game adds, 'off' = none
    const p = profile(); p.tipsOff = v === 'off'; if (v !== 'off') { p.exp = v; p.tips = {}; } setProfile(p);
    if (v === 'off') { owlNext.length = 0; document.querySelectorAll('.rg-owl').forEach(x => x.remove()); owlNow = null; }
  }
  // the owl steps in front of the screen, one tip at a time
  let owlNow = null; const owlNext = [];
  function tip(s, id, force) {
    const p = profile(), vet = p.exp === 'vet' && !force;
    if (!force && (p.tips[id] || p.tipsOff || vet && !VET_TIPS[id])) return;
    if (owlNow === id || owlNext.some(x => x.id === id)) return;
    owlNext.push({ s, id, body: vet ? VET_TIPS[id] : TIPS[id], force });
    if (!owlNow) setTimeout(nextTip, force ? 0 : 450);
  }
  function nextTip() {
    if (owlNow || !owlNext.length) return;
    const t = owlNext[0];
    if (!t.s.isConnected || (!t.force && profile().tipsOff)) { owlNext.shift(); return nextTip(); }
    if (document.querySelector('.overlay, #rgfx .fx-portal')) { clearTimeout(nextTip.t); nextTip.t = setTimeout(nextTip, 400); return; } // wait for the portal or another window
    owlNext.shift(); owlNow = t.id;
    const q = profile(); q.tips[t.id] = 1; setProfile(q);
    const ov = el('div', 'overlay rg-owl', `<div class="rg-owl-box" role="dialog" aria-modal="true" aria-label="Helper tip"><div class="rg-owl-face" aria-hidden="true">🦉</div><div class="rg-owl-say"><small>Helper</small><h2>${t.body[0]}</h2><div class="tx">${t.body[1]}</div><div class="row"><button class="btn ghost" data-off>Turn off tips</button><button class="btn gold" data-ok>Got it</button></div></div></div>`);
    const done = () => { ov.remove(); owlNow = null; setTimeout(nextTip, 150); };
    $('[data-ok]', ov).onclick = done;
    $('[data-off]', ov).onclick = () => { setHelper('off'); toast('Tips are off. You can turn them on again in ⚙ Settings.'); };
    document.body.appendChild(ov); $('[data-ok]', ov).focus({ preventScroll: true });
    const gone = setInterval(() => { if (!ov.isConnected) { clearInterval(gone); if (owlNow === t.id) { owlNow = null; nextTip(); } } }, 500); // the screen changed under it
  }
  // asked once, before the first run
  async function askExperience() {
    const vet = await ask('Have you played Magic before?', 'This decides how much help you get. You can change it at any time in ⚙ Settings.', [{ label: 'No, I\'m new', value: false }, { label: 'Yes, I know Magic', value: true, cls: 'gold' }]);
    setHelper(vet ? 'vet' : 'new'); UI.settings.coach = !vet; UI.saveSettings();
    if (!vet) await new Promise(res => newToMagic(res));
  }

  // Every relic shows the art of a real MTG card that fits it (art from the card library / Scryfall).
  const tribal = (id, art, name, subs, price) => ({ id, art, name, price, text: `${subs.join(', ')} creatures you control get +1/+1.`, mods: [{ k: 'anthem', p: 1, t: 1, f: { sub: subs } }] });
  const ORB_ART = { W: 'Ivory Tower', U: 'Jayemdae Tome', B: 'Black Vise', R: 'Crown of Flames', G: 'Gauntlet of Might' };
  const ORB_NAME = { W: 'Ivory Talisman', U: 'Sapphire Orb', B: 'Onyx Orb', R: 'Ruby Crown', G: 'Emerald Gauntlet' };
  const orb = c => ({ id: 'orb' + c, art: ORB_ART[c], name: ORB_NAME[c], price: 60, text: `${CNAME[c]} creatures you control get +1/+0.`, mods: [{ k: 'anthem', p: 1, t: 0, f: { color: c } }] });
  const RELICS = [
    tribal('dragon', 'Orb of Dragonkind', 'Orb of Dragonkind', ['Dragon'], 65), tribal('goblin', 'Goblin War Drums', 'Goblin War Drums', ['Goblin'], 60), tribal('elf', 'Elvish Hexhunter', 'Elvish Circlet', ['Elf', 'Druid'], 60),
    tribal('zombie', 'Phyrexian Altar', 'Necromancer\'s Altar', ['Zombie', 'Skeleton'], 60), tribal('knight', 'Throne of Eldraine', 'Throne of the Realm', ['Knight'], 60), tribal('soldier', 'Vanquisher\'s Banner', 'Vanquisher\'s Banner', ['Soldier', 'Warrior'], 60),
    tribal('wizard', 'Sorcerer\'s Wand', 'Sorcerer\'s Wand', ['Wizard', 'Shaman', 'Cleric'], 60), tribal('beast', 'Kindred Discovery', 'Totem of the Wild', ['Beast', 'Cat', 'Dinosaur', 'Wolf', 'Bear'], 60), tribal('vampire', 'Vampiric Embrace', 'Blood Chalice', ['Vampire'], 60),
    tribal('angel', 'Sphere of Safety', 'Halo of the Host', ['Angel', 'Spirit', 'Bird'], 65), tribal('sea', 'Lantern of Insight', 'Lantern of the Deep', ['Merfolk', 'Fish', 'Serpent', 'Kraken', 'Octopus', 'Crab'], 60),
    ...COLS.map(orb),
    { id: 'tiny', art: 'Brass Squire', name: 'Squire\'s Badge', price: 65, text: 'Creatures you control with mana value 2 or less get +1/+0.', mods: [{ k: 'anthem', p: 1, t: 0, f: { cmcMax: 2 } }] },
    { id: 'titan', art: 'Helm of Kaldra', name: 'Helm of Kaldra', price: 70, text: 'Creatures you control with mana value 5 or more get +1/+1.', mods: [{ k: 'anthem', p: 1, t: 1, f: { cmcMin: 5 } }] },
    { id: 'tokens', art: 'Sigil of the Empty Throne', name: 'Sigil of the Empty Throne', price: 70, text: 'Creature tokens you control get +1/+1.', mods: [{ k: 'anthem', p: 1, t: 1, f: { token: true } }] },
    { id: 'shield', art: 'Shield of the Realm', name: 'Shield of the Realm', price: 60, text: 'Creatures you control get +0/+1.', mods: [{ k: 'anthem', p: 0, t: 1 }] },
    { id: 'sword', art: 'Bonesplitter', name: 'Bonesplitter', price: 110, text: 'Creatures you control get +1/+0.', mods: [{ k: 'anthem', p: 1, t: 0 }] },
    { id: 'eye', art: 'Jayemdae Tome', name: 'Jayemdae Tome', price: 95, text: 'Your opening hand has 1 extra card.', mods: [{ k: 'hand', n: 1 }] },
    { id: 'spring', art: 'Fountain of Renewal', name: 'Fountain of Renewal', price: 80, text: 'At the beginning of your upkeep, gain 1 life.', mods: [{ k: 'upkeepGain', n: 1 }] },
    { id: 'flame', art: 'Honden of Cleansing Fire', name: 'Shrine of Embers', price: 95, text: 'At the beginning of your end step, deal 1 damage to each opponent.', mods: [{ k: 'endBurn', n: 1 }] },
    { id: 'ward', art: 'Mirror of the Forebears', name: 'Warding Mirror', price: 75, text: 'Damage from spells and abilities dealt to you is reduced by 1.', mods: [{ k: 'shield', n: 1 }] },
    { id: 'seal', art: 'Cursed Totem', name: 'Cursed Totem', price: 85, text: 'Opponents start each duel with 3 less life.', oppLife: -3 },
    { id: 'urn', art: 'Treasure Map', name: 'Treasure Map', price: 55, text: 'Earn 12 more coins after each victory.', winCoins: 12 },
    { id: 'scale', art: 'Dragon\'s Hoard', name: 'Dragon\'s Hoard', price: 85, text: 'After each victory, earn interest: 15% of your coins (up to 20).', interest: 0.15 },
    { id: 'sigil', art: 'Mox Amber', name: 'Mox Amber', price: 75, text: 'Shop prices are 15% lower.', discount: 0.15 },
    { id: 'feather', art: 'Elixir of Vitality', name: 'Elixir of Vitality', price: 60, text: 'Heal 3 more life after each victory. This can take you past your normal life.', winHeal: 3 },
    { id: 'chalice', art: 'Chalice of Life', name: 'Chalice of Life', price: 75, text: 'You can keep 5 more extra life after each duel.', overCap: 5 },
    { id: 'phial', art: 'Phial of Galadriel', name: 'Phial of Galadriel', price: 70, text: 'Start each duel with 3 extra life. This can take you past your normal life.', duelLife: 3 },
    { id: 'ankh', art: 'Ankh of Mishra', name: 'Ankh of Mishra', price: 70, text: 'When you get it, gain 5 life. Your normal life goes up by 5.', maxLife: 5, now: { life: 5 } },
    { id: 'satchel', art: 'Bag of Holding', name: 'Bag of Holding', price: 80, text: 'One more card reward after each victory.', slots: 1 },
    { id: 'lucky', art: 'Wand of Wonder', name: 'Wand of Wonder', price: 60, text: 'Your first card-reward reroll after each victory is free.', freeReroll: 1 }
  ];
  // Shadow relics: a boss's prize. Strong, with a drawback.
  const SHADOW = [
    { id: 'bloodpact', art: 'Phyrexian Arena', name: 'Phyrexian Arena', text: 'Creatures you control get +1/+1.', bad: 'Lose 1 life at the end of each of your turns.', mods: [{ k: 'anthem', p: 1, t: 1 }, { k: 'endLose', n: 1 }] },
    { id: 'glass', art: 'Sword of Fire and Ice', name: 'Blade of Ruin', text: 'Creatures you control get +2/+0.', bad: 'You take 50% more combat damage.', mods: [{ k: 'anthem', p: 2, t: 0 }, { k: 'exposed' }] },
    { id: 'greed', art: 'Mana Vault', name: 'Mana Vault', text: 'Earn 35 more coins after each victory.', bad: 'Your normal life is 5 lower.', winCoins: 35, maxLife: -5 },
    { id: 'haste', art: 'Lightning Greaves', name: 'Lightning Greaves', text: 'Creatures you control have haste.', bad: 'Your opening hand has 1 fewer card.', mods: [{ k: 'anthem', p: 0, t: 0, kw: ['haste'] }, { k: 'hand', n: -1 }] },
    { id: 'hoard', art: 'Necropotence', name: 'Necropotence', text: 'Your opening hand has 2 extra cards.', bad: 'Heal 3 less life after each victory.', mods: [{ k: 'hand', n: 2 }], winHeal: -3 },
    { id: 'thorns', art: 'Sulfuric Vortex', name: 'Sulfuric Vortex', text: 'At your end step, deal 2 damage to each opponent.', bad: 'Your life gain is halved.', mods: [{ k: 'endBurn', n: 2 }, { k: 'halfGain' }] },
    { id: 'wings', art: 'Bitterblossom', name: 'Bitterblossom', text: 'Creatures you control with mana value 3 or less get +1/+1.', bad: 'Shop prices are 25% higher.', mods: [{ k: 'anthem', p: 1, t: 1, f: { cmcMax: 3 } }], discount: -0.25 },
    { id: 'tithe', art: 'Black Vise', name: 'Iron Tithe', text: 'Opponents start each duel with 5 less life.', bad: 'Lose 15 coins after each victory.', oppLife: -5, winCoins: -15 },
    { id: 'colossus', art: 'Eldrazi Monument', name: 'Eldrazi Monument', text: 'Creatures you control with mana value 5 or more get +2/+2.', bad: 'Creatures you control with mana value 2 or less get -1/-0.', mods: [{ k: 'anthem', p: 2, t: 2, f: { cmcMin: 5 } }, { k: 'anthem', p: -1, t: 0, f: { cmcMax: 2 } }] }
  ];
  // Fusion relics: own every piece and they fuse into one stronger relic (the pieces are used up).
  // Each fusion is a little better than its pieces together, never more than one extra step of power,
  // and a fusion that uses a shadow relic removes its drawback.
  const FUSED = [
    { id: 'f_kaldra', art: 'Sword of Kaldra', name: 'Avatar of Kaldra', pieces: ['sword', 'shield'], text: 'Creatures you control get +1/+1 and have vigilance.', mods: [{ k: 'anthem', p: 1, t: 1, kw: ['vigilance'] }] },
    { id: 'f_elixir', art: 'Elixir of Immortality', name: 'Elixir of Immortality', pieces: ['spring', 'feather'], text: 'Gain 1 life at your upkeep. Heal 4 more life after each victory, even past your normal life. Normal life +3.', mods: [{ k: 'upkeepGain', n: 1 }], winHeal: 4, maxLife: 3 },
    { id: 'f_lotus', art: 'Gilded Lotus', name: 'Gilded Lotus', pieces: ['urn', 'scale'], text: 'Earn 15 more coins after each victory, plus 20% interest (up to 25).', winCoins: 15, interest: 0.2 },
    { id: 'f_leng', art: 'Library of Leng', name: 'Library of Leng', pieces: ['eye', 'satchel'], text: 'Your opening hand has 1 extra card. Two more card rewards after each victory.', mods: [{ k: 'hand', n: 1 }], slots: 2 },
    { id: 'f_arms', art: 'Coat of Arms', name: 'Coat of Arms', pieces: ['tokens', 'tiny'], text: 'Creature tokens get +1/+1. Creatures with mana value 2 or less get +1/+1.', mods: [{ k: 'anthem', p: 1, t: 1, f: { token: true } }, { k: 'anthem', p: 1, t: 1, f: { cmcMax: 2 } }] },
    { id: 'f_vise', art: 'Howling Mine', name: 'Pyre of Torment', pieces: ['flame', 'seal'], text: 'Deal 1 damage to each opponent at your end step. Opponents start with 5 less life.', mods: [{ k: 'endBurn', n: 1 }], oppLife: -5 },
    { id: 'f_sphere', art: 'Platinum Angel', name: 'Platinum Aegis', pieces: ['ward', 'ankh'], text: 'Damage from spells and abilities dealt to you is reduced by 1. Normal life +8.', mods: [{ k: 'shield', n: 1 }], maxLife: 8 },
    { id: 'f_plate', art: 'Darksteel Plate', name: 'Darksteel Plate', pieces: ['glass', 'shield'], text: 'Creatures you control get +2/+1. (The Blade of Ruin\'s drawback is gone.)', mods: [{ k: 'anthem', p: 2, t: 1 }] },
    { id: 'f_embrace', art: 'Vampiric Embrace', name: 'Vampiric Covenant', pieces: ['bloodpact', 'spring'], text: 'Creatures you control get +1/+1. Gain 1 life at your upkeep. (No more life loss.)', mods: [{ k: 'anthem', p: 1, t: 1 }, { k: 'upkeepGain', n: 1 }] },
    { id: 'f_hoard', art: 'Mirari', name: 'Mirari\'s Wake', pieces: ['greed', 'ankh'], text: 'Earn 35 more coins after each victory. Gain 5 life when fused. (Mana Vault\'s lower life is gone.)', winCoins: 35, now: { life: 5 } },
    { id: 'f_boots', art: 'Swiftfoot Boots', name: 'Swiftfoot Boots', pieces: ['haste', 'eye'], text: 'Creatures you control have haste. (Your opening hand is back to normal.)', mods: [{ k: 'anthem', p: 0, t: 0, kw: ['haste'] }] },
    { id: 'f_obelisk', art: 'Obelisk of Urd', name: 'Obelisk of Urd', pieces: ['orbW', 'orbR'], text: 'White and red creatures you control get +1/+1.', mods: [{ k: 'anthem', p: 1, t: 1, f: { color: 'W' } }, { k: 'anthem', p: 1, t: 1, f: { color: 'R', notColor: 'W' } }] },
    { id: 'f_coalition', art: 'Coalition Relic', name: 'Coalition Relic', pieces: ['orbU', 'orbB'], text: 'Blue and black creatures you control get +1/+1.', mods: [{ k: 'anthem', p: 1, t: 1, f: { color: 'U' } }, { k: 'anthem', p: 1, t: 1, f: { color: 'B', notColor: 'U' } }] },
    { id: 'f_monument', art: 'Gauntlet of Might', name: 'Primal Gauntlet', pieces: ['orbG', 'titan'], text: 'Green creatures get +1/+0. Creatures with mana value 5 or more get +2/+2.', mods: [{ k: 'anthem', p: 1, t: 0, f: { color: 'G' } }, { k: 'anthem', p: 2, t: 2, f: { cmcMin: 5 } }] }
  ];
  // Great relics: three pieces each. No two of their pieces make a smaller fusion, so you can collect them in peace.
  FUSED.push(
    { id: 'g_fire', art: 'Crucible of Fire', name: 'Crucible of Fire', pieces: ['dragon', 'titan', 'scale'], text: 'Dragons you control get +2/+2. Creatures with mana value 5 or more get +1/+1. After each victory, earn 20% interest (up to 25).', mods: [{ k: 'anthem', p: 2, t: 2, f: { sub: ['Dragon'] } }, { k: 'anthem', p: 1, t: 1, f: { cmcMin: 5 } }], interest: 0.2 },
    { id: 'g_tithe', art: 'Smothering Tithe', name: 'Smothering Tithe', pieces: ['sigil', 'lucky', 'urn'], text: 'Shop prices are 20% lower. Earn 18 more coins after each victory. Two free rerolls after each victory.', discount: 0.2, winCoins: 18, freeReroll: 2 },
    { id: 'g_akroma', art: 'Akroma\'s Memorial', name: 'Akroma\'s Memorial', pieces: ['sword', 'ward', 'spring'], text: 'Creatures you control get +1/+0 and have first strike. Gain 1 life at your upkeep. Damage from spells and abilities dealt to you is reduced by 1.', mods: [{ k: 'anthem', p: 1, t: 0, kw: ['first strike'] }, { k: 'upkeepGain', n: 1 }, { k: 'shield', n: 1 }] },
    { id: 'g_ranks', art: 'Endless Ranks of the Dead', name: 'Endless Ranks of the Dead', pieces: ['zombie', 'tokens', 'seal'], text: 'Zombies and Skeletons you control get +1/+1. Creature tokens get +1/+1. Opponents start with 5 less life.', mods: [{ k: 'anthem', p: 1, t: 1, f: { sub: ['Zombie', 'Skeleton'] } }, { k: 'anthem', p: 1, t: 1, f: { token: true } }], oppLife: -5 },
    { id: 'g_banner', art: 'Vanquisher\'s Banner', name: 'Vanquisher\'s Banner', pieces: ['knight', 'soldier', 'eye'], text: 'Knights, Soldiers and Warriors you control get +1/+1 and have vigilance. Your opening hand has 1 extra card.', mods: [{ k: 'anthem', p: 1, t: 1, kw: ['vigilance'], f: { sub: ['Knight', 'Soldier', 'Warrior'] } }, { k: 'hand', n: 1 }] },
    { id: 'g_sun', art: 'The Immortal Sun', name: 'The Immortal Sun', pieces: ['shield', 'ankh', 'feather'], text: 'Creatures you control get +0/+1. Heal 4 more life after each victory, even past your normal life. Normal life +8.', mods: [{ k: 'anthem', p: 0, t: 1 }], winHeal: 4, maxLife: 8 }
  );
  const CURSES = [
    { id: 'frailty', art: 'Bone Saw', name: 'Cracked Blade', text: 'Your creatures get -1/-0.', mods: [{ k: 'anthem', p: -1, t: 0 }] },
    { id: 'toll', art: 'Liliana\'s Contract', name: 'Shadow Toll', text: 'Lose 1 life at the end of each of your turns.', mods: [{ k: 'endLose', n: 1 }] },
    { id: 'dull', art: 'Chalice of the Void', name: 'Chalice of the Void', text: 'Your combat damage to players is halved.', mods: [{ k: 'halfCombat' }] },
    { id: 'rival', art: 'Fervor', name: 'Boss\'s Fervor', text: 'The boss\'s creatures get +1/+0.', oppMods: [{ k: 'anthem', p: 1, t: 0 }] },
    { id: 'hide', art: 'Shield of Kaldra', name: 'Iron Hide', text: 'The boss\'s creatures get +0/+2.', oppMods: [{ k: 'anthem', p: 0, t: 2 }] },
    { id: 'fury', art: 'Anger of the Gods', name: 'Boss Fury', text: 'The boss\'s creatures have haste.', oppMods: [{ k: 'anthem', p: 0, t: 0, kw: ['haste'] }] },
    { id: 'thin', art: 'Dark Confidant', name: 'Thin Ranks', text: 'Your opening hand has 2 fewer cards.', mods: [{ k: 'hand', n: -2 }] },
    { id: 'wound', art: 'Diamond Mare', name: 'Open Wound', text: 'You take 50% more combat damage.', mods: [{ k: 'exposed' }] },
    { id: 'wither', art: 'Pyre of Heroes', name: 'Withered Hope', text: 'Your life gain is halved.', mods: [{ k: 'halfGain' }] },
    { id: 'fort', art: 'Crown of the Ages', name: 'Fortified', text: 'The boss starts with 8 more life.', oppLife: 8 }
  ];
  const RELIC = id => RELICS.find(r => r.id === id) || SHADOW.find(r => r.id === id) || FUSED.find(r => r.id === id);
  const artOf = r => { const x = r && r.art && Cards.raw(r.art); return x && x.art || ''; };
  const BOSS_DECKS = [
    ['monster-mash', 'goblin-blitz', 'wild-stampede', 'nine-lives', 'bunny-hop', 'too-many-goblins'],
    ['sky-sentinels', 'grave-robbers', 'inferno-pact', 'midnight-snack', 'rat-trap', 'the-deep-end', 'cousins-in-the-woods', 'backyard-dinosaurs', 'renaissance-fair', 'snack-break'],
    ['mind-games', 'dragons-hoard', 'kaleidoscope', 'dads-dragons', 'under-the-bed', 'garage-robots', 'no-you-cant', 'hot-potato', 'pirate-radio', 'choir-practice']
  ];
  const CHAMPIONS = [['cloud-starter-upgraded', 'Cloud, the Ex-SOLDIER', '⚔️'], ['sephiroth-starter-updated', 'Sephiroth, the One-Winged Angel', '🪽'], ['dragons-hoard', 'The Dragon King', '🐉'], ['kaleidoscope', 'The Kaleidoscope Mage', '🌈']];
  const CMD_CHAMPIONS = [['limit-break-upgraded', 'Cloud, Ex-SOLDIER', '⚔️'], ['real-revival-trance', 'Terra, Herald of Hope', '🔥']];
  const BOSS_NAMES = ['Gatekeeper', 'Warlord', 'Archmage', 'Overlord', 'Tyrant', 'High Priest', 'Beastmaster', 'Night Queen'];
  const OPP_ICONS = { W: '🛡️', U: '🧙', B: '🧛', R: '👹', G: '🧝', M: '🎭', A: '⚙️' };
  const PRICE = { c: 12, u: 25, r: 50, m: 65 }, SHINE_PRICE = { foil: 15, full: 45 };
  const RARITY = { c: 'Common', u: 'Uncommon', r: 'Rare', m: 'Mythic' };
  // how much life an opponent starts with, duel by duel (a share of a full life total): the first ones are easy
  const OPP_START = [0.375, 0.5, 0.5625, 0.75, 0.75, 0.8125, 0.9375, 0.9375, 1];
  const STAGES = 9; // 3 acts × (duel, duel, boss), then the Champion

  // ---------------- card pool ----------------
  let IDX = null;
  function index() {
    if (IDX) return IDX;
    IDX = { rar: {}, plane: {}, rows: window.ROGUE_POOL.cards };
    for (const [n, p, , r] of IDX.rows) { IDX.rar[n] = r; IDX.plane[n] = p; }
    return IDX;
  }
  const rarityOf = name => index().rar[BON.base(name)] || 'c';
  const planeOf = name => index().plane[BON.base(name)];
  const cardPrice = n => priceOf(PRICE[rarityOf(n)] + (SHINE_PRICE[BON.finish(n)] || 0));
  // Foil odds, each place rolls its own: { foil, full } per card. Full art only on rares and mythics.
  // Bosses are the best place to find one, but even there it's not every time.
  const FOIL_ODDS = {
    pack: { foil: 0.01, full: 0.015 }, packRare: { foil: 0.03, full: 0.015 }, // booster packs (the rare slot is a bit luckier)
    shop: { foil: 0.02, full: 0.01 },   // merchant's cards
    duel: { foil: 0.03, full: 0.01 },   // rewards after a normal duel (about 1 screen in 16 has one)
    boss: { foil: 0.06, full: 0.04 },   // rewards after a boss (with the extra roll below, about 2 bosses in 5)
    bossExtra: 0.15                     // a boss with no foil yet gets one more chance to turn a card foil
  };
  // now and then a card turns out to be a foil; only rares and mythics can be full art
  const shine = (n, foil, full) => 'rm'.includes(rarityOf(n)) && Math.random() < full ? BON.upgrade(n, true) : Math.random() < foil ? BON.upgrade(n, false) : n;
  const cxMax = () => rankOf(profile().xp) >= 2 ? 2 : 1;
  const colorFits = (row, c) => c === '*' || c === 'X' || (c === 'M' ? row[2] === 'M' : row[2] === c);
  // draw one random card: planes = list of plane ids, c = colour key, rar = c/u/r, ident = commander colours (Commander Gauntlet)
  function drawCard(planes, c, rar, ident, exclude) {
    const cx = cxMax(), set = new Set(planes), have = run && run.mode === 'cmd' ? new Set(Object.keys(run.coll).map(BON.base)) : null;
    const ok = r => set.has(r[1]) && r[4] <= cx && (!ident || [...r[5]].every(x => ident.includes(x))) && !(exclude && exclude.has(r[0])) && !(have && have.has(r[0]));
    const tryRar = (cc, rr) => { const want = rr === 'r' ? (Math.random() < 1 / 7 ? ['m', 'r'] : ['r', 'm']) : [rr]; for (const w of want) { const l = index().rows.filter(r => ok(r) && r[3] === w && colorFits(r, cc)); if (l.length) return pick(l)[0]; } return null; };
    return tryRar(c, rar) || tryRar(c, rar === 'r' ? 'u' : 'c') || tryRar('*', rar) || tryRar('*', 'c') || pick(index().rows.filter(r => r[1] === 'found'))[0];
  }
  const resolvePlane = p => p === '*' ? pick(unlockedPlanes()) : p;
  function openPack(pack) { // 5 commons, 2 uncommons, 1 rare or mythic
    const planes = [resolvePlane(pack.p)], ident = run && run.mode === 'cmd' ? run.ident : null;
    let c = pack.c;
    if (ident && c !== '*' && c !== 'M' && c !== 'A' && !ident.includes(c)) c = '*';
    const out = [];
    const slots = ['c', 'c', 'c', 'c', 'c', 'u', 'u', 'r'];
    const seen = new Set();
    for (const s of slots) { const n = drawCard(planes, c === '*' && Math.random() < 0.3 && run && run.colors ? pick(run.colors.split('')) || '*' : c, s, ident, seen); seen.add(n); out.push(n); }
    const cards = out.map((n, i) => { const o = i === 7 ? FOIL_ODDS.packRare : FOIL_ODDS.pack; return shine(n, o.foil, o.full); });
    return cards;
  }
  const packName = pk => `${pk.p === '*' ? 'Planar' : (planeById(pk.p) || {}).name || pk.p}${pk.c && pk.c !== '*' ? ' · ' + CNAME[pk.c] : ''}`;
  const packArt = pk => { const pl = pk.p === '*' ? null : planeById(pk.p); const r = Cards.raw(pl ? pl.art : 'Black Lotus'); return r && r.art || ''; };
  function packEl(pk, cls = '', extra = '') {
    const t = el('div', `rg-pack ${cls} ${pk.c && pk.c !== '*' ? pk.c : 'X'}`);
    t.style.setProperty('--art', `url('${packArt(pk)}')`);
    t.innerHTML = `<div class="rg-pack-set">${pk.p === '*' ? '🌀' : '✦'} ${esc(pk.p === '*' ? 'Any plane' : (planeById(pk.p) || {}).name || '')}</div><div class="rg-pack-name">${pk.c && pk.c !== '*' ? CNAME[pk.c] : 'Booster'}</div>${extra}`;
    return t;
  }

  // ---------------- state ----------------
  let run = null;
  const save = () => { store.set('rogue.run', run); if (run && run.coins > (profile().maxCoins || 0)) count('maxCoins', run.coins - (profile().maxCoins || 0)); };
  // small tallies for the looks you can unlock
  function count(k, n = 1) { const p = profile(); p[k] = (p[k] || 0) + n; setProfile(p); }
  const load = () => (run = store.get('rogue.run', null));
  const isCmd = () => run && run.mode === 'cmd';
  const relics = () => (run.relics || []).map(RELIC).filter(Boolean);
  const relicSum = k => relics().reduce((s, r) => s + (r[k] || 0), 0);
  const baseLife = () => isCmd() ? 30 : 20;
  const maxLife = () => baseLife() + relicSum('maxLife') + 5 * (run.loop || 0) - (lvl() >= 2 ? 3 : 0);
  // life you gain in a duel can take you over your normal life, but after the duel you keep at most this much:
  // 5 over normal at first, and 5 more for every boss you beat (it never goes back down)
  const bossWins = () => run.bossWins != null ? run.bossWins : act();
  // in the endless part (after the first Champion) there is no limit at all
  const endless = () => (run.loop || 0) > 0;
  const overLimit = () => endless() ? Infinity : maxLife() + 5 * (1 + bossWins()) + relicSum('overCap');
  const capText = () => endless() ? 'no limit' : 'max ' + overLimit();
  const lifeVial = () => UI.lifeVial(run.life, maxLife(), overLimit());
  const priceOf = base => Math.max(1, Math.round(base * (1 - relicSum('discount') + (lvl() >= 5 ? 0.2 : 0))));
  const deckCount = () => sum(run.deck) + sum(run.basics);
  const minDeck = () => isCmd() ? Math.min(60, 40 + 10 * Math.floor(run.stage / 3)) - 1 : Math.min(40, 30 + 5 * Math.floor(run.stage / 3));
  const act = () => Math.min(2, Math.floor(run.stage / 3));
  const isBoss = () => run.stage % 3 === 2 && run.stage < STAGES;
  const isChampion = () => run.stage >= STAGES;
  const runPlanes = () => { const own = (run.packsUsed || []).filter(p => p !== '*' && unlockedPlanes().includes(p)); return own.length ? own : unlockedPlanes(); };
  const charOf = () => CHARS.find(c => c.id === run.char) || { name: run.cmdName || 'Planeswalker', icon: '👑' };

  function addCard(name, n = 1) {
    if (BON.finish(name) === 'full') count('fulls');
    if (isCmd()) { // one copy of each card: a shinier copy replaces the one you have, anything else is sold
      const had = Object.keys(run.coll).find(k => BON.base(k) === BON.base(name)), worth = { '': 0, foil: 1, full: 2 };
      if (had && worth[BON.finish(name)] <= worth[BON.finish(had)]) { run.coins += 5; toast(`Duplicate ${esc(BON.base(name))} → +5 🪙`); return; }
      if (had) { swapCopies(had, name, 1); toast(`${esc(BON.label(name))} replaces your old copy.`); return; }
    }
    run.coll[name] = (run.coll[name] || 0) + n;
    if (run.phase !== 'packs' || run.afterPacks) run.newCards = [...new Set((run.newCards || []).concat(name))];
  }
  // turn k copies of one card into another version of it, in the collection and in the deck
  function swapCopies(from, to, k) {
    for (const z of [run.coll, run.deck]) { const n = Math.min(k, z[from] || 0); if (!n) continue; z[from] -= n; if (!z[from]) delete z[from]; z[to] = (z[to] || 0) + n; }
  }
  // cards you got since you last looked at your deck and that are not in it
  const unseen = () => (run.newCards || []).filter(n => (run.coll[n] || 0) > (run.deck[n] || 0));
  const copiesInDeck = n => Object.keys(run.deck).reduce((t, k) => t + (BON.base(k) === BON.base(n) ? run.deck[k] : 0), 0);
  const deckBtn = () => { const k = unseen().length; return `<button class="btn" id="deck">🧰 Edit deck${k ? ` <span class="rg-new">${k} new</span>` : ''}</button>`; };
  function colorsOfDeck(names) { const s = {}; names.forEach(n => { const d = Cards.def(n); if (d && !d.isLand) (d.colors || []).forEach(c => s[c] = (s[c] || 0) + 1); }); return Object.keys(s).sort((a, b) => s[b] - s[a]); }
  function deckList() { const out = []; for (const [n, k] of Object.entries(run.deck)) for (let i = 0; i < k; i++) out.push(n); for (const [n, k] of Object.entries(run.basics)) for (let i = 0; i < k; i++) out.push(n); return out; }

  function newRun(ch, level = 0, packs) {
    const pk = packs || ch.packs;
    run = { v: 2, mode: 'classic', char: ch.id, level, life: level >= 2 ? 17 : 20, coins: 60, coll: {}, deck: {}, basics: {}, relics: [ch.relic], stage: 0, loop: 0, wins: 0, packs: pk.map(x => ({ ...x })), packsUsed: [...new Set(pk.map(x => x.p))], colors: ch.colors, phase: 'packs', log: [], started: Date.now(), bonus: null };
    ch.sig.forEach(n => addCard(n, 1));
    const p = profile(); p.runs++; setProfile(p);
    save();
  }
  function newCmdRun(cmd) {
    const d = Cards.def(cmd), ident = d.identity.join(''), plane = index().plane[cmd] || 'found';
    const others = shuffle(unlockedPlanes().filter(p => p !== plane)).slice(0, 2);
    const cs = ident.split('');
    run = { v: 2, mode: 'cmd', char: 'cmd', cmdName: cmd, ident, colors: ident, level: 0, life: 30, coins: 80, coll: {}, deck: {}, basics: {}, relics: ['ankh'], stage: 0, loop: 0, wins: 0,
      packs: [{ p: plane, c: '*' }, { p: plane, c: pick(cs) }, { p: others[0] || plane, c: '*' }, { p: others[1] || plane, c: pick(cs) }], phase: 'packs', log: [], started: Date.now(), bonus: null };
    run.packsUsed = [...new Set(run.packs.map(x => x.p))];
    run.life = maxLife();
    const p = profile(); p.runs++; p.cmdRuns++; setProfile(p);
    save();
  }

  // ---------------- screens ----------------
  let lookReady = false;
  screens.rogue = s => {
    if (!window.LIBRARY_RAW || !window.ROGUE_POOL) {
      s.innerHTML = '<div class="muted" style="padding:40px;text-align:center">Loading…</div>';
      return UI.withLibrary(() => loadPool().then(() => screens.rogue(s)));
    }
    load();
    if (run && run.v !== 2) { store.set('rogue.run', null); run = null; }
    s.dataset.phase = view || (run ? run.phase : 'title');
    document.body.dataset.rg = s.dataset.phase;
    MUSIC.scene(view ? 'title' : s.dataset.phase);
    if (!lookReady) { lookReady = true; LOOK.apply(); }
    announceLooks();
    if (view && view !== 'title') return menuPage(s, view);
    if (view || !run) return titleScreen(s);
    ({ packs: packScreen, deck: deckScreen, map: mapScreen, reward: rewardScreen, shadow: shadowScreen, shop: shopScreen, over: overScreen, won: wonScreen })[run.phase](s);
  };
  function loadPool() {
    if (window.ROGUE_POOL) return Promise.resolve();
    return new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'js/data/rogue-pool.js'; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); });
  }
  const go = () => UI.go('rogue');
  // title menu and its pages; view = null means "in the run"
  let view = 'title';
  const IMG = Object.assign({ merchant: 'img/merchant.webp', workshop: 'img/workshop.webp', garden: 'img/garden.webp', book: 'img/spellbook.webp' }, window.ROGUE_IMG || {});
  document.documentElement.style.setProperty('--rg-merchant', `url("${new URL(IMG.merchant, location.href).href}")`);
  document.documentElement.style.setProperty('--rg-workshop', `url("${new URL(IMG.workshop, location.href).href}")`);
  document.documentElement.style.setProperty('--rg-garden', `url("${new URL(IMG.garden, location.href).href}")`);
  document.documentElement.style.setProperty('--rg-book', `url("${new URL(IMG.book, location.href).href}")`);
  const show = v => { view = v; go(); };
  // ---------------- appearance ----------------
  const LOOK = window.RogueLook, LIVE = window.RogueLiving;
  LOOK.init(CHARS, () => {
    const p = profile(), m = store.get('rogue.met', {}), cw = p.colorWins || {}, o = { wins: p.wins, bosses: p.bosses, champs: p.champs, rank: rankOf(p.xp), buys: p.buys, fulls: p.fulls, loops: p.loops, maxCoins: p.maxCoins, fused: store.get('rogue.fused', []).length, relics: [...RELICS, ...FUSED, ...SHADOW].filter(r => m[r.id]).length };
    COLS.forEach(c => o[c] = cw[c]); CHARS.forEach(c => o['hero:' + c.id] = p.champChars[c.id]); return o;
  });
  // a small card tells you about a new look, once nothing else is on the screen
  let newLooks = [];
  function announceLooks() {
    newLooks = newLooks.concat(LOOK.check()); if (!newLooks.length || announceLooks.t) return;
    announceLooks.t = setTimeout(() => {
      announceLooks.t = 0; if (document.querySelector('.overlay, #rgfx .fx-portal, .fx-vs, .rg-newlook') || document.body.dataset.screen !== 'rogue') return announceLooks();
      const l = newLooks, x = l[0]; newLooks = []; if (view === 'look') return;
      const n = el('div', 'rg-newlook', `<div class="pv"></div><div><b>${l.length > 1 ? `${l.length} new looks unlocked!` : `New ${x.theme ? 'colours' : 'card back'}: ${esc(x.name)}`}</b>Try ${l.length > 1 ? 'them' : 'it'} on under Appearance in the main menu.</div>`);
      n.setAttribute('role', 'status'); n.firstElementChild.style.background = x.theme ? `linear-gradient(${x.chips[0]} 60%, ${x.chips[2]} 60%)` : x.css; document.body.appendChild(n); setTimeout(() => n.remove(), 6000);
    }, 1200);
  }
  function lookView(box) {
    document.querySelectorAll('.rg-newlook').forEach(n => n.remove());
    const s = LOOK.stats, cur = LOOK.back(), th = LOOK.theme(), fresh = LOOK.fresh(), need = x => { const n = x.need[1], h = Math.min(n, LOOK.have(x, s)); return `${esc(x.need[2])}${n > 1 ? ` (${h}/${n})` : ''}`; };
    const tile = x => { const ok = LOOK.open(x, s), sel = x.theme ? x.id === th.id : x.id === cur.id, k = LOOK.key(x);
      return `<button class="rg-lookcard${ok ? '' : ' locked'}${sel ? ' sel' : ''}" data-k="${k}" aria-pressed="${sel}">${ok && fresh.includes(k) ? '<span class="new">New</span>' : ''}${x.theme ? `<span class="thp" style="background:${x.chips[1]}"><u style="background:${x.chips[0]}"></u><u style="background:${x.chips[3]}"></u><u style="background:${x.chips[2]}"></u></span>` : '<span class="bkp"></span>'}${ok ? '' : '<i aria-hidden="true">🔒</i>'}<b>${esc(x.name)}</b><small>${sel ? '✔ In use' : ok ? x.theme ? esc(x.sub) : 'Tap to use' : need(x)}</small></button>`; };
    const all = LOOK.allBacks(), plain = all.filter(b => !b.hero), hero = all.filter(b => b.hero), n = l => `<span class="rg-galn">${l.filter(x => LOOK.open(x, s)).length} of ${l.length}</span>`;
    box.innerHTML = `<div class="panel rg-lookopt"><label class="switch"><input type="checkbox" id="lv" ${LIVE.on ? 'checked' : ''}> <span>Moving pictures<small>Full-art cards, the main menu and the merchant come to life. Turn this off if your device gets slow.</small></span></label></div>
      <h3>Colours ${n(LOOK.THEMES)}</h3><div class="rg-looks th">${LOOK.THEMES.map(t => tile(Object.assign(t, { theme: true }))).join('')}</div>
      <h3>Card backs ${n(plain)}</h3><div class="rg-looks">${plain.map(tile).join('')}</div>
      <h3>Hero card backs ${n(hero)}</h3><p class="muted">Beat the Champion with a hero to earn their card back.</p><div class="rg-looks">${hero.map(tile).join('')}</div>`;
    $('#lv', box).onchange = e => LIVE.set(e.target.checked);
    box.querySelectorAll('[data-k]').forEach(b => {
      const x = LOOK.all().find(y => LOOK.key(y) === b.dataset.k), pv = $('.bkp', b); if (pv) pv.style.background = x.css;
      b.onclick = () => { if (!LOOK.open(x)) return toast('🔒 ' + need(x)); LOOK.choose(x); const k = b.dataset.k; lookView(box); const f = [...box.querySelectorAll('[data-k]')].find(z => z.dataset.k === k); if (f) f.focus({ preventScroll: true }); };
    });
    setTimeout(() => box.isConnected && LOOK.seen(), 1500);
  }
  UI.rogueTitle = () => show('title');
  UI.rogueRun = () => { load(); show(run ? null : 'classic'); };
  const PHASES = { packs: 'Opening boosters', deck: 'Building your deck', map: 'Choosing an opponent', reward: 'Victory rewards', shadow: 'Choosing a shadow relic', shop: 'At the merchant', over: 'Run over', won: 'Champion defeated' };

  function titleScreen(s) {
    view = 'title'; s.dataset.phase = document.body.dataset.rg = 'title';
    const p = profile(), r = rankOf(p.xp), cmdOpen = r >= 2, total = window.ROGUE_POOL.planes.length;
    const item = (id, name, sub, cls = '') => `<button class="rg-mi ${cls}" data-v="${id}"><span class="rg-mi-gem"></span><span><b>${name}</b><small>${sub}</small></span></button>`;
    const cont = run ? `${esc(charOf().name)} · ${isChampion() ? 'Champion' : `Act ${act() + 1}, duel ${run.stage % 3 + 1}`} · ❤️ ${run.life} · ${PHASES[run.phase] || ''}` : '';
    s.innerHTML = `<div class="rg-ts rg-bookmode"><div class="rg-ts-bg"></div><div class="rg-motes" aria-hidden="true">${Array.from({ length: 20 }, (_, i) => `<i class="${COLS[i % 5]}" style="left:${(i * 37 + 11) % 100}%;animation-delay:-${(i * 1.7) % 14}s;animation-duration:${11 + i * 3 % 9}s"></i>`).join('')}</div>
      <div class="rg-book"><div class="rg-book-cover" aria-hidden="true"></div>
      <div class="rg-pg rg-pg-r"><div class="rg-ts-frame"><div class="rg-ts-man" aria-hidden="true"></div></div><small class="rg-ts-credit">Art: Flavio Greco Paglia © Wizards of the Coast</small></div>
      <div class="rg-pg rg-pg-l"><div class="rg-ts-main"><div class="rg-logo"><span class="l1">Rogue</span><span class="l2">Planeswalker</span><div class="rg-logo-line">${pips('WUBRG')}</div></div>
      <nav class="rg-menu">
        ${run ? item('continue', 'Continue', cont, 'main') : ''}
        ${!p.exp && !p.basicsSeen && !p.runs ? item('newbie', 'New to Magic?', 'Learn the basics in about 2 minutes', 'hot') : ''}
        ${item('classic', 'New Run', 'Pick a hero, open boosters, beat the Champion', run ? '' : 'main')}
        ${item('cmd', 'Commander Gauntlet' + (cmdOpen ? '' : ' 🔒'), cmdOpen ? 'Lead a run with a legendary commander' : 'Opens at rank 2', cmdOpen ? '' : 'locked')}
        ${item('planes', 'Planes', p.picks ? `${p.picks} new plane${p.picks > 1 ? 's' : ''} to unlock!` : `${p.planes.length} of ${total} unlocked`, p.picks ? 'hot' : '')}
        ${item('codex', 'Relic Gallery', `${found().length} of ${ALL_RELICS().length} found`)}
        ${item('look', 'Appearance', LOOK.fresh().length ? `${LOOK.fresh().length} new look${LOOK.fresh().length > 1 ? 's' : ''} to try on!` : 'Card backs and colours', LOOK.fresh().length ? 'hot' : '')}
        ${item('records', 'Records', `${p.wins} duel wins · ${p.champs} Champion wins`)}
        <div class="rg-menu-foot"><button class="rg-ml rg-sync-b${SYNC.signedIn() ? ' on' : ''}" data-v="sync" title="Keep your runs the same on all your devices">${!SYNC.online ? '📋 Move save' : SYNC.signedIn() ? '☁ ' + esc(SYNC.name()) : '👤 Guest · Sync'}</button>${p.exp || p.basicsSeen || p.runs ? '<button class="rg-ml" data-v="newbie">New to Magic</button>' : ''}<button class="rg-ml" data-v="friend">Open a friend's run</button><button class="rg-ml" data-v="gloss">Glossary</button><button class="rg-ml" data-v="news">What's new</button><button class="rg-ml" data-v="credits">Credits</button><button class="rg-ml" data-v="settings">Settings</button><button class="rg-ml musicbtn" data-v="music">🎵 Music</button>${UI.standalone ? '' : '<button class="rg-ml" data-v="home">Academy</button>'}</div>
      </nav></div>
      <div class="rg-ts-rank">${rankBar(p)}</div></div></div></div>`;
    LIVE.add($('.rg-ts-man', s), 'garden', IMG.garden, { css: true });
    newsCheck();
    const acts = {
      continue: () => FX.portal(() => show(null)), music: () => MUSIC.toggle(), newbie: () => newToMagic(go), friend: openShared, credits: creditsScreen, news: () => whatsNew(), sync: () => SYNC.open(), gloss: () => UI.openGlossary(), settings: () => UI.openSettings(), home: () => UI.go('home'),
      cmd: () => cmdOpen ? newGame('cmd') : toast('The Commander Gauntlet opens at rank 2. Keep winning!'), classic: () => newGame('classic')
    };
    s.querySelectorAll('[data-v]').forEach(b => b.onclick = () => (acts[b.dataset.v] || (() => show(b.dataset.v)))());
  }
  // who made this possible, said the way the maker would say it
  // "What's new": players who already played see it once after an update; anyone can open it again from the menu
  // every update, newest first. Bump the top id and players who already played see the pop-up once.
  // An item marked 'net' only shows where the game can go online (not in the Claude phone copy).
  const NEWS_LOG = [{ id: '1.0.4', date: 'December 2026', items: [
    ['🎯', 'Pick cards from a pop-up', 'Choosing a target, attacking and blocking now open a list of the cards you can pick. Press See the table to click them on the table instead, or turn the list off in Settings.'],
    ['🔍', 'See anyone\'s table up close', 'Click or tap a table to open it big, with every card easy to read. It is made for Commander games on a phone, and it works on your own table too.'],
    ['🖱️', 'Creatures you could not click', 'With a few lands out, some creatures would not let you click them. That is fixed, and your lands stay in a neat stack.'],
    ['🃏', 'Cards keep their size', 'Cards no longer shrink for a moment when you play something.'],
    ['✨', 'Easier to focus', 'The table fades and blurs a little behind these pop-ups.']
  ] }, { id: '1.0.3', date: 'December 2026', items: [
    ['☁', 'Sync your runs', 'Sign in with a name and a password (no email needed) and your runs follow you to any phone or computer that uses the play link. Open Sync on the main menu.', 'net'],
    ['👤', 'Your save is safe as a Guest', 'Everything you had is still here. Until you sign in you play as a Guest on this device, and when you do sign in your Guest save goes with you.', 'net'],
    ['🔑', 'Move a save with a code', 'No account? Get a short code on one device and type it on the other.', 'net'],
    ['📋', 'Save text', 'Copy your whole save as text and paste it somewhere else. It works in every copy of the game, even with no internet.'],
    ['📜', 'Every update in one list', 'What\'s new now keeps all the past updates too. Tap one to open it.']
  ] }, { id: '1.0.2', date: 'December 2026', items: [
    ['📖', 'A new main menu', 'The main menu is an open spell book now. On a phone it turns into one page, with big buttons near the bottom so you can use it with one thumb.'],
    ['🛒', 'An easier shop on phones', 'Tabs at the top for Cards, Packs, Potion and Relics, two cards to a row, and Reroll, Edit deck and Leave always at the bottom.'],
    ['✨', 'Bonus coins for good plays', 'Taking no damage, a comeback, a clean duel with no mistakes, wiping their board and more give extra coins. Doing the same one every duel pays less, so mix it up. Skip it for a duel or two and it is worth full again.'],
    ['❤️', 'Overheal', 'You can heal past your normal life during a duel (shown in gold). After a duel you keep up to 5 extra, plus 5 more for each boss you beat. No limit in the endless part. Enemies can overheal too.'],
    ['🧪', 'Health looks like a potion', 'Your life is shown as the same potion bottle the shop sells.'],
    ['🏺', 'Life relics redone', 'They work with the new rules, and there are two new ones: Chalice of Life and Phial of Galadriel.'],
    ['🌈', 'Foil odds', 'Foils are more likely after a boss than after a normal duel, but not every time.'],
    ['🏔', 'Tidier lands', 'Tapped lands stack too, and the lands row keeps the same size.'],
    ['💾', 'Safer saves', 'The game updates itself when you open or refresh it (never mid-duel). Your save keeps a backup copy, and if the page closes in the middle of a duel, that duel starts again.'],
    ['🙏', 'Credits', 'There is a Credits page in the menu now.']
  ] }, { id: '1.0.1', date: 'December 2026', items: [
    ['🎞', 'Calmer pictures', 'The moving pictures on the main menu, at the merchant and on full-art cards are calmer now, and the art doesn\'t stretch anymore.'],
    ['👁', 'The eye stays put', 'The eye on the main menu doesn\'t follow your mouse anymore.']
  ] }, { id: '1.0.0', date: 'December 2026', items: [
    ['🧭', 'Rogue Planeswalker is out!', 'Pick a hero, open booster packs, build a deck from what you pull, and fight through duels and bosses to beat the Champion.'],
    ['🎡', 'The card wheel', 'Win cards on the card wheel, with foils and full-art cards to find.'],
    ['🏺', 'Relics', 'Collect relics and fuse them into stronger ones.'],
    ['🌍', 'Unlocks', 'Unlock new planes, colours and card backs.'],
    ['👑', 'Commander', 'A Commander version is included.'],
    ['🌱', 'New to Magic?', 'There is a 2 minute intro, and helpers you can turn on or off at any time.']
  ] }];
  const NEWS = NEWS_LOG[0];
  const SYNC = window.RogueSync || { online: false, open() { }, signedIn: () => false, name: () => '' };
  function whatsNew(auto) {
    const items = v => v.items.filter(x => x[3] !== 'net' || SYNC.online);
    const list = v => `<ul class="rg-news-list">${items(v).map(([i, t, d]) => `<li><span class="ic">${i}</span><span><b>${esc(t)}</b><small>${esc(d)}</small></span></li>`).join('')}</ul>`;
    const guest = auto && SYNC.online && !SYNC.signedIn();
    const box = el('div', 'rg-credits rg-news', `<h2>${auto ? 'Thanks for playing!' : "What's new"}</h2>
      <p>${auto ? 'The game just got an update. Here is what changed, just so you know:' : 'Every update to the game. Tap one to open it.'}</p>
      ${NEWS_LOG.map((v, i) => `<details class="rg-news-v"${i ? '' : ' open'}><summary><b>Version ${esc(v.id)}</b>${i ? '' : ' <span class="rg-news-tag">Latest</span>'}<small>${esc(v.date)}</small></summary>${list(v)}</details>`).join('')}
      <p class="muted">Found a problem? All complaints are welcome on the <a href="https://github.com/NeverRelmer/rogue-planeswalker/issues" target="_blank" rel="noopener">GitHub page</a>.</p>
      <div class="row">${guest ? '<button class="btn" data-a="sync">☁ Set up sync</button>' : ''}<button class="btn gold" data-a="ok">Let's play!</button></div>`);
    const md = modal(box, { width: 'min(560px,96vw)' });
    $('[data-a="ok"]', box).onclick = md.close;
    const sy = $('[data-a="sync"]', box); if (sy) sy.onclick = () => { md.close(); SYNC.open(); };
  }
  function newsCheck() {
    if (store.get('rogue.news', null) === NEWS.id) return;
    const p = profile(), played = p.runs > 0 || p.wins > 0 || p.xp > 0 || !!run;
    if (!played) { store.set('rogue.news', NEWS.id); return; } // brand-new players don't need a change list
    clearTimeout(newsCheck.t); // it only counts as seen once it is really on screen
    newsCheck.t = setTimeout(() => { if (view === 'title' && !document.querySelector('.overlay') && store.get('rogue.news', null) !== NEWS.id) { store.set('rogue.news', NEWS.id); whatsNew(true); } }, 900);
  }
  function creditsScreen() {
    const link = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`;
    const music = (window.RogueMusic ? RogueMusic.CREDITS : []).map(([t, by]) => `<li>${esc(t)} by ${esc(by)}</li>`).join('');
    const box = el('div', 'rg-credits', `<h2>Credits</h2>
      <h3>Huge thanks to Rogue Duelist</h3>
      <p>This game wouldn't exist without ${link('https://thronior.itch.io/ygo-rogue', 'Yu-Gi-Oh! Rogue Duelist by Thronior')}. I found it, played it a lot, and wanted a Magic version of it. The run layout, the card wheel, the shop, the relics, and picking a hero and building your deck as you go all come from that game.</p>
      <p>Thronior came up with the idea and did the base work, so they deserve all the flowers for it. If you like this one, please go play Rogue Duelist too. No code or art was taken from it. It was the main thing I kept going back to as a reference.</p>
      <h3>How it was made</h3>
      <p>I'll be honest, this is decently vibe coded. Most of it was made with AI (Claude), with some personal coding from me and a lot of playing and testing to make sure the cards do what they say. So there will be some bugs.</p>
      <h3>Just for fun</h3>
      <p>This is purely for fun and not for profit. It's free and it always will be.</p>
      <h3>Complaints are welcome</h3>
      <p>If something is broken, a card doesn't do what it says, or something just bugs you, let me know. All complaints are welcome. ${link('https://github.com/NeverRelmer/rogue-planeswalker/issues', 'Tell me here')}.</p>
      <h3>Thanks also to</h3>
      <ul><li>${link('https://scryfall.com', 'Scryfall')} for the card data and card pictures</li><li>Flavio Greco Paglia for the main menu picture (© Wizards of the Coast)</li></ul>
      <h3>Music</h3>
      <p class="muted">All free to use (CC0), from OpenGameArt.org.</p><ul>${music}</ul>
      <p class="muted rg-legal">Rogue Planeswalker is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.</p>
      <div class="row"><button class="btn gold">Close</button></div>`);
    const md = modal(box, { width: 'min(600px,96vw)' }); $('.btn', box).onclick = md.close;
  }
  // starting over asks first when a run is in progress
  async function newGame(v) {
    if (!profile().exp) await askExperience();
    if (run && !['over', 'won'].includes(run.phase)) {
      if (!(await ask('Start a new run?', 'You have a run in progress. Starting a new one ends it.', [{ label: 'Keep my run', value: false }, { label: 'End it', value: true, cls: 'red' }]))) return;
      load(); if (run) finishRun(false);
    }
    store.set('rogue.run', null); run = null; show(v);
  }
  const PAGES = { classic: ['Choose your hero', 'Each hero brings signature cards, a starting relic and three boosters.'], cmd: ['Commander Gauntlet', 'One legendary leader, one copy of each card.'], planes: ['The Planes', 'Every plane you unlock adds its cards to boosters, rewards and the merchant.'], codex: ['Relic Gallery', 'Everything you have come across on your runs.'], shared: ['Shared run', 'A run someone sent you.'], records: ['Records', 'Your journey so far.'], look: ['Appearance', 'Change your card back and the colours of the game. Play to unlock more.'] };
  function menuPage(s, v) {
    const p = profile();
    s.innerHTML = `<div class="rg-page"><button class="btn" id="back">◀ Menu</button><div><h2>${PAGES[v][0]}</h2><div class="muted">${PAGES[v][1]}</div></div></div>
      ${p.picks && !['codex', 'records', 'shared', 'look'].includes(v) ? `<div class="rg-unlock-banner"><b>✨ ${p.picks} new plane${p.picks > 1 ? 's' : ''} to unlock!</b><button class="btn gold" id="pickplane">Choose a plane ▶</button></div>` : ''}<div id="modebox"></div>`;
    $('#back', s).onclick = () => show('title');
    const pb = $('#pickplane', s); if (pb) pb.onclick = () => planePick(s);
    const box = $('#modebox', s);
    if (v === 'classic') { heroGrid(box, p); tip(s, 'welcome'); if (rankOf(p.xp) >= 1) tip(s, 'rank'); }
    else ({ cmd: cmdSelect, planes: planesView, codex: codexView, records: recordsView, shared: sharedView, look: lookView })[v](box);
  }
  // what this player has met so far: 1 = seen (in the shop, on a boss), 2 = carried on a run
  const ALL_RELICS = () => [...RELICS, ...FUSED, ...SHADOW, ...CURSES];
  function met(ids, how = 1) { const m = store.get('rogue.met', {}); let ch = false; ids.forEach(id => { if ((m[id] || 0) < how) { m[id] = how; ch = true; } }); if (ch) store.set('rogue.met', m); }
  function metMap() { // saves from before the gallery: count the fusions made and the relics of the current run
    if (!store.get('rogue.met', null)) FUSED.filter(f => known(f.id)).forEach(f => met([f.id, ...f.pieces], 2));
    if (run) met(run.relics || [], 2);
    return store.get('rogue.met', {});
  }
  const found = () => { const m = metMap(); return ALL_RELICS().filter(r => m[r.id]); };
  function codexView(box) {
    const m = metMap();
    const tile = (r, curse) => m[r.id]
      ? `<button class="rg-gal${r.pieces ? ' fused' : r.bad || curse ? ' shadow' : ''}" data-id="${r.id}">${relicArt(r)}<b>${esc(r.name)}</b><small>${curse ? 'Faced' : m[r.id] > 1 ? '✔ Owned' : 'Seen'}</small></button>`
      : `<div class="rg-gal unknown"><div class="rg-art" aria-hidden="true">?</div><b>Not found yet</b></div>`;
    const sec = (t, sub, list, curse) => `<h3>${t} <span class="rg-galn">${list.filter(r => m[r.id]).length} of ${list.length}</span></h3><p class="muted">${sub}</p><div class="rg-gallery">${list.map(r => tile(r, curse)).join('')}</div>`;
    box.innerHTML = `<p class="rg-galtop">You have found <b>${found().length}</b> of <b>${ALL_RELICS().length}</b>. Click one to read it.</p>` + sec('Relics', 'Sold by the merchant.', RELICS) + sec('Fused relics', 'Own every piece and they fuse on their own.', FUSED) + sec('Shadow relics', 'Left behind by bosses. Strong, with a drawback.', SHADOW) + sec('Curses', 'Bosses fight with these.', CURSES, true) + foilList();
    box.querySelectorAll('[data-id]').forEach(b => b.onclick = () => {
      const r = ALL_RELICS().find(x => x.id === b.dataset.id), w = el('div', 'rg-inspect', `${relicArt(r)}<h2>${esc(r.name)}</h2><p>${esc(r.text)}</p>${r.bad ? `<p class="bad">⚠ ${esc(r.bad)}</p>` : ''}${r.pieces ? `<p class="muted">${known(r.id) ? 'Fused from ' + r.pieces.map(id => esc(RELIC(id).name)).join(' + ') : `${r.pieces.length} pieces. Fuse it once to learn the recipe.`}</p>` : ''}<div class="row"><button class="btn">Close</button></div>`), md = modal(w, { width: 'min(420px,94vw)' });
      $('.btn', w).onclick = md.close;
    });
  }
  // ---------------- sharing a run ----------------
  let guest = null; // the friend's run on screen
  const snapOf = () => ({ v: 1, hero: charOf().name, cmd: isCmd() ? run.cmdName : '', won: run.phase === 'won', over: run.phase === 'over', level: lvl(), loop: run.loop || 0, stage: run.stage, wins: run.wins, life: run.life, coins: run.coins, d: { ...run.deck }, b: Object.fromEntries(Object.entries(run.basics).filter(x => x[1] > 0)), r: run.relics.slice(), log: run.log.map(l => [l.name, l.won ? 1 : 0, l.turns]) });
  const runLine = g => [g.won ? 'Beat the Champion' : `${g.over ? 'Fell in' : 'Now in'} ${g.stage >= STAGES ? 'the Champion duel' : `act ${Math.floor(g.stage / 3) + 1}, duel ${g.stage % 3 + 1}`}`, `${g.wins} win${g.wins === 1 ? '' : 's'}`, g.over ? '' : `${g.life} life`, `${g.coins} coins`, g.loop ? `loop ${g.loop + 1}` : '', g.level ? `challenge level ${g.level}` : ''].filter(Boolean).join('  ·  ');
  async function shareRun(g) {
    g = RogueShare.clean(g);
    const code = await RogueShare.encode(g), box = el('div', 'rg-share', `<h2>Share this run</h2><p class="muted">${esc(g.hero)} · ${esc(runLine(g))}</p>
      <div class="rg-shareopt"><div><b>🖼️ A picture</b><small>Shows the deck, foils, bonuses and relics. Anyone can look at it.</small></div><button class="btn gold" data-pic>Save picture</button></div>
      <div class="rg-shareopt"><div><b>🔑 A code</b><small>A friend pastes it under "Open a friend's run" in their main menu and can click every card.</small></div><button class="btn" data-code>Copy code</button></div>
      <textarea readonly rows="3" aria-label="Share code"></textarea><div class="row"><button class="btn" data-x>Close</button></div>`), md = modal(box, { width: 'min(560px,96vw)' }), ta = $('textarea', box);
    ta.value = code; ta.onfocus = () => ta.select(); $('[data-x]', box).onclick = md.close;
    $('[data-code]', box).onclick = async () => { let ok = true; try { await navigator.clipboard.writeText(code); } catch (e) { ta.focus(); ta.select(); ok = document.execCommand('copy'); } toast(ok ? 'Code copied. Paste it in a message to your friend.' : 'Select the code and copy it yourself.'); };
    $('[data-pic]', box).onclick = async e => {
      const b = e.currentTarget; b.disabled = true; b.textContent = 'Drawing…';
      try {
        const file = new File([await RogueShare.picture(g, runLine(g))], 'rogue-planeswalker-run.jpg', { type: 'image/jpeg' });
        if (UI.TOUCH && navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: 'My Rogue Planeswalker run' }).catch(() => { });
        else { const a = el('a'), u = URL.createObjectURL(file); a.href = u; a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 20000); toast('Picture saved to your downloads.'); }
      } catch (err) { console.error(err); toast('The picture could not be made. Use the code instead.'); }
      b.disabled = false; b.textContent = 'Save picture';
    };
  }
  function openShared() {
    const box = el('div', 'rg-share', `<h2>Open a friend's run</h2><p class="muted">Paste the code your friend sent you. Your own run is not touched.</p><textarea rows="5" placeholder="RP1.…" aria-label="Share code"></textarea><p class="bad" role="alert"></p><div class="row"><button class="btn" data-x>Cancel</button><button class="btn gold" data-go>Open</button></div>`), md = modal(box, { width: 'min(520px,96vw)' }), ta = $('textarea', box);
    ta.focus(); $('[data-x]', box).onclick = md.close;
    $('[data-go]', box).onclick = async () => { try { guest = await RogueShare.decode(ta.value); md.close(); show('shared'); } catch (e) { $('.bad', box).textContent = 'That code does not work. Make sure you copied all of it.'; } };
  }
  function sharedView(box) {
    const g = guest; if (!g) return show('title');
    const worth = n => ({ full: 2, foil: 1 }[BON.finish(n)] || 0), names = Object.keys(g.d).sort((a, b) => worth(b) - worth(a) || Cards.def(a).cmc - Cards.def(b).cmc || a.localeCompare(b)), fin = names.filter(n => BON.finish(n));
    box.innerHTML = `<div class="panel rg-guest"><h2>${esc(g.hero)}</h2><div>${esc(runLine(g))}</div></div>
      <h3>Relics</h3><div class="rg-relics">${g.r.map(id => relicHTML(RELIC(id), null, true)).join('') || '<p class="muted">None.</p>'}</div>
      ${fin.length ? `<h3>Foil bonuses</h3><div class="rg-foils">${fin.map(n => { const d = Cards.def(n); return `<div class="finbox ${d.finish}"><b>✦ ${esc(d.name)}: ${esc(d.bonus.name)}</b>${esc(d.bonus.text).replace(/\{(\d)\}/g, '$1 mana')}</div>`; }).join('')}</div>` : ''}
      <h3>Deck <span class="muted" style="font-size:13px">(${sum(g.d) + sum(g.b)} cards)</span></h3><div class="rg-cards small"></div>
      ${g.log.length ? `<h3>Duels</h3><div class="panel rg-summary">${g.log.map(l => `<div class="row"><span>${l[1] ? '✔' : '✖'} ${esc(l[0])}</span><div class="spacer"></div><span class="muted">${l[2]} turns</span></div>`).join('')}</div>` : ''}`;
    const dk = $('.rg-cards', box);
    if (g.cmd) dk.appendChild(cardTile(g.cmd, { count: '👑', rarity: false }));
    names.forEach(n => dk.appendChild(cardTile(n, { count: '×' + g.d[n] })));
    Object.keys(g.b).forEach(n => dk.appendChild(cardTile(n, { count: '×' + g.b[n], rarity: false })));
  }
  function foilList() {
    const part = (t, sub, full) => `<h3>${t}</h3><p class="muted">${sub}</p><div class="rg-foils">${BON.LIST.filter(b => !!b.full === full && !b.hidden).map(b => `<div class="finbox ${full ? 'full' : 'foil'}"><b>✦ ${esc(b.name)}</b>${esc(typeof b.text === 'function' ? b.text({ types: [] }).replace('When this enters', 'When you play it') : b.text).replace(/\{(\d)\}/g, '$1 mana')}</div>`).join('')}</div>`;
    return part('Foil cards', 'A small bonus. Any card can be a foil.', false) + part('Full-art foils', 'A strong bonus. Only rares and mythics, and hard to find.', true);
  }
  function recordsView(box) {
    const p = profile(), best = store.get('rogue.best', null), hist = store.get('rogue.history', []);
    const st = (n, t) => `<div class="rg-rec"><b>${n}</b><span>${t}</span></div>`;
    box.innerHTML = `${rankBar(p)}<div class="rg-recs">${st(p.runs, 'runs')}${st(p.wins, 'duel wins')}${st(p.bosses, 'bosses beaten')}${st(p.champs, 'Champion wins')}${st(`${p.planes.length}/${window.ROGUE_POOL.planes.length}`, 'planes')}${best ? st(best.wins, 'best run · ' + esc(best.char)) : ''}</div>
      <h3>Recent runs</h3>${hist.length ? `<div class="panel rg-summary">${hist.map((h, k) => `<div class="row"><span>${h.champion ? '👑' : '⚔️'} ${esc(h.char)}${h.mode === 'cmd' ? ' <span class="muted">(Commander)</span>' : ''}</span><div class="spacer"></div><span class="muted">${h.wins} win${h.wins === 1 ? '' : 's'} · ${new Date(h.date).toLocaleDateString()}</span>${h.snap && sum(h.snap.d) ? `<button class="btn small" data-share="${k}">Share</button>` : ''}</div>`).join('')}</div>` : '<p class="muted">No finished runs yet.</p>'}`;
    box.querySelectorAll('[data-share]').forEach(b => b.onclick = () => shareRun(hist[+b.dataset.share].snap));
  }

  function topBar(title, extra = '') {
    const rl = relics();
    return `<div class="rg-top"><div class="rg-title"><h2>${title}</h2>${isCmd() ? `<div class="rg-sub">👑 ${esc(run.cmdName)} ${pips(run.ident)}</div>` : ''}</div>
      <div class="rg-stats"><span class="rg-stat life${run.life > maxLife() ? ' over' : ''}" title="Your life carries over between duels. Normal life is ${maxLife()}. Life you gain can take you past it (shown in gold). ${endless() ? 'In the endless part you keep all of it.' : `You keep up to ${overLimit()} after a duel. Each boss you beat raises that by 5.`}">${lifeVial()}<b>${run.life}</b><small>/${maxLife()}</small><small class="rg-cap">${capText()}</small></span><span class="rg-stat coin">🪙 <b>${run.coins}</b></span><span class="rg-stat" title="Wins this run">🏆 ${run.wins}</span>
      <button class="btn small" data-rg="relics" title="Your relics">🏺 Relics (${rl.length})</button>${extra}<button class="btn small ghost" data-rg="help" title="Show the tip for this screen">❔</button><button class="btn small ghost" data-rg="menu" title="Main menu (your run is saved)">☰</button></div></div>`;
  }
  function wireTop(s, tipId) {
    const b = $('[data-rg=relics]', s); if (b) b.onclick = showRelics;
    const h = $('[data-rg=help]', s); if (h) h.onclick = () => { s.querySelectorAll('.rg-tip').forEach(x => x.remove()); tip(s, tipId || 'welcome', true); };
    const mb = $('[data-rg=menu]', s); if (mb) mb.onclick = () => show('title');
    if (tipId) tip(s, tipId);
  }
  function showRelics() {
    const box = el('div', '', `<h2>Your relics</h2><div class="rg-relics">${relics().map(r => relicHTML(r, null, true)).join('') || '<div class="muted">None yet. Buy them in the shop.</div>'}</div><h3>Fusions you have started</h3>${fusionList()}<div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn">Close</button></div>`);
    const md = modal(box, { width: 'min(560px,96vw)' }); $('.btn', box).onclick = md.close;
  }
  const relicArt = r => `<div class="rg-art${r.pieces ? ' fused' : r.bad ? ' shadow' : ''}" style="background-image:url('${artOf(r)}')" title="Art: ${esc(r.art || '')}"></div>`;
  // Fusion progress. It names the bigger relic and counts your pieces, but never says which pieces are missing.
  // A recipe is only written out after you have fused it once.
  const known = id => store.get('rogue.fused', []).includes(id);
  const gems = (have, total, next) => `<span class="rg-gems" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<i class="${i < have ? 'on' : next && i === have ? 'next' : ''}"></i>`).join('')}</span>`;
  function fusionsOf(r) {
    const own = run ? run.relics : [], mine = own.includes(r.id);
    return FUSED.filter(f => f.pieces.includes(r.id) && !own.includes(f.id)).map(f => ({ f, have: f.pieces.filter(id => own.includes(id)).length, total: f.pieces.length, mine }))
      .sort((a, b) => (a.total - a.have) - (b.total - b.have) || b.have - a.have);
  }
  const fusionHint = r => run ? fusionsOf(r).map(({ f, have, total, mine }) => {
    const done = !mine && have + 1 === total;
    return `<div class="rg-fus${done ? ' ready' : ''}">${relicArt(f)}<div><b>${esc(f.name)}</b><div>${gems(have, total, !mine)}<span class="cnt">${done ? 'This is the last piece!' : mine ? `You have ${have} of ${total}` : `You have ${have} of ${total}. This makes ${have + 1}.`}</span></div><small>${esc(f.text)}</small></div></div>`;
  }).join('') : '';
  // the relics window: every fusion you have started, with the pieces you hold and a ? for each one still out there
  function fusionList() {
    const l = FUSED.filter(f => !run.relics.includes(f.id)).map(f => ({ f, got: f.pieces.filter(id => run.relics.includes(id)) })).filter(x => x.got.length).sort((a, b) => b.got.length / b.f.pieces.length - a.got.length / a.f.pieces.length);
    if (!l.length) return '<p class="muted">Some relics are pieces of a bigger one. Buy a piece and you will see here what it can become.</p>';
    return `<div class="rg-fuslist">${l.map(({ f, got }) => `<div class="rg-fus">${relicArt(f)}<div><b>${esc(f.name)}</b> <span class="cnt">${got.length} of ${f.pieces.length}</span><small>${esc(f.text)}</small><div class="rg-slots">${got.map(id => relicArt(RELIC(id))).join('')}${'<span class="q" title="A piece you have not found yet">?</span>'.repeat(f.pieces.length - got.length)}</div></div></div>`).join('')}</div>`;
  }
  const relicHTML = (r, price, plain) => `<div class="rg-relic${r.pieces ? ' fused' : r.bad ? ' shadow' : ''}">${relicArt(r)}<div><b>${esc(r.name)}</b>${price != null ? ` <span class="rg-price">🪙 ${price}</span>` : ''}<div class="muted">${esc(r.text)}</div>${r.bad ? `<div class="bad">⚠ ${esc(r.bad)}</div>` : ''}${r.pieces ? `<div class="rg-fuse">${known(r.id) || (run && run.relics.includes(r.id)) ? `Fused from ${r.pieces.map(id => esc(RELIC(id).name)).join(' + ')}` : `${r.pieces.length} pieces. Fuse it once to learn the recipe.`}</div>` : plain ? '' : fusionHint(r)}</div></div>`;

  // ---------------- New to Magic: a short walkthrough of the very basics ----------------
  const BASICS = [
    { t: 'The goal', cards: ['Serra Angel', 'Lightning Strike'], body: `<p>Each player starts with <b>20 life</b> (30 in the Commander Gauntlet). Bring your opponent to <b>0</b> to win.</p><p>You do that by attacking with <b>creatures</b> and casting <b>spells</b>. You also lose if you have to draw a card when your deck is empty.</p>` },
    { t: 'Lands make mana', cards: ['Forest', 'Llanowar Elves'], body: `<p>Every spell costs <b>mana</b>. Mana comes from <b>lands</b>.</p><ul><li>You may play <b>one land per turn</b> from your hand.</li><li><b>Tap</b> a land (turn it sideways) for one mana of its colour. It untaps at the start of your next turn.</li><li>The five basic lands: <span class="pip W"></span> Plains, <span class="pip U"></span> Island, <span class="pip B"></span> Swamp, <span class="pip R"></span> Mountain, <span class="pip G"></span> Forest.</li></ul><p>Here the game taps your lands for you when you cast something.</p>` },
    { t: 'Reading a card', cards: ['Grizzly Bears'], body: `<ul><li><b>Top right: the cost.</b> {1}{G} means one mana of any colour plus one green mana.</li><li><b>Middle: the type</b> (Creature, Instant...) and the rules text: what the card does.</li><li><b>Bottom right: power / toughness.</b> Power is the damage it deals in a fight. Toughness is how much damage it can take in one turn before it dies.</li></ul><p>Right-click or press and hold any card to read it up close.</p>` },
    { t: 'Kinds of cards', cards: ['Shock', 'Divination'], body: `<ul><li><b>Creature</b>: stays on the battlefield and can attack and block.</li><li><b>Instant</b>: a one-time effect you can cast at any time, even during your opponent's turn.</li><li><b>Sorcery</b>: a one-time effect you cast on your own turn, when nothing else is happening.</li><li><b>Artifact</b> and <b>Enchantment</b>: stay on the battlefield and give an ongoing effect.</li><li><b>Planeswalker</b>: a powerful ally with <b>loyalty</b> abilities you can use once a turn.</li></ul>` },
    { t: 'Your turn', cards: [], body: `<ol><li><b>Untap</b>: your tapped cards stand back up.</li><li><b>Upkeep</b>: some cards do something here.</li><li><b>Draw</b> a card.</li><li><b>Main phase</b>: play a land and cast spells.</li><li><b>Combat</b>: attack with your creatures.</li><li><b>Second main phase</b>: more lands and spells if you held back.</li><li><b>End</b>: damage on creatures wears off and it's your opponent's turn.</li></ol><p>The game walks through these steps for you. Cards that <b>glow</b> are the ones you can play right now.</p>` },
    { t: 'Combat', cards: ['Hill Giant', 'Giant Spider'], body: `<ul><li>Choose which creatures <b>attack</b>. Attacking taps them.</li><li>Your opponent chooses which of their untapped creatures <b>block</b>.</li><li>Creatures deal damage equal to their <b>power</b>. If a creature takes damage equal to its <b>toughness</b>, it dies.</li><li>An unblocked attacker hits the player instead.</li><li>A creature can't attack the turn it arrives (it has "summoning sickness"), unless it has <b>haste</b>.</li></ul>` },
    { t: 'Common keywords', cards: [], body: `<ul class="rg-kw"><li><b>Flying</b>: can only be blocked by creatures with flying or reach.</li><li><b>Reach</b>: can block flyers.</li><li><b>Trample</b>: extra damage beyond what kills the blocker goes through to the player.</li><li><b>Deathtouch</b>: any damage it deals kills a creature.</li><li><b>Lifelink</b>: damage it deals also gains you that much life.</li><li><b>First strike</b>: deals its combat damage first.</li><li><b>Vigilance</b>: attacking doesn't tap it.</li><li><b>Haste</b>: can attack the turn it arrives.</li><li><b>Menace</b>: needs two or more blockers.</li><li><b>Defender</b>: can't attack.</li></ul><p>Tap a keyword on any card to see what it means.</p>` },
    { t: 'You\'re ready!', cards: [], body: `<p>That's all you need to start. The run explains itself as you go, one tip per screen.</p><p>Start with an <b>easy</b> deck: Green Stompy, White Weenie or Red Burn. More planes, sets and tougher decks unlock as you play.</p><label class="rg-check"><input type="checkbox" id="nbHints"> Show hints during duels (explains each step as you play)</label>` }
  ];
  function newToMagic(onDone) {
    if (!onDone && document.querySelector('.rg-newbie')) onDone = () => UI.go('rogue');
    let i = 0;
    const box = el('div', 'rg-basics-guide');
    const finish = () => { const q = profile(); q.basicsSeen = 1; setProfile(q); if (onDone) { const f = onDone; onDone = null; f(); } };
    const md = modal(box, { width: 'min(720px,96vw)', onClose: finish });
    const draw = () => {
      const pg = BASICS[i];
      const imgs = pg.cards.map(n => { const r = Cards.raw(n); return r && r.img ? `<img src="${r.img}" alt="${esc(n)}" loading="lazy">` : ''; }).join('');
      box.innerHTML = `<div class="rg-bg-head"><span class="rg-bg-step">${i + 1} / ${BASICS.length}</span><h2>🌱 ${esc(pg.t)}</h2></div>
        <div class="rg-bg-body${imgs ? '' : ' noimg'}">${imgs ? `<div class="rg-bg-cards">${imgs}</div>` : ''}<div class="rg-bg-text">${pg.body}</div></div>
        <div class="row rg-bg-nav"><button class="btn" id="nbBack" ${i ? '' : 'disabled'}>◀ Back</button><div class="rg-bg-dots">${BASICS.map((_, k) => `<span class="${k === i ? 'on' : ''}"></span>`).join('')}</div>${i === BASICS.length - 1 ? '<button class="btn" id="nbGloss">📖 Keyword list</button><button class="btn gold" id="nbDone">Start playing ▶</button>' : '<button class="btn gold" id="nbNext">Next ▶</button>'}</div>`;
      const hb = $('#nbHints', box); if (hb) { hb.checked = !!UI.settings.coach; hb.onchange = () => { UI.settings.coach = hb.checked; UI.saveSettings(); }; }
      $('#nbBack', box).onclick = () => { i--; draw(); };
      const nx = $('#nbNext', box); if (nx) nx.onclick = () => { i++; draw(); };
      const gl = $('#nbGloss', box); if (gl) gl.onclick = () => UI.openGlossary();
      const dn = $('#nbDone', box); if (dn) dn.onclick = () => md.close();
    };
    draw();
  }
  UI.newToMagic = newToMagic;

  // ---------------- character select ----------------
  function rankBar(p) {
    const r = rankOf(p.xp), lo = r ? rankXP(r) : 0, hi = rankXP(r + 1);
    return `<div class="rg-rank"><div class="rg-rank-badge">${r}</div><div style="flex:1"><div><b>Rank ${r} · ${rankName(r)}</b> <span class="muted">${p.xp} XP — next rank at ${hi}</span></div><div class="rg-xp"><div style="width:${Math.round((p.xp - lo) / (hi - lo) * 100)}%"></div></div></div></div>`;
  }
  const charSelect = s => menuPage(s, view && view !== 'title' ? view : 'classic');
  function heroGrid(box, p) {
    const groups = [['Starter decks', CHARS.filter(c => !c.plane && c.id !== 'explorer')], ['Plane heroes', CHARS.filter(c => c.plane)], ['Explorer', CHARS.filter(c => c.id === 'explorer')]];
    for (const [title, list] of groups) {
      box.appendChild(el('h3', '', `${title}${title === 'Plane heroes' ? ' <span class="muted" style="font-size:13px">— unlock their plane to play them</span>' : title === 'Starter decks' ? ' <span class="muted" style="font-size:13px">— easiest first</span>' : ''}`));
      const grid = el('div', 'rg-chars'); box.appendChild(grid);
      list.forEach(ch => {
        const open = unlocked(ch, p), ra = Cards.raw(ch.art), rl = RELIC(ch.relic), top = p.level[ch.id] || 0, pl = ch.plane && planeById(ch.plane);
        const t = el('div', 'rg-char' + (open ? '' : ' locked'), `<div class="rg-char-art" style="background-image:url('${ra && ra.art || ''}')"><span class="rg-diff d${ch.diff}">${'★'.repeat(ch.diff)}${'☆'.repeat(5 - ch.diff)} ${DIFF[ch.diff]}</span>${pl ? `<span class="rg-plane-tag">${esc(pl.name)}</span>` : ''}${p.champChars[ch.id] ? '<span class="rg-crown" title="Champion beaten">👑</span>' : ''}</div>
          <div class="rg-char-body"><h3>${ch.icon} ${esc(ch.name)}</h3><div>${pips(ch.colors)}</div>
          ${open ? `<p>${esc(ch.blurb)}</p>${ch.sig.length ? `<div class="rg-char-meta">Signature: ${ch.sig.map(esc).join(' · ')}<br>Boosters: ${ch.packs.map(packName).map(esc).join(', ')}</div>` : ''}<div class="rg-char-relic">${relicArt(rl)}<span>Starting relic: <b>${esc(rl.name)}</b><br><small>${esc(rl.text)}</small></span></div>${top ? `<div class="rg-char-lvl">Challenge level ${top} unlocked</div>` : ''}`
            : `<p class="rg-lock">🔒 ${esc(lockText(ch))} to unlock.</p>`}</div>`);
        if (open) t.onclick = () => startChar(ch, top);
        grid.appendChild(t);
      });
    }
  }
  async function startChar(ch, top) {
    let level = 0;
    if (top) {
      level = await ask(`${ch.icon} ${esc(ch.name)}`, 'Choose a challenge level. Higher levels stack every effect below them.', [...LEVELS.slice(0, top + 1).map((t, i) => ({ label: i ? `Level ${i}` : 'Normal', value: i, cls: i === top ? 'gold' : '' })), { label: 'Back', value: -1 }]);
      if (level < 0) return;
      if (level) await ask(`Challenge level ${level}`, '<ul>' + LEVELS.slice(1, level + 1).map(t => `<li>${esc(t)}</li>`).join('') + '</ul>', [{ label: 'Start run', value: 1, cls: 'gold' }]);
    } else if (ch.id !== 'explorer' && !(await ask(`${ch.icon} ${esc(ch.name)}`, `Start a new run as <b>${esc(ch.name)}</b>?`, [{ label: 'Back', value: false }, { label: 'Start run', value: true, cls: 'gold' }]))) return;
    if (ch.id === 'explorer') { const packs = await explorerPacks(); if (!packs) return; newRun(ch, level, packs); return FX.portal(() => show(null)); }
    newRun(ch, level); FX.portal(() => show(null));
  }
  // explorer: choose three boosters from your unlocked planes
  function explorerPacks() {
    return new Promise(res => {
      const chosen = [];
      const box = el('div', '', `<h2>🧭 Choose 3 boosters</h2><p class="muted">Pick any planes you have unlocked. You can pick the same plane more than once.</p><div class="rg-pick-packs"></div><div class="row" style="margin-top:12px"><span id="ch" class="muted"></span><div class="spacer"></div><button class="btn" id="cx">Back</button><button class="btn gold" id="okp" disabled>Start run</button></div>`);
      const md = modal(box, { width: 'min(760px,96vw)', dismiss: false });
      const grid = $('.rg-pick-packs', box);
      const draw = () => { $('#ch', box).textContent = chosen.length ? 'Chosen: ' + chosen.map(packName).join(', ') : 'None chosen yet'; $('#okp', box).disabled = chosen.length !== 3; };
      unlockedPlanes().forEach(id => { const pk = { p: id, c: '*' }; const t = packEl(pk, 'small', `<div class="rg-price">${planeById(id).n} cards</div>`); t.onclick = () => { if (chosen.length >= 3) chosen.shift(); chosen.push(pk); draw(); }; grid.appendChild(t); });
      draw();
      $('#cx', box).onclick = () => { md.close(); res(null); };
      $('#okp', box).onclick = () => { md.close(); res(chosen); };
    });
  }

  // planes overview and unlocking
  function planesView(box) {
    const p = profile(), r = rankOf(p.xp);
    box.innerHTML = `<p class="muted">Each plane is a group of real Magic sets. Unlocked planes add their cards to boosters, rewards and the shop. Tier ${tierAllowed(r)} planes can be unlocked at your rank.</p><div class="rg-planes"></div>`;
    const grid = $('.rg-planes', box);
    window.ROGUE_POOL.planes.slice().sort((a, b) => a.tier - b.tier).forEach(pl => {
      const open = p.planes.includes(pl.id), ra = Cards.raw(pl.art), heroes = CHARS.filter(c => c.plane === pl.id);
      grid.appendChild(el('div', 'rg-plane' + (open ? ' open' : ''), `<div class="rg-plane-art" style="background-image:url('${ra && ra.art || ''}')"></div><div class="rg-plane-body"><b>${esc(pl.name)}</b><div class="muted">Tier ${pl.tier} · ${pl.n} cards${heroes.length ? ' · Heroes: ' + heroes.map(h => esc(h.name)).join(', ') : ''}</div><div>${open ? '✔ Unlocked' : pl.tier > tierAllowed(r) ? `🔒 Needs rank ${[0, 0, 2, 3, 6][pl.tier]}` : '🔓 Can be unlocked'}</div></div>`));
    });
  }
  function planePick(s) {
    const p = profile(), r = rankOf(p.xp), cap = tierAllowed(r);
    const locked = window.ROGUE_POOL.planes.filter(pl => !p.planes.includes(pl.id) && pl.tier <= cap);
    if (!locked.length) { p.picks = 0; setProfile(p); toast('Every plane available at your rank is already unlocked.'); return charSelect(s); }
    const top = Math.max(...locked.map(pl => pl.tier));
    const offer = shuffle(locked.filter(pl => pl.tier === top)).slice(0, 1).concat(shuffle(locked.filter(pl => pl.tier !== top))).concat(shuffle(locked.filter(pl => pl.tier === top)).slice(1));
    const opts = [...new Map(offer.map(o => [o.id, o])).values()].slice(0, 3);
    const box = el('div', '', `<h2>✨ Unlock a plane</h2><p class="muted">Choose one. Its cards join your boosters, rewards and shop${opts.some(o => CHARS.some(c => c.plane === o.id)) ? ', and its heroes become playable' : ''}.</p><div class="rg-planes pick"></div>`);
    const md = modal(box, { width: 'min(820px,96vw)', dismiss: false });
    opts.forEach(pl => {
      const ra = Cards.raw(pl.art), heroes = CHARS.filter(c => c.plane === pl.id);
      const t = el('div', 'rg-plane open pickable', `<div class="rg-plane-art" style="background-image:url('${ra && ra.art || ''}')"></div><div class="rg-plane-body"><b>${esc(pl.name)}</b><div class="muted">Tier ${pl.tier} · ${pl.n} cards</div>${heroes.length ? `<div>New heroes: ${heroes.map(h => h.icon + ' ' + esc(h.name)).join(', ')}</div>` : ''}</div>`);
      t.onclick = () => {
        const q = profile(); q.planes.push(pl.id); q.picks = Math.max(0, q.picks - 1); setProfile(q); md.close();
        ask('🎉 Plane unlocked!', `<div class="rg-unlocked"><div class="rg-plane-art big" style="background-image:url('${ra && ra.art || ''}')"></div><b>${esc(pl.name)}</b> is open. Its cards now show up in boosters, rewards and the shop.${heroes.length ? `<br>New hero${heroes.length > 1 ? 'es' : ''}: <b>${heroes.map(h => esc(h.name)).join(', ')}</b>` : ''}</div>`, [{ label: 'Great!', value: 1, cls: 'gold' }]).then(() => charSelect(s));
      };
      $('.rg-planes', box).appendChild(t);
    });
  }

  // ---------------- Commander Gauntlet: pick a commander ----------------
  function cmdSelect(box) {
    tip(box.parentNode, 'cmd');
    const planes = new Set(unlockedPlanes());
    let offers = store.get('rogue.cmdOffers', null);
    const pool = window.ROGUE_POOL.commanders.filter(c => planes.has(c[1]));
    if (!offers || !offers.every(n => pool.some(c => c[0] === n))) { offers = shuffle(pool.slice()).slice(0, 4).map(c => c[0]); store.set('rogue.cmdOffers', offers); }
    box.innerHTML = `<p class="muted">Four commanders from your unlocked planes offer to lead you. Your deck may only use their colours. Starting deck: 40 cards, growing to 60. Everyone has 30 life; the final duel is a three-player free-for-all.</p><div class="rg-chars" id="cmds"></div><div class="row" style="margin-top:10px"><button class="btn" id="newoff">🎲 New offers</button><span class="muted">${pool.length} commanders available</span></div>`;
    const grid = $('#cmds', box);
    offers.forEach(n => {
      const d = Cards.def(n), ra = Cards.raw(n), pl = planeById(index().plane[n]);
      const t = el('div', 'rg-char', `<div class="rg-char-art" style="background-image:url('${ra && ra.art || ''}')"><span class="rg-plane-tag">${esc(pl ? pl.name : '')}</span></div><div class="rg-char-body"><h3>👑 ${esc(n)}</h3><div>${pips(d.identity.join(''))}</div><p class="rg-cmdtext">${esc((ra && ra.o || d.text || '').replace(/\([^)]*\)/g, '')).slice(0, 220)}</p><div class="rg-char-meta">${esc(UI.typeLine(d))} · ${d.cmc} mana${d.isCreature ? ` · ${d.power}/${d.toughness}` : ''}</div></div>`);
      t.onclick = async () => { if (await ask('👑 ' + esc(n), 'Start a Commander Gauntlet with this commander?', [{ label: 'Back', value: false }, { label: 'Start run', value: true, cls: 'gold' }])) { store.set('rogue.cmdOffers', null); newCmdRun(n); FX.portal(() => show(null)); } };
      t.oncontextmenu = e => { e.preventDefault(); UI.cardSheet(d); };
      grid.appendChild(t);
    });
    $('#newoff', box).onclick = () => { store.set('rogue.cmdOffers', shuffle(pool.slice()).slice(0, 4).map(c => c[0])); cmdSelect(box); };
  }

  // ---------------- booster opening ----------------
  function packScreen(s) {
    const pk = run.packs[0];
    if (!pk) { run.phase = run.afterPacks || 'deck'; delete run.afterPacks; save(); return go(); }
    s.innerHTML = topBar('📦 Open your boosters') + `<div class="rg-pack-wrap"></div>`;
    const wrap = $('.rg-pack-wrap', s);
    const big = packEl(pk, '', `<div class="muted">${run.packs.length} left</div>`); big.title = 'Click to open'; wrap.appendChild(big); wrap.appendChild(el('div', 'muted', 'Click the booster to open it.'));
    wireTop(s, 'packs');
    big.onclick = async () => {
      big.onclick = null;
      const cards = openPack(pk); cards.forEach(n => addCard(n)); run.packs.shift(); save();
      const col = FX.COL[pk.c] || FX.FIVE, next = run.packs.length ? 'Next booster ▶' : run.afterPacks ? 'Back to the shop ▶' : 'Build your deck ▶';
      if (!FX.calm()) { // it shakes, the top tears off, and the light gets out
        big.classList.add('shaking'); await FX.wait(520);
        if (!big.isConnected) return;
        const top = big.cloneNode(true); top.classList.replace('shaking', 'torn-top'); top.style.left = big.offsetLeft + 'px'; top.style.top = big.offsetTop + 'px'; big.classList.replace('shaking', 'torn'); big.parentNode.insertBefore(top, big);
        const m = FX.mid(big); FX.burst({ x: m.x, y: m.y - m.h / 2 + 20 }, col, 26, 190); await FX.wait(420);
      }
      if (!wrap.isConnected) return;
      wrap.innerHTML = `<h3>${esc(packName(pk))}</h3><div class="rg-cards reveal"></div><div class="row" style="justify-content:center;margin-top:16px"><button class="btn gold">Reveal all</button></div>`;
      const g = $('.rg-cards', wrap), btn = $('.btn.gold', wrap), flips = [];
      const check = () => { if (flips.length === cards.length && flips.every(x => x.open)) { if (cards.some(BON.finish)) tip(s, 'foil'); btn.textContent = next; btn.onclick = () => run.packs.length ? go() : FX.portal(go); } };
      btn.onclick = () => flips.forEach((f, i) => setTimeout(f.flip, i * 110));
      cards.forEach((n, i) => { const f = flipTile(n, { badge: rarityOf(n) }, check); f.node.style.animationDelay = (i * 0.06) + 's'; g.appendChild(f.node); flips.push(f); });
      check();
    };
  }
  // a face-down card: click to turn it over. Rares glow through their back.
  function flipTile(name, opts, onOpen) {
    const r = opts.badge, w = el('div', 'rg-flip' + (r === 'r' || r === 'm' ? ' hot' : '') + (BON.finish(name) ? ' shiny' : '')), inner = el('div', 'in'), front = cardTile(name, opts), back = el('button', 'bk');
    back.setAttribute('aria-label', 'Turn this card over'); inner.append(back, front); w.appendChild(inner);
    const f = { node: w, open: false, flip() { if (f.open) return; f.open = true; w.classList.add('open'); back.tabIndex = -1; const fin = BON.finish(name); if (fin || w.classList.contains('hot')) setTimeout(() => w.isConnected && FX.burst(FX.mid(w), fin ? FX.FIVE : FX.COL.gold, fin === 'full' ? 46 : fin ? 28 : 20, fin === 'full' ? 200 : 120), 260); if (onOpen) onOpen(); } };
    back.onclick = f.flip;
    if (FX.calm()) f.flip();
    return f;
  }
  function cardTile(name, opts = {}) {
    const d = Cards.def(name); const w = el('div', 'rg-card r-' + (opts.badge || ''));
    const c = cardEl(d); w.appendChild(c);
    if (opts.rarity !== false && !d.basic) { const f = BON.finish(name), q = rarityOf(name); w.appendChild(el('div', `rg-rar q-${q}${f ? ' ' + f : ''}`, `${f === 'full' ? 'Full art ' : f ? 'Foil ' : ''}<span>${RARITY[q]}</span>`)); }
    if (opts.isNew) w.appendChild(el('div', 'rg-new', 'New'));
    if (opts.count != null) w.appendChild(el('div', 'rg-count', opts.count));
    if (opts.price != null) w.appendChild(el('div', 'rg-price', '🪙 ' + opts.price));
    w.oncontextmenu = e => { e.preventDefault(); UI.cardSheet(d); };
    if (opts.onClick) w.onclick = () => opts.onClick(d); else w.onclick = () => UI.cardSheet(d);
    return w;
  }

  // ---------------- deck editor ----------------
  function autoLands() {
    const spells = sum(run.deck), target = isCmd() ? Math.max(minDeck(), spells + Math.round(spells * 0.7)) : Math.max(minDeck(), Math.round(spells / 0.6));
    const lands = Math.max(0, target - spells);
    run.basics = {};
    const weights = {}; for (const [n, k] of Object.entries(run.deck)) { const d = Cards.def(n); if (!d) continue; for (const ch of (d.mc || '').match(/\{([WUBRG])/g) || []) weights[ch[1]] = (weights[ch[1]] || 0) + k; }
    if (isCmd()) { const cd = Cards.def(run.cmdName); for (const ch of (cd.mc || '').match(/\{([WUBRG])/g) || []) weights[ch[1]] = (weights[ch[1]] || 0) + 2; }
    const use = Object.keys(weights).filter(c => !isCmd() || run.ident.includes(c)), tot = use.reduce((s, c) => s + weights[c], 0) || 1;
    let left = lands;
    use.forEach((c, i) => { const k = i === use.length - 1 ? left : Math.round(lands * weights[c] / tot); run.basics[BASIC[c]] = k; left -= k; });
    if (!use.length && lands) run.basics[BASIC[(run.ident || run.colors || 'W')[0] || 'W']] = lands;
  }
  let deckScroll = null;
  function deckScreen(s) {
    const ok = deckCount() >= minDeck() && sum(run.deck) > 0;
    const basicCols = isCmd() ? run.ident.split('') : COLS;
    s.innerHTML = topBar('🧰 Build your deck') + `
      <div class="rg-deckhead panel">${isCmd() ? `👑 <b>${esc(run.cmdName)}</b> + ` : ''}<b>${deckCount()}</b> / ${minDeck()} cards minimum · ${sum(run.deck)} spells · ${sum(run.basics)} basic lands${isCmd() ? ' · singleton' : ''}
        <span class="muted">· Click a card in your collection to add it, click it in your deck to take it out. Right-click (or hold) to read it.</span>
        <div class="row rg-basics">${basicCols.map(c => `<span class="rg-basic"><span class="pip ${c}"></span> ${BASIC[c]} <button class="btn small" data-b="${c}" data-d="-1">−</button><b>${run.basics[BASIC[c]] || 0}</b><button class="btn small" data-b="${c}" data-d="1">+</button></span>`).join('')}
        <button class="btn small blue" id="auto">Auto lands</button>${isCmd() ? '' : '<button class="btn small" id="allin" title="Put every card from your collection in the deck">Add all</button>'}</div><div class="rg-curve"></div></div>
      <div class="rg-split"><div><h3>Your deck</h3><div class="rg-cards small" id="deck"></div></div><div><h3>Collection <span class="muted" style="font-size:13px">(not in deck)</span></h3><div class="row rg-filter">${['all', ...COLS, 'M', 'A'].map(c => `<button class="btn small${(run.filter || 'all') === c ? ' gold' : ''}" data-f="${c}">${c === 'all' ? 'All' : c === 'M' ? 'Multi' : c === 'A' ? 'Colorless' : `<span class="pip ${c}"></span>`}</button>`).join('')}</div><div class="rg-cards small" id="coll"></div></div></div>
      <div class="rg-bar"><span class="rg-barnote${ok ? '' : ' bad'}"><b>${deckCount()}</b> of at least ${minDeck()} cards${ok ? '' : sum(run.deck) ? `. Add ${minDeck() - deckCount()} more.` : '. Add some cards first.'}</span><button class="btn gold" id="done" ${ok ? '' : 'disabled'}>${run.backTo === 'shop' ? 'Back to the shop ▶' : 'Done ▶'}</button></div>`;
    if (deckScroll != null) { s.style.animation = 'none'; const y = deckScroll; s.scrollTop = y; requestAnimationFrame(() => { s.scrollTop = y; }); }
    const stay = () => { deckScroll = s.scrollTop; save(); go(); }; // keep your place in the list
    wireTop(s, 'deck'); if (Object.keys(run.coll).some(BON.finish)) tip(s, 'foil');
    const sortKey = n => { const d = Cards.def(n); return (d.isCreature ? 0 : 1) * 100 + d.cmc; };
    const fresh = new Set(run.newCards || []), dk = $('#deck', s), cl = $('#coll', s);
    if (isCmd()) { const cmdT = cardTile(run.cmdName, { count: '👑', rarity: false }); cmdT.classList.add('rg-cmdcard'); dk.appendChild(cmdT); }
    Object.keys(run.deck).sort((a, b) => sortKey(a) - sortKey(b) || a.localeCompare(b)).forEach(n => dk.appendChild(cardTile(n, { count: '×' + run.deck[n], onClick: () => { run.deck[n]--; if (!run.deck[n]) delete run.deck[n]; stay(); } })));
    if (!Object.keys(run.deck).length) dk.appendChild(el('div', 'muted', 'Empty — add cards from your collection.'));
    const f = run.filter || 'all', max = isCmd() ? 1 : 4;
    const legal = n => !isCmd() || Cards.def(n).identity.every(c => run.ident.includes(c));
    Object.keys(run.coll).filter(n => run.coll[n] - (run.deck[n] || 0) > 0 && legal(n)).filter(n => { const d = Cards.def(n); const cs = d.colors || []; return f === 'all' || (f === 'M' ? cs.length > 1 : f === 'A' ? !cs.length : cs.length === 1 && cs[0] === f); })
      .sort((a, b) => fresh.has(b) - fresh.has(a) || sortKey(a) - sortKey(b) || a.localeCompare(b)).forEach(n => cl.appendChild(cardTile(n, { count: '×' + (run.coll[n] - (run.deck[n] || 0)), badge: rarityOf(n), isNew: fresh.has(n), onClick: () => { if (copiesInDeck(n) >= max) return toast(isCmd() ? 'Commander decks are singleton: one copy of each card.' : 'At most 4 copies of a card.'); run.deck[n] = (run.deck[n] || 0) + 1; stay(); } })));
    if (!cl.children.length) cl.innerHTML = '<div class="muted">Nothing left. Win duels and visit the shop for more cards.</div>';
    const cv = [0, 0, 0, 0, 0, 0, 0]; for (const [n, k] of Object.entries(run.deck)) cv[Math.min(6, Cards.def(n).cmc)] += k; const mx = Math.max(1, ...cv);
    $('.rg-curve', s).innerHTML = cv.map((v, i) => `<div class="bar"><div style="height:${v / mx * 100}%"></div><span>${i === 6 ? '6+' : i}</span><b>${v || ''}</b></div>`).join('');
    s.querySelectorAll('[data-b]').forEach(b => b.onclick = () => { const n = BASIC[b.dataset.b]; run.basics[n] = Math.max(0, (run.basics[n] || 0) + +b.dataset.d); if (!run.basics[n]) delete run.basics[n]; stay(); });
    s.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { run.filter = b.dataset.f; stay(); });
    $('#auto', s).onclick = () => { autoLands(); stay(); };
    const ai = $('#allin', s); if (ai) ai.onclick = () => { for (const n in run.coll) { const k = Math.min(run.coll[n], max - copiesInDeck(n) + (run.deck[n] || 0)); if (k > 0) run.deck[n] = k; } autoLands(); stay(); };
    $('#done', s).onclick = () => { run.phase = run.backTo || 'map'; delete run.backTo; delete run.newCards; deckScroll = null; save(); go(); };
  }

  // ---------------- map / next opponent ----------------
  function genCmdDeck(cmd, quality) {
    const id = Cards.def(cmd).identity;
    const cand = index().rows.filter(r => r[0] !== cmd && [...r[5]].every(c => id.includes(c)) && r[4] <= 2);
    const score = n => Cards.rate(n) * quality + Math.random() * 10 * (1 - quality);
    const spells = [...new Set(cand.map(r => r[0]))].map(n => [n, score(n)]).sort((a, b) => b[1] - a[1]).slice(0, 35).map(x => x[0]);
    const basics = []; const cols = id.length ? id : ['W'];
    for (let i = 0; i < 24; i++) basics.push(BASIC[cols[i % cols.length]]);
    return spells.concat(basics);
  }
  function opponentsFor() {
    if (isCmd()) return cmdOpponents();
    if (isChampion()) { const mine = run.char === 'cloud' ? 'cloud-starter-upgraded' : run.char === 'sephiroth' ? 'sephiroth-starter-updated' : ''; const c = pick(CHAMPIONS.filter(x => x[0] !== mine)); return [{ kind: 'champion', preset: c[0], name: c[1], icon: c[2], ai: 5 }]; }
    if (isBoss()) {
      const ids = BOSS_DECKS[act()].filter(id => !(run.seen || []).includes(id));
      const id = pick(ids.length ? ids : BOSS_DECKS[act()]); const d = PRESET_DECKS.find(x => x.id === id);
      const curses = shuffle(CURSES.slice()).slice(0, act() + 1 + (run.loop ? 1 : 0) + (lvl() >= 3 ? 1 : 0)).map(c => c.id);
      return [{ kind: 'boss', preset: id, name: `${pick(BOSS_NAMES)} of ${d.name}`, icon: '👑', ai: Math.min(5, 3 + act()), curses }];
    }
    const tier = act() + 1;
    const pool = window.ROGUE_OPPONENTS.filter(o => o.tier === tier && !(run.seen || []).includes(o.id));
    return shuffle(pool.length >= 2 ? pool : window.ROGUE_OPPONENTS.filter(o => o.tier === tier)).slice(0, 2).map(o => ({ kind: 'duel', precon: o.id, name: niceName(o), type: `${o.type} · ${o.set} ${(o.date || '').slice(0, 4)}`, colors: o.colors, icon: OPP_ICONS[o.colors.length > 1 ? 'M' : o.colors] || '🤖', ai: 2 + (act() ? 1 : 0), bonus: { p: pick(runPlanes()), c: pick(o.colors.split('')) || '*' } }));
  }
  function cmdOpponents() {
    const fits = window.ROGUE_POOL.commanders.filter(c => c[0] !== run.cmdName && !(run.seen || []).includes(c[0]));
    const all = fits.filter(c => (planeById(c[1]) || {}).tier <= act() + 1 + (run.loop || 0)).length >= 4 ? fits.filter(c => (planeById(c[1]) || {}).tier <= act() + 1 + (run.loop || 0)) : fits;
    const mk = (kind, q, ai, extra = {}) => { const c = pick(all); return Object.assign({ kind, cmd: c[0], name: c[0], colors: c[2], icon: OPP_ICONS[c[2].length > 1 ? 'M' : c[2]] || '👑', ai, q, art: c[0], type: (planeById(c[1]) || {}).name || '' }, extra); };
    if (isChampion()) {
      const [a, b] = shuffle(CMD_CHAMPIONS.slice());
      return [{ kind: 'champion', multi: true, opps: [{ preset: a[0], name: a[1], icon: a[2] }, { preset: b[0], name: b[1], icon: b[2] }], name: `${a[1]} & ${b[1]}`, icon: '🏆', ai: 4, art: Decks.fromPreset(a[0]).commander, type: 'Three-player free-for-all' }];
    }
    if (isBoss()) {
      const curses = shuffle(CURSES.slice()).slice(0, act() + 1 + (lvl() >= 3 ? 1 : 0)).map(c => c.id);
      return [mk('boss', 0.75 + 0.08 * act(), Math.min(5, 3 + act()), { curses, icon: '👑' })];
    }
    return [mk('duel', 0.35 + 0.2 * act(), 2 + (act() ? 1 : 0)), mk('duel', 0.35 + 0.2 * act(), 2 + (act() ? 1 : 0))].map(o => Object.assign(o, { bonus: { p: index().plane[o.cmd] && unlockedPlanes().includes(index().plane[o.cmd]) ? index().plane[o.cmd] : pick(runPlanes()), c: pick(run.ident.split('')) } }));
  }
  const niceName = o => { const n = o.n.replace(/ - (Enhanced|Advanced) Deck$/, ''); const yr = (o.date || '').slice(0, 4); return /deck|^(white|blue|black|red|green)(-\w+)?$/i.test(n) ? `${CNAME[o.colors.length > 1 ? 'M' : o.colors] || ''} ${o.type.replace(/ Deck$| Kit$/, '')} (${o.set} ${yr})`.trim() : n; };
  function mapScreen(s) {
    if (!run.choices) { run.choices = opponentsFor(); save(); }
    // the page was closed or refreshed in the middle of a duel: pick it up again against the same opponent
    if (run.current && !starting) { const o = run.current; setTimeout(async () => { if (view == null && run && run.current === o && run.phase === 'map' && !starting) { await ask('Duel interrupted', `Your duel against <b>${esc(o.name)}</b> was cut short. It starts again from the beginning, with the life you had.`, [{ label: 'Start the duel', value: 1, cls: 'gold' }]); if (run && run.current === o && !starting) startDuel(o); } }, 300); }
    met(run.choices.flatMap(o => o.curses || []));
    const acts = [0, 1, 2].map(a => `<div class="rg-act${a === act() && !isChampion() ? ' now' : ''}"><small>Act ${a + 1}</small><div>${[0, 1, 2].map(k => { const i = a * 3 + k; return `<div class="rg-node ${i < run.stage ? 'done' : i === run.stage ? 'now' : ''} ${k === 2 ? 'boss' : ''}" title="${k === 2 ? 'Boss' : 'Duel'}">${i < run.stage ? '✔' : k === 2 ? '👑' : '⚔'}</div>`; }).join('')}</div></div>`);
    acts.push(`<div class="rg-act champ${isChampion() ? ' now' : ''}"><small>Champion</small><div><div class="rg-node champ ${isChampion() ? 'now' : ''}">🏆</div></div></div>`);
    const deckOk = deckCount() >= minDeck();
    s.innerHTML = topBar(`🗺️ ${isChampion() ? 'The Champion awaits' : `Act ${act() + 1} — Duel ${run.stage % 3 + 1} of 3`}${run.loop ? ` · Loop ${run.loop + 1}` : ''}`, '<button class="btn small ghost" id="quit" title="Give up this run">🏳️</button>') + `
      <div class="rg-map">${acts.join('')}</div>
      ${deckOk ? '' : `<div class="panel rg-warn">⚠ Your deck needs at least ${minDeck()} cards now (it has ${deckCount()}). Edit your deck first.</div>`}
      <h3>${run.choices.length > 1 ? 'Choose your next opponent' : isChampion() ? 'Final duel' : 'Boss duel'}</h3><div class="rg-opps"></div>
      <div class="rg-bar"><span class="rg-barnote${deckOk ? '' : ' bad'}">Your deck: <b>${deckCount()}</b> cards${deckOk ? '' : ` (needs ${minDeck()})`}</span>${sum(run.deck) ? '<button class="btn" id="share">📤 Share<span class="lg"> run</span></button>' : ''}${deckBtn()}</div>`;
    wireTop(s, 'map');
    const box = $('.rg-opps', s);
    run.choices.forEach(o => {
      const curses = (o.curses || []).map(id => CURSES.find(c => c.id === id));
      const cols = o.colors || (PRESET_DECKS.find(x => x.id === o.preset) || {}).colors || '';
      if (!o.art) { try { const best = oppDeck(o).cards.map(n => Cards.def(n)).filter(d => d && d.isCreature).sort((a, b) => b.cmc - a.cmc)[0]; o.art = best && best.name; save(); } catch (e) { } }
      const oa = o.art && Cards.raw(o.art);
      const t = el('div', 'panel rg-opp ' + o.kind, `<div class="ava" style="background-image:url('${oa && oa.art || ''}')"><span>${o.icon}</span></div><div class="bd"><div class="nm">${esc(o.name)}</div><div class="muted">${pips(cols)} ${o.type ? esc(o.type) + ' · ' : ''}AI level ${o.ai}</div><div class="rg-opplife">❤️ Starts with <b>${oppLifeOf(o)}</b> life</div>
        ${o.bonus ? `<div class="rg-bonus">Reward: a ${esc(packName(o.bonus))} booster in the next shop</div>` : ''}
        ${curses.length ? `<div class="rg-curses">${curses.map(c => `<div class="rg-curse">${relicArt(c)}<span><b>${esc(c.name)}</b> — ${esc(c.text)}</span></div>`).join('')}</div>` : ''}</div>
        <button class="btn gold" ${deckOk ? '' : 'disabled'}>Duel ▶</button>`);
      $('.btn', t).onclick = () => startDuel(o);
      if (o.cmd) $('.ava', t).onclick = () => UI.cardSheet(Cards.def(o.cmd));
      box.appendChild(t);
    });
    $('#deck', s).onclick = () => { run.phase = 'deck'; save(); go(); };
    const sb = $('#share', s); if (sb) sb.onclick = () => shareRun(snapOf());
    $('#quit', s).onclick = UI.rogueAbandon;
  }
  function oppDeck(o) {
    if (o.cmd) { if (!o.deck) o.deck = genCmdDeck(o.cmd, o.q || 0.5); return { commander: o.cmd, cards: o.deck }; }
    if (o.preset) { const d = Decks.fromPreset(o.preset); return { commander: d.commander, cards: d.cards }; }
    if (o.multi) return oppDeck(o.opps[0]);
    const p = PRECONS.find(x => x.id === o.precon); return { cards: p.cards.flatMap(([k, n]) => Array(k).fill(n)) };
  }
  function oppLifeOf(o) {
    const full = baseLife(), share = o.kind === 'champion' || run.loop || lvl() >= 1 ? 1 : OPP_START[Math.min(run.stage, OPP_START.length - 1)];
    const curses = (o.curses || []).map(id => CURSES.find(c => c.id === id)).reduce((t, c) => t + (c && c.oppLife || 0), 0);
    return Math.max(3, Math.round(full * share) + relicSum('oppLife') + curses + (o.kind === 'champion' && !o.multi ? 5 : 0) + 5 * (run.loop || 0));
  }
  let starting = false;
  function startDuel(o) {
    run.current = o; save();
    const curses = (o.curses || []).map(id => CURSES.find(c => c.id === id));
    const mods = relics().flatMap(r => r.mods || []).concat(curses.flatMap(c => c.mods || []));
    const oppMods = curses.flatMap(c => c.oppMods || []).concat(run.loop ? [{ k: 'anthem', p: run.loop, t: run.loop }] : []).concat(lvl() >= 4 ? [{ k: 'anthem', p: 0, t: 1 }] : []);
    const oppLife = oppLifeOf(o);
    const ch = charOf();
    const artUrl = n => { const r = n && Cards.raw(n); return r && r.art || ''; };
    const opp = (x, d) => ({ name: x.name, title: o.kind === 'boss' ? 'Boss' : o.kind === 'champion' ? 'Champion' : x.type || o.type || '', avatar: x.icon || o.icon, art: artUrl(x.cmd || x.art || (x === o ? '' : d.commander)), cards: d.cards, commander: d.commander, life: oppLife, mods: oppMods });
    const cfg = {
      format: isCmd() ? 'commander' : 'standard', aiLevel: o.ai, rogue: true, foe: o.kind,
      me: { name: 'You', cards: deckList(), commander: isCmd() ? run.cmdName : undefined, life: run.life + relicSum('duelLife'), normal: maxLife(), cap: overLimit(), mods, avatar: ch.icon, art: artUrl(isCmd() ? run.cmdName : ch.art) },
      onEnd: res => duelOver(o, res)
    };
    if (o.multi) cfg.opps = o.opps.map(x => opp(x, oppDeck(x))); else cfg.opp = opp(o, oppDeck(o));
    if (starting) return; starting = true;
    MUSIC.duel(o.kind, run.stage);
    const foes = (cfg.opps || [cfg.opp]).map(x => ({ name: x.name, art: x.art }));
    FX.versus({ name: isCmd() ? run.cmdName : ch.name, art: cfg.me.art }, foes, o.kind).then(done => { starting = false; UI.startBattle(cfg); return done(); });
  }
  function duelOver(o, res) {
    load();
    run.seen = (run.seen || []).concat(o.precon || o.preset || o.cmd || []);
    run.log.push({ stage: run.stage, name: o.name, won: res.won, turns: res.turns, life: res.life });
    delete run.choices; delete run.current;
    if (!res.won) { run.life = 0; run.phase = 'over'; run.xpGain = finishRun(false); save(); return go(); }
    run.wins++;
    const xp = o.kind === 'champion' ? 40 : o.kind === 'boss' ? 20 : 10;
    { const p = profile(); p.wins++; if (o.kind === 'boss') p.bosses++; p.colorWins = p.colorWins || {}; (isCmd() ? run.ident.split('') : colorsOfDeck(Object.keys(run.deck))).forEach(c => p.colorWins[c] = (p.colorWins[c] || 0) + 1); p.stage = Math.max(p.stage, run.stage + 1); setProfile(p); }
    const up = gainXP(xp);
    if (o.kind === 'boss') run.bossWins = bossWins() + 1;
    run.life = Math.max(1, Math.min(res.life, overLimit()));
    if (o.kind === 'champion') { run.phase = 'won'; run.xpGain = finishRun(true) + xp; save(); return go(); }
    const base = 20 + 5 * act() + (o.kind === 'boss' ? 30 : 0);
    const speed = res.turns <= 10 ? 15 : res.turns <= 16 ? 8 : 0;
    const lifeB = Math.floor(res.life / (isCmd() ? 6 : 4));
    const extra = relicSum('winCoins');
    const gilded = Object.entries(run.deck).reduce((t, [n, k]) => t + BON.coins(n) * k, 0);
    const grew = Object.keys(run.deck).filter(n => BON.grown(n) !== n).sort().reverse(); grew.forEach(n => swapCopies(n, BON.grown(n), run.deck[n])); // growing cards get bigger
    const interest = Math.min(relicSum('interest') >= 0.2 ? 25 : 20, Math.floor(run.coins * relicSum('interest')));
    const relHeal = relicSum('winHeal'), heal = Math.max(0, 3 + Math.min(0, relHeal) + (o.kind === 'boss' ? 5 : 0));
    const before = run.life; run.life = Math.max(run.life, Math.min(maxLife(), run.life + heal));
    if (relHeal > 0) run.life = Math.max(run.life, Math.min(overLimit(), run.life + relHeal));
    // bonus coins for special plays. Doing the same thing duel after duel wears it out; skip it for a few duels and it is worth full again.
    const heat = run.featHeat || (run.featHeat = {}), got = new Set((res.feats || []).map(f => f[0]));
    const featLines = (res.feats || []).map(([id, name, coins]) => {
      const h = heat[id] || 0, mult = [1, .75, .5, .35, .25][Math.min(4, Math.floor(h))], pay = Math.max(1, Math.round(coins * mult));
      heat[id] = h + 1;
      return [`✨ ${esc(name)}${mult < 1 ? ` <span class="rg-tired" title="You did this a lot lately, so it pays less. Skip it for a few duels and it is worth full again.">↓ ${Math.round(mult * 100)}%</span>` : ''}`, pay];
    });
    Object.keys(heat).forEach(id => { if (!got.has(id)) { heat[id] = Math.max(0, heat[id] - 1.5); if (!heat[id]) delete heat[id]; } });
    const feats = featLines.reduce((t, l) => t + l[1], 0);
    const total = Math.max(0, base + speed + lifeB + extra + gilded + interest + feats);
    run.coins += total;
    run.payout = { lines: [['Victory', base], ['Quick win', speed], ['Life left', lifeB], ['Relics', extra], ['Foil cards', gilded], ['Interest', interest]].filter(x => x[1]).concat(featLines), grew: grew.map(n => [BON.base(n), BON.BY[BON.bonusId(BON.grown(n))].tag]), total, healed: run.life - before, cap: o.kind === 'boss' && !endless() ? overLimit() : 0, xp, rankUp: up };
    const cols = (o.colors || (PRESET_DECKS.find(x => x.id === o.preset) || {}).colors || '*').split('');
    const n = (o.kind === 'boss' ? 5 : 3) + relicSum('slots');
    run.lastCols = cols;
    run.rewards = [];
    for (let i = 0; i < n; i++) run.rewards.push(rewardCard(cols, o.kind === 'boss'));
    if (o.kind === 'boss' && !run.rewards.some(BON.finish) && Math.random() < FOIL_ODDS.bossExtra) { const i = Math.max(0, run.rewards.findIndex(n => 'rm'.includes(rarityOf(n)))), n = run.rewards[i]; run.rewards[i] = BON.upgrade(n, 'rm'.includes(rarityOf(n)) && Math.random() < 0.2); } // the boss's extra roll
    run.rerolls = relicSum('freeReroll');
    run.bonus = o.bonus || null;
    run.wasBoss = o.kind === 'boss';
    run.stage++;
    run.phase = 'reward'; save(); fresh = 'all'; FX.portal(go);
  }
  function rewardCard(cols, boss) {
    const mine = isCmd() ? run.ident.split('') : colorsOfDeck(Object.keys(run.deck));
    let key = Math.random() < 0.55 && mine.length ? pick(mine) : pick(cols.length ? cols : ['*']);
    if (isCmd() && !run.ident.includes(key)) key = pick(mine.concat('A'));
    const r = Math.random(), rar = r < (boss ? 0.3 : 0.1) ? 'r' : r < (boss ? 0.7 : 0.45) ? 'u' : 'c';
    const planes = Math.random() < 0.5 ? runPlanes() : unlockedPlanes();
    let n = drawCard(planes, COLS.includes(key) || key === 'A' ? key : '*', rar, isCmd() ? run.ident : null);
    for (let i = 0; i < 5 && run.rewards && run.rewards.some(x => BON.base(x) === n); i++) n = drawCard(planes, '*', rar, isCmd() ? run.ident : null);
    const o = boss ? FOIL_ODDS.boss : FOIL_ODDS.duel; return shine(n, o.foil, o.full);
  }
  let fresh = null; // which rewards still have to be dealt: 'all', or the number of the rerolled one
  function rewardScreen(s) {
    const deal = fresh; fresh = null;
    const p = run.payout || { lines: [], total: 0, healed: 0 };
    s.innerHTML = topBar('🎁 Victory rewards') + `<div class="rg-payrow"><div class="panel rg-payout"><h3>+${p.total} 🪙</h3>${p.lines.map(([k, v]) => `<div class="row"><span>${k}</span><div class="spacer"></div><b>${v > 0 ? '+' : ''}${v}</b></div>`).join('')}${p.healed ? `<div class="row"><span>Healing</span><div class="spacer"></div><b>❤️ +${p.healed}</b></div>` : ''}${p.cap ? `<div class="row rg-capup"><span>You can now keep up to</span><div class="spacer"></div><b>❤️ ${p.cap}</b></div>` : ''}${p.xp ? `<div class="row"><span>Planeswalker XP</span><div class="spacer"></div><b>✨ +${p.xp}</b></div>` : ''}${(p.grew || []).map(([n, t]) => `<div class="row"><span>${esc(n)} grew</span><div class="spacer"></div><b>🌱 ${t}</b></div>`).join('')}</div>
      ${p.rankUp ? `<div class="panel rg-rankup">🎉 <b>Rank ${p.rankUp}: ${rankName(p.rankUp)}!</b><br>You can unlock a new plane after this run (under Planes in the menu).</div>` : ''}</div>
      <h3>Your card rewards <span class="muted" style="font-size:13px">— you keep all of them. Reroll any card for ${priceOf(15)} 🪙${run.rerolls ? ` (${run.rerolls} free)` : ''}.</span></h3><div class="rg-cards rg-rewards"></div>
      <div class="row" style="justify-content:center;margin-top:18px"><button class="btn gold" id="ok">Keep these ▶</button></div>`;
    wireTop(s, 'reward'); if (run.rewards.some(BON.finish)) tip(s, 'foil');
    const box = $('.rg-rewards', s), spin = deal != null && !FX.calm(), held = [];
    run.rewards.forEach((n, i) => {
      const w = el('div', 'rg-slot');
      if (spin && (deal === 'all' || deal === i)) { const f = flipTile(n, { badge: rarityOf(n) }); w.appendChild(f.node); held.push([n, f.node]); }
      else if (deal === 'all' || deal === i) { const f = flipTile(n, { badge: rarityOf(n) }); w.appendChild(f.node); setTimeout(f.flip, deal === i ? 250 : 700 + i * 260); } else w.appendChild(cardTile(n, { badge: rarityOf(n) }));
      const pl = planeById(planeOf(n)); if (pl) w.appendChild(el('div', 'rg-from', esc(pl.name)));
      const b = el('button', 'btn small', '🎲 Reroll'); b.onclick = () => {
        const cost = run.rerolls ? 0 : priceOf(15); if (run.coins < cost) return toast('Not enough coins.');
        if (run.rerolls) run.rerolls--; else run.coins -= cost;
        run.rewards[i] = rewardCard(run.lastCols || ['*'], run.wasBoss); fresh = i; save(); go();
      };
      w.appendChild(b); box.appendChild(w);
    });
    if (spin) { // the wheel: cards spin past face down, and each one you won turns over in the middle
      const ok = $('#ok', s); ok.disabled = true; box.classList.add('held');
      setTimeout(async () => {
        try { if (s.isConnected) await RogueWheel.spin({ title: deal === 'all' ? 'Your card rewards' : 'One more try', cards: held.map(([n]) => { const d = Cards.def(n), r = rarityOf(n); return { front: cardTile(n, { badge: r }), hot: r === 'r' || r === 'm', finish: BON.finish(n), label: `<b>${esc(d.name)}</b>${d.bonus ? `<small>✦ ${esc(d.bonus.text).replace(/\{(\d)\}/g, '$1 mana')}</small>` : ''}` }; }) }); } catch (e) { console.error(e); }
        if (!s.isConnected) return;
        held.forEach(([n, node]) => node.replaceWith(cardTile(n, { badge: rarityOf(n) }))); box.classList.remove('held'); box.classList.add('landed'); ok.disabled = false;
      }, deal === 'all' ? 1500 : 60);
    }
    $('#ok', s).onclick = () => { run.rewards.forEach(n => addCard(n)); delete run.rewards; delete run.payout; run.phase = run.wasBoss ? 'shadow' : 'shop'; save(); FX.portal(go); };
    if (deal === 'all') { // coins count up and drop into your purse
      const h = $('.rg-payout h3', s), purse = $('.rg-stat.coin b', s);
      h.innerHTML = '+<span></span> 🪙'; FX.count(h.firstElementChild, 0, p.total, 900); FX.count(purse, run.coins - p.total, run.coins, 1300);
      setTimeout(() => h.isConnected && FX.coins(FX.mid(h), FX.mid(purse), 10), 350);
    }
  }
  function shadowScreen(s) {
    if (!run.shadowChoices) { run.shadowChoices = shuffle(SHADOW.filter(x => !run.relics.includes(x.id))).slice(0, 3).map(x => x.id); run.shadowRerolls = 1; save(); }
    s.innerHTML = topBar('🌑 Choose a shadow relic') + `<p class="muted">Bosses leave behind shadow relics: strong, but each has a drawback. They stay with you for the whole run.</p><div class="rg-shadow"></div>
      <div class="row" style="margin-top:14px"><button class="btn" id="rr" ${run.shadowRerolls ? '' : 'disabled'}>🎲 Reroll choices (${run.shadowRerolls} left)</button><div class="spacer"></div><button class="btn" id="skip">Skip</button></div>`;
    met(run.shadowChoices); wireTop(s, 'shadow');
    const box = $('.rg-shadow', s);
    run.shadowChoices.map(RELIC).forEach(r => { const t = el('div', 'panel rg-pick', relicHTML(r) + '<button class="btn gold">Take it</button>'); $('.btn', t).onclick = () => { takeRelic(r); afterShadow(); }; box.appendChild(t); });
    $('#rr', s).onclick = () => { run.shadowRerolls--; run.shadowChoices = shuffle(SHADOW.filter(x => !run.relics.includes(x.id))).slice(0, 3).map(x => x.id); save(); go(); };
    $('#skip', s).onclick = afterShadow;
  }
  function afterShadow() { delete run.shadowChoices; run.phase = 'shop'; save(); FX.portal(go); }
  function takeRelic(r) {
    run.relics.push(r.id); met([r.id], 2);
    setTimeout(checkFusion, 350);
    if (r.now && r.now.life) run.life += r.now.life;
    run.life = Math.min(run.life, overLimit());
    toast(`🏺 <b>${esc(r.name)}</b> is yours.`);
  }

  // ---------------- shop ----------------
  function makeShop() {
    const cols = isCmd() ? run.ident.split('') : colorsOfDeck(Object.keys(run.deck)), b = run.bonus;
    const cards = [];
    for (let i = 0; i < 6; i++) {
      const key = Math.random() < 0.65 && cols.length ? pick(cols) : '*', r = Math.random();
      const planes = b && i < 2 ? [b.p] : Math.random() < 0.5 ? runPlanes() : unlockedPlanes();
      const n = drawCard(planes, key, r < 0.15 ? 'r' : r < 0.5 ? 'u' : 'c', isCmd() ? run.ident : null);
      if (!cards.includes(n)) cards.push(n);
    }
    const packs = [b || { p: pick(runPlanes()), c: pick(cols.length ? cols : ['*']) }, { p: pick(unlockedPlanes()), c: '*' }];
    const owned = new Set(run.relics);
    const rl = shuffle(RELICS.filter(r => !owned.has(r.id))).slice(0, 3).map(r => r.id);
    // the merchant notices what you are building: now and then a missing piece turns up
    const miss = [...new Set(FUSED.filter(f => !owned.has(f.id) && f.pieces.some(id => owned.has(id))).flatMap(f => f.pieces))].filter(id => !owned.has(id) && RELICS.some(r => r.id === id));
    if (miss.length && !rl.some(id => miss.includes(id)) && Math.random() < 0.45) rl[0] = pick(miss);
    return { cards: cards.map(n => ({ n: shine(n, FOIL_ODDS.shop.foil, FOIL_ODDS.shop.full), sold: false })), packs: packs.map(k => ({ k, sold: false })), relics: rl.map(id => ({ id, sold: false })), heal: 0 };
  }
  // the merchant talks: a greeting per visit, and a reaction to what you do
  const SAY = {
    hello: ['Psst. Over here. Fresh from three planes away.', 'Coins first. Questions never.', 'Back in one piece? Good. Dead customers never pay.', 'Every card in this coat has a story. Most end badly.', 'Careful with the brass one. It ticks when it is nervous.'],
    low: ['You look half dead. The red flask, perhaps?', 'That wound will cost you more than my potion does.'],
    boss: ['A boss, was it? Word travels fast between planes.', 'I can smell the shadow on you. It suits you.'],
    poke: ['Hands off the coat. Unless you are buying.', 'What is under the hood? That is not for sale.', 'I had a shop once. With walls. Dull place.', 'No refunds. I will be on another plane by then.'],
    card: ['A fine choice. It only whispers at night.', 'Treat it well. Its last owner did not.', 'Ah, I was hoping someone would take that.'],
    pack: ['Sealed tight. I only peeked a little.', 'May the rare be kind to you.'],
    relic: ['Old power, that. Do not ask where I got it.', 'It likes you. It did not like me.'],
    heal: ['Drink it all. Do not look at the bottom.', 'Better? Better. Off you go.'],
    poor: ['Come back when that purse is heavier.', 'I do charity on no plane at all.'],
    full: ['You are in perfect health. Suspiciously so.'],
    reroll: ['Let me check the other pockets...', 'Not to your taste? There is always another lining.']
  };
  let saying = null, spoke = null;
  const say = k => { const l = SAY[k].filter(x => x !== saying); saying = pick(l.length ? l : SAY[k]); };
  let arrived = null; // the wares already on show; new ones drop in
  let shopTab = 'cards'; // on a phone held upright the shop shows one section at a time
  function shopScreen(s) {
    if (!run.shop || !saying) say(run.life <= maxLife() / 3 ? 'low' : run.wasBoss ? 'boss' : 'hello');
    if (!run.shop) { run.shop = makeShop(); save(); shopTab = 'cards'; }
    const sh = run.shop, healCost = priceOf(20 + 10 * sh.heal), full = run.life >= overLimit(), can = c => run.coins >= c ? '' : ' poor';
    const tag = c => `<span class="rg-tag">🪙 ${c}</span>`;
    const wares = JSON.stringify([sh.cards.map(c => c.n), sh.relics.map(r => r.id)]), isNew = arrived !== wares; arrived = wares;
    s.innerHTML = topBar('The Wandering Merchant') + `
      <div class="rg-stall${isNew ? ' arrive' : ''}" data-tab="${shopTab}">
        <nav class="rg-shoptabs" aria-label="Shop sections">${[['cards', '🃏', 'Cards', sh.cards.filter(c => !c.sold).length], ['packs', '📦', 'Packs', sh.packs.filter(k => !k.sold).length], ['flask', '🧪', 'Potion', ''], ['charms', '🏺', 'Relics', sh.relics.filter(r => !r.sold).length]].map(([t, i, n, c]) => `<button data-tab="${t}" aria-pressed="${t === shopTab}">${i} ${n}${c !== '' ? ` <small>${c}</small>` : ''}</button>`).join('')}</nav>
        <div class="rg-man"><button id="keeper" aria-label="Talk to the merchant"><span class="fig"><i class="lamp"></i><i class="gem"></i><i class="vial a"></i><i class="vial b"></i></span></button><div class="rg-say" aria-live="polite"></div></div>
        <div class="rg-wares">
          <section class="rg-hang" aria-label="Cards"><div class="rg-rail"></div><div class="rg-cards rg-shopcards"></div></section>
          <section class="rg-counter"><div class="top">
            <div class="grp packs" aria-label="Boosters"><div class="rg-shoppacks"></div></div>
            <div class="grp flask" aria-label="Healing"><button class="rg-good${full ? ' off' : can(healCost)}" id="heal"><svg viewBox="0 0 60 80" aria-hidden="true"><path d="M24 4h12v7h-3v15c12 4 20 13 20 26 0 14-10 24-23 24S7 66 7 52c0-13 8-22 20-26V11h-3z" fill="rgba(190,225,255,.16)" stroke="#d8c08a" stroke-width="2"/><g class="liq"><path d="M10 48c8-5 14 4 21 0s12-3 19-1c1 16-8 26-20 26S9 63 10 48z" fill="#d8283c"/><path d="M16 56c5-3 9 3 14 0s8-2 12 0" fill="none" stroke="#ff9aa4" stroke-width="2.5" stroke-linecap="round"/></g><rect x="23" y="0" width="14" height="8" rx="2" fill="#8a5a30"/></svg><b>Heal 5 life</b><small>${endless() ? 'No limit' : `Up to ${overLimit()}`}</small>${full ? '<span class="rg-tag">Full life</span>' : tag(healCost)}</button></div>
            <div class="grp charms" aria-label="Relics"></div>
          </div><div class="lip"></div></section>
          <div class="rg-leave"><button class="btn${can(priceOf(20))}" id="rr">🎲 <span class="lg">Show me other wares</span><span class="sm">Reroll</span> <span class="rg-price">🪙 ${priceOf(20)}</span></button>${deckBtn()}<button class="btn gold" id="next"><span class="lg">Leave for the next duel</span><span class="sm">Leave</span> ▶</button></div>
        </div></div>`;
    met(sh.relics.map(x => x.id)); wireTop(s, 'shop'); if (sh.cards.some(c => !c.sold && BON.finish(c.n))) tip(s, 'foil');
    // once the wares hang still, drop the arrival animation, or it would play again when you point at something
    if (isNew) { const st = $('.rg-stall', s); setTimeout(() => st.classList.remove('arrive'), 1500); }
    LIVE.add($('.fig', s), 'merchant', IMG.merchant, { css: true });
    const talk = $('.rg-say', s);
    if (isNew || spoke !== saying) FX.type(talk, saying); else talk.textContent = saying;
    spoke = saying;
    // point at something and the merchant tells you what it is
    const about = (n, text) => {
      n.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { FX.quiet(talk, text); talk.classList.add('about'); } });
      n.addEventListener('pointerleave', () => { if (talk.classList.contains('about')) { FX.quiet(talk, saying); talk.classList.remove('about'); } });
    };
    const chat = k => { say(k); spoke = saying; talk.classList.remove('about'); FX.type(talk, saying); };
    let busy = false;
    // what you buy flies to where you keep it, and your coins go to the merchant
    const buy = (cost, kind, fn, node, dest) => {
      if (busy) return;
      if (run.coins < cost) { chat('poor'); FX.bump($('.rg-stat.coin', s), false); return toast('Not enough coins.'); }
      const before = run.coins, g = node && FX.ghost(node);
      run.coins -= cost; say(kind); fn(); save(); if (['card', 'pack', 'relic'].includes(kind)) count('buys');
      const after = () => {
        if (run.phase !== 'shop') return FX.portal(go);
        shopScreen(s);
        const c = $('.rg-stat.coin b', s); FX.count(c, before, run.coins, 500); FX.coins(FX.mid(c), FX.mid($('.rg-say', s)), Math.min(10, 3 + Math.round(cost / 10)));
        if (g && dest) FX.fly(g, FX.mid($(dest, s)));
      };
      if (kind === 'reroll' && !FX.calm()) { busy = true; const st = $('.rg-stall', s); st.classList.remove('arrive'); st.classList.add('leaving'); setTimeout(() => s.isConnected && after(), 420); } else after();
    };
    const cb = $('.rg-shopcards', s);
    sh.cards.forEach((it, i) => {
      const r = rarityOf(it.n), cost = cardPrice(it.n), h = el('div', 'rg-hook' + (it.sold ? ' sold' : can(cost)), '<div class="swing"></div>'), sw = h.firstElementChild; h.style.setProperty('--i', i); cb.appendChild(h);
      if (it.sold) return;
      // a nudge makes it swing once and come to rest, even if you move on
      h.addEventListener('pointerenter', () => { if (!h.closest('.arrive')) sw.classList.add('sway'); }); sw.addEventListener('animationend', () => sw.classList.remove('sway'));
      const t = cardTile(it.n, { badge: r, onClick: d => UI.cardSheet(d, { actions: [{ label: `Buy for 🪙 ${cost}`, fn: () => buy(cost, 'card', () => { it.sold = true; addCard(it.n); toast(`${esc(BON.label(it.n))} added to your collection.`); }, t, '#deck') }] }) });
      sw.appendChild(t); sw.insertAdjacentHTML('beforeend', tag(cost));
      const cd = Cards.def(it.n); if (cd.bonus) about(t, `${BON.label(it.n)}. ${cd.bonus.text.replace(/\{(\d)\}/g, '$1')}`);
    });
    const pb = $('.rg-shoppacks', s);
    sh.packs.forEach((it, i) => {
      if (it.sold) return;
      const cost = priceOf(45), t = packEl(it.k, 'small' + can(cost), tag(cost)); t.style.setProperty('--i', i);
      about(t, `${packName(it.k)}. Sealed, and at least one rare inside.`);
      t.onclick = () => buy(cost, 'pack', () => { it.sold = true; run.packs.push(it.k); run.phase = 'packs'; run.afterPacks = 'shop'; }); pb.appendChild(t);
    });
    if (!pb.children.length) pb.innerHTML = '<span class="gone">No boosters left</span>';
    const rb = $('.grp.charms', s);
    sh.relics.forEach((it, i) => {
      if (it.sold) return;
      const r = RELIC(it.id), cost = priceOf(r.price), fus = fusionsOf(r)[0], last = fus && fus.have + 1 === fus.total;
      const mini = fus ? `<span class="mini">${gems(last ? fus.total : fus.have, fus.total, true)}${last ? 'Fuses!' : `${fus.have} of ${fus.total}`}</span>` : '';
      const t = el('button', 'rg-good rg-charm' + can(cost) + (last ? ' fuses' : ''), `${relicArt(r)}<b>${esc(r.name)}</b><small>${esc(r.text)}</small>${mini}${tag(cost)}`); t.style.setProperty('--i', i);
      about(t, r.text + (!fus ? '' : last ? ` And it completes the ${fus.f.name}. I would not wait.` : fus.have ? ` It belongs with something you already carry...` : ` A piece of something bigger, that one.`));
      t.onclick = () => {
        const box = el('div', 'rg-inspect', `${relicArt(r)}<h2>${esc(r.name)}</h2><p>${esc(r.text)}</p>${fusionHint(r)}<div class="row"><button class="btn">Put it back</button><button class="btn gold">Buy for 🪙 ${cost}</button></div>`), md = modal(box, { width: 'min(440px,94vw)' }), [no, yes] = box.querySelectorAll('.btn');
        no.onclick = md.close; yes.onclick = () => { md.close(); buy(cost, 'relic', () => { it.sold = true; takeRelic(r); }, $('.rg-art', t), '[data-rg=relics]'); };
      };
      rb.appendChild(t);
    });
    if (!rb.children.length) rb.innerHTML = '<span class="gone">No relics left</span>';
    $('#keeper', s).onclick = () => chat('poke');
    s.querySelectorAll('.rg-shoptabs button').forEach(b => b.onclick = () => { shopTab = b.dataset.tab; $('.rg-stall', s).dataset.tab = shopTab; s.querySelectorAll('.rg-shoptabs button').forEach(x => x.setAttribute('aria-pressed', x === b)); s.scrollTop = 0; });
    $('#heal', s).onclick = () => {
      if (full) return chat('full');
      const was = run.life;
      buy(healCost, 'heal', () => { sh.heal++; run.life = Math.max(run.life, Math.min(overLimit(), run.life + 5)); });
      if (run.life > was) { const l = $('.rg-stat.life', s); FX.bump(l, true); FX.rise(l, '+' + (run.life - was), '#7dffae'); $('#heal', s).classList.add('drink'); }
    };
    $('#rr', s).onclick = () => buy(priceOf(20), 'reroll', () => { const h = sh.heal; run.shop = makeShop(); run.shop.heal = h; });
    $('#deck', s).onclick = () => { run.phase = 'deck'; run.backTo = 'shop'; save(); go(); };
    $('#next', s).onclick = () => { saying = null; arrived = null; delete run.shop; run.bonus = null; run.phase = deckCount() >= minDeck() ? 'map' : 'deck'; if (run.phase === 'deck') toast(`Your deck now needs at least ${minDeck()} cards.`); save(); FX.portal(go); };
  }

  // own every piece of a recipe and the pieces fuse into the stronger relic
  function checkFusion() {
    if (!run) return;
    const f = FUSED.slice().sort((a, b) => b.pieces.length - a.pieces.length).find(x => !run.relics.includes(x.id) && x.pieces.every(id => run.relics.includes(id)));
    if (!f) return;
    const before = maxLife();
    run.relics = run.relics.filter(id => !f.pieces.includes(id)).concat(f.id); met([f.id], 2);
    if (!known(f.id)) store.set('rogue.fused', store.get('rogue.fused', []).concat(f.id));
    if (f.now && f.now.life) run.life += f.now.life;
    run.life = Math.max(1, Math.min(run.life + Math.max(0, maxLife() - before), overLimit()));
    save();
    const box = el('div', 'rg-fusion', `<div class="rg-fusion-stage">${f.pieces.map((id, i) => `<div class="piece p${i}">${relicArt(RELIC(id))}</div>`).join('')}<div class="flash"></div></div><small>RELIC FUSION</small>${relicArt(f)}<h2>${esc(f.name)}</h2><p>${esc(f.text)}</p><button class="btn gold">Continue</button>`);
    const md = modal(box, { width: 'min(460px,96vw)', dismiss: false });
    $('.btn', box).onclick = () => { md.close(); go(); checkFusion(); };
  }
  function finishRun(champion) {
    const ch = charOf();
    let xp = 5 + 3 * run.stage;
    const p = profile();
    if (champion) { p.champs++; p.champChars[run.char] = 1; p.level[run.char] = Math.max(p.level[run.char] || 0, Math.min(LEVELS.length - 1, lvl() + 1)); }
    setProfile(p);
    gainXP(xp);
    const best = store.get('rogue.best', null);
    if (!best || run.wins > best.wins || (champion && !best.champion)) store.set('rogue.best', { wins: run.wins, char: ch.name, champion: !!champion });
    const hist = store.get('rogue.history', []); hist.unshift({ char: ch.name, mode: run.mode, wins: run.wins, champion: !!champion, date: Date.now(), loop: run.loop || 0, snap: { ...snapOf(), won: !!champion, over: !champion } }); store.set('rogue.history', hist.slice(0, 20));
    return xp;
  }
  function summary() {
    const p = profile();
    return `<div class="panel rg-summary">${run.log.map(l => `<div class="row"><span>${l.won ? '✔' : '✖'} ${esc(l.name)}</span><div class="spacer"></div><span class="muted">${l.turns} turns · ❤️ ${l.life}</span></div>`).join('')}</div>
      <div class="rg-summary-xp">✨ Run bonus: +${run.xpGain || 0} XP · ${rankBar(p)}</div>${p.picks ? `<div class="rg-unlock-banner"><b>✨ ${p.picks} new plane${p.picks > 1 ? 's' : ''} to unlock!</b> Choose ${p.picks > 1 ? 'them' : 'it'} under Planes in the menu.</div>` : ''}
      <div class="rg-relics">${relics().map(r => relicHTML(r)).join('')}</div>`;
  }
  function overScreen(s) {
    const ch = charOf();
    s.innerHTML = `<div class="section-title"><h2>💀 Run over</h2></div><p>${ch.icon} ${esc(ch.name)} fell after <b>${run.wins}</b> win${run.wins === 1 ? '' : 's'}.</p>${summary()}
      <div class="row" style="margin-top:18px"><button class="btn gold" id="new">New run</button>${sum(run.deck) ? '<button class="btn" id="share">📤 Share run</button>' : ''}<button class="btn" id="home">Main menu</button></div>`;
    const sb = $('#share', s); if (sb) sb.onclick = () => shareRun(snapOf());
    $('#new', s).onclick = () => { store.set('rogue.run', null); show('classic'); };
    const h = $('#home', s); if (h) h.onclick = () => { store.set('rogue.run', null); show('title'); };
  }
  function wonScreen(s) {
    const ch = charOf();
    s.innerHTML = `<div class="section-title"><h2>👑 Champion defeated!</h2></div><p>${ch.icon} ${esc(ch.name)} conquered the gauntlet with <b>${run.wins}</b> wins${run.loop ? ` (loop ${run.loop + 1})` : ''}.</p>${summary()}
      <div class="panel" style="padding:14px;margin-top:14px"><b>Keep going?</b> Start another loop with your cards, coins and relics. Opponents get +1/+1 on their creatures and 5 more life each loop.</div>
      <div class="row" style="margin-top:18px"><button class="btn gold" id="loop">Next loop ▶</button><button class="btn" id="share">📤 Share run</button><button class="btn" id="end">End run</button></div>`;
    $('#share', s).onclick = () => shareRun(snapOf());
    $('#loop', s).onclick = () => { count('loops'); run.loop = (run.loop || 0) + 1; run.stage = 0; run.seen = []; run.life = maxLife(); run.phase = 'shop'; save(); go(); };
    $('#end', s).onclick = () => { store.set('rogue.run', null); show('title'); };
  }

  // abandoning a run from the map
  UI.rogueAbandon = async () => { if (await ask('Abandon run?', 'Your current run will be lost.', [{ label: 'Keep it', value: false }, { label: 'Abandon', value: true, cls: 'red' }])) { load(); if (run) finishRun(false); store.set('rogue.run', null); show('title'); } };
  window.Rogue = { CHARS, RELICS, SHADOW, CURSES, FUSED, profile, setProfile, gainXP, rankOf, unlocked, checkFusion, takeRelic, RELIC, artOf, openPack, drawCard, genCmdDeck, newRun: (id, lv, pk) => newRun(CHARS.find(c => c.id === id), lv, pk), newCmdRun, get run() { return run; }, set run(v) { run = v; }, deckList, autoLands, duelOver, opponentsFor, oppDeck, oppLifeOf, helper, setHelper, snapOf, save, load, minDeck, deckCount };
})();
