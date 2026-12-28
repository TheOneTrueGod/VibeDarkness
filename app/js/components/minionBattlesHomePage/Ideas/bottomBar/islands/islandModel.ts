/** What the island layouts (plan 0019, round two) can be asked to show: how much gear, and the hero's state. */
import { getItemDef, ITEM_ICON_URLS } from '../../../../../games/minion_battles/character_defs/items';
import { getAbilityUseConfig } from '../../../../../games/minion_battles/abilities/abilityUses';
import { ALL_RESOURCE_DISPLAY_DEFS } from '../../../../../games/minion_battles/resources/resourceDisplayDefs';
import type { ResourceDisplay } from '../../../../../games/minion_battles/resources/Resource';
import type { BuffHudIconModel } from '../../../../../games/minion_battles/ui/components/buffs/buffHud';
import { clockIcon, gravityShieldIcons } from '../../storybook/entries/buffsStory';
import { LIGHT_CORE, type CoreSkin } from './coreSkins';
import { CONSUMABLES, LANTERN, MACE, SIDE_W, TORCH, type GearSample } from '../bottomBarModel';

function gearFromItem(itemId: string): GearSample {
    const item = getItemDef(itemId)!;
    const abilityId = item.cardsToAdd[0]!;
    const { maxUses } = getAbilityUseConfig(abilityId);
    return { id: itemId, kind: 'weapon', name: item.name, iconUrl: ITEM_ICON_URLS[itemId], abilityId, usesLeft: maxUses, maxUses };
}

/** Real weapons, in the order they fill the slots. The Weapons core is the one that has three. */
const WEAPONS: readonly GearSample[] = [MACE, gearFromItem('013'), gearFromItem('015')];

/** Stand-in for a third utility item. */
const HOOK: GearSample = {
    id: 'hook', kind: 'utility', name: 'Hook', usesLeft: 1, maxUses: 1,
    iconSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M14 50C26 46 30 40 32 30" fill="none" stroke="#b98a5e" stroke-width="5" stroke-linecap="round" stroke-dasharray="7 4"/><path d="M32 32V16M32 16c-12 0-16 8-14 16M32 16c12 0 16 8 14 16" fill="none" stroke="#cbd5e1" stroke-width="5" stroke-linecap="round"/><circle cx="32" cy="13" r="5" fill="#94a3b8"/></svg>',
};
const UTILITIES: readonly GearSample[] = [TORCH, LANTERN, HOOK];

export const MAX_WEAPONS = WEAPONS.length;
export const MAX_UTILITIES = UTILITIES.length;
export const MAX_CONSUMABLES = CONSUMABLES.length;

export interface Loadout {
    weapons: readonly GearSample[];
    utilities: readonly GearSample[];
    consumables: readonly GearSample[];
}

export interface LoadoutCounts {
    weapons: number;
    utilities: number;
    consumables: number;
}

export function loadoutOf({ weapons, utilities, consumables }: LoadoutCounts): Loadout {
    return {
        weapons: WEAPONS.slice(0, weapons),
        utilities: UTILITIES.slice(0, utilities),
        consumables: CONSUMABLES.slice(0, consumables),
    };
}

/** What a hero carries today, and the most the plan makes room for. */
export const TODAY_COUNTS: LoadoutCounts = { weapons: 1, utilities: 1, consumables: 0 };
export const FULL_COUNTS: LoadoutCounts = { weapons: 3, utilities: 2, consumables: 4 };

export interface LoadoutPreset {
    id: string;
    label: string;
    counts: Partial<LoadoutCounts>;
}

export const WEAPON_PRESETS: readonly LoadoutPreset[] = [
    { id: 'one-weapon', label: 'One weapon', counts: { weapons: 1 } },
    { id: 'multi-weapon', label: 'Multi weapon', counts: { weapons: 3 } },
];

export const ITEM_PRESETS: readonly LoadoutPreset[] = [
    { id: 'one-utility', label: 'One utility', counts: { utilities: 1, consumables: 0 } },
    { id: 'multi-utility', label: 'Multiple utility', counts: { utilities: 2, consumables: 0 } },
    { id: 'multi-utility-consumables', label: 'Multiple utility + consumables', counts: { utilities: 2, consumables: 4 } },
];

// ---- Hero ----

export interface HeroState {
    hp: number;
    maxHp: number;
    /** Max health lost for the rest of the mission: the black end of the bar. */
    injury: number;
    shield: number;
    moves: number;
    maxMoves: number;
    buffs: readonly BuffHudIconModel[];
    resources: readonly ResourceDisplay[];
}

const MAX_HP = 74;

/** Real HUD buffs: a haste, a Gravity Shield with its hit counter, and slows. */
const BUFFS: readonly BuffHudIconModel[] = [
    clockIcon('haste', 'buff', 6),
    ...gravityShieldIcons(7, 3),
    clockIcon('slow', 'debuff', 3),
    clockIcon('haste-2', 'buff', 2),
    clockIcon('slow-2', 'debuff', 5),
    clockIcon('haste-3', 'buff', 9),
    clockIcon('slow-3', 'debuff', 1),
];
export const MAX_BUFFS = BUFFS.length;

function sampleResource(id: string, current: number): ResourceDisplay {
    return { ...ALL_RESOURCE_DISPLAY_DEFS.find((d) => d.id === id)!, current };
}

/** The one resource a hero can have on top of the core's: it comes with Reactions. */
const REFLEX = sampleResource('reflex', 1);
/** Stands in for a third resource, which no hero has yet: Water, or Light for a core that already uses Water. */
const thirdResource = (core: CoreSkin) => (core.resources.some((r) => r.id === 'water') ? sampleResource('light', 4) : sampleResource('water', 5));
export const MAX_RESOURCES = 3;

export interface HeroOptions {
    hpPercent: number;
    buffCount: number;
    /** 1 = the core's own, 2 = Reflex as well, 3 = a stand-in on top. */
    resourceCount: number;
    core?: CoreSkin;
    shield?: number;
    injury?: number;
    moves?: number;
}

export const DEFAULT_HERO: HeroOptions = { hpPercent: 100, buffCount: 2, resourceCount: 1 };

export function heroOf({ hpPercent, buffCount, resourceCount, core = LIGHT_CORE, shield = 0, injury = 0, moves = 1 }: HeroOptions): HeroState {
    return {
        hp: Math.round((MAX_HP * hpPercent) / 100),
        maxHp: MAX_HP,
        injury,
        shield,
        moves,
        maxMoves: 2,
        buffs: BUFFS.slice(0, buffCount),
        resources: [...(resourceCount > 0 ? core.resources : []), ...(resourceCount > 1 ? [REFLEX] : []), ...(resourceCount > 2 ? [thirdResource(core)] : [])],
    };
}

export type TurnTone = 'yours' | 'waiting';

// ---- Screen ----

/** The battle screen stops growing at this width (`MAX_CONTENT_WIDTH_PX`). */
const MAX_SCREEN_PX = 1600;
/** Kept clear at each end of the bar. */
export const EDGE_PX = 8;
export const ISLAND_GAP = 12;

/** Battlefield width in a window, with both side columns open. */
export function mapWidthFor(windowPx: number): number {
    return Math.min(windowPx, MAX_SCREEN_PX) - 2 * SIDE_W;
}
