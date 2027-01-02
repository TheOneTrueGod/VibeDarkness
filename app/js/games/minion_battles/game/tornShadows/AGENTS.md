# Torn shadows (`game/tornShadows/`)

Something of a hero's that is cut loose, has to be guarded, and is won back. While it is gone its owner deals less damage. A shadow is an intangible unit with the `tornShadow` component; it is not tied to any boss. The Fallen King's Sever is the first user.

| File (from `minion_battles/`) | Owns |
|---|---|
| `tornShadowOps.ts` | The only way a shadow is cut, bitten, comes home or is given back, so the owner's weakness and the two count variables always fit. |
| `tornShadowLanding.ts` | Where a cut shadow comes down (never across a wall, always walkable for its owner) and how it drifts back. |
| `game/units/components/tornShadow.ts`, `tornShadowHooks.ts` | The settings and state, and the per-tick rules: fly, drift, call hunters, be won back. |
| `buffs/ShadowlessBuff.ts` | The owner's weakness. |
| `game/units/unitAI/hunt/prey.ts` | `prefersPrey: 'tornShadow'`: hunters that go for a loose shadow first and bite it. |
| `game/GameRenderer/renderers/TornShadowRenderer.ts` | What is seen. |

## Rules

- For a new cut, call `startShadowCount` once and then `tearShadow` for each hero.
- A shadow is never eaten: it stays loose, and its owner weak, until it is won back. Two things end that early and do not count as come home: a new cut, and a rise of the battle variable named in `TornShadowSettings.freeWhenRises` (a room number, say), so nobody has to go back for it.
- `tearShadow` can return null (owner down, no room): read the out variable, never expect one per hero.
- Once it is down it drifts to its owner, round walls and pillars, until they can reach it where they stand. While the owner is down it goes to the nearest player of the team. With no way to them it stays put.
- It has to be guarded before it can be won back. With `guardSpeedNear` that goes quicker while any player of the team stands beside it, not only its owner.
- One per owner: a second cut replaces the first, which does not count as home.
- A bite uses up the biter and does no harm to the shadow. It can cost the owner life and max health (`TornShadowSettings.biteTakes`), wherever they stand. That is loss of life (`game/units/lifeLoss.ts`), not damage, and it can kill.
- A unit used as a shadow has to be intangible, so it cannot be hit and does not keep a party from being defeated.
