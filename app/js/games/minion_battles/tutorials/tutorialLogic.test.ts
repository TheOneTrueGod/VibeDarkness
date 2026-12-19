import { describe, expect, it } from 'vitest';
import { ENEMY_ALPHA_WOLF } from '../constants/enemyConstants';
import { readTutorialProgress } from '../../../accountKnowledge';
import {
    findScreenTutorial,
    findTriggeredTutorial,
    formatTutorialStepText,
    nextButtonLabel,
    progressAfterStep,
    stepAdvancedBy,
    TUTORIAL_TEXT_TERM_COLORS,
    tutorialTextSegments,
    unitMatchesTutorialFilter,
} from './tutorialLogic';
import { ABILITY_TIMING_TAG_COLORS } from '../abilities/abilityTimings';
import {
    TUTORIAL_ALPHA_ENRAGE,
    TUTORIAL_CC_RESISTANCE,
    TUTORIAL_HUSK_GRAB,
    TUTORIAL_JUGGERNAUT_FRAMES,
    TUTORIAL_REACTIONS,
    WORLD_OF_DARKNESS_TUTORIALS,
} from '../storylines/WorldOfDarkness/tutorials';
import { isLocalPlayerInReactionPause } from './reactionPauseQuery';
import type { TutorialDef } from './tutorialTypes';

const MOVE_THEN_PUNCH: TutorialDef = {
    id: 'move_then_punch',
    knowledgeKey: 'TutorialTest',
    title: 'Test',
    trigger: { type: 'battleStart', missionId: 'm1' },
    steps: [
        { text: 'Move', advance: { type: 'localOrder', withMove: true } },
        { text: 'Punch', advance: { type: 'localOrder', abilityIds: ['0120'] } },
    ],
};

const READ_ONLY: TutorialDef = {
    id: 'read_only',
    knowledgeKey: 'TutorialTest',
    title: 'Read',
    trigger: { type: 'battleStart', missionId: 'm2', withinSeconds: 5 },
    steps: [{ text: 'A', advance: { type: 'next' } }, { text: 'B', advance: { type: 'next', label: 'Good luck' } }],
};

const ALL = [MOVE_THEN_PUNCH, READ_ONLY];
const atStart = (missionId: string) => ({ missionId, gameTimeSeconds: 0 });

describe('findTriggeredTutorial', () => {
    it('starts the matching tutorial at step 0 when the player has no progress', () => {
        expect(findTriggeredTutorial(ALL, {}, atStart('m1'))).toEqual({ def: MOVE_THEN_PUNCH, step: 0 });
        expect(findTriggeredTutorial(ALL, undefined, atStart('m2'))).toEqual({ def: READ_ONLY, step: 0 });
    });

    it('shows nothing in a mission without a tutorial', () => {
        expect(findTriggeredTutorial(ALL, {}, atStart('other'))).toBeNull();
    });

    it('resumes at the stored step and skips finished tutorials', () => {
        const midway = { TutorialTest: { tutorials: { move_then_punch: { step: 1, done: false } } } };
        expect(findTriggeredTutorial(ALL, midway, atStart('m1'))).toEqual({ def: MOVE_THEN_PUNCH, step: 1 });
        const finished = { TutorialTest: { tutorials: { move_then_punch: { step: 1, done: true } } } };
        expect(findTriggeredTutorial(ALL, finished, atStart('m1'))).toBeNull();
    });

    it('keeps separate progress for each tutorial on one knowledge key', () => {
        const knowledge = { TutorialTest: { tutorials: { move_then_punch: { step: 1, done: true } } } };
        expect(findTriggeredTutorial(ALL, knowledge, atStart('m2'))).toEqual({ def: READ_ONLY, step: 0 });
    });

    it('only fires a battle-start tutorial inside its time window', () => {
        expect(findTriggeredTutorial(ALL, {}, { missionId: 'm1', gameTimeSeconds: 3 })).toBeNull();
        expect(findTriggeredTutorial(ALL, {}, { missionId: 'm2', gameTimeSeconds: 3 })).not.toBeNull();
    });

    it('clamps a stored step past the end', () => {
        const knowledge = { TutorialTest: { tutorials: { read_only: { step: 9, done: false } } } };
        expect(findTriggeredTutorial(ALL, knowledge, atStart('m2'))?.step).toBe(1);
    });
});

