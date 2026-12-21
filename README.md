# Rogue Planeswalker

**[▶ Play it in your browser](https://neverrelmer.github.io/rogue-planeswalker/)** · [Download a copy](https://github.com/NeverRelmer/rogue-planeswalker/releases/latest)

## First, the real credit goes to Rogue Duelist

This whole thing exists because I played [Yu-Gi-Oh! Rogue Duelist by Thronior](https://thronior.itch.io/ygo-rogue) and couldn't stop thinking "I want this, but for Magic."

The run structure, the card wheel, the shop and relics, the feel of picking a hero and scraping a deck together as you go: that's all their idea, and they did the hard work of figuring out that it's fun. I just tried to bring it over to Magic: The Gathering. If you like this at all, go play Rogue Duelist and give Thronior some love. It's the better game and it came first.

To be clear, no code or art was taken from Rogue Duelist. It's the inspiration and the reference I kept going back to, not a copy.

## What it is

A Magic roguelike you play in your browser, on a computer or a phone. Nothing to install.

You pick a hero, open packs, build a deck out of whatever you pull, and try to fight your way through duels and bosses up to the Champion. Along the way you spin the card wheel, buy relics, fuse them, and unlock card backs and colours. There's a commander mode too, and a short "New to Magic" bit if you've never played.

## How it was made (honestly)

I'll be upfront: this is pretty vibe coded. A lot of it was built with AI help (Claude), with me steering, testing, fixing things by hand and doing some of the coding myself. So there will be bugs, some cards that don't behave quite right, and probably the odd rules mistake.

## Not for profit

This is a fan project I made for fun. It's free, it always will be, and I'm not making a cent from it. No ads, no purchases, nothing.

## Complaints welcome

Seriously. If something's broken, a card does the wrong thing, the AI opponent does something dumb, or you just think something's annoying, tell me. Open an [issue](https://github.com/NeverRelmer/rogue-planeswalker/issues) and I'll take a look. I'd rather hear it than not.

## Playing it

- **Online:** just open the [play link](https://neverrelmer.github.io/rogue-planeswalker/) and press **New Run**. Your progress saves in your own browser.
- **Offline copy:** grab the zip from the [latest release](https://github.com/NeverRelmer/rogue-planeswalker/releases/latest), unzip it and open the file inside.
- **On a phone:** use **Add to Home Screen** in your browser menu and it'll sit there like an app.

You do need internet, because the card pictures load from [Scryfall](https://scryfall.com).

## Credits

- **Rogue Duelist by Thronior:** the idea, the structure and the inspiration for pretty much all of this.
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
