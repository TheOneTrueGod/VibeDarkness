import React from 'react';
import ObjectivePanel, {
    type ObjectivePanelRow,
} from '../../../../../games/minion_battles/ui/components/ObjectivePanel';
import {
    VictoryObjectiveList,
    type VictoryObjectiveRow,
} from '../../../../../games/minion_battles/ui/components/victoryPopover/VictoryPopover';
import { controlBoolean, type StorybookControlValues, type StorybookEntry } from '../storybookTypes';

function ObjectivesPreview({ values }: { values: StorybookControlValues }) {
    const done = controlBoolean(values, 'done');
    const panelRows: ObjectivePanelRow[] = [
        { id: 'destroy', label: 'Destroy Spawners (1/2)', completed: false },
        { id: 'attune', label: `Attune all of the crystals (${done ? '12/12' : '5/12'})`, completed: done, optional: true },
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
        'Battle objectives with an optional (side) objective, listed in its own Optional section: the sidebar ObjectivePanel and the victory popover rows. `done=1` completes the optional objective; off, the victory popover shows it as not completed.',
    controls: [{ kind: 'toggle', id: 'done', label: 'Optional objective done', defaultValue: false }],
    render: (values) => <ObjectivesPreview values={values} />,
};