describe('stepAdvancedBy', () => {
    const [move, punch] = MOVE_THEN_PUNCH.steps;

    it('a move step needs an order with a move', () => {
        expect(stepAdvancedBy(move, { type: 'localOrder', abilityId: 'wait', hasMove: true })).toBe(true);
        expect(stepAdvancedBy(move, { type: 'localOrder', abilityId: '0120', hasMove: false })).toBe(false);
    });

    it('an ability step needs one of its abilities', () => {
        expect(stepAdvancedBy(punch, { type: 'localOrder', abilityId: '0120', hasMove: false })).toBe(true);
        expect(stepAdvancedBy(punch, { type: 'localOrder', abilityId: 'wait', hasMove: true })).toBe(false);
    });

    it('button steps never advance from orders', () => {
        expect(stepAdvancedBy(READ_ONLY.steps[0], { type: 'localOrder', abilityId: 'wait', hasMove: true })).toBe(false);
    });
});

describe('progress', () => {
    it('moves to the next step, then is done after the last', () => {
        expect(progressAfterStep(MOVE_THEN_PUNCH, 0)).toEqual({ step: 1, done: false });
        expect(progressAfterStep(MOVE_THEN_PUNCH, 1)).toEqual({ step: 1, done: true });
    });

    it('labels button steps', () => {
        expect(nextButtonLabel(READ_ONLY, 0)).toBe('Next');
        expect(nextButtonLabel(READ_ONLY, 1)).toBe('Good luck');
        expect(nextButtonLabel(MOVE_THEN_PUNCH, 0)).toBeNull();
    });

    it('reads stored progress defensively', () => {
        expect(readTutorialProgress({ K: { acquiredAt: 1 } }, 'K', 't')).toBeNull();
        expect(readTutorialProgress({ K: { tutorials: { t: { step: -2, done: 'yes' } } } }, 'K', 't')).toEqual({
            step: 0,
            done: false,
        });
        expect(readTutorialProgress({ K: { tutorials: { t: { step: 2, done: true } } } }, 'K', 't')).toEqual({
            step: 2,
            done: true,
        });
    });
});

describe('unitOnScreen trigger', () => {
    const STACKS: TutorialDef = {
        id: 'stacks',
        knowledgeKey: 'TutorialTest',
        title: 'Stacks',
        trigger: { type: 'unitOnScreen', unit: { minStackSize: 2, hostile: true } },
        steps: [{ text: 'A stack of {stackSize}.', advance: { type: 'next' } }],
    };
    const lone = { characterId: 'wolf', stackSize: 1, hostile: true, inJuggernautWindow: false, enraged: false };
    const stack = { characterId: 'wolf', stackSize: 3, hostile: true, inJuggernautWindow: false, enraged: false };
    const alliedStack = { characterId: 'wolf', stackSize: 3, hostile: false, inJuggernautWindow: false, enraged: false };
    const ctx = (unitsOnScreen: typeof lone[]) => ({ missionId: 'any', gameTimeSeconds: 40, unitsOnScreen });

    it('fires in any mission, at any time, once a matching unit is on screen', () => {
        expect(findTriggeredTutorial([STACKS], {}, ctx([lone]))).toBeNull();
        expect(findTriggeredTutorial([STACKS], {}, ctx([alliedStack]))).toBeNull();
        expect(findTriggeredTutorial([STACKS], {}, ctx([lone, stack]))).toEqual({ def: STACKS, step: 0 });
    });

    it('skips excluded tutorials', () => {
        expect(findTriggeredTutorial([STACKS], {}, ctx([stack]), new Set(['stacks']))).toBeNull();
    });

    it('matches every field of a unit filter', () => {
        expect(unitMatchesTutorialFilter(stack, {})).toBe(true);
        expect(unitMatchesTutorialFilter(stack, { characterId: 'wolf', minStackSize: 3 })).toBe(true);
        expect(unitMatchesTutorialFilter(stack, { characterId: 'slime' })).toBe(false);
        expect(unitMatchesTutorialFilter(stack, { minStackSize: 4 })).toBe(false);
    });

    it('fills {stackSize} from the pointed unit', () => {
        expect(formatTutorialStepText('A stack of {stackSize}.', stack)).toBe('A stack of 3.');
        expect(formatTutorialStepText('A stack of {stackSize}.', null)).toBe('A stack of several.');
    });
});

