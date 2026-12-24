import type { DarknessUpgradesState, PlayerState } from '../../../../../types';
import type { MinionBattlesApi } from '../../../api/minionBattlesApi';
import { resolveBattleDarknessUpgrades } from '../../../../../researchTrees/darknessUpgradeRewards';
import { getCompletedMissionIds } from '../../../../../researchTrees/darknessUpgrades';
import { getMissionDarknessUpgradeLimits } from '../../../../../researchTrees/darknessUpgradeSelection';
import { MISSION_MAP } from '../../../storylines';
import { SPECTATOR_ID, isControlEnemy } from '../../../state';

interface ResolveHostDarknessUpgradesParams {
    api: MinionBattlesApi;
    missionId: string;
    /** The host's own player id. */
    playerId: string;
    players: Record<string, PlayerState>;
    characterSelections: Record<string, string>;
    onLoadDarknessUpgrades?: () => Promise<DarknessUpgradesState | undefined>;
}

/**
 * Host only: resolve the host's Darkness Upgrades into the bag that lands in the battle's first snapshot. Other
 * clients read the bag from that snapshot instead. Never rejects: what cannot be loaded counts as not owned.
 */
export async function resolveHostDarknessUpgrades({
    api,
    missionId,
    playerId,
    players,
    characterSelections,
    onLoadDarknessUpgrades,
}: ResolveHostDarknessUpgradesParams): Promise<ReturnType<typeof resolveBattleDarknessUpgrades>> {
    let localDarknessUpgrades: DarknessUpgradesState | undefined;
    try {
        localDarknessUpgrades = await onLoadDarknessUpgrades?.();
    } catch {
        localDarknessUpgrades = undefined;
    }
    // Upgrades earned from a mission only apply for a character who has completed that mission.
    let completedMissionIds: Set<string> = new Set();
    const characterId = characterSelections[playerId];
    if (characterId && characterId !== SPECTATOR_ID && !isControlEnemy(characterId)) {
        try {
            const rawChar = await api.getCharacter(characterId);
            completedMissionIds = getCompletedMissionIds(rawChar.missionResults);
        } catch {
            completedMissionIds = new Set();
        }
    }
    return resolveBattleDarknessUpgrades({
        isHost: true,
        playerId,
        players,
        localDarknessUpgrades,
        completedMissionIds,
        maximumDarknessUpgrades: getMissionDarknessUpgradeLimits(MISSION_MAP[missionId]).max,
    });
}
