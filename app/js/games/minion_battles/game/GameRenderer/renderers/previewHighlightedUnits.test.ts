import { Container } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { PreviewRenderer } from './PreviewRenderer';
import type { AssetRegistry } from '../AssetRegistry';
import type { OverlayRenderer } from './OverlayRenderer';
import type { AbilityStatic } from '../../../abilities/Ability';
import { BloodyClawsAbility_0306 } from '../../../card_defs/03_blood_mage/0306_BloodyClaws/0306Ability';
import { buildTinyBattleEngine, spawnTinyPlayerUnit } from '../../../testing/harness/buildTinyBattleEngine';
import { Unit } from '../../units/Unit';

function setup() {
    const engine = buildTinyBattleEngine({ gridW: 16, gridH: 10, localPlayerId: 'p1' });
    const caster = spawnTinyPlayerUnit(engine, { playerId: 'p1', x: 100, y: 200, abilities: [BloodyClawsAbility_0306.id] });
    const addEnemy = (id: string, x: number) => {
        const enemy = new Unit({
            id, x, y: 200, hp: 10, maxHp: 10, speed: 100, teamId: 'enemy', ownerId: 'ai', characterId: 'dark_wolf', name: id,
        });
        engine.addUnit(enemy, 'initialGameSpawn');
        return enemy;
    };
    const near = addEnemy('near', 135);
    const far = addEnemy('far', 500);
    const renderer = new PreviewRenderer(
        new Container(),
        {} as AssetRegistry,
        { isLightSystemActive: () => false, getLightAt: () => null } as unknown as OverlayRenderer,
    );
    const draw = (selectedAbility: AbilityStatic | null, mouseWorld: { x: number; y: number }) => {
        renderer.render(engine, 'player', {
            selectedAbility,
            currentTargets: [],
            mouseWorld,
            waitingForOrders: { unitId: caster.id },
        });
        return [...renderer.getHighlightedUnitIds()];
    };
    return { renderer, draw, near, far };
}

describe('PreviewRenderer.getHighlightedUnitIds', () => {
    it('holds the enemies the targeting preview rings, and empties once the aim leaves them', () => {
        const { draw, near } = setup();
        expect(draw(BloodyClawsAbility_0306, near)).toEqual(['near']);
        expect(draw(BloodyClawsAbility_0306, { x: 60, y: 200 })).toEqual([]);
    });

    it('empties when targeting ends (cancelled or confirmed)', () => {
        const { draw, near } = setup();
        expect(draw(BloodyClawsAbility_0306, near)).toEqual(['near']);
        expect(draw(null, near)).toEqual([]);
    });

    it('does not count an enemy that is only hovered, though it is still raised', () => {
        const { renderer, draw, far } = setup();
        expect(draw(BloodyClawsAbility_0306, far)).not.toContain('far');
        expect(renderer.getRaisedUnitIds().has('far')).toBe(true);
    });
});
