/**
 * The battle's slot layout with its collapsible side columns, on placeholder regions with the real right column
 * (lobby sidebar, objectives, combat log).
 */
import React from 'react';
import BattleUISlotLayout from '../../../../battleUILayout/BattleUISlotLayout';
import { battleRightColumn } from '../../../../battleUILayout/battleRightColumn';
import ColumnSlotLobbySidebar from '../../../../battleUILayout/ColumnSlotLobbySidebar';
import { CombatLogView, COMBAT_LOG_MIN_HEIGHT_PX } from '../../../../../games/minion_battles/ui/components/combatLog/CombatLogPanel';
import ObjectivePanel from '../../../../../games/minion_battles/ui/components/ObjectivePanel';
import { controlBoolean, type StorybookEntry } from '../storybookTypes';

const PLACEHOLDER = 'flex h-full items-center justify-center text-xs text-gray-400';

function BattleLayoutPreview({ bottomBand }: { bottomBand: boolean }) {
    const { rightColumn, rightColumnCompact } = battleRightColumn(
        <ColumnSlotLobbySidebar
            headerButtons={<span className="text-xs text-gray-500">Header buttons</span>}
            topContent={<ObjectivePanel objectives={[{ id: 'o', label: 'Defeat the Dark Wolf', completed: false }]} />}
        />,
        <CombatLogView entries={[]} />,
        COMBAT_LOG_MIN_HEIGHT_PX,
    );
    return (
        <div className="h-[640px] w-full text-gray-200">
            <BattleUISlotLayout
                leftColumn={<div className={PLACEHOLDER}>Party and actions</div>}
                center={<div className={`${PLACEHOLDER} bg-dark-900`}>Viewport</div>}
                rightColumn={rightColumn}
                showBottomBand={bottomBand}
                collapsibleColumns={{ leftLabel: 'party and actions', rightLabel: 'combat log', rightColumnCompact }}
            />
        </div>
    );
}

export const BATTLE_LAYOUT_STORY: StorybookEntry = {
    id: 'battle-layout',
    name: 'Battle Layout',
    description:
        'The battle screen regions with the double-chevron buttons that hide the side columns. While the right column is hidden, its buttons and objectives float over the viewport. The choice is remembered in this browser, battles included. `band=0` leaves out the bottom band, so the columns run to the floor.',
    controls: [{ kind: 'toggle', id: 'band', label: 'Bottom band', defaultValue: true }],
    render: (values) => <BattleLayoutPreview bottomBand={controlBoolean(values, 'band')} />,
};
