/**
 * Theme data: one theme per ability group with a research tree, plus `weapon`, `darkness` and `generic`
 * for trees that are not ability groups. Data module only; imports nothing from `card_defs/`.
 *
 * Non-Armory themes are primary-only and equal today's research-tree border colours, so their look is
 * unchanged. Give a theme a `secondary` only together with an audit of that group's archetype callers.
 */
import type { AbilityTheme } from './abilityTheme';

/** Quench (`docs/ideas/plans/0002_2026-10-29_armory-core-colours.md`). */
export const ARMORY_THEME: AbilityTheme = {
    id: 'armory',
    primary: '#4f6d8c',
    secondary: '#e7e5e4',
    font: '#000000',
    shadeFactor: 0.55,
};
/**
 * Storm: a bruised storm-cloud blue for mass (bodies, fills, research border) and an electric cyan for the
 * event (bolts, sparks, trails, Static). Dark navy research text on the cyan fill.
 */
export const STORM_THEME: AbilityTheme = {
    id: 'storm',
    primary: '#3b5bdb',
    secondary: '#a5f3fc',
    font: '#0b1a3a',
    shadeFactor: 0.5,
};
/**
 * Court Magic (the Court Magician enemy family): a near-black violet for crystal mass (bodies, shard
 * cores, telegraph fills) and a hot orchid glow for the event (shard edges, beams, flashes).
 */
export const COURT_MAGIC_THEME: AbilityTheme = {
    id: 'court_magic',
    primary: '#3b0764',
    secondary: '#f0abfc',
    font: '#1e0336',
    shadeFactor: 0.5,
};
/**
 * Water, Tidewater: a deep navy for mass (ice bodies, the field, research border) and a seafoam for the
 * event (edges, frost trails, splashes, the Water resource). Dark navy research text on the seafoam fill.
 * Chosen in `docs/ideas/plans/0005_2026-11-11_water-tree.md`.
 */
export const WATER_THEME: AbilityTheme = {
    id: 'water',
    primary: '#1e3a8a',
    secondary: '#5eead4',
    font: '#0b1a3a',
    shadeFactor: 0.5,
};
/**
 * Winddancer, Highland: a highland green for mass (research border, blade bodies, breeze lines) and a pale
 * mint for the event (blade edges, cuts, the Eye of the storm). Very dark green research text on the mint
 * fill. Chosen in `docs/ideas/plans/0014_2026-11-28_winddancer-core-look.md`.
 */
export const WINDDANCER_THEME: AbilityTheme = {
    id: 'winddancer',
    primary: '#16a34a',
    secondary: '#bbf7d0',
    font: '#052e16',
    shadeFactor: 0.5,
};
/**
 * The breeze gray the Winddancer's wind effects alternate with the theme primary (plan 0014). Shared with
 * {@link WEAPON_THEME}'s gray on purpose.
 */
export const WIND_GRAY = '#9ca3af';
export const EARTH_THEME: AbilityTheme = { id: 'earth', primary: '#b45309' };
export const LIGHT_THEME: AbilityTheme = { id: 'light', primary: '#eab308' };
export const GRAVITY_THEME: AbilityTheme = { id: 'gravity', primary: '#a855f7' };
/**
 * Command (the spirit animal), Aurora: a lime glow for mass (the research border and chip) and a deep pine
 * for the event fill, so research cards and ability tooltips are pine with light text. Glow effects (motes,
 * the spirit's silhouette, the command cue) pick lime / pine by brightness via `themeGlowPair`, not by role.
 * Chosen in `docs/ideas/plans/0004_2026-11-08_command-core-spirit-animal.md`; roles swapped for tooltip
 * readability.
 */
export const COMMAND_THEME: AbilityTheme = {
    id: 'command',
    primary: '#d9f99d',
    secondary: '#0f766e',
    font: '#ffffff',
    shadeFactor: 0.5,
};
export const BLOOD_MAGE_THEME: AbilityTheme = { id: 'blood_mage', primary: '#f87171' };
export const WEAPON_THEME: AbilityTheme = { id: 'weapon', primary: '#9ca3af' };
export const DARKNESS_THEME: AbilityTheme = { id: 'darkness', primary: '#6366f1' };

/**
 * The world's darkness as an effect paints it when light pushes against it (the Light spell circle's
 * shadow): not a tree's palette, so it reads as the same dark whatever colour the light is. A near-black
 * `umbra`, a deep indigo `dusk` (smoke, falloff) and a brighter indigo `edge` (outlines), nodding at
 * {@link DARKNESS_THEME}'s indigo without using it.
 */
export const WORLD_DARKNESS_TONES = { umbra: '#05040d', dusk: '#1e1b4b', edge: '#3730a3' } as const;
export const GENERIC_THEME: AbilityTheme = { id: 'generic', primary: '#7dd3fc' };

/** Every theme by id. */
export const ABILITY_THEMES: Readonly<Record<string, AbilityTheme>> = Object.fromEntries(
    [
        ARMORY_THEME,
        STORM_THEME,
        COURT_MAGIC_THEME,
        WATER_THEME,
        WINDDANCER_THEME,
        EARTH_THEME,
        LIGHT_THEME,
        GRAVITY_THEME,
        COMMAND_THEME,
        BLOOD_MAGE_THEME,
        WEAPON_THEME,
        DARKNESS_THEME,
        GENERIC_THEME,
    ].map((theme) => [theme.id, theme]),
);

/**
 * Group number (the `AbilityGroupId` value, i.e. the first two digits of an ability id) → theme.
 * Numeric keys so this module stays free of `card_defs/` imports; `abilityTheme.test.ts` checks them
 * against the enum. Warrior (1), Ranger (2), Healer (4), Utility (6) and Enemy (0) have no tree and
 * fall back to `generic`.
 */
export const ABILITY_GROUP_THEMES: Readonly<Partial<Record<number, AbilityTheme>>> = {
    3: BLOOD_MAGE_THEME, // AbilityGroupId.Mage
    5: EARTH_THEME, // AbilityGroupId.Earth
    7: COMMAND_THEME, // AbilityGroupId.Command
    8: LIGHT_THEME, // AbilityGroupId.Light
    9: GRAVITY_THEME, // AbilityGroupId.Gravity
    10: ARMORY_THEME, // AbilityGroupId.Armory
    13: STORM_THEME, // AbilityGroupId.Storm
    14: COURT_MAGIC_THEME, // AbilityGroupId.EnemyCourtMagician
    15: WATER_THEME, // AbilityGroupId.Water
    17: WINDDANCER_THEME, // AbilityGroupId.Winddancer
};
