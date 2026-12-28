/**
 * Preset for a resource cost tutorial: shown the first time a card in the player's hand costs a resource
 * (the `abilityCostInHand` trigger). By default two steps: the card and its cost badge, then the resource's
 * row on the HUD with a line on how to get more. Content lives in `storylines/resourceCostTutorials.ts`.
 */
import { KNOWLEDGE_TUTORIAL_ABILITY_COSTS } from '../../../accountKnowledge';
import { ALL_RESOURCE_DISPLAY_DEFS } from '../resources/resourceDisplayDefs';
import { resourceBarHudAnchorId } from '../ui/components/hudAnchors';
import type { TutorialDef, TutorialPanelPosition, TutorialPointerTarget, TutorialStepDef } from './tutorialTypes';

export type ResourceCostTutorialSpec = { resourceId: string } & (
    | {
          /** One short line on how the player gets more of the resource (its own line under the HUD step). */
          howToGetMore: string;
          steps?: undefined;
      }
    | {
          /**
           * Replace the default steps (for a resource that works differently, such as Momentum's combo toll).
           * Build them with {@link resourceCostCardTarget} and {@link resourceBarTarget}, placing panels with
           * {@link RESOURCE_COST_CARD_PANEL_POSITION} and {@link RESOURCE_BAR_PANEL_POSITION}.
           */
          steps: readonly TutorialStepDef[];
          howToGetMore?: undefined;
      }
);

/** The resource's display name ("Gravity"), or its id when it has no display def. */
export function resourceDisplayName(resourceId: string): string {
    return ALL_RESOURCE_DISPLAY_DEFS.find((d) => d.id === resourceId)?.name ?? resourceId;
}

/** Panel spot for a step pointing at a hand card: bottom centre, just above the card hand. */
export const RESOURCE_COST_CARD_PANEL_POSITION: TutorialPanelPosition = 'bottomCenter';

/** Panel spot for a step pointing at the resource HUD: bottom centre, just above the bottom bar's resource row. */
export const RESOURCE_BAR_PANEL_POSITION: TutorialPanelPosition = 'bottomCenter';

/** Points at the first hand card costing `resourceId`. */
export function resourceCostCardTarget(resourceId: string): TutorialPointerTarget {
    return { type: 'abilityCardCosting', resourceId };
}

/** Points at `resourceId` in the bottom bar's resource row. */
export function resourceBarTarget(resourceId: string): TutorialPointerTarget {
    return { type: 'hudAnchor', anchorId: resourceBarHudAnchorId(resourceId) };
}

/** Tutorial id for `resourceId`'s cost tutorial (its progress key under `TutorialAbilityCosts`). */
export function resourceCostTutorialId(resourceId: string): string {
    return `resource_cost_${resourceId}`;
}

export function defineResourceCostTutorial(spec: ResourceCostTutorialSpec): TutorialDef {
    const name = resourceDisplayName(spec.resourceId);
    return {
        id: resourceCostTutorialId(spec.resourceId),
        knowledgeKey: KNOWLEDGE_TUTORIAL_ABILITY_COSTS,
        title: name,
        trigger: { type: 'abilityCostInHand', resourceId: spec.resourceId },
        steps: spec.steps ?? [
            {
                text: `This ability costs ${name}. Its cost is shown in the upper right corner of the card.`,
                pointAt: resourceCostCardTarget(spec.resourceId),
                panelPosition: RESOURCE_COST_CARD_PANEL_POSITION,
                advance: { type: 'next' },
            },
            {
                text: `This shows how much ${name} you have.\n${spec.howToGetMore}`,
                pointAt: resourceBarTarget(spec.resourceId),
                panelPosition: RESOURCE_BAR_PANEL_POSITION,
                advance: { type: 'next', label: 'Got it' },
            },
        ],
    };
}
