/**
 * A research node's description as a given character reads it: flat stat pills are scaled by that
 * character's passives (Light Core's +40% Max Health shows Healthy's `+20` as `+28`).
 */

import { scaleStatPillsInText } from '../characterStats';
import { computePassiveBonuses } from './passiveBonuses';
import type { ResearchNodeDef, ResearchNodeLevels } from './types';

export function resolveResearchNodeDescription(
    node: Pick<ResearchNodeDef, 'description'>,
    researchTrees: Record<string, string[]> | undefined,
    researchNodeLevels?: ResearchNodeLevels,
): string {
    if (!researchTrees) return node.description;
    return scaleStatPillsInText(node.description, computePassiveBonuses(researchTrees, researchNodeLevels));
}
