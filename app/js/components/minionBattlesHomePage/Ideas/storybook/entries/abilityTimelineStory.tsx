import React from 'react';
import { getAllAbilities } from '../../../../../games/minion_battles/abilities/AbilityRegistry';
import type { AbilityStatic } from '../../../../../games/minion_battles/abilities/Ability';
import { hasCastTimeline } from '../../../../../games/minion_battles/abilities/abilityTimings';
import { simplifiedAbilityTimelineFor } from '../../../../../games/minion_battles/abilities/simplifiedAbilityTimeline';
import { SimplifiedAbilityTimeline } from '../../../../../games/minion_battles/ui/components/SimplifiedAbilityTimeline';
import { controlNumber, controlString, matchesSearch, type StorybookEntry } from '../storybookTypes';

/** Roughly an ability tooltip's width. */
const TOOLTIP_WIDTH_PX = 260;

function castableAbilities(): AbilityStatic[] {
    return getAllAbilities()
        .filter((a) => hasCastTimeline(a))
        .sort((a, b) => a.name.localeCompare(b.name));
}

function TooltipFrame({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <div
            className="flex flex-col gap-2 rounded-md border border-dark-600 bg-dark-800 px-3 py-2 shadow-lg"
            style={{ width: TOOLTIP_WIDTH_PX }}
        >
            <span className="text-sm font-semibold text-gray-100">{title}</span>
            {children}
        </div>
    );
}

export const ABILITY_TIMELINE_STORY: StorybookEntry = {
    id: 'ability-timeline',
    name: 'Ability Timeline',
    description:
        'SimplifiedAbilityTimeline for ability tooltips: windup, active and cooldown, each as wide as its share of the cast with its duration in a black circle (tenths under 2s, whole seconds from 2s). The first card uses the Windup / Active / Cooldown sliders; the rest are real abilities. E.g. ?ability=slash&count=4.',
    controls: [
        { kind: 'range', id: 'windup', label: 'Windup', min: 0, max: 5, step: 0.05, defaultValue: 0.4 },
        { kind: 'range', id: 'active', label: 'Active', min: 0, max: 5, step: 0.05, defaultValue: 0.2 },
        { kind: 'range', id: 'cooldown', label: 'Cooldown', min: 0, max: 5, step: 0.05, defaultValue: 2.5 },
        {
            kind: 'search',
            id: 'ability',
            label: 'Ability',
            placeholder: 'Name or id…',
            suggestions: castableAbilities().map((a) => a.name),
            defaultValue: '',
        },
        { kind: 'range', id: 'count', label: 'Abilities shown', min: 1, max: 40, defaultValue: 12 },
    ],
    render: (values) => {
        const query = controlString(values, 'ability');
        const abilities = castableAbilities()
            .filter((a) => matchesSearch(query, a.name, a.id))
            .slice(0, controlNumber(values, 'count'));
        return (
            <div className="flex flex-wrap gap-3">
                <TooltipFrame title="Custom (sliders)">
                    <SimplifiedAbilityTimeline
                        timeline={{
                            windup: controlNumber(values, 'windup'),
                            active: controlNumber(values, 'active'),
                            cooldown: controlNumber(values, 'cooldown'),
                        }}
                    />
                </TooltipFrame>
                {abilities.map((ability) => (
                    <TooltipFrame key={ability.id} title={ability.name}>
                        <SimplifiedAbilityTimeline timeline={simplifiedAbilityTimelineFor(ability)} />
                    </TooltipFrame>
                ))}
            </div>
        );
    },
};
