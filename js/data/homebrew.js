// Put-together decks: casual 60-card Standard decks in the style of what people really bring to a game night.
// Themed around a tribe or an idea, with mixed card counts instead of perfect playsets.
// `nonbasic` lists the special lands; the rest of `lands` is filled with basic lands.
window.HOMEBREW_DECKS = [
  {
    id: 'nine-lives', name: 'Nine Lives', colors: 'GW', lands: 24, theme: 'Cats',
    blurb: 'Somebody owns too many cats. Cheap kitties that gain life and grow, with Regal Caracal making the whole litter bigger.',
    cards: [[4,'Savannah Lions'],[4,"Ajani's Pridemate"],[3,'Leonin Skyhunter'],[3,'Helpful Hunter'],[3,'Prideful Parent'],[3,'Regal Caracal'],[2,'Ironpaw Aspirant'],[2,'Coeurl'],[2,'Tigra, Feline Fury'],[2,'Undergrowth Leopard'],[2,'Malamet War Scribe'],[2,'Wary Thespian'],[1,'Lionheart Glimmer'],[2,'Pacifism'],[1,'Unflinching Courage']],
    nonbasic: [[3,'Blossoming Sands'],[2,'Lush Portico'],[1,'Selesnya Guildgate']]
  },
  {
    id: 'bunny-hop', name: 'Bunny Hop', colors: 'GW', lands: 23, theme: 'Rabbits',
    blurb: 'One rabbit becomes three, three become ten. Fill the table with tiny bunnies, then pump them all at once.',
    cards: [[4,'Hop to It'],[3,'Head of the Homestead'],[2,'Hinterland Sanctifier'],[4,'Warren Elder'],[4,'Loporrit Scout'],[4,'Dauntless Veteran'],[2,'Malamet War Scribe'],[2,'Shatterwing Pegasus'],[2,'Serra Angel'],[1,'Rabbit Response'],[4,'Anthem of Champions'],[2,'Prophesied End'],[3,'Banishing Light']],
    nonbasic: [[4,'Blossoming Sands'],[2,'Hushwood Verge'],[1,'Temple of Plenty']]
  },
  {
    id: 'midnight-snack', name: 'Midnight Snack', colors: 'WB', lands: 24, theme: 'Vampires',
    blurb: 'Vampires that nibble away a life here and a life there. Every point they steal hurts you twice with Blight-Priest around.',
    cards: [[4,'Marauding Blight-Priest'],[4,'Sanguine Syphoner'],[4,'Vampire Spawn'],[3,'Vampire Nighthawk'],[3,"Bishop's Soldier"],[2,'Vampire Neonate'],[2,'Vengeful Bloodwitch'],[2,'Moonrise Cleric'],[2,'Driver of the Dead'],[2,"Queen's Bay Paladin"],[1,'Rooftop Assassin'],[1,'Vein Ripper'],[2,'Murder'],[2,'Moment of Craving'],[2,'Mortify']],
    nonbasic: [[4,'Scoured Barrens'],[2,'Shadowy Backstreet'],[1,'Shattered Sanctum']]
  },
  {
    id: 'rat-trap', name: 'Rat Trap', colors: 'B', lands: 24, theme: 'Rats and discard',
    blurb: 'The annoying friend’s deck. The small rats chew cards out of your hand, and the bigger ones have deathtouch.',
    cards: [[4,'Burglar Rat'],[4,'Rank Rat'],[4,'Undercity Dire Rat'],[4,'Daggerfang Duo'],[3,'Engine Rat'],[2,'Fugitive Listener'],[2,'Scavenger Regent'],[2,'Scream Puff'],[1,'Rune-Scarred Demon'],[3,'Psychic Whorl'],[3,'Fell'],[3,'Murder'],[1,'Phyrexian Arena']]
  },
  {
    id: 'too-many-goblins', name: 'Too Many Goblins', colors: 'R', lands: 22, theme: 'Goblins',
    blurb: 'Exactly what it says. Goblins that bring more goblins, and Impact Tremors so each one stings on the way in.',
    cards: [[4,'Dragon Fodder'],[4,'Fanatical Firebrand'],[3,'Elder Auntie'],[3,'Goblin Surprise'],[3,'Prowcatcher Specialist'],[3,'Impact Tremors'],[2,'Krenko, Mob Boss'],[2,'Swab Goblin'],[2,'Raging Redcap'],[2,'Redcap Thief'],[2,'Devoted Duelist'],[2,'Goblin Oriflamme'],[1,'Guttersnipe'],[3,'Shock'],[2,'Lightning Strike']]
  },
  {
    id: 'dads-dragons', name: 'Dad’s Dragons', colors: 'BR', lands: 25, theme: 'Dragons',
    blurb: 'Not subtle. Survive the early turns on treasure and burn, then drop a huge dragon every turn until somebody loses.',
    cards: [[3,'Decadent Dragon'],[3,'Rapacious Dragon'],[3,'Stormshriek Feral'],[2,'Shivan Dragon'],[2,'Magmatic Hellkite'],[2,'Scavenger Regent'],[2,'Nebula Dragon'],[2,'Dragon Trainer'],[1,'Smaug, the Great Calamity'],[1,'Terror of Mount Velus'],[2,'Redcap Thief'],[2,'Plundering Pirate'],[2,'Flamekin Gildweaver'],[3,'Shock'],[2,'Bombard'],[2,'Fell'],[1,'Slagstorm']],
    nonbasic: [[3,'Bloodfell Caves'],[2,'Haunted Ridge'],[1,'Rakdos Guildgate']]
  },
  {
    id: 'the-deep-end', name: 'The Deep End', colors: 'U', lands: 25, theme: 'Sea creatures',
    blurb: 'Sharks, whales and one very patient turtle. Bounce your stuff, say no once or twice, then surface something enormous.',
    cards: [[4,'Floodpits Drowner'],[4,'Bigfin Bouncer'],[3,'Merfolk Coralsmith'],[3,'Daggermaw Megalodon'],[2,'Aegis Turtle'],[2,'Piranha Fly'],[2,'Iceridge Serpent'],[2,'Voracious Greatshark'],[2,'Horned Loch-Whale'],[1,'Humpback Whales'],[1,'Marauding Brinefang'],[1,'Caelorna, Coral Tyrant'],[2,'Unsummon'],[2,'Essence Scatter'],[2,'Cancel'],[2,'Quick Study']]
  },
  {
    id: 'cousins-in-the-woods', name: 'Cousins in the Woods', colors: 'G', lands: 22, theme: 'Elves',
    blurb: 'The whole elf family showed up. Elves make mana, the mana makes more elves, and the captains make them all bigger.',
    cards: [[4,'Llanowar Elves'],[4,"Dwynen's Elite"],[4,'Elvish Archdruid'],[3,'Imperious Perfect'],[3,'Thornweald Archer'],[3,'Beast-Kin Ranger'],[2,'Greenbelt Guardian'],[2,'Lys Alana Informant'],[2,'Elvish Regrower'],[2,'Tajuru Pathwarden'],[1,'Wood Elves'],[1,'Craterhoof Behemoth'],[1,'Overrun'],[3,'Bite Down'],[2,'Blossoming Defense'],[1,'Reclamation Sage']]
  },
  {
    id: 'backyard-dinosaurs', name: 'Backyard Dinosaurs', colors: 'GR', lands: 24, theme: 'Dinosaurs',
    blurb: 'Built by someone who never stopped liking dinosaurs. They start at 4/5 and only get sillier from there.',
    cards: [[4,'Llanowar Elves'],[4,'Colossadactyl'],[3,'Thrashing Brontodon'],[3,'Regal Imperiosaur'],[3,'Savage Land Dinosaur'],[2,'Ragamuffin Raptor'],[2,'Dinotomaton'],[2,'Panicked Altisaur'],[2,'Seismic Monstrosaur'],[2,'Balamb T-Rexaur'],[1,'Tyrox, Saurid Tyrant'],[1,'Nurturing Bristleback'],[1,'Needletooth Pack'],[1,'Ghalta, Primal Hunger'],[2,'Rabid Bite'],[2,'Shock'],[1,"Huatli's Final Strike"]],
    nonbasic: [[4,'Rugged Highlands'],[2,'Commercial District'],[1,'Gruul Guildgate']]
  },
  {
    id: 'under-the-bed', name: 'Under the Bed', colors: 'UB', lands: 24, theme: 'Nightmares and horrors',
    blurb: 'A pile of creepy things with sharp teeth. They trade badly for you when they die and some of them come back.',
    cards: [[4,'Fear of Lost Teeth'],[4,'Appendage Amalgam'],[3,'Rampart Hunter'],[2,'Dream Beavers'],[2,'Mintstrosity'],[2,'Crow of Dark Tidings'],[2,'Screaming Phantom'],[2,'Scream Puff'],[2,'Cold Case Cracker'],[2,'Spectral Snatcher'],[1,'Gollum, Silent Slinker'],[2,'Murder'],[2,'Taken by Nightmares'],[2,'Withering Torment'],[2,'Starlight Snare'],[1,'Zombify'],[1,'Evil Reawakened']],
    nonbasic: [[4,'Dismal Backwater'],[2,'Undercity Sewers'],[1,'Dimir Guildgate']]
  },
  {
    id: 'garage-robots', name: 'Garage Robots', colors: 'WU', lands: 23, theme: 'Robots and artifacts',
    blurb: 'Held together with tape. Little flying drones make the big machines cheaper, and Salvation Engine turns the swarm deadly.',
    cards: [[3,'Buzz Bots'],[3,'Diversion Unit'],[3,'S.H.I.E.L.D. Deployment Drone'],[3,'Nimble Thopterist'],[3,'Memory Guardian'],[2,'Sanitation Automaton'],[2,'Assembly Specialist'],[2,'Donatello, Way with Machines'],[2,'Wakandan Drone Flock'],[2,'Interstellar Effigy'],[2,'Valkyrie Aerial Unit'],[1,'Meteor Golem'],[3,'Glass Casket'],[2,"Tinker's Tote"],[2,'Salvation Engine'],[1,'Fateful Discovery'],[1,'Solemn Simulacrum']],
    nonbasic: [[4,'Tranquil Cove'],[2,'Meticulous Archive'],[1,'Azorius Guildgate']]
  },
  {
    id: 'no-you-cant', name: 'No, You Can’t', colors: 'WU', lands: 25, theme: 'Control',
    blurb: 'The deck that makes people sigh. It counters things, removes things, wipes the board, and finally wins with an angel.',
    cards: [[3,'Essence Scatter'],[2,'Cancel'],[1,'Negate'],[3,'Prophesied End'],[3,'Banishing Light'],[3,'Day of Judgment'],[3,'Quick Study'],[2,'Opt'],[2,'Aegis Turtle'],[2,'Inspiring Overseer'],[2,'Twining Twins'],[3,'Serra Angel'],[3,'Cloudblazer'],[1,'Lyra Dawnbringer'],[1,'Drogskol Reaver'],[1,'Archive Dragon']],
    nonbasic: [[3,'Tranquil Cove'],[2,'Temple of Enlightenment'],[2,'Deserted Beach']]
  },
  {
    id: 'hot-potato', name: 'Hot Potato', colors: 'UR', lands: 22, theme: 'Burn and spells',
    blurb: 'A handful of cheap spells and creatures that punish you every time one is cast. Games are short, one way or the other.',
    cards: [[4,'Firebrand Archer'],[3,'Guttersnipe'],[3,'Tempest Angler'],[3,'Balmor, Battlemage Captain'],[3,'Viashino Pyromancer'],[2,'Crackling Cyclops'],[4,'Shock'],[4,'Lightning Strike'],[3,'Boltwave'],[3,'Opt'],[2,'Playful Shove'],[2,'Vibrant Outburst'],[1,'Thrill of Possibility'],[1,'Rite of the Dragoncaller']],
    nonbasic: [[3,'Swiftwater Cliffs'],[2,'Riverpyre Verge'],[1,'Thundering Falls']]
  },
  {
    id: 'pirate-radio', name: 'Pirate Radio', colors: 'UR', lands: 23, theme: 'Pirates',
    blurb: 'A loud, rude crew. Slippery little pirates get in early, Corsair Captain makes them all bigger, and they pay in treasure.',
    cards: [[3,'Corsair Captain'],[4,'Staunch Crewmate'],[3,'Spectral Sailor'],[3,'Fanatical Firebrand'],[3,'Iguana Parrot'],[3,'Plundering Pirate'],[2,'Malcolm, the Eyes'],[2,'Swab Goblin'],[3,'Keen Buccaneer'],[2,'Bigfin Bouncer'],[2,'Waylaying Pirates'],[2,'Boosted Sloop'],[3,'Shock'],[2,'Into the Roil']],
    nonbasic: [[4,'Swiftwater Cliffs'],[2,'Stormcarved Coast'],[1,'Izzet Guildgate']]
  },
  {
    id: 'rent-is-due', name: 'Rent Is Due', colors: 'GR', lands: 25, theme: 'Lands matter',
    blurb: 'Pays rent every turn. Each land dropped makes something grow, burns somebody, or brings a friend. Save removal for Baloths.',
    cards: [[4,"Sazh's Chocobo"],[4,'Shared Roots'],[3,'Sabotender'],[3,'Xindi Surveyors'],[3,'Icecave Crasher'],[3,'Spitfire Lagac'],[3,'Elfsworn Giant'],[2,'Eumidian Terrabotanist'],[2,'Rampaging Baloths'],[1,'Planetary Patrol'],[1,'Syndicate Liquidators'],[2,'Map the Frontier'],[2,'Rabid Bite'],[2,'Lightning Strike']],
    nonbasic: [[4,'Evolving Wilds'],[3,'Rugged Highlands'],[1,'Rockfall Vale']]
  },
  {
    id: 'renaissance-fair', name: 'Renaissance Fair', colors: 'WR', lands: 23, theme: 'Knights and gear',
    blurb: 'Everybody is in costume. Knights with double strike, a pile of weapons to hand out, and a little fire for the finale.',
    cards: [[3,'Leonin Skyhunter'],[3,'Honored Knight-Captain'],[3,'Swiftblade Vindicator'],[2,'Besotted Knight'],[2,'Shrike Force'],[2,"Imodane's Recruiter"],[2,'Raging Redcap'],[2,'Minecart Daredevil'],[2,"Syr Alin, the Lion's Claw"],[2,'Guarded Heir'],[1,'Adelbert Steiner'],[2,'Short Bow'],[2,'Glimmerlight'],[1,'Swiftfoot Boots'],[1,'Fireshrieker'],[3,'Lightning Helix'],[2,'Banishing Light'],[2,'Boros Charm']],
    nonbasic: [[4,'Wind-Scarred Crag'],[2,'Elegant Parlor'],[1,'Boros Guildgate']]
  },
  {
    id: 'snack-break', name: 'Snack Break', colors: 'BG', lands: 23, theme: 'Food',
    blurb: 'Witches, gingerbread and a suspicious pie. Food keeps the life total up while it slowly eats everything you own.',
    cards: [[4,'Vinereap Mentor'],[3,'Greta, Sweettooth Scourge'],[3,'Sweettooth Witch'],[3,'Hollow Scavenger'],[3,'Gingerbread Hunter'],[3,'Mintstrosity'],[2,'Pest Mascot'],[2,'Eager Trufflesnout'],[2,'Scream Puff'],[2,'Canyon Crawler'],[2,'Llanowar Elves'],[3,'Bake into a Pie'],[3,'Savor'],[1,"Assassin's Trophy"],[1,'Maelstrom Pulse']],
    nonbasic: [[4,'Jungle Hollow'],[2,'Underground Mortuary'],[1,'Golgari Guildgate']]
  },
  {
    id: 'choir-practice', name: 'Choir Practice', colors: 'W', lands: 24, theme: 'Angels and life gain',
    blurb: 'Gains life, plays an angel, gains more life. Hard to race, so bring something that can stop flyers.',
    cards: [[4,"Healer's Hawk"],[3,"Ajani's Pridemate"],[3,'Inspiring Overseer'],[2,'Dwarven Provisioner'],[3,'Lifecreed Duo'],[2,'Dazzling Angel'],[2,'Serra Angel'],[3,'Herald of Faith'],[2,'Angel of Finality'],[4,'Shepherding Spirits'],[1,'Lyra Dawnbringer'],[2,'Moment of Triumph'],[2,'Pacifism'],[2,'Banishing Light'],[1,'Make Your Move']]
  }
];
// They behave like any other built-in deck, so the picker, Deck Builder and opponents all find them.
HOMEBREW_DECKS.forEach(d => PRESET_DECKS.push(Object.assign({ format: 'standard', level: d.theme, home: true }, d)));
