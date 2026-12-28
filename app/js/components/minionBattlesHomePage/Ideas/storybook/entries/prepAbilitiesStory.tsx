import React, { useMemo, useState } from 'react';
import type { MinionBattlesApi } from '../../../../../games/minion_battles/api/minionBattlesApi';
import type { CharacterUpdates } from '../../../../../games/minion_battles/api/types';
import { STORY_BACKGROUNDS } from '../../../../../games/minion_battles/assets/story';
import { fromCampaignCharacterData } from '../../../../../games/minion_battles/character_defs/CampaignCharacter';
import type { CampaignCharacterData } from '../../../../../games/minion_battles/character_defs/campaignCharacterTypes';
import { CORE_ITEM_IDS, getItemDef, ITEMS } from '../../../../../games/minion_battles/character_defs/items';
import { getPortraitIds } from '../../../../../games/minion_battles/character_defs/portraits';
import { PREP_ABILITY_SLOT_COUNT, buildPrepAbilityPool } from '../../../../../games/minion_battles/storylines/questPrepLoadout';
import { PREP_KNOWN_ABILITIES_TUTORIAL } from '../../../../../games/minion_battles/storylines/screenTutorials';
import ScreenTutorialOverlay from '../../../../../games/minion_battles/ui/components/tutorial/ScreenTutorialOverlay';
import { CharacterSelectCenter } from '../../../../../games/minion_battles/ui/pages/characterSelect/CharacterSelectLayout';
import { PrepActionRow } from '../../../../../games/minion_battles/ui/pages/characterSelect/prep/PrepActionRow';
import { PrepAbilityDragProvider } from '../../../../../games/minion_battles/ui/pages/characterSelect/prep/PrepAbilityDrag';
import { PrepCenter } from '../../../../../games/minion_battles/ui/pages/characterSelect/prep/PrepCenter';
import { PrepDock } from '../../../../../games/minion_battles/ui/pages/characterSelect/prep/PrepDock';
import { PrepEquipmentProvider } from '../../../../../games/minion_battles/ui/pages/characterSelect/prep/PrepEquipmentContext';
import { PrepLoadoutProvider } from '../../../../../games/minion_battles/ui/pages/characterSelect/prep/PrepLoadoutContext';
import { PrepNotice } from '../../../../../games/minion_battles/ui/pages/characterSelect/prep/PrepNotice';
import { missionPrepConfig } from '../../../../../games/minion_battles/ui/pages/characterSelect/prep/prepLoadoutConfig';
import { KNOWLEDGE_EQUIPMENT_SLOT_CUSTOMIZATION_CORE, KNOWLEDGE_EQUIPMENT_SLOT_UTILITY_1 } from '../../../../../accountKnowledge';
import { RESEARCH_TREES } from '../../../../../researchTrees/list';
import { hasVirtualRootNodes } from '../../../../../researchTrees/types';
import { controlBoolean, controlNumber, controlString, type StorybookControlValues, type StorybookEntry } from '../storybookTypes';

const PLAYER_ID = 'storybook_p1';
const FRAME_H = 500;
/** The center between both side columns on a 1920 px monitor at 125% scaling. */
const DEFAULT_WIDTH = 896;
/** Every equipment slot is open. */
const KNOWLEDGE = { [KNOWLEDGE_EQUIPMENT_SLOT_CUSTOMIZATION_CORE]: {}, [KNOWLEDGE_EQUIPMENT_SLOT_UTILITY_1]: {} };
/** One player, who has chosen a hero. */
const PARTY = { allRequiredPlayersPresent: true, allSelected: true, atLeastOneCharacter: true, resolvedRequiredPlayers: [] };
/** Another player the mission needs has not joined. */
const PARTY_WAITING = { ...PARTY, allRequiredPlayersPresent: false, resolvedRequiredPlayers: [{ playerName: 'Ember', connectedPlayer: null }] };
const TORCH = '005';

/** `value` is the core's name in the URL, e.g. `light` or `bloodmage`. */
const CORES = Object.entries(CORE_ITEM_IDS)
    .map(([key, itemId]) => ({ value: key.replace(/Core$/, '').toLowerCase(), label: getItemDef(itemId)?.name ?? key, itemId }))
    .sort((a, b) => Number(b.itemId === CORE_ITEM_IDS.LightCore) - Number(a.itemId === CORE_ITEM_IDS.LightCore));

