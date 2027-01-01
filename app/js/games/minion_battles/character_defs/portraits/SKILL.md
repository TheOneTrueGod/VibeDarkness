---
name: player-portraits
description: Style guide for drawing Minion Battles player character portraits (the pawn-shaped, colour-themed class figures a player picks for their hero), plus the files a new one needs. Use when creating, redrawing or reviewing a player portrait.
---

# Player Portraits

A portrait is a **pawn**: a round head on a blocky body, in flat colours over one themed gradient, dressed as a **character class** with its **weapon in hand**. It should read as a game piece, not an illustration.

Copy the closest finished one and redraw it. `paladin/`, `berserker/`, `lancer/` and `duelist/` are the reference set. `warrior/`, `ranger/`, `healer/`, `rogue/`, `mage/` and `necromancer/` are older and plainer: match their proportions, but the reference set's level of detail. `grifftin/` and `pink_orbs/` are personal portraits outside this style.

## Pick the concept first

Settle four things before drawing. Each must differ from every portrait already here:

1. **Class**: one word a player knows at once.
2. **Theme colour**: a hue nobody has. Compare the `bodyColor` in each `*/manifest.json`.
3. **Headwear**: the strongest cue at small sizes (hat, helmet, hood, hair, headband). Give it a silhouette of its own.
4. **Weapon**: a type nobody holds yet.

If two portraits could be confused as 40 px circles, change the headwear or the colour, not the small details.

## The canvas

`width="200" height="200" viewBox="0 0 200 200"`, with the background filling the whole square. Coordinates below are the shared skeleton. Small shifts for a bulkier or slighter figure are fine.

| Part | Shape | Where |
|------|-------|-------|
| Background | `rect`, vertical gradient, theme colour to a very dark shade of it | full canvas |
| Head | `circle`, r 25 (27-30 for a big character) | centre (100, 75) |
| Body | `rect`, 50 x 52, rx 5 (60 wide for a big character) | top edge at y 100 |
| Arms | `rect`, 20 x 10, rx 3, straight out to the sides | y 105, both sides of the body |
| Hands | `circle`, r 6-7, skin or glove colour | end of the arm, about y 110 |
| Eyes | two `circle`s, r 3, `#1a1a1a` | x 92 and 108, level with the head's centre |
| Mouth | one short curved stroke, width 1.5-2 | about 10 under the eyes |

There are no legs, nose or ears, and no neck: the body starts where the head ends.

**Keep everything that matters within 90 of the centre (100, 100).** Battle tokens and the dock's hero ring cut the square down to its inscribed circle, so the corners are lost. Character cards also trim a little off the top and bottom.

## Drawing rules

- **Flat fills, no outlines.** Shapes separate by colour alone. The background is the only gradient, apart from a soft radial glow for a magic user. A blade may have one darker half.
- **Simple shapes.** Rects, circles and short paths, roughly 20-30 in all. If a detail vanishes at 80 px, leave it out.
- **The body must stand out from the background.** Use a brighter tint of the theme colour, or a contrasting one (white, leather brown). A dark tint on the dark half of the gradient disappears.
- **Two or three accent colours**, repeated: the same gold on the hat band, buttons and belt ties the figure together.
- **Body detail**: one or two items that say the class, such as an emblem, a sash, a belt, a collar or a cape.
- **Vary skin tone, hair and face** across the set. One expression per character, made with the mouth, plus brows or facial hair if needed.

## The weapon

- Held upright in the hand on the **viewer's right**, drawn over the arm with the **hand on top of the grip**, so it is clearly held and not floating.
- Oversized. It runs from about head height to the bottom of the body, and its head or blade is big enough to name at 40 px.
- Clear of the head and hat: leave a gap of background between them. Move the weapon outward and lengthen the arm if they touch.
- The other side may balance it with a shield, cape, feather, ponytail or second weapon.

## Draw order

Background, things behind the figure (cape, ponytail), body, head, headwear, collar or scarf, weapon, hand, face. Draw the face after the headwear so a brim or helmet never covers the eyes.

## Files

One folder per portrait, named with its id. Nothing else needs registering: `../portraitLoader.ts` and `backend/PortraitCatalog.php` both find folders by their manifest.

- `portrait.svg`: the art. Start gradient ids with the portrait's id.
- `manifest.json`: the shape is `PortraitManifest` in `../portraitTypes.ts`. `bodyColor` is the gradient's top colour. Point `modelImage` at `portrait.svg`, so menus and battle share one file.
- `size` is **the hero's hitbox, not a drawing size**. Use `Medium`, the player default, so that a portrait stays a cosmetic choice.
- Without `allowedPlayerIds` every player can pick the portrait, and new starter characters can be given it at random.

Never rename or delete a folder that has shipped: saved characters store the portrait id.

## Check it

1. Open `/campaign/ideas/storybook/character-select?heroes=8`. It shows the first portraits in alphabetical order. If yours is further down, add names to `NAMES` in `characterSelectStory.tsx` to raise the limit.
2. Look at it beside its neighbours, then shrunk to about 40 px and cropped to a circle. The class, the weapon and the colour should still be clear.
3. Run `portraitLoader.test.ts`.
