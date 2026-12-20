// Preset decks, ladder opponents, and the card pool names.
// Basic lands are auto-filled for 60-card decks (see Decks.fillBasics).
window.PRESET_DECKS = [
  {
    id: 'monster-mash', name: 'Monster Mash', format: 'standard', colors: 'GW', level: 'Beginner',
    blurb: 'Big honest creatures and a few tricks. The perfect first deck.',
    ygo: 'Think of a classic "Beatdown" deck: summon big monsters, attack, repeat.',
    lands: 24,
    cards: [[4,'Grizzly Bears'],[4,'Savannah Lions'],[4,'Centaur Courser'],[4,'Siege Mastodon'],[3,'Craw Wurm'],[3,'Giant Spider'],[3,'Serra Angel'],[3,'Giant Growth'],[3,'Pacifism'],[3,'Watchwolf'],[2,'Colossal Dreadmaw']]
  },
  {
    id: 'goblin-blitz', name: 'Goblin Blitz', format: 'standard', colors: 'RW', level: 'Easy',
    blurb: 'Fast, cheap attackers backed by burn spells. Win before they set up.',
    ygo: 'Like a "Burn / Direct Damage" deck (Hinotama, Ookazi) mixed with fast beaters.',
    lands: 22,
    cards: [[4,'Monastery Swiftspear'],[4,'Savannah Lions'],[4,'Raging Goblin'],[4,'Goblin Guide'],[3,'Youthful Knight'],[2,'Serra Angel'],[4,'Lightning Bolt'],[4,'Lightning Helix'],[3,'Shock'],[3,'Raise the Alarm'],[3,'Honor of the Pure']]
  },
  {
    id: 'sky-sentinels', name: 'Sky Sentinels', format: 'standard', colors: 'WU', level: 'Medium',
    blurb: 'Flyers that soar over blockers, protected by counterspells.',
    ygo: 'Your monsters can only be blocked by other flyers — like attacking around their whole field.',
    lands: 24,
    cards: [[4,'Suntail Hawk'],[3,"Healer's Hawk"],[4,'Wind Drake'],[3,'Cloudkin Seer'],[3,'Pegasus Courser'],[3,'Serra Angel'],[2,'Seraph of Dawn'],[2,'Mahamoti Djinn'],[4,'Counterspell'],[3,'Pacifism'],[3,'Glorious Anthem'],[2,'Unsummon']]
  },
  {
    id: 'wild-stampede', name: 'Wild Stampede', format: 'standard', colors: 'GR', level: 'Easy',
    blurb: 'Mana elves into huge tramplers. Pump spells finish the job.',
    ygo: 'Ramp is like getting extra Tributes for free so your big monsters come out early.',
    lands: 24,
    cards: [[4,'Llanowar Elves'],[4,'Grizzly Bears'],[3,'Kalonian Tusker'],[4,'Centaur Courser'],[3,'Charging Monstrosaur'],[2,'Colossal Dreadmaw'],[3,'Leatherback Baloth'],[4,'Giant Growth'],[3,'Rampant Growth'],[3,'Lightning Strike'],[3,'Rabid Bite']]
  },
  {
    id: 'grave-robbers', name: 'Grave Robbers', format: 'standard', colors: 'BG', level: 'Medium',
    blurb: 'Kill their monsters, then bring yours back from the graveyard.',
    ygo: 'A Monster Reborn / Call of the Haunted deck — the graveyard is a second hand.',
    lands: 24,
    cards: [[4,'Elvish Visionary'],[3,'Typhoid Rats'],[3,'Gravedigger'],[3,'Eternal Witness'],[2,'Ravenous Chupacabra'],[2,'Pelakka Wurm'],[2,'Sengir Vampire'],[2,'Sakura-Tribe Elder'],[4,'Doom Blade'],[3,'Raise Dead'],[3,'Mind Rot'],[3,'Putrefy'],[2,'Zombify']]
  },
  {
    id: 'mind-games', name: 'Mind Games', format: 'standard', colors: 'UB', level: 'Hard',
    blurb: 'Counter, kill, and draw. Win late with flyers once they are out of gas.',
    ygo: 'A "Control" deck: Solemn Judgment, Magic Jammer and Pot of Greed in MTG form.',
    lands: 24,
    cards: [[4,'Counterspell'],[3,'Essence Scatter'],[3,'Murder'],[3,'Doom Blade'],[3,'Sign in Blood'],[3,'Divination'],[2,'Damnation'],[3,"Man-o'-War"],[2,'Vampire Nighthawk'],[2,'Mulldrifter'],[2,'Sengir Vampire'],[2,'Air Elemental'],[2,'Phyrexian Arena'],[2,'Mind Rot']]
  },
  {
    id: 'inferno-pact', name: 'Inferno Pact', format: 'standard', colors: 'BR', level: 'Medium',
    blurb: 'Aggressive creatures, removal and life-drain. Every death hurts them.',
    ygo: 'Burn + Removal. Like Tremendous Fire with Fissure backup.',
    lands: 24,
    cards: [[4,'Child of Night'],[4,'Raging Goblin'],[4,'Viashino Pyromancer'],[3,'Blood Artist'],[3,'Mogg Fanatic'],[3,'Prodigal Pyromancer'],[2,'Shivan Dragon'],[4,'Lightning Bolt'],[3,'Terminate'],[3,'Sign in Blood'],[3,'Searing Spear']]
  },
  {
    id: 'kaleidoscope', name: 'Kaleidoscope Pile', format: 'standard', colors: 'WBRG', level: 'Hard',
    blurb: 'A four-color mix of the best cards from each color. Fixing lands make it work.',
    ygo: 'A "Goat Control"-style pile of the strongest individual cards.',
    lands: 24, nonbasic: [[4,'Evolving Wilds'],[2,'Terramorphic Expanse']],
    cards: [[3,'Llanowar Elves'],[3,'Rampant Growth'],[3,'Cultivate'],[3,'Watchwolf'],[3,'Woolly Thoctar'],[2,'Baneslayer Angel'],[2,'Thragtusk'],[3,'Lightning Helix'],[3,'Putrefy'],[3,'Maelstrom Pulse'],[3,'Kitchen Finks'],[2,'Eternal Witness'],[3,'Vindicate']]
  },
  {
    id: 'dragons-hoard', name: "Dragon's Hoard", format: 'standard', colors: 'RG', level: 'Hard',
    blurb: 'Ramp hard, burn early threats, then slam dragons.',
    ygo: 'Like summoning Blue-Eyes on turn 3 because your elves "tributed" for you.',
    lands: 24,
    cards: [[4,'Llanowar Elves'],[4,'Elvish Mystic'],[3,'Sakura-Tribe Elder'],[3,'Rampant Growth'],[3,'Shivan Dragon'],[2,'Thundermaw Hellkite'],[2,'Inferno Titan'],[3,'Flame Slash'],[3,'Incinerate'],[3,'Harmonize'],[2,'Craw Wurm'],[4,'Fireball']]
  },
  {
    id: 'revival-trance', name: 'Revival Trance', format: 'commander', colors: 'WBR', level: 'Precon',
    commander: 'Terra, Herald of Hope',
    blurb: 'Your Final Fantasy VI precon. Mill, reanimate, and revive your heroes.',
    ygo: 'A Monster Reborn deck led by a Deck Master (Terra) who can be summoned again and again.',
    cards: [[1,"Stitcher's Supplier"],[1,"Banon, the Returners' Leader"],[1,'Gau, Feral Youth'],[1,'Millikin'],[1,'Priest of Fell Rites'],[1,'Locke, Treasure Hunter'],[1,'Mog, Moogle Warrior'],[1,'Morbid Opportunist'],[1,'Setzer, Wandering Gambler'],[1,'Shadow, Mysterious Assassin'],[1,'Strago and Relm'],[1,'The Warring Triad'],[1,'Anger'],[1,'Celes, Rune Knight'],[1,'Edgar, Master Machinist'],[1,'Gogo, Mysterious Mime'],[1,"Interceptor, Shadow's Hound"],[1,'Palace Jailer'],[1,'Pitiless Plunderer'],[1,'Siegfried, Famed Swordsman'],[1,'Solemn Simulacrum'],[1,'Summon: Esper Valigarmanda'],[1,'Archfiend of Depravity'],[1,'General Leo Cristophe'],[1,'Sabin, Master Monk'],[1,'Combustible Gearhulk'],[1,'Flayer of the Hatebound'],[1,'Ruin Grinder'],[1,'Sun Titan'],[1,'Umaro, Raging Yeti'],[1,'Angel of the Ruins'],[1,'Cyan, Vengeful Samurai'],[1,'Kefka, Dancing Mad'],[1,'Meteor Golem'],[1,'Sepulchral Primordial'],
      [1,'Bedevil'],[1,'Crackling Doom'],[1,'Laughing Mad'],[1,'Mortify'],[1,'Big Score'],[1,'Espers to Magicite'],
      [1,'Reanimate'],[1,"Night's Whisper"],[1,'Stitch Together'],[1,'Legions to Ashes'],[1,'Snort'],[1,'Tragic Arrogance'],[1,'Rejoin the Fight'],[1,'Ruinous Ultimatum'],[1,'Rise of the Dark Realms'],
      [1,'Phoenix Down'],[1,'Sol Ring'],[1,"Wayfarer's Bauble"],[1,'Arcane Signet'],[1,'Coin of Fate'],[1,'Key to the City'],[1,'Mind Stone'],[1,'Swiftfoot Boots'],[1,'Talisman of Conviction'],[1,'Talisman of Indulgence'],[1,"Commander's Sphere"],[1,'The Falcon, Airship Restored'],
      [1,'Ash Barrens'],[1,'Battlefield Forge'],[1,'Clifftop Retreat'],[1,'Command Tower'],[1,'Demolition Field'],[1,'Desolate Mire'],[1,'Dragonskull Summit'],[1,'Evolving Wilds'],[1,'Exotic Orchard'],[1,'Fetid Heath'],[1,'Foreboding Ruins'],[1,'Furycalm Snarl'],[1,'Geothermal Bog'],[1,'Graven Cairns'],[1,'High Market'],[1,'Isolated Chapel'],[3,'Mountain'],[1,'Nomad Outpost'],[1,'Path of Ancestry'],[4,'Plains'],[1,"Rogue's Passage"],[1,'Rugged Prairie'],[1,'Sacred Peaks'],[1,'Shadowblood Ridge'],[1,'Shineshadow Snarl'],[1,'Smoldering Marsh'],[1,'Sulfurous Springs'],[1,'Sunlit Marsh'],[1,'Sunscorched Divide'],[3,'Swamp']]
  },
  {
    id: 'real-revival-trance', name: 'Real Revival Trance', format: 'commander', colors: 'WBR', level: 'Upgraded',
    commander: 'Terra, Herald of Hope',
    blurb: 'Your upgraded paper Revival Trance — the exact 100 cards you own.',
    ygo: 'Monster Reborn on steroids: mill your best monsters, then bring them all back.',
    cards: [[1,"Stitcher's Supplier"],[1,"Banon, the Returners' Leader"],[1,"Key to the City"],[1,"Millikin"],[1,"Priest of Fell Rites"],[1,"Locke, Treasure Hunter"],[1,"Madame Hydra, Reanimated"],[1,"Morbid Opportunist"],[1,"Too Evil to Stay Dead"],[1,"Shadow, Mysterious Assassin"],[1,"Prophesied End"],[1,"The Warring Triad"],[1,"Ultimo, Civilization's End"],[1,"Celes, Rune Knight"],[1,"Edgar, Master Machinist"],[1,"M.O.D.O.K."],[1,"Interceptor, Shadow's Hound"],[1,"Palace Jailer"],[1,"Pitiless Plunderer"],[1,"Siegfried, Famed Swordsman"],[1,"Solemn Simulacrum"],[1,"Summon: Esper Valigarmanda"],[1,"Archfiend of Depravity"],[1,"General Leo Cristophe"],[1,"Sabin, Master Monk"],[1,"Combustible Gearhulk"],[1,"Flayer of the Hatebound"],[1,"Thor, God of Thunder"],[1,"Sun Titan"],[1,"H.E.R.B.I.E. Scout Unit"],[1,"Angel of the Ruins"],[1,"Cyan, Vengeful Samurai"],[1,"Kefka, Dancing Mad"],[1,"Meteor Golem"],[1,"Sepulchral Primordial"],[1,"Bedevil"],[1,"Crackling Doom"],[1,"Laughing Mad"],[1,"Mortify"],[1,"Fateshaper Aspirant"],[1,"Espers to Magicite"],[1,"Reanimate"],[1,"Night's Whisper"],[1,"Stitch Together"],[1,"Legions to Ashes"],[1,"Your Fate Ends Here"],[1,"Hour of Defeat"],[1,"Rejoin the Fight"],[1,"Ruinous Ultimatum"],[1,"Rise of the Dark Realms"],[1,"Phoenix Down"],[1,"Sol Ring"],[1,"Big Score"],[1,"Arcane Signet"],[1,"Zombify"],[1,"Kingpin's Enforcers"],[1,"Mind Stone"],[1,"Swiftfoot Boots"],[1,"Talisman of Conviction"],[1,"Talisman of Indulgence"],[1,"Commander's Sphere"],[1,"The Falcon, Airship Restored"],[1,"Ash Barrens"],[1,"Battlefield Forge"],[1,"Clifftop Retreat"],[1,"Command Tower"],[1,"Demolition Field"],[1,"Desolate Mire"],[1,"Dragonskull Summit"],[1,"Evolving Wilds"],[1,"Exotic Orchard"],[1,"Fetid Heath"],[1,"Foreboding Ruins"],[1,"Furycalm Snarl"],[1,"Geothermal Bog"],[1,"Graven Cairns"],[1,"High Market"],[1,"Isolated Chapel"],[2,"Mountain"],[1,"Surveillance Room"],[1,"Nomad Outpost"],[1,"Path of Ancestry"],[3,"Plains"],[1,"Rogue's Passage"],[1,"Rugged Prairie"],[1,"Sacred Peaks"],[1,"Shadowblood Ridge"],[1,"Shineshadow Snarl"],[1,"Smoldering Marsh"],[1,"Sulfurous Springs"],[1,"Sunlit Marsh"],[1,"Sunscorched Divide"],[4,"Swamp"]]
  },
  {
    id: 'revival-trance-starter', name: 'Revival Trance + Starter Kit', format: 'commander', colors: 'WBR', level: 'Upgraded',
    commander: 'Terra, Herald of Hope',
    blurb: 'Your Real Revival Trance with 7 swaps from the FINAL FANTASY starter decks (Sephiroth and Cloud): more cheap removal, a death-drain engine, and cheap creatures Terra can keep reviving.',
    ygo: 'Same Monster Reborn plan, with more "destroy 1 monster" traps and monsters that pay you when they go to the graveyard.',
    swaps: [["Espers to Magicite","Sephiroth's Intervention"],["Rejoin the Fight","Deadly Embrace"],["The Falcon, Airship Restored","Shinra Reinforcements"],["Commander's Sphere","White Auracite"],["Fateshaper Aspirant","G'raha Tia"],["Summon: Esper Valigarmanda","Al Bhed Salvagers"],["Plains","Rabanastre, Royal City"]],
    cards: [[1,"Stitcher's Supplier"],[1,"Banon, the Returners' Leader"],[1,"Key to the City"],[1,"Millikin"],[1,"Priest of Fell Rites"],[1,"Locke, Treasure Hunter"],[1,"Madame Hydra, Reanimated"],[1,"Morbid Opportunist"],[1,"Too Evil to Stay Dead"],[1,"Shadow, Mysterious Assassin"],[1,"Prophesied End"],[1,"The Warring Triad"],[1,"Ultimo, Civilization's End"],[1,"Celes, Rune Knight"],[1,"Edgar, Master Machinist"],[1,"M.O.D.O.K."],[1,"Interceptor, Shadow's Hound"],[1,"Palace Jailer"],[1,"Pitiless Plunderer"],[1,"Siegfried, Famed Swordsman"],[1,"Solemn Simulacrum"],[1,"Al Bhed Salvagers"],[1,"Archfiend of Depravity"],[1,"General Leo Cristophe"],[1,"Sabin, Master Monk"],[1,"Combustible Gearhulk"],[1,"Flayer of the Hatebound"],[1,"Thor, God of Thunder"],[1,"Sun Titan"],[1,"H.E.R.B.I.E. Scout Unit"],[1,"Angel of the Ruins"],[1,"Cyan, Vengeful Samurai"],[1,"Kefka, Dancing Mad"],[1,"Meteor Golem"],[1,"Sepulchral Primordial"],[1,"Bedevil"],[1,"Crackling Doom"],[1,"Laughing Mad"],[1,"Mortify"],[1,"G'raha Tia"],[1,"Sephiroth's Intervention"],[1,"Reanimate"],[1,"Night's Whisper"],[1,"Stitch Together"],[1,"Legions to Ashes"],[1,"Your Fate Ends Here"],[1,"Hour of Defeat"],[1,"Deadly Embrace"],[1,"Ruinous Ultimatum"],[1,"Rise of the Dark Realms"],[1,"Phoenix Down"],[1,"Sol Ring"],[1,"Big Score"],[1,"Arcane Signet"],[1,"Zombify"],[1,"Kingpin's Enforcers"],[1,"Mind Stone"],[1,"Swiftfoot Boots"],[1,"Talisman of Conviction"],[1,"Talisman of Indulgence"],[1,"White Auracite"],[1,"Shinra Reinforcements"],[1,"Ash Barrens"],[1,"Battlefield Forge"],[1,"Clifftop Retreat"],[1,"Command Tower"],[1,"Demolition Field"],[1,"Desolate Mire"],[1,"Dragonskull Summit"],[1,"Evolving Wilds"],[1,"Exotic Orchard"],[1,"Fetid Heath"],[1,"Foreboding Ruins"],[1,"Furycalm Snarl"],[1,"Geothermal Bog"],[1,"Graven Cairns"],[1,"High Market"],[1,"Isolated Chapel"],[2,"Mountain"],[1,"Surveillance Room"],[1,"Nomad Outpost"],[1,"Path of Ancestry"],[2,"Plains"],[1,"Rabanastre, Royal City"],[1,"Rogue's Passage"],[1,"Rugged Prairie"],[1,"Sacred Peaks"],[1,"Shadowblood Ridge"],[1,"Shineshadow Snarl"],[1,"Smoldering Marsh"],[1,"Sulfurous Springs"],[1,"Sunlit Marsh"],[1,"Sunscorched Divide"],[4,"Swamp"]]
  },

  // ---- FINAL FANTASY decks: originals and our changes. Cards go to Revival Trance first, then Limit Break, then the starter decks. ----
  {
    id: "limit-break",
    name: "Limit Break (Original)",
    format: "commander",
    colors: "WRG",
    level: "Original",
    commander: "Cloud, Ex-SOLDIER",
    blurb: "The untouched FINAL FANTASY VII Commander deck, exactly as it comes in the box. Cloud draws cards for every equipped attacker.",
    ygo: "An Equip Spell deck: stack them on your ace monster, and every equipped attacker draws you a card.",
    cards: [[1,"Tifa, Martial Artist"],[1,"Cid, Freeflier Pilot"],[1,"Cloud's Limit Break"],[1,"Elena, Turk Recruit"],[1,"Heidegger, Shinra Executive"],[1,"Helitrooper"],[1,"SOLDIER Military Program"],[1,"Ultimate Magic: Holy"],[1,"Avalanche of Sector 7"],[1,"Cait Sith, Fortune Teller"],[1,"Summon: Kujata"],[1,"Ultimate Magic: Meteor"],[1,"Vincent, Vengeful Atoner"],[1,"Yuffie, Materia Hunter"],[1,"Bugenhagen, Wise Elder"],[1,"Lifestream's Blessing"],[1,"Professor Hojo"],[1,"Summoning Materia"],[1,"Aerith, Last Ancient"],[1,"Barret, Avalanche Leader"],[1,"Red XIII, Proud Warrior"],[1,"Sephiroth, Fallen Hero"],[1,"Conformer Shuriken"],[1,"Wrecking Ball Arm"],[1,"Austere Command"],[1,"Bastion Protector"],[1,"Bronze Guardian"],[1,"Clever Concealment"],[1,"Puresteel Paladin"],[1,"Unfinished Business"],[1,"Vanquish the Horde"],[1,"Chaos Warp"],[1,"Hellkite Tyrant"],[1,"Professional Face-Breaker"],[1,"Decimate"],[1,"Armory Automaton"],[1,"Champion's Helm"],[1,"Conqueror's Flail"],[1,"Darksteel Plate"],[1,"Inspiring Statuary"],[1,"Sword of the Animist"],[1,"Battlefield Forge"],[1,"Bonders' Enclave"],[1,"Brushland"],[1,"Canopy Vista"],[1,"Cinder Glade"],[1,"Clifftop Retreat"],[1,"Exotic Orchard"],[1,"Fire-Lit Thicket"],[1,"Fortified Village"],[1,"Furycalm Snarl"],[1,"Game Trail"],[1,"Mossfire Valley"],[1,"Rootbound Crag"],[1,"Rugged Prairie"],[1,"Scavenger Grounds"],[1,"Slayers' Stronghold"],[1,"Spire of Industry"],[1,"Sungrass Prairie"],[1,"Sunpetal Grove"],[1,"Sunscorched Divide"],[1,"Zack Fair"],[1,"Barret Wallace"],[1,"Dispatch"],[1,"Secret Rendezvous"],[1,"Furious Rise"],[1,"Vandalblast"],[1,"Cultivate"],[1,"Harmonize"],[1,"Nature's Lore"],[1,"Rampant Growth"],[1,"Behemoth Sledge"],[1,"Arcane Signet"],[1,"Colossus Hammer"],[1,"Explorer's Scope"],[1,"Hero's Blade"],[1,"Hero's Heirloom"],[1,"Lightning Greaves"],[1,"Mask of Memory"],[1,"Skullclamp"],[1,"Sol Ring"],[1,"Trailblazer's Boots"],[1,"Ash Barrens"],[1,"Evolving Wilds"],[1,"Jungle Shrine"],[1,"Path of Ancestry"],[1,"Radiant Grove"],[1,"Sacred Peaks"],[1,"Wooded Ridgeline"],[1,"Command Tower"],[3,"Mountain"],[3,"Forest"],[3,"Plains"]]
  },
  {
    id: "limit-break-upgraded",
    name: "Limit Break (Upgraded)",
    format: "commander",
    colors: "WRG",
    level: "Upgraded",
    commander: "Cloud, Ex-SOLDIER",
    blurb: "Limit Break with our 13 swaps: cheaper equipment, stronger equipped creatures and cheap removal instead of board wipes.",
    ygo: "The same Equip Spell plan with cheaper equips and bigger beatsticks.",
    swaps: [["Avalanche of Sector 7","Adelbert Steiner"],["Secret Rendezvous","Danitha, Sword of Hope"],["Trailblazer's Boots","Samurai's Katana"],["Vanquish the Horde","Ultima Weapon"],["Decimate","Wrath of the Bloodmane"],["Inspiring Statuary","Experimental Armor"],["Ultimate Magic: Meteor","Beatrix, Loyal General"],["Austere Command","Memory Trap"],["Clever Concealment","Giantfall"],["Explorer's Scope","Vibranium Energy Daggers"],["Bronze Guardian","Hulk, Bruce Banner"],["Conformer Shuriken","Patriot, Young Avenger"],["Furious Rise","Medic's Kitesail"]],
    cards: [[1,"Tifa, Martial Artist"],[1,"Cid, Freeflier Pilot"],[1,"Cloud's Limit Break"],[1,"Elena, Turk Recruit"],[1,"Heidegger, Shinra Executive"],[1,"Helitrooper"],[1,"SOLDIER Military Program"],[1,"Ultimate Magic: Holy"],[1,"Cait Sith, Fortune Teller"],[1,"Summon: Kujata"],[1,"Vincent, Vengeful Atoner"],[1,"Yuffie, Materia Hunter"],[1,"Bugenhagen, Wise Elder"],[1,"Lifestream's Blessing"],[1,"Professor Hojo"],[1,"Summoning Materia"],[1,"Aerith, Last Ancient"],[1,"Barret, Avalanche Leader"],[1,"Red XIII, Proud Warrior"],[1,"Sephiroth, Fallen Hero"],[1,"Wrecking Ball Arm"],[1,"Bastion Protector"],[1,"Puresteel Paladin"],[1,"Unfinished Business"],[1,"Chaos Warp"],[1,"Hellkite Tyrant"],[1,"Professional Face-Breaker"],[1,"Armory Automaton"],[1,"Champion's Helm"],[1,"Conqueror's Flail"],[1,"Darksteel Plate"],[1,"Sword of the Animist"],[1,"Battlefield Forge"],[1,"Bonders' Enclave"],[1,"Brushland"],[1,"Canopy Vista"],[1,"Cinder Glade"],[1,"Clifftop Retreat"],[1,"Exotic Orchard"],[1,"Fire-Lit Thicket"],[1,"Fortified Village"],[1,"Furycalm Snarl"],[1,"Game Trail"],[1,"Mossfire Valley"],[1,"Rootbound Crag"],[1,"Rugged Prairie"],[1,"Scavenger Grounds"],[1,"Slayers' Stronghold"],[1,"Spire of Industry"],[1,"Sungrass Prairie"],[1,"Sunpetal Grove"],[1,"Sunscorched Divide"],[1,"Zack Fair"],[1,"Barret Wallace"],[1,"Dispatch"],[1,"Vandalblast"],[1,"Cultivate"],[1,"Harmonize"],[1,"Nature's Lore"],[1,"Rampant Growth"],[1,"Behemoth Sledge"],[1,"Arcane Signet"],[1,"Colossus Hammer"],[1,"Hero's Blade"],[1,"Hero's Heirloom"],[1,"Lightning Greaves"],[1,"Mask of Memory"],[1,"Skullclamp"],[1,"Sol Ring"],[1,"Ash Barrens"],[1,"Evolving Wilds"],[1,"Jungle Shrine"],[1,"Path of Ancestry"],[1,"Radiant Grove"],[1,"Sacred Peaks"],[1,"Wooded Ridgeline"],[1,"Command Tower"],[1,"Adelbert Steiner"],[1,"Danitha, Sword of Hope"],[1,"Samurai's Katana"],[1,"Ultima Weapon"],[1,"Wrath of the Bloodmane"],[1,"Experimental Armor"],[1,"Beatrix, Loyal General"],[1,"Memory Trap"],[1,"Giantfall"],[1,"Vibranium Energy Daggers"],[1,"Hulk, Bruce Banner"],[1,"Patriot, Young Avenger"],[1,"Medic's Kitesail"],[3,"Mountain"],[3,"Forest"],[3,"Plains"]]
  },
  {
    id: "cloud-starter",
    name: "Cloud Starter (Original)",
    format: "standard",
    exact: true,
    colors: "WR",
    level: "Original",
    blurb: "The untouched red-white starter deck with Cloud, Planet’s Champion. Equipment that brings its own Hero token, and Cloud hits twice while equipped.",
    ygo: "Equip Spells that Special Summon their own monster.",
    cards: [[1,"Cloud, Planet's Champion"],[2,"Cloudbound Moogle"],[2,"Coeurl"],[4,"Dwarven Castle Guard"],[2,"Fate of the Sun-Cryst"],[2,"Slash of Light"],[2,"White Auracite"],[1,"White Mage's Staff"],[1,"Adelbert Steiner"],[1,"The Crystal's Chosen"],[1,"Dragoon's Lance"],[1,"G'raha Tia"],[1,"Rosa, Resolute White Mage"],[1,"Beatrix, Loyal General"],[3,"Item Shopkeep"],[2,"Warrior's Sword"],[1,"Suplex"],[1,"Freya Crescent"],[2,"Samurai's Katana"],[1,"Barret Wallace"],[1,"Lightning, Security Sergeant"],[1,"Judgment Bolt"],[1,"Ultima Weapon"],[4,"Rabanastre, Royal City"],[13,"Plains"],[8,"Mountain"]]
  },
  {
    id: "cloud-starter-upgraded",
    name: "Cloud Starter (Upgraded)",
    format: "standard",
    exact: true,
    colors: "WR",
    level: "Upgraded",
    blurb: "The Cloud starter after Revival Trance and Limit Break took their picks: 7 replacements for the cards they use, plus 4 upgrades. More flyers and cheap removal.",
    ygo: "Same Equip Spell plan, with flyers on top and cheaper \"destroy 1 monster\" cards.",
    swaps: [["White Auracite","Your Fate Ends Here"],["G'raha Tia","Danitha, Sword of Hope"],["Rabanastre, Royal City","Asgardian Citadel"],["Adelbert Steiner","Agent of Atlas"],["Samurai's Katana","Vibranium Energy Daggers"],["Ultima Weapon","Iron Man, Tony Stark"],["Beatrix, Loyal General","Captain America, Steve Rogers"],["Suplex","Lightning Strike"],["The Crystal's Chosen","The Falcon, Sam Wilson"],["Fate of the Sun-Cryst","Repulsor Rays"],["Item Shopkeep","Hawkeye's Bow"]],
    cards: [[1,"Cloud, Planet's Champion"],[2,"Cloudbound Moogle"],[2,"Coeurl"],[4,"Dwarven Castle Guard"],[1,"Fate of the Sun-Cryst"],[2,"Slash of Light"],[1,"White Auracite"],[1,"White Mage's Staff"],[1,"Dragoon's Lance"],[1,"Rosa, Resolute White Mage"],[2,"Item Shopkeep"],[2,"Warrior's Sword"],[1,"Freya Crescent"],[1,"Samurai's Katana"],[1,"Barret Wallace"],[1,"Lightning, Security Sergeant"],[1,"Judgment Bolt"],[3,"Rabanastre, Royal City"],[1,"Your Fate Ends Here"],[1,"Danitha, Sword of Hope"],[1,"Asgardian Citadel"],[1,"Agent of Atlas"],[1,"Vibranium Energy Daggers"],[1,"Iron Man, Tony Stark"],[1,"Captain America, Steve Rogers"],[1,"Lightning Strike"],[1,"The Falcon, Sam Wilson"],[1,"Repulsor Rays"],[1,"Hawkeye's Bow"],[13,"Plains"],[8,"Mountain"]]
  },
  {
    id: "sephiroth-starter",
    name: "Sephiroth Starter (Original)",
    format: "standard",
    exact: true,
    colors: "UB",
    level: "Original",
    blurb: "The untouched blue-black starter deck with Sephiroth, Planet’s Heir. Removal and value creatures, then Sephiroth shrinks their whole board.",
    ygo: "Destroy their monsters one by one, then drop a boss that weakens the rest.",
    cards: [[1,"Sephiroth, Planet's Heir"],[1,"Sahagin"],[3,"Il Mheg Pixie"],[2,"Retrieve the Esper"],[2,"Dreams of Laguna"],[1,"Relm's Sketching"],[1,"Ultimecia, Temporal Threat"],[4,"Undercity Dire Rat"],[3,"Shinra Reinforcements"],[3,"Sephiroth's Intervention"],[3,"Shambling Cie'th"],[3,"Al Bhed Salvagers"],[2,"Overkill"],[2,"Evil Reawakened"],[1,"Seymour Flux"],[1,"Deadly Embrace"],[1,"Xande, Dark Mage"],[1,"Magitek Scythe"],[4,"Treno, Dark City"],[9,"Island"],[12,"Swamp"]]
  },
  {
    id: "sephiroth-starter-updated",
    name: "Sephiroth Starter (Updated)",
    format: "standard",
    exact: true,
    colors: "UB",
    level: "Updated",
    blurb: "The Sephiroth starter with stand-ins for the 4 cards Revival Trance borrowed. No upgrades chosen yet.",
    ygo: "Same deck, with 4 similar cards filling the gaps.",
    swaps: [["Sephiroth's Intervention","Hour of Defeat"],["Deadly Embrace","Doom Blade"],["Shinra Reinforcements","Paramecia Coloniex"],["Al Bhed Salvagers","Screeching Soulbreaker"]],
    cards: [[1,"Sephiroth, Planet's Heir"],[1,"Sahagin"],[3,"Il Mheg Pixie"],[2,"Retrieve the Esper"],[2,"Dreams of Laguna"],[1,"Relm's Sketching"],[1,"Ultimecia, Temporal Threat"],[4,"Undercity Dire Rat"],[2,"Shinra Reinforcements"],[2,"Sephiroth's Intervention"],[3,"Shambling Cie'th"],[2,"Al Bhed Salvagers"],[2,"Overkill"],[2,"Evil Reawakened"],[1,"Seymour Flux"],[1,"Xande, Dark Mage"],[1,"Magitek Scythe"],[4,"Treno, Dark City"],[1,"Hour of Defeat"],[1,"Doom Blade"],[1,"Paramecia Coloniex"],[1,"Screeching Soulbreaker"],[9,"Island"],[12,"Swamp"]]
  }
];

