# game/shouts/

A **shout** is a word or a rune glyph that pops above a point, rises and fades. Render-only (`Effect`, type
`Shout`): no game state, no RNG.

| File | Purpose |
|------|---------|
| `shoutVfx.ts` | `spawnShoutVfx(engine, at, content, style, delaySec?)`, `ShoutContent`, `ShoutStyle` |
| `../effect_defs/shoutEffects.ts` | The painter |
| `../runes/runeGlyphs.ts` | Line art for runes 1-8 (pure data, shared with anything else that draws runes) |

- `at` is a point plus body radius and is copied, so a shout can outlive the unit that made it.
- `delaySec` uses `Effect.delay`: nothing is drawn before it passes. Use it to say several things in turn.
- `style.emphasis` is the bigger, longer look (a chess capture). Shouts hold at a pause plane.
- Chess move notation (`spawnBoardNotationVfx`) is a text shout.
