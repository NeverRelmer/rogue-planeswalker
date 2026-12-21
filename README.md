# Rogue Planeswalker

**[▶ Play it in your browser](https://neverrelmer.github.io/rogue-planeswalker/)** · [Download a copy](https://github.com/NeverRelmer/rogue-planeswalker/releases/latest)

## Huge thanks to Rogue Duelist

This game wouldn't exist without [Yu-Gi-Oh! Rogue Duelist by Thronior](https://thronior.itch.io/ygo-rogue). I found it, played it a lot, and wanted a Magic version of it. The run layout, the card wheel, the shop, the relics, and picking a hero and building your deck as you go all come from that game.

Thronior came up with the idea and did the base work, so they deserve all the flowers for it. If you like this one, please go play Rogue Duelist too. No code or art was taken from it. It was the main thing I kept going back to as a reference.

## What it is

A Magic: The Gathering roguelike you can play in your browser on a computer or a phone. There's nothing to install.

You pick a hero, open packs, build a deck out of what you pull, and fight your way through duels and bosses to the Champion. Along the way you spin the card wheel, buy and fuse relics, and unlock card backs and colours. There's a Commander mode too, and a short "New to Magic" part if you've never played before.

## How it was made

I'll be honest, this is decently vibe coded. Most of it was made with AI (Claude), with some personal coding from me and a lot of playing and testing to make sure the cards do what they say. So there will be some bugs.

## Just for fun

This is purely for fun and not for profit. It's free and it always will be. No ads and nothing to buy.

## Complaints are welcome

If something is broken, a card doesn't do what it says, or something just bugs you, let me know. All complaints are welcome. You can [tell me here](https://github.com/NeverRelmer/rogue-planeswalker/issues).

## Playing it

- **Online:** open the [play link](https://neverrelmer.github.io/rogue-planeswalker/) and press **New Run**. Your progress saves in your own browser.
- **Offline copy:** grab the zip from the [latest release](https://github.com/NeverRelmer/rogue-planeswalker/releases/latest), unzip it and open the file inside.
- **On a phone:** use **Add to Home Screen** in your browser menu and it will sit on your phone like an app.

You do need internet, because the card pictures load from [Scryfall](https://scryfall.com).

## Credits

- **Rogue Duelist by Thronior:** the idea and the base work this whole game is built on.
- **Scryfall:** card data and card pictures.
- **Main menu picture:** Flavio Greco Paglia © Wizards of the Coast.
- **Music** (all CC0, from OpenGameArt.org): CodeManu, RandomMind, cynicmusic, Juhani Junkala (SubspaceAudio), Emma_MA and Cethiel.

Rogue Planeswalker is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.

## For anyone poking at the files

| Folder | What's in it |
| --- | --- |
| `index.html` | The page that starts the game |
| `css/` | Styles |
| `js/` | Game code: rules, computer opponent, duel table, run mode |
| `js/data/` | Cards, decks, boosters and the glossary |
| `assets/` | Pictures, music and app icons |

Want to host your own copy? On GitHub, upload the files to a repo, then Settings → Pages → "Deploy from a branch" → `main` and `/ (root)`. On itch.io, zip everything with `index.html` at the top, make an "HTML" project and upload the zip.
