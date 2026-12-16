import React from 'react';
import ObjectivePanel, {
    type ObjectivePanelRow,
} from '../../../../../games/minion_battles/ui/components/ObjectivePanel';
import {
    VictoryObjectiveList,
    type VictoryObjectiveRow,
} from '../../../../../games/minion_battles/ui/components/victoryPopover/VictoryPopover';
import { controlBoolean, controlNumber, type StorybookControlValues, type StorybookEntry } from '../storybookTypes';
import type { ObjectiveProgressBarData } from '../../../../../games/minion_battles/game/managers/ObjectiveManager';

/** Crystals in the preview's side objective, and the thresholds that take an approach wolf away (Castle Courtyard). */
const PREVIEW_CRYSTALS = 12;
const PREVIEW_WOLF_THRESHOLDS = [0.5, 0.75, 1];

function previewBar(lit: number): ObjectiveProgressBarData {
    return {
        current: lit,
        total: PREVIEW_CRYSTALS,
        milestones: PREVIEW_WOLF_THRESHOLDS.map((fraction) => ({
            fraction,
            characterId: 'dark_wolf',
            creatures: 1,
            reached: lit >= PREVIEW_CRYSTALS * fraction,
        })),
    };
}

function ObjectivesPreview({ values }: { values: StorybookControlValues }) {
    const done = controlBoolean(values, 'done');
    const lit = done ? PREVIEW_CRYSTALS : Math.min(PREVIEW_CRYSTALS, Math.max(0, Math.round(controlNumber(values, 'lit'))));
    const panelRows: ObjectivePanelRow[] = [
        { id: 'destroy', label: 'Destroy Spawners (1/2)', completed: false },
        {
            id: 'attune',
            label: `Attune all of the crystals (${lit}/${PREVIEW_CRYSTALS})`,
            completed: lit >= PREVIEW_CRYSTALS,
            optional: true,
            progressBar: previewBar(lit),
        },
    ];
    const victoryRows: VictoryObjectiveRow[] = [
        { id: 'destroy', label: 'Destroy Spawners (2/2)' },
        { id: 'attune', label: 'Attune all of the crystals', optional: true, completed: done },
    ];
    return (
        <div className="flex flex-wrap items-start gap-8">
            <section className="flex w-64 flex-col gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400">Battle objectives panel</h3>
                <div className="border border-border-custom bg-surface px-3 py-1.5">
                    <ObjectivePanel objectives={panelRows} />
                </div>
            </section>
            <section className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400">Victory popover rows</h3>
                <div className="rounded-lg border border-border-custom bg-surface px-4 py-3">
                    <VictoryObjectiveList objectives={victoryRows} staggerMs={0} instant />
                </div>
            </section>
        </div>
    );
}

export const OBJECTIVES_STORY: StorybookEntry = {
    id: 'objectives',
    name: 'Objectives',
    description:
        'Battle objectives with an optional (side) objective, listed in its own Optional section: the sidebar ObjectivePanel and the victory popover rows. The optional objective uses `progressDisplay: \'bar\'`: a progress bar with a wolf icon at each spawn-reduction threshold (50%, 75%, 100%), each gone once reached; `lit` sets how many of the 12 crystals are attuned. `done=1` completes the optional objective; off, the victory popover shows it as not completed.',
    controls: [
        { kind: 'range', id: 'lit', label: 'Crystals attuned', min: 0, max: PREVIEW_CRYSTALS, step: 1, defaultValue: 5 },
        { kind: 'toggle', id: 'done', label: 'Optional objective done', defaultValue: false },
    ],
    render: (values) => <ObjectivesPreview values={values} />,
};
