/** ScriptedBoss tree AI context: where the unit is in its attack script (see `attackScript.ts`). */

import type { UnitAIContextBase } from '../contextBase';
import type { AttackScriptStep } from './attackScript';

export type ScriptedBossNodeId = 'scriptedBoss_run';

/** Target picks that go round the enemies, each kind on its own. */
export type ScriptTurnKind = 'inTurn' | 'chained';

export interface ScriptedBossAITreeContext extends UnitAIContextBase {
    aiTree: 'scriptedBoss';
    aiState?: ScriptedBossNodeId;
    /** He has seen somebody, or been hurt (`AttackScriptDef.guard`): the script runs from now on. */
    scriptAwake?: boolean;
    /** Index of the script phase being played (the unit phase, 0 before the first one is entered). */
    scriptPhase?: number;
    /** Steps still to play before the script loops, front first. */
    scriptQueue?: AttackScriptStep[];
    /** World time the step at the front came up: a `stalk` ends, and a cast that is not possible is dropped, counting from it. */
    scriptStepSince?: number;
    /** Unit ids each kind of pick has aimed at, the one longest ago first. */
    scriptTurns?: Partial<Record<ScriptTurnKind, string[]>>;
    /** Ability the last shuffled group ended on. */
    scriptLastShuffled?: string;
}
