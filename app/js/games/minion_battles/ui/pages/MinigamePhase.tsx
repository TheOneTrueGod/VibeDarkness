/**
 * Singleplayer minigame screen: shown in the battle phase in place of the battle for a mission with a
 * `minigame` def. The minigame sits in the centre slot, where story backgrounds usually go. Each player
 * plays their own copy; pressing Next turns their score into rewards and records their victory.
 */
import React, { useCallback, useRef } from 'react';
import type { PlayerState } from '../../../../types';
import type { CampaignResourceDelta } from '../../../../campaignResources';
import BattleUISlotLayout from '../../../../components/battleUILayout/BattleUISlotLayout';
import ColumnSlotPlayerStatuses from '../../../../components/battleUILayout/ColumnSlotPlayerStatuses';
import type { MinigameDef } from '../../minigames/minigameTypes';
import MinigameView from '../../minigames/MinigameView';
import { minigameRewardDelta } from '../../minigames/minigameRewards';
import { minigameSeed } from '../../minigames/minigameRandom';

interface MinigamePhaseProps {
    def: MinigameDef;
    /** Mission id: with the def's `seedSalt`, seeds the board, so every player and attempt gets the same one. */
    missionId: string;
    playerId: string;
    players: Record<string, PlayerState>;
    characterSelections?: Record<string, string>;
    /** Called once, with the rewards for the score (already capped at the minigame's max score). */
    onComplete: (rewardDelta: CampaignResourceDelta | undefined) => void;
    headerSlot?: React.ReactNode;
    sidebarSlot?: React.ReactNode;
    centerOverlay?: React.ReactNode;
}

export default function MinigamePhase({
    def,
    missionId,
    playerId,
    players,
    characterSelections,
    onComplete,
    headerSlot,
    sidebarSlot,
    centerOverlay,
}: MinigamePhaseProps) {
    const completedRef = useRef(false);
    const handleComplete = useCallback(
        (score: number) => {
            if (completedRef.current) return;
            completedRef.current = true;
            onComplete(minigameRewardDelta(def, score));
        },
        [def, onComplete],
    );

    return (
        <BattleUISlotLayout
            header={headerSlot}
            leftColumn={
                <ColumnSlotPlayerStatuses
                    players={players}
                    currentPlayerId={playerId}
                    characterSelections={characterSelections}
                />
            }
            rightColumn={sidebarSlot}
            center={
                <div
                    className="relative w-full h-full overflow-auto flex items-center justify-center p-4"
                    style={{ background: 'radial-gradient(ellipse at center, #0c2a3a 0%, #050b12 70%, #000 100%)' }}
                    data-testid="minigame-phase"
                >
                    <MinigameView def={def} seed={minigameSeed(missionId, def)} onComplete={handleComplete} />
                    {centerOverlay}
                </div>
            }
        />
    );
}
