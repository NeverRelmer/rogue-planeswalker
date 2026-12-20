# Rogue Planeswalker

A free, fan-made Magic: The Gathering roguelike deckbuilder. It runs in your browser on a computer or a phone. There is nothing to install.

Pick a hero, open booster packs, build a deck from what you pull, and fight your way through duels and bosses to the Champion. Win cards on the card wheel, buy relics from the merchant, fuse relics, and unlock new card backs and colours. A commander version is included, and there is a short "New to Magic" walkthrough for beginners.

## Play

**[▶ Play it now in your browser](https://neverrelmer.github.io/rogue-planeswalker/)**

Press **New Run** to start. Your progress is saved in your own browser.

Want a copy on your computer? Get the zip from the [latest release](https://github.com/NeverRelmer/rogue-planeswalker/releases/latest), unzip it and open the file inside.

On a phone, use **Add to Home Screen** in the browser menu to keep it like an app.

You need an internet connection, because the card pictures come from [Scryfall](https://scryfall.com).

## Folders

| Folder | What is in it |
| --- | --- |
| `index.html` | The page that starts the game |
| `css/` | Styles |
| `js/` | Game code: rules engine, computer opponent, duel table, run mode |
| `js/data/` | Cards, decks, boosters and the glossary |
| `assets/images/` | Menu and shop pictures |
| `assets/music/` | Music |
| `assets/icons/` | App icons |

## Put it online yourself

**GitHub Pages:** upload these files to a repository, then go to Settings → Pages, choose "Deploy from a branch", pick `main` and `/ (root)`, and save.

**itch.io:** zip the files with `index.html` at the top level of the zip, create a new project of the kind "HTML", and upload the zip.

## Credits

Rogue Planeswalker is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.

- Card data and card pictures: Scryfall
- Main menu picture: Flavio Greco Paglia © Wizards of the Coast
- Music (all CC0, from OpenGameArt.org): CodeManu, RandomMind, cynicmusic, Juhani Junkala (SubspaceAudio), Emma_MA and Cethiel
- Run structure inspired by the fan game Yu-Gi-Oh! Rogue Duelist by Thronior. No code or art from that game is used.
