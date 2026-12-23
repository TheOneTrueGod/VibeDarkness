---
name: map-doodads
description: Drawing and placing Minion Battles map doodads (furniture, shelves, tables, rugs, banners, floor markings). Use when adding doodad art or furnishing a mission's rooms, or when a table, shelf or other repeating piece looks cut off at its ends.
---

# Map Doodads

**See `app/js/games/minion_battles/game/doodads/AGENTS.md` for the full guide.**

The rule most often missed: a repeating element is composed of a **center** piece, which tiles with itself, and a **cap** piece, which closes each end. Draw both from the start and lay the run with `doodadRun`; a row of bare centers ends abruptly.

Check the result in the Mission Furnishings Storybook entry (link in the guide), including where runs turn or meet.
