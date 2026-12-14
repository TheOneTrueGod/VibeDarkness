import { describe, expect, it } from 'vitest';
import { getAbility, getAllAbilities } from '../abilities/AbilityRegistry';
import type { GameEngine } from '../game/GameEngine';
import type { Unit } from '../game/units/Unit';
import { ResourceId } from '../resources/resourceIds';
import { ALL_RESOURCE_DISPLAY_DEFS } from '../resources/resourceDisplayDefs';
import { RESOURCE_COST_TUTORIALS } from '../storylines/resourceCostTutorials';
import { TUTORIALS } from '../storylines/tutorialRegistry';
import { PLAYER_RECORDABLE_KNOWLEDGE_KEYS } from '../../../accountKnowledge';
import { resourceBarHudAnchorId } from '../ui/components/hudAnchors';
import { defineResourceCostTutorial } from './resourceCostTutorial';
import { abilityCostResourceIds, handAbilityIdsCosting, handCostResourceIds } from './tutorialHand';
import { findTriggeredTutorial } from './tutorialLogic';

const PUNCH = '0120';
const FORCE_PUSH = '0902';
const WIND_BLADE = '1701';

function engineWithHand(abilities: string[], inactive: string[] = []): GameEngine {
    const abilityRuntime = Object.fromEntries(inactive.map((id) => [id, { active: false }]));
    const unit = { abilities, abilityRuntime } as unknown as Unit;
    return { getLocalPlayerUnit: () => unit } as unknown as GameEngine;
}

describe('abilityCostResourceIds', () => {
    it('lists a card’s own cost', () => {
        expect(abilityCostResourceIds(getAbility(FORCE_PUSH)!)).toEqual([ResourceId.Gravity]);
    });

    it('counts the toll for comboing out of a free card', () => {
        expect(abilityCostResourceIds(getAbility(WIND_BLADE)!)).toEqual([ResourceId.Momentum]);
    });

    it('is empty for a free card', () => {
        expect(abilityCostResourceIds(getAbility(PUNCH)!)).toEqual([]);
    });
});

describe('hand costs', () => {
    it('collects the resources the hand costs and the cards that cost each', () => {
        const engine = engineWithHand([PUNCH, FORCE_PUSH, WIND_BLADE]);
        expect(handCostResourceIds(engine).sort()).toEqual([ResourceId.Gravity, ResourceId.Momentum].sort());
        expect(handAbilityIdsCosting(engine, ResourceId.Gravity)).toEqual([FORCE_PUSH]);
    });

    it('leaves out inactive slots', () => {
        const engine = engineWithHand([PUNCH, FORCE_PUSH], [FORCE_PUSH]);
        expect(handCostResourceIds(engine)).toEqual([]);
    });

    it('is empty without a local unit', () => {
        const engine = { getLocalPlayerUnit: () => undefined } as unknown as GameEngine;
        expect(handCostResourceIds(engine)).toEqual([]);
    });
});

describe('resource cost tutorials', () => {
    const ctx = (handCostResourceIds: string[]) => ({ missionId: 'any', gameTimeSeconds: 30, handCostResourceIds });

    it('starts the tutorial for a resource a hand card costs, in any mission and at any time', () => {
        const found = findTriggeredTutorial(TUTORIALS, {}, ctx([ResourceId.Gravity]));
        expect(found?.def.trigger).toEqual({ type: 'abilityCostInHand', resourceId: ResourceId.Gravity });
        expect(found?.step).toBe(0);
    });

    it('starts none when the hand costs nothing new', () => {
        expect(findTriggeredTutorial(RESOURCE_COST_TUTORIALS, {}, ctx([]))).toBeNull();
        expect(findTriggeredTutorial(RESOURCE_COST_TUTORIALS, {}, ctx(['movement_points']))).toBeNull();
    });

    it('stays finished once done', () => {
        const def = RESOURCE_COST_TUTORIALS.find((t) => t.id.endsWith(ResourceId.Gravity))!;
        const knowledge = { [def.knowledgeKey]: { tutorials: { [def.id]: { step: 1, done: true } } } };
        expect(findTriggeredTutorial(RESOURCE_COST_TUTORIALS, knowledge, ctx([ResourceId.Gravity]))).toBeNull();
    });

    it('the default steps point at a card costing the resource, then at its HUD row', () => {
        const def = defineResourceCostTutorial({ resourceId: ResourceId.Rock, howToGetMore: 'More.' });
        expect(def.steps.map((s) => s.pointAt)).toEqual([
            { type: 'abilityCardCosting', resourceId: ResourceId.Rock },
            { type: 'hudAnchor', anchorId: resourceBarHudAnchorId(ResourceId.Rock) },
        ]);
        expect(def.steps[1].text).toContain('\nMore.');
    });

    it('every entry is recordable, unique, shown on the HUD and costed by some ability', () => {
        const costed = new Set(getAllAbilities().flatMap(abilityCostResourceIds));
        const ids = new Set<string>();
        for (const def of RESOURCE_COST_TUTORIALS) {
            expect(PLAYER_RECORDABLE_KNOWLEDGE_KEYS).toContain(def.knowledgeKey);
            expect(ids.has(def.id)).toBe(false);
            ids.add(def.id);
            if (def.trigger.type !== 'abilityCostInHand') throw new Error(`${def.id}: wrong trigger`);
            const resourceId = def.trigger.resourceId;
            expect(ALL_RESOURCE_DISPLAY_DEFS.some((d) => d.id === resourceId)).toBe(true);
            expect(costed.has(resourceId)).toBe(true);
        }
    });
});
