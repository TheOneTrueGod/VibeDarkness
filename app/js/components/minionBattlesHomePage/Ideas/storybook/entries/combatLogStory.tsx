import React, { useMemo } from 'react';
import { getPortraitIds } from '../../../../../games/minion_battles/character_defs/portraits';
import type {
    CombatLogEntry,
    CombatLogUnitSnapshot,
} from '../../../../../games/minion_battles/game/combatLog/CombatLogStore';
import type { DamageSource } from '../../../../../games/minion_battles/game/EventBus';
import {
    COMBAT_LOG_MIN_HEIGHT_PX,
    CombatLogView,
} from '../../../../../games/minion_battles/ui/components/combatLog/CombatLogPanel';
import { ROUND_DURATION } from '../../../../../games/minion_battles/game/gameConstants';
import ObjectivePanel, { type ObjectivePanelRow } from '../../../../../games/minion_battles/ui/components/ObjectivePanel';
import ColumnSlotLobbySidebar from '../../../../battleUILayout/ColumnSlotLobbySidebar';
import { controlNumber, type StorybookEntry } from '../storybookTypes';

/** Throw Knife. */
const THROW_KNIFE_ABILITY_ID = 'throw_knife';

/** The dark wolf's bite. */
const WOLF_BITE_ABILITY_ID = '0003';

/** The battle's right column (BattleUISlotLayout `w-80`). */
const COLUMN_WIDTH_PX = 320;

function playerUnit(unitId: string, portraitIndex: number, allegiance: 'self' | 'ally'): CombatLogUnitSnapshot {
    const ids = getPortraitIds();
    const portraitId = ids.length > 0 ? ids[portraitIndex % ids.length] : undefined;
    return { unitId, characterId: 'player', ...(portraitId ? { portraitId } : {}), teamId: 'player', allegiance };
}

const YOU = playerUnit('you', 0, 'self');
const ALLY = playerUnit('ally', 1, 'ally');
const WOLF: CombatLogUnitSnapshot = { unitId: 'wolf', characterId: 'dark_wolf', teamId: 'enemy', allegiance: 'enemy' };
const BOAR: CombatLogUnitSnapshot = { unitId: 'boar', characterId: 'boar', teamId: 'enemy', allegiance: 'enemy' };

type Template = Omit<CombatLogEntry, 'id' | 'roundNumber' | 'gameTick' | 'gameTime' | 'sourceUnitId' | 'targetUnitId'>;

function plain(attacker: CombatLogUnitSnapshot | null, target: CombatLogUnitSnapshot, amount: number, source: DamageSource | null): Template {
    return { attacker, target, amount, incomingDamage: amount, armourRemoved: 0, shieldAbsorbed: 0, source };
}

function alerted(target: CombatLogUnitSnapshot): Template {
    return { kind: 'alert', attacker: null, target, amount: 0, incomingDamage: 0, armourRemoved: 0, shieldAbsorbed: 0, source: null };
}

const BLEED_TICK = plain(ALLY, WOLF, 3, { kind: 'buff', buffType: 'bleed' });
const KNIFE = plain(YOU, WOLF, 12, { kind: 'ability', abilityId: THROW_KNIFE_ABILITY_ID });

/**
 * One of each case plus repeats, as [template, seconds of world time before it]. Bleed ticks and knife volleys
 * repeat inside a quarter round (grouped as "xN"); the 6s gap skips empty quarters. Cycled to fill `count` rows.
 */
const SCRIPT: readonly (readonly [Template, number])[] = [
    [alerted(WOLF), 0.1],
    [alerted(BOAR), 0.05],
    [KNIFE, 0.2],
    [BLEED_TICK, 0.3],
    [plain(WOLF, YOU, 7, { kind: 'ability', abilityId: WOLF_BITE_ABILITY_ID }), 0.3],
    [BLEED_TICK, 0.4],
    [KNIFE, 0.2],
    [BLEED_TICK, 0.4],
    [{ ...plain(BOAR, ALLY, 4, { kind: 'ability', abilityId: 'no_such_ability' }), incomingDamage: 10, armourRemoved: 4, shieldAbsorbed: 2 }, 1.2],
    [plain(null, YOU, 5, { kind: 'terrain', terrainEffectType: 'dark_thorn' }), 0.4],
    [plain(null, YOU, 5, { kind: 'terrain', terrainEffectType: 'dark_thorn' }), 0.4],
    [plain(null, BOAR, 9, { kind: 'hazard' }), 1.5],
    [{ ...plain(WOLF, ALLY, 0, { kind: 'ability', abilityId: WOLF_BITE_ABILITY_ID }), incomingDamage: 6, armourRemoved: 6 }, 0.5],
    [{ ...plain(WOLF, ALLY, 0, { kind: 'ability', abilityId: WOLF_BITE_ABILITY_ID }), incomingDamage: 6, armourRemoved: 6 }, 0.5],
    [plain(YOU, BOAR, 2, { kind: 'other' }), 6],
    [plain(BOAR, YOU, 8, null), 0.8],
    [plain(YOU, BOAR, 13, { kind: 'ability', abilityId: THROW_KNIFE_ABILITY_ID }), 0.3],
];

