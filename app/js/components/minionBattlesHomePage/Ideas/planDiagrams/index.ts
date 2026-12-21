/**
 * Registry of diagrams for plan `[!DIAGRAM]` blocks (see `PlanDiagramDef`). Add a plan's diagrams in their
 * own file and spread them in here; ids are global, so prefix them with the plan's topic.
 */
import type { PlanDiagramDef } from './types';
import { MULTIPLAYER_DIAGRAMS } from './multiplayerDiagrams';
import { ACTIVE_FRAME_LOCK_DIAGRAMS } from './activeFrameLockDiagrams';

export type { PlanDiagramDef } from './types';

const ALL_DIAGRAMS: PlanDiagramDef[] = [...MULTIPLAYER_DIAGRAMS, ...ACTIVE_FRAME_LOCK_DIAGRAMS];

const BY_ID: ReadonlyMap<string, PlanDiagramDef> = new Map(ALL_DIAGRAMS.map((d) => [d.id, d]));

export function getPlanDiagram(id: string): PlanDiagramDef | undefined {
    return BY_ID.get(id);
}

/** Every diagram, in registry order, for tests and the Storybook entry. */
export const PLAN_DIAGRAMS: readonly PlanDiagramDef[] = ALL_DIAGRAMS;
