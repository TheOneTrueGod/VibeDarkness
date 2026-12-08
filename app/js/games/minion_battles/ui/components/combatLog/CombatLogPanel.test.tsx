import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { getAbility } from '../../../abilities/AbilityRegistry';
import type { CombatLogEntry } from '../../../game/combatLog/CombatLogStore';
import { CombatLogView } from './CombatLogPanel';
import { combatLogTooltipLines } from './combatLogText';

const THROW_KNIFE_ID = 'throw_knife';

function entry(overrides: Partial<CombatLogEntry> = {}): CombatLogEntry {
    return {
        id: 1,
        gameTick: 0,
        sourceUnitId: 'hero',
        targetUnitId: 'wolf',
        attacker: { unitId: 'hero', characterId: 'player', teamId: 'player', allegiance: 'self' },
        target: { unitId: 'wolf', characterId: 'dark_wolf', teamId: 'enemy', allegiance: 'enemy' },
        amount: 12,
        incomingDamage: 12,
        armourRemoved: 0,
        shieldAbsorbed: 0,
        source: { kind: 'ability', abilityId: THROW_KNIFE_ID },
        ...overrides,
    };
}

describe('CombatLogView', () => {
    it('shows the empty state', () => {
        const html = renderToStaticMarkup(<CombatLogView entries={[]} />);
        expect(html).toContain('Combat Log');
        expect(html).toContain('No damage yet.');
    });

    it('draws a row without naming the ability or units', () => {
        const html = renderToStaticMarkup(<CombatLogView entries={[entry()]} />);
        expect(html).toContain('damage to');
        expect(html).toMatch(/>12</);
        expect(getAbility(THROW_KNIFE_ID)?.name).toBeTruthy();
        expect(html).not.toContain(getAbility(THROW_KNIFE_ID)!.name);
        expect(html).not.toMatch(/alt="[^"]+"/);
        expect(html).not.toContain('title=');
    });
});

describe('combatLogTooltipLines', () => {
    it('speaks in allegiance and source kind, with the absorbed breakdown', () => {
        const lines = combatLogTooltipLines(
            entry({ amount: 4, incomingDamage: 10, armourRemoved: 4, shieldAbsorbed: 2 }),
        );
        expect(lines).toEqual([
            'You did 4 damage to an enemy with an ability.',
            'Incoming: 10',
            'Shield absorbed: 2',
            'Armour absorbed: 4',
        ]);
    });

    it('names the environment and bleeding generically', () => {
        const [line] = combatLogTooltipLines(entry({ attacker: null, source: { kind: 'buff', buffType: 'bleed' } }));
        expect(line).toBe('The environment did 12 damage to an enemy with bleeding.');
    });
});
