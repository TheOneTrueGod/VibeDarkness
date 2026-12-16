import { describe, expect, it } from 'vitest';
import type { QuestSlotBank } from '../../../../storylines/questTypes';
import { MISSION_MAP_NODE_THEMES, MISSION_MAP_SIDE_QUEST_PURPLE, questBankNodeKind } from './missionMapNodeThemes';

const bank = (extra: Partial<QuestSlotBank> = {}): QuestSlotBank => ({
    id: 'test_bank',
    requiredClears: 1,
    filters: {},
    ...extra,
});

describe('questBankNodeKind', () => {
    it('picks the kind from the bank shape when no mapNodeKind is set', () => {
        expect(questBankNodeKind(bank())).toBe('questBoard');
    });

    it('uses the bank mapNodeKind when set', () => {
        expect(questBankNodeKind(bank({ mapNodeKind: 'optionalQuest' }))).toBe('optionalQuest');
        expect(questBankNodeKind(bank({ questDefId: 'anything', mapNodeKind: 'optionalQuest' }))).toBe('optionalQuest');
    });

    it('draws an optional quest in the side-quest purple, unlike the red side quest', () => {
        const theme = MISSION_MAP_NODE_THEMES.optionalQuest;
        expect(theme.glow).toBe(MISSION_MAP_SIDE_QUEST_PURPLE.glow);
        expect(theme.fill).not.toBe(MISSION_MAP_NODE_THEMES.sideQuest.fill);
    });
});
