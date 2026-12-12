import { MISSION_MAP } from '../../../games/minion_battles/storylines';
import type { IBaseMissionDef } from '../../../games/minion_battles/storylines/BaseMissionDef';

/** The mission the Mission Overview can show for `missionId`: it exists and has a battle; else null. */
export function overviewMission(missionId: string): IBaseMissionDef | null {
    const mission = MISSION_MAP[missionId];
    return mission && !mission.skipBattle ? mission : null;
}
