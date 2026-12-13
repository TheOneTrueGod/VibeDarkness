import React, { useMemo, useState } from 'react';
import { getAllAbilities } from '../../../../../games/minion_battles/abilities/AbilityRegistry';
import { fromCampaignCharacterData } from '../../../../../games/minion_battles/character_defs/CampaignCharacter';
import { PREP_ABILITY_SLOT_COUNT } from '../../../../../games/minion_battles/storylines/questPrepLoadout';
import { PREP_KNOWN_ABILITIES_TUTORIAL } from '../../../../../games/minion_battles/storylines/screenTutorials';
import ScreenTutorialOverlay from '../../../../../games/minion_battles/ui/components/tutorial/ScreenTutorialOverlay';
import { PrepAbilityDragProvider } from '../../../../../games/minion_battles/ui/pages/characterSelect/prep/PrepAbilityDrag';
import { PrepAbilityPicker } from '../../../../../games/minion_battles/ui/pages/characterSelect/prep/PrepAbilityPicker';
import { PrepAbilitySlotBar } from '../../../../../games/minion_battles/ui/pages/characterSelect/prep/PrepAbilitySlotBar';
import { controlNumber, controlString, type StorybookEntry } from '../storybookTypes';

function PrepAbilitiesPreview({
    known,
    tutorialStep,
    setTutorialStep,
}: {
    known: number;
    /** 0-based step shown, or null for no tutorial. */
    tutorialStep: number | null;
    setTutorialStep: (step: number | null) => void;
}) {
    const character = useMemo(
        () =>
            fromCampaignCharacterData({
                id: 'storybook_character',
                equipment: [],
                knowledge: {},
                traits: [],
                portraitId: 'portrait_a',
                battleChipDetails: {},
                campaignId: '',
                missionId: '',
            }),
        [],
    );
    const knownIds = useMemo(() => getAllAbilities().slice(0, known).map((a) => a.id), [known]);
    const [prepared, setPrepared] = useState<string[] | null>(null);
    const preparedIds = (prepared ?? knownIds.slice(0, PREP_ABILITY_SLOT_COUNT)).filter((id) => knownIds.includes(id));
    const slotsFull = preparedIds.length >= PREP_ABILITY_SLOT_COUNT;

    const place = (slotIndex: number, abilityId: string) => {
        const next = preparedIds.filter((id) => id !== abilityId);
        if (slotIndex < next.length) next[slotIndex] = abilityId;
        else next.push(abilityId);
        setPrepared(next);
    };
    const reorder = (from: number, insertIndex: number) => {
        const next = [...preparedIds];
        const [moved] = next.splice(from, 1);
        next.splice(insertIndex > from ? insertIndex - 1 : insertIndex, 0, moved!);
        setPrepared(next);
    };

    const steps = PREP_KNOWN_ABILITIES_TUTORIAL.steps.length;
    return (
        <PrepAbilityDragProvider>
            <div className="flex h-[80vh] w-full max-w-5xl flex-col gap-3 rounded-lg border border-border-custom bg-dark-900/60 p-3">
                <div className="flex min-h-0 flex-1 flex-col rounded-xl bg-black/50 p-3">
                    <PrepAbilityPicker
                        character={character}
                        selectableIds={knownIds}
                        selectedPrimaryIds={preparedIds}
                        slotsFull={slotsFull}
                        onAdd={(id) => setPrepared([...preparedIds, id])}
                        onPlace={place}
                    />
                </div>
                <div className="shrink-0">
                    <PrepAbilitySlotBar
                        character={character}
                        selectedPrimaryIds={preparedIds}
                        onRemove={(id) => setPrepared(preparedIds.filter((p) => p !== id))}
                        onReorder={reorder}
                    />
                </div>
            </div>
            {tutorialStep !== null && (
                <ScreenTutorialOverlay
                    tutorial={{ def: PREP_KNOWN_ABILITIES_TUTORIAL, step: Math.min(tutorialStep, steps - 1) }}
                    onNext={() => setTutorialStep(tutorialStep + 1 < steps ? tutorialStep + 1 : null)}
                    onSkip={() => setTutorialStep(null)}
                />
            )}
        </PrepAbilityDragProvider>
    );
}

/** The Prepare screen's Known Abilities picker and prepared-slot bar, with its first-visit tutorial. */
export const PREP_ABILITIES_STORY: StorybookEntry = {
    id: 'prep-abilities',
    name: 'Prepare Abilities',
    description:
        'Prepare screen with more known abilities than slots: the Known Abilities picker over the prepared bar (drag to swap or reorder). `tutorial` shows a step of the first-visit tutorial. E.g. ?tutorial=2 points at the prepared bar.',
    controls: [
        { kind: 'range', id: 'known', label: 'Known abilities', min: PREP_ABILITY_SLOT_COUNT + 1, max: 20, step: 1, defaultValue: 10 },
        {
            kind: 'select',
            id: 'tutorial',
            label: 'Tutorial step',
            options: [
                { value: 'off', label: 'Off' },
                { value: '1', label: 'Step 1: swap' },
                { value: '2', label: 'Step 2: reorder' },
            ],
            defaultValue: '1',
        },
    ],
    render: (values, setValue) => {
        const tutorial = controlString(values, 'tutorial');
        return (
            <PrepAbilitiesPreview
                known={controlNumber(values, 'known')}
                tutorialStep={tutorial === 'off' ? null : Number(tutorial) - 1}
                setTutorialStep={(step) => setValue('tutorial', step === null ? 'off' : String(step + 1))}
            />
        );
    },
};
