import { describe, expect, it } from 'vitest';
import { dialogueBoxContinuations, storyPhraseHasBox } from '../storyDialogueBoxes';
import type { PostMissionPhrase } from '../storyTypes';
import { buildMissionStoryOverview, buildStorySteps, collectMidBattleStory, type StoryStepView } from './missionStoryOverview';
import { ObjectiveType } from '../objectiveTypes';
import { MISSION_MAP } from '..';

const line = (speakerId: string, text = 'x', textEffect?: 'title_bounce'): PostMissionPhrase => ({
    type: 'dialogue',
    speakerId,
    text,
    ...(textEffect ? { textEffect } : {}),
});

function dialogue(steps: StoryStepView[]) {
    return steps.filter((s): s is Extract<StoryStepView, { kind: 'dialogue' }> => s.kind === 'dialogue');
}

describe('dialogueBoxContinuations', () => {
    it('marks a box that carries on the same speaker as the box before it', () => {
        expect(dialogueBoxContinuations([line('1'), line('1'), line('2'), line('1')])).toEqual([false, true, false, false]);
    });

    it('looks through phrases that show no box, but not through a choice', () => {
        const phrases: PostMissionPhrase[] = [
            line('1'),
            { type: 'recover_hunger_auto', amount: 5 },
            line('1'),
            { type: 'choice', choiceId: 'c', options: [] },
            line('1'),
        ];
        expect(storyPhraseHasBox(phrases[1])).toBe(false);
        expect(dialogueBoxContinuations(phrases)).toEqual([false, false, true, false, false]);
    });

    it('never joins a box with a text effect', () => {
        expect(dialogueBoxContinuations([line('1'), line('1', 'T', 'title_bounce'), line('1')])).toEqual([false, false, false]);
    });
});

describe('buildStorySteps', () => {
    it('marks both ends of a split line', () => {
        const steps = dialogue(buildStorySteps([line('1'), line('1'), line('1'), line('2')]));
        expect(steps.map((s) => [s.continuesPrevious, s.continuesNext])).toEqual([
            [false, true],
            [true, true],
            [true, false],
            [false, false],
        ]);
    });

    it('describes what each choice option grants', () => {
        const [step] = buildStorySteps([
            {
                type: 'choice',
                choiceId: 'pick',
                options: [
                    { id: 'heal', label: 'Heal', action: { type: 'heal_wounds', amount: 3 } },
                    { id: 'skip', label: 'Skip', action: { type: 'grant_resources' } },
                ],
            },
        ]);
        expect(step.kind).toBe('choice');
        if (step.kind !== 'choice') return;
        expect(step.options.map((o) => o.leadsTo)).toEqual(['Heals 3 wounds', undefined]);
    });

    it('notes options built at play time', () => {
        const [step] = buildStorySteps([{ type: 'choice', choiceId: 'c', options: [] }], true);
        expect(step.kind === 'choice' && step.notes.length).toBe(1);
    });
});

describe('collectMidBattleStory', () => {
    it('lists level-event messages, objective chat and trigger messages with their triggers', () => {
        const entries = collectMidBattleStory({
            missionId: 'm',
            levelEvents: [
                { type: 'spawnWave', trigger: { atRound: 3 }, spawns: [], emittedMessage: 'wave', emittedByNpcId: '1' },
                { type: 'spawnWave', trigger: { atRound: 4 }, spawns: [] },
            ],
            battleObjectives: [
                {
                    id: 'reach',
                    label: 'Reach it',
                    objectiveType: ObjectiveType.ReachLocation,
                    toComplete: { type: 'atLeastRound', round: 2 } as never,
                    onComplete: [{ type: 'npcChat', text: 'done' }],
                },
            ],
            triggers: [
                {
                    id: 't',
                    events: [{ type: 'everyTick' }],
                    actions: [{ type: 'message', text: 'hi' }],
                },
            ],
        });
        expect(entries.map((e) => e.key)).toEqual(['event-0', 'objective-reach-0', 'trigger-t-0']);
        expect(entries[0].trigger).toContain('round 3');
        expect(entries[1].trigger).toContain('Reach it');
        expect(entries.every((e) => e.steps.length === 1)).toBe(true);
    });

    it('is empty for a mission that says nothing mid-battle', () => {
        expect(collectMidBattleStory({ missionId: 'm' })).toEqual([]);
    });
});

describe('buildMissionStoryOverview', () => {
    it('builds every registered mission and lists the edges out of it', () => {
        for (const mission of Object.values(MISSION_MAP)) {
            const story = buildMissionStoryOverview(mission, {
                edges: [{ fromMissionId: mission.missionId, result: 'victory', toMissionId: 'next' }],
                missionName: (id) => id.toUpperCase(),
            });
            expect(story.pre.length).toBe(mission.preMissionStory?.phrases.length ?? 0);
            expect(story.post.length).toBe(mission.postMissionStory?.phrases.length ?? 0);
            expect(story.outcomes).toEqual([
                { result: 'victory', toMissionId: 'next', toMissionName: 'NEXT', isSideMission: false, requiresQuestBankId: undefined },
            ]);
        }
    });
});
