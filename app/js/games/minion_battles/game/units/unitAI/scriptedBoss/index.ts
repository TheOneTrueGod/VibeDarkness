/**
 * ScriptedBoss UnitAITree - a boss that works through the `attackScript` on its unit def, phase by phase.
 */

import type { UnitAITree } from '../types';
import type { ScriptedBossNodeId } from './context';
import { scriptedBoss_run } from './scriptedBoss_run';

export type { ScriptedBossNodeId, ScriptedBossAITreeContext } from './context';

export const SCRIPTED_BOSS_AI_TREE: UnitAITree<'scriptedBoss', ScriptedBossNodeId> = {
    name: 'scriptedBoss',
    entryNodeId: 'scriptedBoss_run',
    nodes: { scriptedBoss_run },
};
