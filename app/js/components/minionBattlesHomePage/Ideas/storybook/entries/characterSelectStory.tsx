import React, { useMemo } from 'react';
import { STORY_BACKGROUNDS } from '../../../../../games/minion_battles/assets/story';
import { fromCampaignCharacterData } from '../../../../../games/minion_battles/character_defs/CampaignCharacter';
import { CORE_ITEM_IDS } from '../../../../../games/minion_battles/character_defs/items';
import { getPortraitIds } from '../../../../../games/minion_battles/character_defs/portraits';
import { SPECTATOR_ID } from '../../../../../games/minion_battles/state';
import { CharacterGrid } from '../../../../../games/minion_battles/ui/pages/characterSelect/CharacterGrid';
import { CharacterSelectFooter } from '../../../../../games/minion_battles/ui/pages/characterSelect/CharacterSelectFooter';
import { CharacterSelectCenter } from '../../../../../games/minion_battles/ui/pages/characterSelect/CharacterSelectLayout';
import type { CharacterSelectStatusProps } from '../../../../../games/minion_battles/ui/pages/characterSelect/CharacterSelectStatus';
import { controlBoolean, controlNumber, controlString, type StorybookControlValues, type StorybookEntry } from '../storybookTypes';

const PLAYER_ID = 'storybook_p1';
const CAMPAIGN_ID = 'storybook_campaign';
const MISSION_ID = 'storybook_mission';
const FRAME_H = 500;
const NAMES = ['Voen', 'Ember', 'Ash', 'Wren', 'Sorrel', 'Pike', 'Lark', 'Flint'];

const CHOOSING: CharacterSelectStatusProps = {
    allRequiredPlayersPresent: true,
    allSelected: false,
    allReady: false,
    atLeastOneCharacter: false,
    resolvedRequiredPlayers: [],
};
/** What the party is doing, by the `status` control. */
const PARTIES: Record<string, { label: string; props: CharacterSelectStatusProps }> = {
    none: { label: 'Nothing to say', props: CHOOSING },
    waiting: {
        label: 'Waiting for a player',
        props: { ...CHOOSING, allRequiredPlayersPresent: false, resolvedRequiredPlayers: [{ playerName: 'Ember', connectedPlayer: null }] },
    },
    ready: { label: 'All ready', props: { ...CHOOSING, allSelected: true, allReady: true, atLeastOneCharacter: true } },
    nobody: { label: 'Nobody has a character', props: { ...CHOOSING, allSelected: true, allReady: true } },
};

const noop = () => {};

function CharacterSelectStory({ values }: { values: StorybookControlValues }) {
    const heroes = controlNumber(values, 'heroes');
    const spectating = controlBoolean(values, 'spectating');
    const characters = useMemo(
        () => NAMES.slice(0, heroes).map((name, i) => fromCampaignCharacterData({
            id: `storybook_character_${i}`,
            name,
            equipment: [CORE_ITEM_IDS.BasicCore],
            knowledge: {},
            traits: [],
            portraitId: getPortraitIds()[i] ?? getPortraitIds()[0] ?? '',
            battleChipDetails: {},
            campaignId: CAMPAIGN_ID,
            missionId: MISSION_ID,
        })),
        [heroes],
    );
    const selection = spectating ? SPECTATOR_ID : (characters[0]?.id ?? null);
    return (
        <div className="w-full overflow-x-auto">
            <div className="relative mx-auto overflow-hidden rounded-md border border-border-custom" style={{ width: controlNumber(values, 'width'), height: FRAME_H }}>
                <CharacterSelectCenter backgroundImage={STORY_BACKGROUNDS.campfire}>
                    <CharacterGrid
                        charactersLoading={false}
                        myLockedCharacterId={null}
                        sortedCharacters={characters}
                        campaignId={CAMPAIGN_ID}
                        missionId={MISSION_ID}
                        missionTraitFilter={undefined}
                        mySelection={selection}
                        characterSelections={{}}
                        players={{}}
                        resolvedRequiredPlayers={[]}
                        playerControl={undefined}
                        role="user"
                        controlSelectionsByGroup={{}}
                        playerId={PLAYER_ID}
                        onSelect={noop}
                        onDelete={noop}
                        onOpenCreator={noop}
                        setCreateCardRef={noop}
                    />
                    <div className="relative shrink-0">
                        <CharacterSelectFooter
                            {...PARTIES[controlString(values, 'status')]!.props}
                            activeTab="characters"
                            view={spectating ? 'overview' : 'grid'}
                            mySelection={selection}
                            effectivelyReady={false}
                            setReadyLoading={false}
                            characterToEdit={spectating ? null : (characters[0] ?? null)}
                            onSetReady={noop}
                            onOpenEditor={noop}
                            canEditCharacter
                        />
                    </div>
                </CharacterSelectCenter>
            </div>
        </div>
    );
}

/** The character list and the buttons under it, before a hero's loadout is up. */
export const CHARACTER_SELECT_STORY: StorybookEntry = {
    id: 'character-select',
    name: 'Character List',
    description:
        'The character list with the buttons and party status under it. `spectating` is what a spectator or enemy player sees, with the big Ready button. Nothing may move as `status` changes. E.g. ?status=waiting, ?spectating=1&status=ready, ?width=380&status=nobody.',
    controls: [
        {
            kind: 'select',
            id: 'status',
            label: 'Party status',
            options: Object.entries(PARTIES).map(([value, { label }]) => ({ value, label })),
            defaultValue: 'none',
        },
        { kind: 'toggle', id: 'spectating', label: 'Spectating', defaultValue: false },
        { kind: 'range', id: 'heroes', label: 'Characters', min: 1, max: NAMES.length, step: 1, defaultValue: 4 },
        { kind: 'range', id: 'width', label: 'Width', min: 380, max: 1200, step: 4, defaultValue: 896 },
    ],
    render: (values) => <CharacterSelectStory values={values} />,
};
