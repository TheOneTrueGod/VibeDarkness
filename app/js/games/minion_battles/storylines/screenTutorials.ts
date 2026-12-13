/** Tutorials shown on screens outside battle (`screen` trigger), whatever the storyline. */
import { KNOWLEDGE_TUTORIAL_PREP_ABILITIES } from '../../../accountKnowledge';
import type { TutorialDef } from '../tutorials/tutorialTypes';

/** Prepare screen, the first time the character knows more abilities than they have slots. */
export const PREP_KNOWN_ABILITIES_TUTORIAL: TutorialDef = {
    id: 'prep_known_abilities',
    knowledgeKey: KNOWLEDGE_TUTORIAL_PREP_ABILITIES,
    title: 'Preparing Abilities',
    trigger: { type: 'screen', screen: 'prepKnownAbilities' },
    steps: [
        {
            text:
                'You have more known abilities than you do ability slots.  Click and drag an ability from your known list to swap it with an ability from your prepared list.',
            pointAt: { type: 'hudAnchor', anchorId: 'prepFirstUnprepared' },
            advance: { type: 'next' },
        },
        {
            text: 'You can also click and drag to reorder your abilities',
            pointAt: { type: 'hudAnchor', anchorId: 'prepAbilitySlotBar' },
            advance: { type: 'next' },
        },
    ],
};

export const SCREEN_TUTORIALS: readonly TutorialDef[] = [PREP_KNOWN_ABILITIES_TUTORIAL];