describe('juggernaut frames and pauseGame', () => {
    const JUGGERNAUT: TutorialDef = {
        id: 'jug',
        knowledgeKey: 'TutorialTest',
        title: 'Jug',
        trigger: { type: 'unitOnScreen', unit: { hostile: true, inJuggernautWindow: true } },
        pauseGame: true,
        steps: [{ text: 'This enemy has {Juggernaut} armour.', advance: { type: 'next' } }],
    };
    const calm = { characterId: 'alpha_wolf', stackSize: 1, hostile: true, inJuggernautWindow: false, enraged: false };
    const braced = { ...calm, inJuggernautWindow: true };
    const ctx = (unitsOnScreen: (typeof calm)[]) => ({ missionId: 'any', gameTimeSeconds: 40, unitsOnScreen });

    it('fires only while an enemy shows its juggernaut border', () => {
        expect(findTriggeredTutorial([JUGGERNAUT], {}, ctx([calm]))).toBeNull();
        expect(findTriggeredTutorial([JUGGERNAUT], {}, ctx([calm, braced]))).toEqual({ def: JUGGERNAUT, step: 0 });
        expect(findTriggeredTutorial([JUGGERNAUT], {}, ctx([{ ...braced, hostile: false }]))).toBeNull();
    });

    it('fires the alpha enrage tutorial only once the alpha is enraged', () => {
        const alpha = { ...calm, characterId: ENEMY_ALPHA_WOLF.characterId };
        expect(findTriggeredTutorial([TUTORIAL_ALPHA_ENRAGE], {}, ctx([alpha]))).toBeNull();
        expect(findTriggeredTutorial([TUTORIAL_ALPHA_ENRAGE], {}, ctx([{ ...alpha, enraged: true }]))?.def).toBe(
            TUTORIAL_ALPHA_ENRAGE,
        );
    });

    it('can be limited to pauseGame tutorials', () => {
        const onlyPausing = (def: TutorialDef) => def.pauseGame === true;
        expect(findTriggeredTutorial([MOVE_THEN_PUNCH, JUGGERNAUT], {}, ctx([braced]), undefined, onlyPausing)?.def).toBe(
            JUGGERNAUT,
        );
        expect(findTriggeredTutorial([MOVE_THEN_PUNCH], {}, atStart('m1'), undefined, onlyPausing)).toBeNull();
    });

    it('splits step text into plain and coloured-term runs', () => {
        expect(tutorialTextSegments('This enemy has {Juggernaut} armour.')).toEqual([
            { text: 'This enemy has ' },
            { text: 'Juggernaut', color: TUTORIAL_TEXT_TERM_COLORS.Juggernaut },
            { text: ' armour.' },
        ]);
        expect(tutorialTextSegments('No terms {unknown} here')).toEqual([{ text: 'No terms {unknown} here' }]);
        expect(TUTORIAL_TEXT_TERM_COLORS.Juggernaut).toBe(ABILITY_TIMING_TAG_COLORS.juggernaut);
    });
});

describe('reactions tutorial', () => {
    const KNOWS = { Reactions: { acquiredAt: 1 } };
    const paused = { missionId: 'any', gameTimeSeconds: 40, reactionPause: true };
    const calm = { missionId: 'any', gameTimeSeconds: 40, reactionPause: false };
    const tutorials = [TUTORIAL_REACTIONS];

    it('is registered under its own tutorial key and gated on Reactions', () => {
        expect(TUTORIAL_REACTIONS.knowledgeKey).toBe('TutorialReactions');
        expect(TUTORIAL_REACTIONS.requiresKnowledge).toBe('Reactions');
        expect(WORLD_OF_DARKNESS_TUTORIALS).toContain(TUTORIAL_REACTIONS);
    });

    it('triggers on the first reaction pause, in any mission', () => {
        expect(findTriggeredTutorial(tutorials, KNOWS, paused)).toEqual({ def: TUTORIAL_REACTIONS, step: 0 });
        expect(findTriggeredTutorial(tutorials, KNOWS, calm)).toBeNull();
    });

    it('is not shown to a player who does not know Reactions', () => {
        expect(findTriggeredTutorial(tutorials, {}, paused)).toBeNull();
    });

    it('never triggers again once done', () => {
        const done = { ...KNOWS, TutorialReactions: { tutorials: { reactions_intro: { step: 2, done: true } } } };
        expect(findTriggeredTutorial(tutorials, done, paused)).toBeNull();
    });

    it('reads the pause from the waiting unit reactionPending', () => {
        const engine = (reactionPending: unknown) => ({
            waitingForOrders: { waiters: [{ unitId: 'u1', ownerId: 'p1' }, { unitId: 'u2', ownerId: 'p2' }] },
            getUnit: (id: string) => (id === 'u1' ? { reactionPending } : {}),
        });
        expect(isLocalPlayerInReactionPause(engine({ abilityId: 'a', casterId: 'e' }), 'p1')).toBe(true);
        expect(isLocalPlayerInReactionPause(engine({ abilityId: 'a', casterId: 'e' }), 'p2')).toBe(false);
        expect(isLocalPlayerInReactionPause(engine(undefined), 'p1')).toBe(false);
        expect(isLocalPlayerInReactionPause({ waitingForOrders: null, getUnit: () => undefined }, 'p1')).toBe(false);
        expect(isLocalPlayerInReactionPause(null, 'p1')).toBe(false);
    });
});

