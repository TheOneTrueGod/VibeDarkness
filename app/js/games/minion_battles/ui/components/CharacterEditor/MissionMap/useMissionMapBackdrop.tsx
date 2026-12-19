import React, { useEffect, useMemo, useState } from 'react';
import type { CampaignCharacter } from '../../../../character_defs/CampaignCharacter';
import { fromCampaignCharacterData } from '../../../../character_defs/CampaignCharacter';
import { STORY_BACKGROUNDS } from '../../../../assets/story';
import { STORYLINES } from '../../../../storylines/index';
import type { MinionBattlesApi } from '../../../../api/minionBattlesApi';
import MissionMapBackdrop from './MissionMapBackdrop';
import { findMissionMapBackdrop } from './missionMapBackdropModel';

/** The player's campaign character, loaded once `wanted` (also used by the victory map picker). */
export function useBackdropCharacter(api: MinionBattlesApi, characterId: string, wanted: boolean): CampaignCharacter | null {
    const [character, setCharacter] = useState<CampaignCharacter | null>(null);
    useEffect(() => {
        if (!wanted || !characterId) return;
        let cancelled = false;
        api.getCharacter(characterId)
            .then((raw) => { if (!cancelled) setCharacter(fromCampaignCharacterData(raw)); })
            // Spectator and control-enemy selections are not characters: draw no progress.
            .catch(() => {});
        return () => { cancelled = true; };
    }, [api, characterId, wanted]);
    return character;
}

interface Options {
    api: MinionBattlesApi;
    missionId: string;
    questDefId?: string | null;
    /** The player's selected character id (or their loaded character, when the screen has it). */
    characterId?: string;
    character?: CampaignCharacter | null;
    /** The image the screen would show. Only the story campfire is replaced by the map. */
    backgroundImage: string | undefined;
}

/**
 * Swap the campfire for the mission map on chapters that ask for it. Returns the image the screen
 * should still draw, or the map node to draw in its place.
 */
export function useMissionMapBackdrop({
    api, missionId, questDefId, characterId = '', character, backgroundImage,
}: Options): { backgroundImage: string | undefined; backdrop: React.ReactNode } {
    const target = useMemo(
        () => findMissionMapBackdrop(STORYLINES, missionId, questDefId),
        [missionId, questDefId],
    );
    const active = target != null && backgroundImage === STORY_BACKGROUNDS.campfire;
    const loaded = useBackdropCharacter(api, characterId, active && character === undefined);
    if (!active) return { backgroundImage, backdrop: null };
    return {
        backgroundImage: undefined,
        backdrop: <MissionMapBackdrop target={target} character={character === undefined ? loaded : character} />,
    };
}
