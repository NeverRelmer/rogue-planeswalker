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

## What's new

- **Pick cards from a pop-up.** Choosing a target, attacking and blocking now open a list of the cards you can pick. Press See the table to click them on the table instead, or turn the list off in Settings.
- **See anyone's table up close.** Click or tap a table to open it big, with every card easy to read. It's made for Commander games on a phone, and it works on your own table too.
- **Fixed creatures you couldn't click.** With a few lands out, some creatures would not let you click them. Your lands stay in a neat stack now too.
- **Cards keep their size.** They no longer shrink for a moment when you play something.
- **Easier to focus.** The table fades and blurs a little behind these pop-ups.

<details>
<summary>Older updates (1.0.3)</summary>

- **Sync your runs.** Open Sync on the main menu and sign in with a name and a password (no email needed). Your runs then follow you to any phone or computer that uses the play link. If two devices both changed, it asks which save to keep, and it never swaps saves in the middle of a duel.
- **Your save is safe as a Guest.** If you were already playing, everything you had is still there. You play as a Guest on that device until you sign in, and then your Guest save comes with you.
- **Move a save with a code.** No account? Get a short code on one device and type it on the other. It works once, for an hour.
- **Save text.** Copy your whole save as text and paste it somewhere else. This works in every copy of the game, even with no internet.
- **Every update in one list.** What's new in the game keeps all the past updates now. Tap one to open it.

</details>

<details>
<summary>Older updates (1.0.2)</summary>

- **The main menu is an open spell book now.** The menu is on the left page and the picture fills the right page. On a phone it turns into one page, with big buttons near the bottom so you can use it with one thumb.
- **The shop is way easier on a phone.** There are tabs at the top for Cards, Packs, Potion and Relics, so you aren't scrolling forever. The cards show two to a row, and Reroll, Edit deck and Leave stay at the bottom.
- **Bonus coins for good plays,** like Rogue Duelist does. Things like taking no damage, coming back from low life, a clean duel with no mistakes, or wiping out their board give you extra coins (✨). If you do the same one every duel it starts paying less, but skip it for a duel or two and it's worth full again. The "no mistakes" one uses the same move grading as the Battle Review.
- **Overheal.** You can heal past your normal life during a duel, and the extra shows in gold. After a duel you keep up to 5 over your normal life, plus 5 more for each boss you beat (25, then 30, then 35). In the endless part there's no limit. The enemies can overheal too.
- **Health looks like the shop's potion bottle,** so it's easy to tell what it is.
- **Life relics were redone** for the new rules, and there are two new ones: Chalice of Life and Phial of Galadriel.
- **Foils have their own odds in each place.** They're more likely after a boss than after a normal duel, but not every time.
- **Tapped lands stack** and the lands row keeps the same size.
- **Refreshing is safe.** The game updates itself to the newest version when you open or refresh it (never in the middle of a duel). Your run and progress also keep a backup copy. If you close the page in the middle of a duel, the duel starts over against the same opponent with the life you had.
- **A Credits screen** in the menu.

</details>

## Playing it

- **Online:** open the [play link](https://neverrelmer.github.io/rogue-planeswalker/) and press **New Run**. Your progress saves in your own browser, and you can sign in to keep it the same on all your devices.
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
