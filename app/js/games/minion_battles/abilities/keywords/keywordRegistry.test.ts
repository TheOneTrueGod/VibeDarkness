import { describe, it, expect } from 'vitest';
import { BLEED_STACKS_PER_DAMAGE } from '../../buffs/BleedBuff';
import { GUARD_SHIELD_FLOOR, GUARD_SHIELD_MAX_HITS } from '../../card_defs/07_command_core/0712_Guard/guardConstants';
import { BLEED_TICKS_PER_ROUND } from '../../game/dotTick';
import {
    formatKeywordLine,
    formatKeywordText,
    getKeyword,
    keywordGlossaryEntries,
    listGlossaryEntries,
    registerKeyword,
} from './keywordRegistry';
import { resolveTooltipLine } from '../tooltipTokens';

describe('keywordRegistry', () => {
    it('registers bright and knockback', () => {
        expect(getKeyword('bright')?.displayName).toBe('Bright');
        expect(getKeyword('knockback')?.displayName).toBe('Knockback');
        expect(getKeyword('pull')?.displayName).toBe('Pull');
    });

    it('formats current tooltip strings', () => {
        expect(formatKeywordText('bright', 3)).toBe('Bright 3');
        expect(formatKeywordText('knockback', 1)).toBe('Knockback 1');
        expect(formatKeywordText('pull', 3)).toBe('Pull 3');
        expect(formatKeywordLine({ keyword: 'bright', n: 3 })).toBe('{Bright 3}');
    });

    it('describes Guard Shield as a shield that refills after every hit', () => {
        expect(keywordGlossaryEntries(['Guard Shield'])).toEqual([{
            title: 'Guard Shield',
            description: `Shield that refills to {*${GUARD_SHIELD_FLOOR}} after every hit, for up to {${GUARD_SHIELD_MAX_HITS}} hits`,
        }]);
    });

    it('describes Bleed as one damage per ten stacks each eighth of a round', () => {
        expect(keywordGlossaryEntries(['Bleed'])).toEqual([{
            title: 'Bleed',
            description: `Deals {1} damage per {${BLEED_STACKS_PER_DAMAGE}} stacks every {1/${BLEED_TICKS_PER_ROUND}} round.`,
        }]);
    });

    it('shows a glossary card for a numbered use, and knockback and Stun have cards', () => {
        expect(keywordGlossaryEntries(['Bleed 3']).map((entry) => entry.title)).toEqual(['Bleed']);
        expect(keywordGlossaryEntries(['Stun 2']).map((entry) => entry.title)).toEqual(['Stun']);
        expect(keywordGlossaryEntries(['Knockback 3']).map((entry) => entry.title)).toEqual(['Knockback 3']);
        expect(keywordGlossaryEntries(['Pull 2']).map((entry) => entry.description)).toEqual([
            'Pulls the target toward the source and interrupts it.',
        ]);
        expect(keywordGlossaryEntries(['Bleeder'])).toEqual([]);
    });

    it('shows the Echo card for any count', () => {
        expect(keywordGlossaryEntries(['Echo 2', 'Echo 3']).map((entry) => entry.title)).toEqual(['Echo']);
    });

    it('throws for unregistered keyword', () => {
        expect(() => formatKeywordText('nope' as never, 1)).toThrow();
    });

    it('registers devourLight', () => {
        expect(formatKeywordText('devourLight', 1)).toBe('Devour Light 1');
    });

    it('registerKeyword adds a def', () => {
        registerKeyword({ id: 'devourLight', displayName: 'Devour Light', formatTooltip: (n) => `Devour Light ${n}` });
        expect(formatKeywordText('devourLight', 2)).toBe('Devour Light 2');
    });

    it('knockback token binding delegates to registry output', () => {
        const segs = resolveTooltipLine('{{K}}', { K: { kind: 'knockback', tier: 1 } }, {});
        expect(segs).toEqual([{ text: 'Knockback 1', role: 'dynamic' }]);
    });
    it('bright stamps the casting unit, ability and team onto the light it spawns', () => {
        const added: Array<{ ownerUnitId?: string; ownerAbilityId?: string; teamId?: string }> = [];
        const engine = { roundNumber: 1, addLightSource: (ls: (typeof added)[number]) => added.push(ls) };
        const caster = { id: 'u1', x: 10, y: 20, teamId: 'player' };
        getKeyword('bright')!.resolve!({ engine, caster, abilityId: '0000' } as never, 3);
        expect(added).toHaveLength(1);
        expect(added[0]).toMatchObject({ ownerUnitId: 'u1', ownerAbilityId: '0000', teamId: 'player' });
    });

    it('registers pierce as a tooltip-only keyword with a reminder card', () => {
        expect(formatKeywordText('pierce', 1)).toBe('Pierce 1');
        expect(getKeyword('pierce')?.resolve).toBeUndefined();
        expect(keywordGlossaryEntries(['Pierce 1'])).toEqual([
            { title: 'Pierce 1', description: 'Passes through and hits up to {1} more enemy' },
        ]);
    });

    it('registers pack as a tooltip-only keyword with a reminder card', () => {
        expect(formatKeywordText('pack', 2)).toBe('Pack 2');
        expect(getKeyword('pack')?.resolve).toBeUndefined();
        expect(keywordGlossaryEntries(['Pack 2'])).toEqual([{
            title: 'Pack 2',
            description: 'Up to {2} other spirits near the commanded one repeat this command.',
        }]);
    });

    it('lists every glossary term and described keyword, sorted by title', () => {
        const entries = listGlossaryEntries();
        const titles = entries.map((e) => e.title);
        expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b)));
        expect(entries).toContainEqual(expect.objectContaining({ kind: 'keyword', title: 'Pack' }));
        expect(entries).toContainEqual(expect.objectContaining({ kind: 'keyword', title: 'Rend' }));
        expect(entries).toContainEqual(expect.objectContaining({ kind: 'term', title: 'Bleed' }));
        expect(titles).not.toContain('Devour Light');
    });
});

describe('keyword inline forms', () => {
    it('a sentence form of Knockback opens the Knockback reminder card', () => {
        expect(keywordGlossaryEntries(['knock them back']).map((e) => e.title)).toEqual(['Knockback']);
        expect(keywordGlossaryEntries(['knocks back']).map((e) => e.title)).toEqual(['Knockback']);
        expect(keywordGlossaryEntries(['pulls them in']).map((e) => e.title)).toEqual(['Pull']);
    });

    it('a knockback binding with a phrase shows the phrase instead of "Knockback N"', () => {
        const segs = resolveTooltipLine('{{K}}', { K: { kind: 'knockback', tier: 3, phrase: 'knock them back' } }, {});
        expect(segs).toEqual([{ text: 'knock them back', role: 'dynamic' }]);
    });
});
