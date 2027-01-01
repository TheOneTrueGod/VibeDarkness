# Torn shadows (`game/tornShadows/`)

Something of a hero's that is cut loose, has to be guarded, and is won back. While it is gone its owner deals less damage. A shadow is an intangible unit with the `tornShadow` component; it is not tied to any boss. The Fallen King's Sever is the first user.

| File (from `minion_battles/`) | Owns |
|---|---|
| `tornShadowOps.ts` | The only way a shadow is cut, bitten, comes home or is eaten, so the owner's weakness and the three count variables always fit. |
| `tornShadowLanding.ts` | Where a cut shadow comes down (never across a wall, always walkable for its owner) and where it may drift. |
| `game/units/components/tornShadow.ts`, `tornShadowHooks.ts` | The settings and state, and the per-tick rules: fly, drift, call hunters, be won back. |
| `buffs/ShadowlessBuff.ts` | The owner's weakness. |
| `game/units/unitAI/hunt/prey.ts` | `prefersPrey: 'tornShadow'`: hunters that go for a loose shadow first and bite it. |
| `game/GameRenderer/renderers/TornShadowRenderer.ts` | What is seen. |

## Rules

- For a new cut, call `forgetEatenShadows` once and then `tearShadow` for each hero. An eaten shadow's weakness lasts until then, or until the battle variable named in `TornShadowSettings.weakUntilRises` rises (a room number, say). That ends only the weakness: the counts go on until the next cut, and a shadow that is still loose keeps its rules.
- `tearShadow` can return null (owner down, no room): read the out variable, never expect one per hero.
- One per owner: a second cut replaces the first, which counts as neither home nor eaten.
- A unit used as a shadow has to be intangible, so it cannot be hit and does not keep a party from being defeated.