// Commanders the AI (or you) can build generated decks around.
window.GENERATED_COMMANDERS = [
  { name: 'Krenko, Mob Boss', theme: 'Goblin swarm' },
  { name: 'Lyra Dawnbringer', theme: 'Angels in the sky' },
  { name: 'Sheoldred, the Apocalypse', theme: 'Black removal and drain' },
  { name: 'Niv-Mizzet, Parun', theme: 'Spells and card draw' },
  { name: 'Ghalta, Primal Hunger', theme: 'Huge green stompers' },
  { name: 'Prossh, Skyraider of Kher', theme: 'Jund tokens and sacrifice' },
  { name: 'Talrand, Sky Summoner', theme: 'Blue spell-slinging' },
  { name: 'Akroma, Angel of Wrath', theme: 'White keyword soup' }
];

// The ladder: difficulty goes up as you win. Original characters.
window.LADDER = [
  { id: 'l1', name: 'Pip the Apprentice', title: 'Village Novice', ai: 1, deck: 'monster-mash', avatar: '🧒', quote: 'I just summon my biggest monster. Is that how it works?' },
  { id: 'l2', name: 'Brakka Emberfist', title: 'Goblin Brawler', ai: 1, deck: 'goblin-blitz', avatar: '👺', quote: 'Smash first, think never!' },
  { id: 'l3', name: 'Thessaly Root', title: 'Grove Warden', ai: 2, deck: 'wild-stampede', avatar: '🧝', quote: 'The forest grows. So do my beasts.' },
  { id: 'l4', name: 'Captain Aerin', title: 'Sky Knight', ai: 2, deck: 'sky-sentinels', avatar: '🦅', quote: 'Your monsters can\'t touch the sky.' },
  { id: 'l5', name: 'Mortimer Vale', title: 'Gravekeeper', ai: 3, deck: 'grave-robbers', avatar: '💀', quote: 'Nothing stays dead in my graveyard.' },
  { id: 'l6', name: 'Lady Vex', title: 'Pact Duelist', ai: 3, deck: 'inferno-pact', avatar: '😈', quote: 'Every monster that falls feeds my flames.' },
  { id: 'l7', name: 'Professor Quill', title: 'Mind Mage', ai: 4, deck: 'mind-games', avatar: '🧙', quote: 'Your spell? Countered. Your monster? Gone.' },
  { id: 'l8', name: 'Ignis Rex', title: 'Dragon Lord', ai: 4, deck: 'dragons-hoard', avatar: '🐉', quote: 'Bow before the hoard.' },
  { id: 'l9', name: 'The Kaleidoscope', title: 'Grand Duelist', ai: 5, deck: 'kaleidoscope', avatar: '👑', quote: 'All colors. All power. All mine.' }
];