const TICKS_PER_SECOND = 60;

function demoEntries(count: number): CombatLogEntry[] {
    let gameTime = 0;
    return Array.from({ length: count }, (_, i) => {
        const [t, gap] = SCRIPT[i % SCRIPT.length]!;
        gameTime += gap;
        return {
            ...t,
            id: i + 1,
            roundNumber: Math.floor(gameTime / ROUND_DURATION) + 1,
            gameTick: Math.round(gameTime * TICKS_PER_SECOND),
            gameTime,
            sourceUnitId: t.attacker?.unitId ?? null,
            targetUnitId: t.target?.unitId ?? 'unknown',
        };
    });
}

const OBJECTIVE_LABELS = [
    'Destroy Spawners (1/2)',
    'Escort the cart to the gate',
    'Keep the lantern lit',
    'Defeat the Dark Wolf',
    'Find the hidden cache',
    'Survive until dawn',
    'Rescue the villagers (2/5)',
    'Attune all of the crystals (5/12)',
];

function demoObjectives(count: number): ObjectivePanelRow[] {
    return Array.from({ length: count }, (_, i) => ({
        id: `o${i}`,
        label: OBJECTIVE_LABELS[i % OBJECTIVE_LABELS.length]!,
        completed: i === 1,
        optional: i >= 5,
    }));
}

function CombatLogPreview({ count, objectives, height }: { count: number; objectives: number; height: number }) {
    const entries = useMemo(() => demoEntries(count), [count]);
    const rows = useMemo(() => demoObjectives(objectives), [objectives]);
    return (
        <div className="flex flex-col gap-2 text-gray-200">
            <p className="text-xs text-gray-400">
                The battle&apos;s right column, {COLUMN_WIDTH_PX}x{height}: objectives at natural height, the log
                fills the rest and never drops under {COMBAT_LOG_MIN_HEIGHT_PX}px (the objectives scroll first).
                Hover a row for its tooltip.
            </p>
            <div className="flex flex-col border-r border-border-custom" style={{ width: COLUMN_WIDTH_PX, height }}>
                <ColumnSlotLobbySidebar
                    headerButtons={<span className="text-xs text-gray-500">Header buttons</span>}
                    topContent={<ObjectivePanel objectives={rows} />}
                    childrenMinHeightPx={COMBAT_LOG_MIN_HEIGHT_PX}
                >
                    <CombatLogView entries={entries} />
                </ColumnSlotLobbySidebar>
            </div>
        </div>
    );
}

export const COMBAT_LOG_STORY: StorybookEntry = {
    id: 'combat-log',
    name: 'Combat Log',
    description:
        'CombatLogView in the battle right column (under the objectives) with fake entries: abilities, an unknown ability, bleeding, terrain and hazard hits with no attacker, a fully armoured hit, and one with no source. Repeats in the same quarter round group as "xN"; quarter-round dividers skip empty quarters. E.g. ?count=0 for the empty state, ?count=40 to scroll, ?objectives=8&height=300 to see the objectives shrink and scroll above the log\'s minimum height.',
    controls: [
        { kind: 'range', id: 'count', label: 'Entries', min: 0, max: 60, defaultValue: 15 },
        { kind: 'range', id: 'objectives', label: 'Objectives', min: 0, max: 8, defaultValue: 2 },
        { kind: 'range', id: 'height', label: 'Column height', min: 200, max: 900, defaultValue: 560 },
    ],
    render: (values) => (
        <CombatLogPreview
            count={controlNumber(values, 'count')}
            objectives={controlNumber(values, 'objectives')}
            height={controlNumber(values, 'height')}
        />
    ),
};
