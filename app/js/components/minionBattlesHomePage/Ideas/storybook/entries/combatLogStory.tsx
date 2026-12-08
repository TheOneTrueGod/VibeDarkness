import React, { useMemo } from 'react';
import { getPortraitIds } from '../../../../../games/minion_battles/character_defs/portraits';
import type {
    CombatLogEntry,
    CombatLogUnitSnapshot,
} from '../../../../../games/minion_battles/game/combatLog/CombatLogStore';
import type { DamageSource } from '../../../../../games/minion_battles/game/EventBus';
import { CombatLogView } from '../../../../../games/minion_battles/ui/components/combatLog/CombatLogPanel';
import { controlNumber, controlString, type StorybookEntry } from '../storybookTypes';

/** Throw Knife. */
const THROW_KNIFE_ABILITY_ID = 'throw_knife';

/** The dark wolf's bite. */
const WOLF_BITE_ABILITY_ID = '0003';

/** The bottom-right battle slot: 320x238 with 16px padding. */
const SLOT_WIDTH_PX = 320;
const SLOT_HEIGHT_PX = 238;
const SLOT_PADDING_PX = 16;

function playerUnit(unitId: string, portraitIndex: number, allegiance: 'self' | 'ally'): CombatLogUnitSnapshot {
    const ids = getPortraitIds();
    const portraitId = ids.length > 0 ? ids[portraitIndex % ids.length] : undefined;
    return { unitId, characterId: 'player', ...(portraitId ? { portraitId } : {}), teamId: 'player', allegiance };
}

const YOU = playerUnit('you', 0, 'self');
const ALLY = playerUnit('ally', 1, 'ally');
const WOLF: CombatLogUnitSnapshot = { unitId: 'wolf', characterId: 'dark_wolf', teamId: 'enemy', allegiance: 'enemy' };
const BOAR: CombatLogUnitSnapshot = { unitId: 'boar', characterId: 'boar', teamId: 'enemy', allegiance: 'enemy' };

type Template = Omit<CombatLogEntry, 'id' | 'gameTick' | 'sourceUnitId' | 'targetUnitId'>;

function plain(attacker: CombatLogUnitSnapshot | null, target: CombatLogUnitSnapshot, amount: number, source: DamageSource | null): Template {
    return { attacker, target, amount, incomingDamage: amount, armourRemoved: 0, shieldAbsorbed: 0, source };
}

/** One of each case, cycled to fill `count` rows. */
const TEMPLATES: readonly Template[] = [
    plain(YOU, WOLF, 12, { kind: 'ability', abilityId: THROW_KNIFE_ABILITY_ID }),
    plain(WOLF, YOU, 7, { kind: 'ability', abilityId: WOLF_BITE_ABILITY_ID }),
    { ...plain(BOAR, ALLY, 4, { kind: 'ability', abilityId: 'no_such_ability' }), incomingDamage: 10, armourRemoved: 4, shieldAbsorbed: 2 },
    plain(ALLY, WOLF, 3, { kind: 'buff', buffType: 'bleed' }),
    plain(null, YOU, 5, { kind: 'terrain', terrainEffectType: 'dark_thorn' }),
    plain(null, BOAR, 9, { kind: 'hazard' }),
    { ...plain(WOLF, ALLY, 0, { kind: 'ability', abilityId: WOLF_BITE_ABILITY_ID }), incomingDamage: 6, armourRemoved: 6 },
    plain(YOU, BOAR, 2, { kind: 'other' }),
    plain(BOAR, YOU, 8, null),
];

function demoEntries(count: number): CombatLogEntry[] {
    return Array.from({ length: count }, (_, i) => {
        const t = TEMPLATES[i % TEMPLATES.length]!;
        return {
            ...t,
            id: i + 1,
            gameTick: i * 10,
            sourceUnitId: t.attacker?.unitId ?? null,
            targetUnitId: t.target?.unitId ?? 'unknown',
        };
    });
}

function CombatLogPreview({ count, size }: { count: number; size: string }) {
    const entries = useMemo(() => demoEntries(count), [count]);
    const slot = size === 'slot';
    return (
        <div className="flex flex-col gap-2 text-gray-200">
            <p className="text-xs text-gray-400">
                {slot ? `Battle slot: ${SLOT_WIDTH_PX}x${SLOT_HEIGHT_PX}, ${SLOT_PADDING_PX}px padding.` : 'Tall: 320x480.'}{' '}
                Hover a row for its tooltip.
            </p>
            <div
                className="box-border rounded border border-dashed border-dark-600"
                style={{
                    width: SLOT_WIDTH_PX,
                    height: slot ? SLOT_HEIGHT_PX : 480,
                    padding: slot ? SLOT_PADDING_PX : 0,
                }}
            >
                <CombatLogView entries={entries} />
            </div>
        </div>
    );
}

export const COMBAT_LOG_STORY: StorybookEntry = {
    id: 'combat-log',
    name: 'Combat Log',
    description:
        'CombatLogView with fake entries: abilities, an unknown ability, bleeding, terrain and hazard hits with no attacker, a fully armoured hit, and one with no source. E.g. ?count=0 for the empty state, ?count=40 to scroll.',
    controls: [
        { kind: 'range', id: 'count', label: 'Entries', min: 0, max: 60, defaultValue: 9 },
        {
            kind: 'select',
            id: 'size',
            label: 'Size',
            options: [
                { value: 'slot', label: 'Battle slot' },
                { value: 'tall', label: 'Tall' },
            ],
            defaultValue: 'slot',
        },
    ],
    render: (values) => <CombatLogPreview count={controlNumber(values, 'count')} size={controlString(values, 'size')} />,
};