// Extra cards for the collection (in addition to everything in the decks above).
window.CARD_POOL_NAMES = [
  // White
  'Glory Seeker','Siege Mastodon','Silvercoat Lion','Elite Vanguard','Angel of Mercy','Divine Verdict','Disenchant','Path to Exile','Swords to Plowshares','Wrath of God','Day of Judgment','Lyra Dawnbringer','Baneslayer Angel',"Ajani's Pridemate",'Benalish Marshal','Wall of Omens','Attended Knight','Inspired Charge','Righteousness','Mesa Unicorn','Sungrace Pegasus','Akroma, Angel of Wrath','Archangel of Thune','Restoration Angel','Reya Dawnbringer',"Gideon's Lawkeeper",'Ajani Goldmane','Serra Avatar','Angelic Wall','Honor of the Pure','Raise the Alarm','Valorous Stance',
  // Blue
  'Cancel','Negate','Opt','Brainstorm','Frost Lynx','Phantom Warrior','Merfolk Looter','Aether Adept','Repulse','Exclude','Pestermite','Claustrophobia','Talrand, Sky Summoner','Sphinx of Jwar Isle','Think Twice','Archaeomancer','Inkwell Leviathan','Coral Merfolk','Dissolve','Vapor Snag','Sleep','Faerie Seer','Fog Bank','Serra Sphinx',
  // Black
  'Go for the Throat',"Hero's Downfall",'Dark Ritual','Duress','Gravedigger','Zulaport Cutthroat','Diabolic Edict','Royal Assassin','Read the Bones','Sheoldred, the Apocalypse','Gray Merchant of Asphodel','Massacre Wurm','Grave Titan','Dread Shade','Hypnotic Specter','Kokusho, the Evening Star','Demonic Tutor','Vampire Lacerator','Animate Dead','Unburial Rites','Cruel Edict','Bone Splinters','Vampire Interloper','Liliana of the Veil',
  // Red
  'Lava Axe','Volcanic Hammer','Goblin Fireslinger','Goblin Bombardment','Krenko, Mob Boss','Goblin King','Goblin Instigator','Goblin Matron','Brute Force',"Titan's Strength",'Pyroclasm','Hill Giant','Ember Hauler','Fire Elemental','Hellrider','Furnace Whelp','Dragon Hatchling','Act of Treason','Earth Elemental','Lightning Elemental','Goblin Piker','Stoke the Flames','Chandra, Torch of Defiance','Skirk Prospector',
  // Green
  'Kodama\'s Reach','Naturalize','Overrun','Prey Upon','Titanic Growth','Elvish Archdruid','Llanowar Visionary','Sylvan Caryatid','Beast Within','Plummet','Fog','Nessian Asp','Garruk Wildspeaker','Ghalta, Primal Hunger','Wall of Roots','Primeval Titan','Avenger of Zendikar','Craterhoof Behemoth','Wild Growth','Elvish Warrior','Lay of the Land','Explore','Garruk\'s Companion','Gigantosaurus',
  // Multicolor
  'Absorb','Anguished Unmaking','Electrolyze','Niv-Mizzet, Parun','Prossh, Skyraider of Kher','Dreadbore','Baleful Strix','Fleecemane Lion','Rhox War Monk','Rakdos Cackler','Boros Charm','Kolaghan\'s Command','Bloodbraid Elf','Sprouting Thrinax','Lightning Helix','Terminate','Mortify',
  // Artifacts
  'Lightning Greaves','Bonesplitter','Loxodon Warhammer','Gilded Lotus','Hedron Archive','Thought Vessel','Fellwar Stone','Burnished Hart','Ornithopter','Wurmcoil Engine','Skullclamp','Short Sword','Darksteel Colossus','Prophetic Prism','Mind Stone','Sol Ring','Arcane Signet',
  // Lands
  'Plains','Island','Swamp','Mountain','Forest','Wastes','Terramorphic Expanse','Evolving Wilds','Command Tower','Exotic Orchard','Path of Ancestry','Boros Garrison','Azorius Chancery','Golgari Rot Farm','Izzet Boilerworks','Rakdos Carnarium','Dimir Aqueduct','Gruul Turf','Selesnya Sanctuary','Orzhov Basilica','Simic Growth Chamber','Jungle Hollow','Bloodfell Caves','Swiftwater Cliffs','Scoured Barrens','Wind-Scarred Crag','Dismal Backwater','Rugged Highlands','Tranquil Cove','Thornwood Falls','Blossoming Sands','Savage Lands','Jund Panorama','Rogue\'s Passage','Reliquary Tower'
];