/** `value` is the item's name in the URL, e.g. `crystal-shield`. */
const WEAPONS = Object.values(ITEMS)
    .filter((item) => item.slots.includes('weapon'))
    .map(({ id, name }) => ({ value: name.toLowerCase().replace(/ /g, '-'), label: name, itemId: id }));
const NO_WEAPON = { value: 'none', label: 'None', itemId: null };

/** Research cards added one at a time, trees in turn, until the hero has `known` abilities to choose from. */
function researchForKnown(equipment: readonly string[], known: number): Record<string, string[]> {
    const research: Record<string, string[]> = {};
    for (const tree of RESEARCH_TREES) {
        if (hasVirtualRootNodes(tree)) continue;
        for (const node of tree.nodes) {
            if (buildPrepAbilityPool(equipment, research).configurableIds.length >= known) return research;
            if (node.effects?.some((e) => e.type === 'addCard')) (research[tree.id] ??= []).push(node.id);
        }
    }
    return research;
}

/** The hero and the lobby, kept here instead of on the server. */
function useStorybookPrep(equipment: string[], known: number) {
    const [data, setData] = useState<CampaignCharacterData>(() => ({
        id: 'storybook_character',
        name: 'Voen',
        equipment,
        knowledge: {},
        traits: [],
        portraitId: getPortraitIds()[0] ?? '',
        battleChipDetails: {},
        campaignId: '',
        missionId: '',
        researchTrees: researchForKnown(equipment, known),
    }));
    const [loadouts, setLoadouts] = useState<Record<string, string[]>>({});
    const api = useMemo(
        () => ({
            updateCharacter: async (_id: string, updates: CharacterUpdates) => {
                setData((prev) => ({ ...prev, ...(updates as Partial<CampaignCharacterData>) }));
                return updates;
            },
            updateGameState: async ({ missionPrepLoadoutsByPlayer }: { missionPrepLoadoutsByPlayer?: Record<string, string[]> }) => {
                if (missionPrepLoadoutsByPlayer) setLoadouts(missionPrepLoadoutsByPlayer);
            },
        }) as unknown as MinionBattlesApi,
        [],
    );
    return { character: useMemo(() => fromCampaignCharacterData(data), [data]), loadouts, api };
}

function PrepPreview({ equipment, known, editing, waiting, tutorialStep, setTutorialStep }: {
    equipment: string[];
    known: number;
    /** The view that has Back, as Edit Character does. */
    editing: boolean;
    /** The party is waiting for a player to join. */
    waiting: boolean;
    /** 0-based step shown, or null for no tutorial. */
    tutorialStep: number | null;
    setTutorialStep: (step: number | null) => void;
}) {
    const { character, loadouts, api } = useStorybookPrep(equipment, known);
    const [ready, setReady] = useState(false);
    const config = useMemo(() => missionPrepConfig(), []);
    const steps = PREP_KNOWN_ABILITIES_TUTORIAL.steps.length;
    return (
        <PrepLoadoutProvider api={api} playerId={PLAYER_ID} character={character} equipment={character.equipment} config={config} loadoutsByPlayer={loadouts}>
            <PrepEquipmentProvider api={api} character={character} campaign={null} knowledge={KNOWLEDGE} isAdmin listDisabled={editing}>
                <PrepAbilityDragProvider>
                    <CharacterSelectCenter
                        backgroundImage={STORY_BACKGROUNDS.campfire}
                        dock={(
                            <PrepDock
                                onChangeCharacter={() => {}}
                                actions={(
                                    <PrepActionRow
                                        ready={ready}
                                        readyLoading={false}
                                        onReady={() => setReady(true)}
                                        modifiersBlockReason={null}
                                        onEditCharacter={() => {}}
                                        onBack={editing ? () => {} : undefined}
                                    />
                                )}
                            />
                        )}
                    >
                        {!editing && (
                            <PrepCenter>
                                <PrepNotice modifiersBlockReason={null} ready={ready} status={{ ...(waiting ? PARTY_WAITING : PARTY), allReady: ready }} />
                            </PrepCenter>
                        )}
                    </CharacterSelectCenter>
                </PrepAbilityDragProvider>
            </PrepEquipmentProvider>
            {tutorialStep !== null && (
                <ScreenTutorialOverlay
                    tutorial={{ def: PREP_KNOWN_ABILITIES_TUTORIAL, step: Math.min(tutorialStep, steps - 1) }}
                    onNext={() => setTutorialStep(tutorialStep + 1 < steps ? tutorialStep + 1 : null)}
                    onSkip={() => setTutorialStep(null)}
                />
            )}
        </PrepLoadoutProvider>
    );
}