describe('boss tutorials', () => {
    it('are registered with their own knowledge keys', () => {
        expect(TUTORIAL_CC_RESISTANCE.knowledgeKey).toBe('TutorialCcResistance');
        expect(TUTORIAL_CC_RESISTANCE.steps).toHaveLength(2);
        expect(TUTORIAL_JUGGERNAUT_FRAMES.knowledgeKey).toBe('TutorialJuggernautFrames');
        expect(TUTORIAL_JUGGERNAUT_FRAMES.pauseGame).toBe(true);
        expect(TUTORIAL_JUGGERNAUT_FRAMES.steps[0].text).toBe(
            "This enemy's blue border means it has juggernaut armour right now. " +
                'It is immune to stuns and knockbacks while it has this.',
        );
        expect(WORLD_OF_DARKNESS_TUTORIALS).toContain(TUTORIAL_CC_RESISTANCE);
        expect(WORLD_OF_DARKNESS_TUTORIALS).toContain(TUTORIAL_JUGGERNAUT_FRAMES);
    });
});

describe('screen trigger', () => {
    const PREP: TutorialDef = {
        id: 'prep_test',
        knowledgeKey: 'TutorialTest',
        title: 'Prep',
        trigger: { type: 'screen', screen: 'prepKnownAbilities' },
        steps: [{ text: 'A', advance: { type: 'next' } }, { text: 'B', advance: { type: 'next' } }],
    };
    const WITH_SCREEN = [...ALL, PREP];

    it('starts on its screen and resumes at the stored step until done', () => {
        expect(findScreenTutorial(WITH_SCREEN, {}, 'prepKnownAbilities')).toEqual({ def: PREP, step: 0 });
        const midway = { TutorialTest: { tutorials: { prep_test: { step: 1, done: false } } } };
        expect(findScreenTutorial(WITH_SCREEN, midway, 'prepKnownAbilities')).toEqual({ def: PREP, step: 1 });
        const finished = { TutorialTest: { tutorials: { prep_test: { step: 1, done: true } } } };
        expect(findScreenTutorial(WITH_SCREEN, finished, 'prepKnownAbilities')).toBeNull();
        expect(findScreenTutorial(WITH_SCREEN, {}, 'prepKnownAbilities', new Set(['prep_test']))).toBeNull();
    });

    it('never starts in a battle, and battle tutorials never start on a screen', () => {
        expect(findTriggeredTutorial([PREP], {}, atStart('m1'))).toBeNull();
        expect(findScreenTutorial(ALL, {}, 'prepKnownAbilities')).toBeNull();
    });
});

describe('husk grab tutorial', () => {
    const ctx = (localGrabDefIds?: string[]) => ({ missionId: 'any', gameTimeSeconds: 100, localGrabDefIds });

    it('starts only while a husk grab holds the local player', () => {
        expect(findTriggeredTutorial([TUTORIAL_HUSK_GRAB], {}, ctx())).toBeNull();
        expect(findTriggeredTutorial([TUTORIAL_HUSK_GRAB], {}, ctx(['otherGrab']))).toBeNull();
        expect(findTriggeredTutorial([TUTORIAL_HUSK_GRAB], {}, ctx(['huskGrasp']))?.def).toBe(TUTORIAL_HUSK_GRAB);
    });

    it('never shows again once finished', () => {
        const done = { [TUTORIAL_HUSK_GRAB.knowledgeKey]: { tutorials: { [TUTORIAL_HUSK_GRAB.id]: { step: 1, done: true } } } };
        expect(findTriggeredTutorial([TUTORIAL_HUSK_GRAB], done, ctx(['huskGrasp']))).toBeNull();
    });
});
