/** The frame's glow for a hero's core: the colours of the research tree that unlocks the core. */
import { nodeGrantsEquippedItem } from '../../../../../researchTrees/evaluator';
import { RESEARCH_TREES } from '../../../../../researchTrees/list';
import { CORE_ITEM_IDS, getCoreFromEquipment } from '../../../character_defs/items';
import { getThemeById } from '../../../themes/abilityTheme';
import { AMBER_GLOW, dimFrameGlow, frameGlowOf, type FrameGlow } from '../../../themes/frameGlow';

/** A new hero's core has no power of its own yet, so its panel is nearly plain: a faint tint and a thin line. */
const BASIC_STRENGTH = 0.2;

/** Cores whose glow is not simply their tree's theme. Basic and Weapons have no tree. */
const EXCEPTIONS: Readonly<Record<string, () => FrameGlow>> = {
    [CORE_ITEM_IDS.LightCore]: () => AMBER_GLOW,
    [CORE_ITEM_IDS.BasicCore]: () => dimFrameGlow(frameGlowOf(getThemeById('generic')), BASIC_STRENGTH),
    [CORE_ITEM_IDS.WeaponsCore]: () => frameGlowOf(getThemeById('weapon')),
};

const cache = new Map<string, FrameGlow>();

function glowForCore(coreId: string): FrameGlow {
    const exception = EXCEPTIONS[coreId];
    if (exception) return exception();
    const tree = RESEARCH_TREES.find((t) => t.nodes.some((n) => nodeGrantsEquippedItem(n, coreId)));
    return frameGlowOf(getThemeById(tree?.theme ?? 'generic'));
}

/** A hero with no core (battles saved before item ids were kept) looks like the Basic core. */
export function coreFrameGlow(equippedItemIds: readonly string[]): FrameGlow {
    const coreId = getCoreFromEquipment([...equippedItemIds]) ?? CORE_ITEM_IDS.BasicCore;
    let glow = cache.get(coreId);
    if (!glow) {
        glow = glowForCore(coreId);
        cache.set(coreId, glow);
    }
    return glow;
}