function PrepStory({ values, setValue }: { values: StorybookControlValues; setValue: (id: string, value: string) => void }) {
    const coreId = CORES.find((c) => c.value === controlString(values, 'core'))!.itemId;
    const known = controlNumber(values, 'known');
    const weaponId = WEAPONS.find((w) => w.value === controlString(values, 'weapon'))?.itemId;
    const equipment = [coreId, ...(weaponId ? [weaponId] : []), ...(controlBoolean(values, 'torch') ? [TORCH] : [])];
    const width = controlNumber(values, 'width');
    const tutorial = controlString(values, 'tutorial');
    return (
        <div className="w-full overflow-x-auto">
            <div className="relative mx-auto overflow-hidden rounded-md border border-border-custom" style={{ width, height: FRAME_H }}>
                <PrepPreview
                    // A new hero for new controls: from here on the player changes it.
                    key={`${equipment.join()}-${known}`}
                    equipment={equipment}
                    known={known}
                    editing={controlBoolean(values, 'editing')}
                    waiting={controlBoolean(values, 'waiting')}
                    tutorialStep={tutorial === 'off' ? null : Number(tutorial) - 1}
                    setTutorialStep={(step) => setValue('tutorial', step === null ? 'off' : String(step + 1))}
                />
            </div>
        </div>
    );
}

/** The Prepare screen's center: Known Abilities or the equipment list over the bar, with its first-visit tutorial. */
export const PREP_ABILITIES_STORY: StorybookEntry = {
    id: 'prep-abilities',
    name: 'Prepare Screen',
    planId: '0019',
    description:
        'PrepDock, the battle bar as the Prepare screen has it, with Known Abilities over it. Everything works: drag to swap or reorder, press a pick to leave it behind, open Equipment and drag an item onto its slot or a core onto the hero. `known` up to 5 leaves nothing to choose. `tutorial` shows a step of the first-visit tutorial. E.g. ?core=earth&known=14, ?known=5, ?weapon=crystal-shield (three abilities), ?weapon=none&torch=0 (empty slots), ?tutorial=2, ?width=380.',
    controls: [
        { kind: 'select', id: 'core', label: 'Core', options: CORES.map(({ value, label }) => ({ value, label })), defaultValue: CORES[0]!.value },
        { kind: 'range', id: 'known', label: 'Known abilities', min: PREP_ABILITY_SLOT_COUNT - 2, max: 24, step: 1, defaultValue: 9 },
        {
            kind: 'select',
            id: 'weapon',
            label: 'Weapon',
            options: [NO_WEAPON, ...WEAPONS].map(({ value, label }) => ({ value, label })),
            defaultValue: 'sword',
        },
        { kind: 'toggle', id: 'torch', label: 'Torch equipped', defaultValue: true },
        { kind: 'toggle', id: 'editing', label: 'In Edit Character', defaultValue: false },
        { kind: 'toggle', id: 'waiting', label: 'Waiting for a player', defaultValue: false },
        {
            kind: 'select',
            id: 'tutorial',
            label: 'Tutorial step',
            options: [
                { value: 'off', label: 'Off' },
                { value: '1', label: 'Step 1: swap' },
                { value: '2', label: 'Step 2: reorder' },
            ],
            defaultValue: 'off',
        },
        { kind: 'range', id: 'width', label: 'Center width', min: 280, max: 1400, step: 4, defaultValue: DEFAULT_WIDTH, unit: 'px' },
    ],
    render: (values, setValue) => <PrepStory values={values} setValue={setValue} />,
};
