/**
 * Training-upgrade hover cards read the research snapshot, so the after card shows the upgraded text.
 */
import { describe, expect, it } from 'vitest';
import { buildResearchNodePreview, type ResearchView } from '../../research/researchNodePreview';
import {
    TRAINING_NODE_LONGER_GALE,
    TRAINING_NODE_MORE_BLADES,
    TRAINING_NODE_SECOND_EDGE,
    TRAINING_NODE_STRONGER_SLASH,
    TRAINING_TREE_ID,
    trainingTree,
} from '../../../../researchTrees/trees/training';
import { GaleSpinAbility_1704 } from './1704_GaleSpin/1704Ability';
import { WhirlingEdgeAbility_1705 } from './1705_WhirlingEdge/1705Ability';
import { WindBladeAbility_1701 } from './1701_WindBlade/1701Ability';
import { WindSlashAbility_1703 } from './1703_WindSlash/1703Ability';
import {
    GALE_SPIN_DAMAGE,
    GALE_SPIN_EXTRA_TURNS,
    GALE_SPIN_TURNS,
    WHIRLING_EDGE_EXTRA_THROWS,
    WIND_BLADE_COUNT,
    WIND_BLADE_EXTRA_BLADES,
    WIND_SLASH_DAMAGE,
    WIND_SLASH_MAX_TARGETS,
    WIND_SLASH_STRONG_DAMAGE_ADD,
    WIND_SLASH_STRONG_EXTRA_TARGETS,
} from './winddancerConstants';

function upgradeText(nodeId: string, ability: { getTooltipText?: (gameState?: unknown) => string[] }): { before: string; after: string } {
    const node = trainingTree.nodes.find((entry) => entry.id === nodeId);
    if (!node) throw new Error(`missing training node ${nodeId}`);
    const preview = buildResearchNodePreview({ treeId: TRAINING_TREE_ID, node });
    const text = (view: ResearchView) => ability.getTooltipText!(view).join(' ');
    return { before: text(preview.beforeView), after: text(preview.afterView) };
}

describe('Winddancer training upgrade tooltips', () => {
    it('More Blades shows four blades on the after card', () => {
        const { before, after } = upgradeText(TRAINING_NODE_MORE_BLADES, WindBladeAbility_1701);
        expect(before).toContain(`throw {${WIND_BLADE_COUNT}} blades`);
        expect(after).toContain(`throw {${WIND_BLADE_COUNT + WIND_BLADE_EXTRA_BLADES}} blades`);
    });

    it('Stronger Slash shows four enemies for the raised damage on the after card', () => {
        const { before, after } = upgradeText(TRAINING_NODE_STRONGER_SLASH, WindSlashAbility_1703);
        expect(before).toContain(`deal {${WIND_SLASH_DAMAGE}} damage to up to {${WIND_SLASH_MAX_TARGETS}} enemies`);
        expect(after).toContain(
            `deal {${WIND_SLASH_DAMAGE + WIND_SLASH_STRONG_DAMAGE_ADD}} damage to up to {${WIND_SLASH_MAX_TARGETS + WIND_SLASH_STRONG_EXTRA_TARGETS}} enemies`,
        );
    });

    it('Longer Gale shows the extra spins on the after card', () => {
        const { before, after } = upgradeText(TRAINING_NODE_LONGER_GALE, GaleSpinAbility_1704);
        expect(before).toContain(`{${GALE_SPIN_DAMAGE}} damage {${GALE_SPIN_TURNS}} times`);
        expect(after).toContain(`{${GALE_SPIN_DAMAGE}} damage {${GALE_SPIN_TURNS + GALE_SPIN_EXTRA_TURNS}} times`);
    });

    it('Second Edge shows two blades on the after card', () => {
        const { before, after } = upgradeText(TRAINING_NODE_SECOND_EDGE, WhirlingEdgeAbility_1705);
        expect(before).toContain('Throw a blade');
        expect(after).toContain(`Throw {${1 + WHIRLING_EDGE_EXTRA_THROWS}} blades`);
    });
});
