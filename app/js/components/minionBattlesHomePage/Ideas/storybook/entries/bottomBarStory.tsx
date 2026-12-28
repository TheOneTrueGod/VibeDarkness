import React from 'react';
import { BOTTOM_BAR_LAYOUTS } from '../../bottomBar/bottomBarLayouts';
import { CardSizes, CLOSEUP_W, CompactStates, CompareTable, GearStates } from '../../bottomBar/bottomBarCloseups';
import { SLOT_REVEALS, type SlotReveal } from '../../bottomBar/bottomBarModel';
import { controlString, type StorybookEntry } from '../storybookTypes';

const PARTS: readonly { value: string; label: string; Render: React.ComponentType }[] = [
    { value: 'cards', label: 'Close-up: card sizes', Render: CardSizes },
    { value: 'states', label: 'Close-up: compact card states', Render: CompactStates },
    { value: 'gear', label: 'Close-up: item slots', Render: GearStates },
    { value: 'compare', label: 'Comparison table', Render: CompareTable },
];

/** The bottom bar proposals of plan 0019 at real size: today's bar and eight layouts, on a mock battle screen. */
export const BOTTOM_BAR_STORY: StorybookEntry = {
    id: 'bottom-bar',
    name: 'Bottom Bar Proposals',
    description:
        "Plan 0019: today's battle bottom bar and eight proposed layouts, drawn from the real abilities and item art. Proposals only, nothing here is in the game. Hover a card for its tooltip. slots reveals the second utility slot and the four consumables (example items). E.g. ?layout=rack&slots=all, ?layout=cards.",
    planId: '0019',
    controls: [
        {
            kind: 'select',
            id: 'layout',
            label: 'Layout',
            options: [
                { value: 'all', label: 'All layouts' },
                ...BOTTOM_BAR_LAYOUTS.map((l) => ({ value: l.id, label: l.number === 0 ? l.name : `${l.number}. ${l.name}` })),
                ...PARTS.map(({ value, label }) => ({ value, label })),
            ],
            defaultValue: 'all',
        },
        {
            kind: 'select',
            id: 'slots',
            label: 'Equipment slots',
            options: SLOT_REVEALS.map((r) => ({ value: r.value, label: r.label })),
            defaultValue: 'now',
        },
    ],
    render: (values) => {
        const pick = controlString(values, 'layout');
        const reveal = controlString(values, 'slots') as SlotReveal;
        const part = PARTS.find((p) => p.value === pick);
        if (part) return <div className="py-4" style={{ width: CLOSEUP_W }}><part.Render /></div>;
        const shown = pick === 'all' ? BOTTOM_BAR_LAYOUTS : BOTTOM_BAR_LAYOUTS.filter((l) => l.id === pick);
        return (
            <div className="flex flex-col gap-6">
                {shown.map((l) => (
                    <section key={l.id} className="flex flex-col gap-1.5">
                        <h4 className="text-sm font-semibold text-gray-100">
                            {l.number === 0 ? l.name : `${l.number}. ${l.name}`}
                            <span className="ml-2 font-normal text-gray-400">
                                {l.bandPx > 0 ? `${l.bandPx} px tall` : 'floats over the map'}, fits from a {l.minWindowPx(reveal)} px window
                            </span>
                        </h4>
                        {/* A new key per reveal: layouts with their own starting state begin again. */}
                        <l.Render key={reveal} reveal={reveal} />
                    </section>
                ))}
            </div>
        );
    },
};
