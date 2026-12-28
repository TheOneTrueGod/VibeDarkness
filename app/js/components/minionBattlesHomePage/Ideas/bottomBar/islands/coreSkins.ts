/**
 * What a hero's core changes in the island bar (plan 0019): the frame's glow, the resource and the sample hand. Colours
 * and resources come from the game: the core's research tree names its theme, the core item its resources.
 */
import { createContext } from 'react';
import { ALL_PLAYER_ITEMS, CORE_ITEM_IDS, getItemDef } from '../../../../../games/minion_battles/character_defs/items';
import type { ResourceDisplay } from '../../../../../games/minion_battles/resources/Resource';
import { ALL_RESOURCE_DISPLAY_DEFS } from '../../../../../games/minion_battles/resources/resourceDisplayDefs';
import { getThemeById, type ResolvedAbilityTheme } from '../../../../../games/minion_battles/themes/abilityTheme';
import { AMBER_GLOW, dimFrameGlow, frameGlowOf, PANEL_NAVY, type FrameGlow } from '../../../../../games/minion_battles/themes/frameGlow';
import { nodeGrantsEquippedItem } from '../../../../../researchTrees/evaluator';
import { RESEARCH_TREES } from '../../../../../researchTrees/list';
import { reservedSlotsOf } from '../../storybook/entries/resourcesStory';
import { HAND, LIGHT, recovering, sampleCard, type CardSample } from '../bottomBarModel';

export { PANEL_NAVY, type FrameGlow };

export interface CoreSkin {
    /** Its theme's id, such as `storm`. */
    id: string;
    name: string;
    theme: ResolvedAbilityTheme;
    glow: FrameGlow;
    /** What the core brings; Basic and Weapons bring nothing. */
    resources: readonly ResourceDisplay[];
    /** Punch, then the core's own abilities. */
    hand: readonly CardSample[];
}

// ---- Glow ----

/** A new hero's core has no power of its own yet, so its panel is nearly plain: a faint tint and a thin line. */
const BASIC_STRENGTH = 0.2;

// ---- Resources ----

/** About half full, so both kinds of pip show. */
const SAMPLE_AMOUNT: Readonly<Record<string, number>> = { gravity: 4, rock: 4, kinship: 4, water: 6, charge: 2, heat: 1, static: 3, momentum: 2 };

/** The core item's resources. One that takes another's slots (Heat) is drawn inside that one's bar. */
function resourcesOf(coreId: string): ResourceDisplay[] {
    const item = getItemDef(coreId)!;
    const grants = [...(item.resourcesToAdd ?? []).map((resourceId) => ({ resourceId, max: undefined })), ...(item.resourceGrants ?? [])];
    const defs = grants.map(({ resourceId, max }) => {
        const def = ALL_RESOURCE_DISPLAY_DEFS.find((d) => d.id === resourceId)!;
        return { ...def, max: max ?? def.max, current: SAMPLE_AMOUNT[resourceId] ?? 0 };
    });
    return defs
        .filter((d) => !d.reservesSlotsOf)
        .map((host) => {
            const guest = defs.find((d) => d.reservesSlotsOf === host.id);
            return guest ? { ...host, reservedSlots: reservedSlotsOf(guest, guest.current) } : host;
        });
}

// ---- Cores ----

/** Punch, then: one selected, one with a use coming back, one ready, and one you cannot afford where the core has a dear one. */
function handOf(selected: string, recoveringId: string, ready: string, last: string, lastState?: CardSample['state']): readonly CardSample[] {
    return [
        sampleCard('0120'),
        sampleCard(selected, { state: 'selected' }),
        sampleCard(recoveringId, { usesLeft: 1, recovery: recovering(recoveringId, 0.6) }),
        sampleCard(ready),
        sampleCard(last, lastState ? { state: lastState } : {}),
    ];
}

const HANDS: Readonly<Record<string, readonly CardSample[]>> = {
    [CORE_ITEM_IDS.LightCore]: HAND,
    [CORE_ITEM_IDS.GravityCore]: handOf('0902', '0903', '0904', '0901', 'unaffordable'),
    [CORE_ITEM_IDS.EarthCore]: handOf('0537', '0530', '0536', '0539', 'unaffordable'),
    [CORE_ITEM_IDS.CommandCore]: handOf('0704', '0714', '0712', '0715', 'unaffordable'),
    [CORE_ITEM_IDS.BloodMageCore]: handOf('0304', '0306', '0301', '1503'),
    [CORE_ITEM_IDS.ArmoryCore]: handOf('1001', '1005', '1004', '1008'),
    [CORE_ITEM_IDS.StormCore]: handOf('1301', '1302', '1304', '1303'),
    [CORE_ITEM_IDS.WinddancerCore]: handOf('1701', '1702', '1705', '1704', 'unaffordable'),
};
const BASIC_HAND = handOf('0116', '0118', 'throw_rock', '0117');

/** Cores no research tree unlocks. */
const TREELESS: Readonly<Record<string, { name: string; theme: string }>> = {
    [CORE_ITEM_IDS.BasicCore]: { name: 'Basic Core', theme: 'generic' },
    [CORE_ITEM_IDS.WeaponsCore]: { name: 'Weapons Core', theme: 'weapon' },
};

function skinOf(coreId: string): CoreSkin {
    const tree = RESEARCH_TREES.find((t) => t.nodes.some((n) => nodeGrantsEquippedItem(n, coreId)));
    const theme = getThemeById(tree?.theme ?? TREELESS[coreId]?.theme ?? 'generic');
    const isLight = coreId === CORE_ITEM_IDS.LightCore;
    const glow = isLight ? AMBER_GLOW : frameGlowOf(theme);
    return {
        id: theme.id,
        name: TREELESS[coreId]?.name ?? getItemDef(coreId)!.name,
        theme,
        glow: coreId === CORE_ITEM_IDS.BasicCore ? dimFrameGlow(glow, BASIC_STRENGTH) : glow,
        resources: isLight ? [LIGHT] : resourcesOf(coreId),
        hand: HANDS[coreId] ?? BASIC_HAND,
    };
}

/** Every core in the game, Light first and the two without a resource last. */
export const CORE_SKINS: readonly CoreSkin[] = ALL_PLAYER_ITEMS.filter((id) => getItemDef(id)!.slots.includes('core'))
    .sort((a, b) => Number(a in TREELESS) - Number(b in TREELESS))
    .map(skinOf);

export const LIGHT_CORE = CORE_SKINS.find((c) => c.theme.id === 'light')!;

export function getCoreSkin(id: string): CoreSkin {
    return CORE_SKINS.find((c) => c.id === id) ?? LIGHT_CORE;
}

/** The core the mock-ups inside are drawn for. */
export const CoreContext = createContext<CoreSkin>(LIGHT_CORE);
