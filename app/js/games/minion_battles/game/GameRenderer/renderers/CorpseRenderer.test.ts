import { Container } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import '../../../abilities/AbilityRegistry';
import { buildTinyBattleEngine, spawnTinyPlayerUnit } from '../../../testing/harness/buildTinyBattleEngine';
import type { AssetRegistry } from '../AssetRegistry';
import { CORPSE_FADE_SECONDS, CorpseRenderer } from './CorpseRenderer';

const NO_ART = { getCharacterTexture: () => null, getPlayerPortraitTexture: () => null } as unknown as AssetRegistry;

function setup() {
    const engine = buildTinyBattleEngine({ gridW: 10, gridH: 10, localPlayerId: 'p1' });
    spawnTinyPlayerUnit(engine, { playerId: 'p1', x: 100, y: 100, abilities: [] });
    const fallen = spawnTinyPlayerUnit(engine, { playerId: 'p2', x: 200, y: 160, abilities: [] });
    fallen.takeDamage(100000, null, engine.eventBus);
    engine.state.unitManager.cleanupInactive();
    const layer = new Container();
    const renderer = new CorpseRenderer(layer, NO_ART);
    const draw = (dt = 0) => renderer.render(engine, 'player', dt, false);
    return { engine, fallen, layer, draw };
}

describe('CorpseRenderer', () => {
    it('draws the unit on its side where it fell, with no health bar', () => {
        const { layer, draw } = setup();
        draw();
        const [corpse] = layer.children as Container[];
        expect([corpse!.x, corpse!.y]).toEqual([200, 160]);
        const token = corpse!.children.find((c) => c.label === 'token')!;
        expect(token.rotation).toBeCloseTo(Math.PI / 2);
        expect(token.children.find((c) => c.label === 'body')!.visible).toBe(true);
        expect(token.children.filter((c) => c.label.startsWith('hp')).every((c) => !c.visible)).toBe(true);
        expect(corpse!.children.some((c) => c.label === 'cross')).toBe(true);
    });

    it('shows the revive ring only while the bar has something in it', () => {
        const { engine, layer, draw } = setup();
        const ring = () => layer.children.find((c) => c.label === 'reviveRing')!;
        draw();
        expect(ring().visible).toBe(false);
        engine.state.unitManager.corpses[0]!.reviveProgress = 0.5;
        draw();
        expect(ring().visible).toBe(true);
        expect([ring().x, ring().y]).toEqual([200, 160]);
        engine.state.unitManager.corpses[0]!.reviveProgress = 0;
        draw();
        expect(ring().visible).toBe(false);
    });

    it('fades out a corpse the engine dropped, on frame time alone', () => {
        const { engine, layer, draw } = setup();
        draw();
        engine.state.unitManager.corpses = [];
        draw(CORPSE_FADE_SECONDS / 2);
        expect(layer.children[0]!.alpha).toBeCloseTo(0.5);
        draw(CORPSE_FADE_SECONDS / 2);
        expect(layer.children).toHaveLength(0);
    });

    it('a revived unit\'s corpse is gone at once', () => {
        const { engine, fallen, layer, draw } = setup();
        draw();
        engine.reviveCorpse(fallen.id);
        draw(0.01);
        expect(layer.children).toHaveLength(0);
    });
});
