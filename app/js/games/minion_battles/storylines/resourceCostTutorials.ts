/**
 * Resource cost tutorials, whatever the storyline: one per core resource, shown the first time a card in the
 * player's hand costs it. Built with `defineResourceCostTutorial` (`tutorials/resourceCostTutorial.ts`). A core
 * whose resource has no entry here gets no tutorial; add one when a new core's cards start costing something.
 */
import { ResourceId } from '../resources/resourceIds';
import {
    defineResourceCostTutorial,
    RESOURCE_BAR_PANEL_POSITION,
    RESOURCE_COST_CARD_PANEL_POSITION,
    resourceBarTarget,
    resourceCostCardTarget,
} from '../tutorials/resourceCostTutorial';
import type { TutorialDef } from '../tutorials/tutorialTypes';

/** Earth Core. */
export const ROCK_COST_TUTORIAL = defineResourceCostTutorial({
    resourceId: ResourceId.Rock,
    howToGetMore: 'Get more by destroying rocks.',
});

/** Gravity Core. */
export const GRAVITY_COST_TUTORIAL = defineResourceCostTutorial({
    resourceId: ResourceId.Gravity,
    howToGetMore: 'Get more by using Gravity Shield, or by getting close to enemies.',
});

/** Light Core. */
export const LIGHT_COST_TUTORIAL = defineResourceCostTutorial({
    resourceId: ResourceId.Light,
    howToGetMore: 'Get more by devouring light with Gather Light.',
});

/** Storm Core. */
export const STATIC_COST_TUTORIAL = defineResourceCostTutorial({
    resourceId: ResourceId.Static,
    howToGetMore: 'It slowly builds up on its own, and Thunderclap gives you a burst more.',
});

/** Armory Core. */
export const CHARGE_COST_TUTORIAL = defineResourceCostTutorial({
    resourceId: ResourceId.Charge,
    howToGetMore: 'You get more back at the start of every round.',
});

/** Water abilities. */
export const WATER_COST_TUTORIAL = defineResourceCostTutorial({
    resourceId: ResourceId.Water,
    howToGetMore: 'Get more by standing in or next to water.',
});

/**
 * Winddancer Core. Its light attacks are free to start but Momentum pays for each combo follow-up, so this one
 * explains the chain rather than a cost badge.
 */
export const MOMENTUM_COST_TUTORIAL = defineResourceCostTutorial({
    resourceId: ResourceId.Momentum,
    steps: [
        {
            text:
                'Wind attacks chain into each other. When one finishes, you can combo straight into another ' +
                'instead of waiting for its cooldown.\nEach follow-up in the chain spends 1 Momentum.',
            pointAt: resourceCostCardTarget(ResourceId.Momentum),
            panelPosition: RESOURCE_COST_CARD_PANEL_POSITION,
            advance: { type: 'next' },
        },
        {
            text:
                'This shows how much Momentum you have. It refills to full at the start of every round, ' +
                'so spend it all on long combos.\nAbilities with a cost in the upper right get cheaper for every hit earlier in the combo.',
            pointAt: resourceBarTarget(ResourceId.Momentum),
            panelPosition: RESOURCE_BAR_PANEL_POSITION,
            advance: { type: 'next', label: 'Got it' },
        },
    ],
});

export const RESOURCE_COST_TUTORIALS: readonly TutorialDef[] = [
    ROCK_COST_TUTORIAL,
    GRAVITY_COST_TUTORIAL,
    LIGHT_COST_TUTORIAL,
    STATIC_COST_TUTORIAL,
    CHARGE_COST_TUTORIAL,
    WATER_COST_TUTORIAL,
    MOMENTUM_COST_TUTORIAL,
];
