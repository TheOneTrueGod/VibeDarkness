import { describe, expect, it } from 'vitest';
import '../../../abilities/AbilityRegistry';
import { tickAbilityRecovery } from '../../../abilities/abilityUses';
import { ROUND_DURATION } from '../../../game/gameConstants';
import { buildTinyBattleEngine, spawnTinyPlayerUnit } from '../../../testing/harness/buildTinyBattleEngine';
import {
	EARTH_NODE_DIGGING_CLAWS,
	EARTH_NODE_EARTH_CORE,
	EARTH_TREE_ID,
} from '../../../../../researchTrees/trees/earth';
import { TRAINING_NODE_EARTH_ATTUNED, TRAINING_TREE_ID } from '../../../../../researchTrees/trees/training';

const P = 'p1';
const CARD_ID = '0534';

/** Uses a Digging Claws player with none left gets back over one round. */
function usesRecoveredInARound(nodes: string[], trainingNodes: string[] = []): number {
	const research = { [P]: { [EARTH_TREE_ID]: nodes, [TRAINING_TREE_ID]: trainingNodes } };
	const engine = buildTinyBattleEngine({ gridW: 10, gridH: 10, localPlayerId: P, playerResearchTreesByPlayer: research });
	const player = spawnTinyPlayerUnit(engine, {
		playerId: P, x: 100, y: 100, abilities: [CARD_ID],
		playerResearchTreesByPlayer: research, applyResearchAbilityModifiers: true,
	});
	player.abilityRuntime[CARD_ID]!.currentUses = 0;
	tickAbilityRecovery(player, ROUND_DURATION);
	return player.abilityRuntime[CARD_ID]!.currentUses;
}

describe('Digging Claws recovery', () => {
	it('recovers 2 uses a round without research', () => {
		expect(usesRecoveredInARound([EARTH_NODE_EARTH_CORE, EARTH_NODE_DIGGING_CLAWS])).toBe(2);
	});

	it('recovers 3 uses a round with Earth Attuned', () => {
		expect(usesRecoveredInARound([EARTH_NODE_EARTH_CORE, EARTH_NODE_DIGGING_CLAWS], [TRAINING_NODE_EARTH_ATTUNED])).toBe(3);
	});
});
