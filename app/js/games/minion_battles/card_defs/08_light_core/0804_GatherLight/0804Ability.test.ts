import { describe, expect, it } from 'vitest';
// Load AbilityRegistry before ability modules so CastBehaviours finishes exporting
// before ThrowRock's module body calls CastBehaviours.ProjectileLaunch().
import { getAbility } from '../../../abilities/AbilityRegistry';
import {
    GATHER_LIGHT_LIGHT_PER_TILE,
    GATHER_LIGHT_MAX_TILE_OFFSET,
    GATHER_LIGHT_TILE_DARKNESS,
    GATHER_LIGHT_WIDE_TAG,
} from './0804Constants';
import { GATHER_LIGHT_MARK_INTERVAL, GatherLightAbility, hasLightImbuementResearch } from './0804Ability';
import { GATHER_LIGHT_PREFIRE_TIME } from '../../../abilities/gatherLightHelpers';
import {
    LIGHT_NODE_CORE,
    LIGHT_NODE_GATHER_LIGHT,
    LIGHT_NODE_IMBUEMENT,
    LIGHT_TREE_ID,
} from '../../../../../researchTrees/trees/light';
import { buildTinyBattleEngine, placePlayerFromLoadout, TINY_BATTLE_PLAYER_ID } from '../../../testing/harness/buildTinyBattleEngine';
import { CORE_ITEM_IDS } from '../../../character_defs/items';
import { executeUnitAbility } from '../../../game/units/unitAbilityLifecycle';
import { FIXED_DT } from '../../../game/gameConstants';
import { LAYERED_SPELL_CIRCLE_EFFECT_TYPE } from '../../../game/effect_defs/layeredSpellCircle';
import type { IAbilityPreviewGraphics } from '../../../abilities/Ability';
import type { AbilityTimingInterval } from '../../../abilities/abilityTimings';
import type { ResolvedTarget } from '../../../game/types';
import type { Unit } from '../../../game/units/Unit';
import type { TileAreaHitboxSpec } from '../../../hitboxes/TileAreaHitboxSpec';
import type { GameEngine } from '../../../game/GameEngine';

void getAbility;

const CELL = 40;
const PLAYER_TILE = { col: 10, row: 10 };
const centre = (col: number, row: number) => ({ x: col * CELL + CELL / 2, y: row * CELL + CELL / 2 });
const pixelAt = (col: number, row: number): ResolvedTarget => ({ type: 'pixel', position: centre(col, row) });

interface MarkSelectDef {
    hitbox: TileAreaHitboxSpec;
    validatePick(ctx: {
        caster: Unit;
        engine: unknown;
        pick: ResolvedTarget;
        collectedTargets: Record<string, ResolvedTarget>;
    }): boolean;
}

function markSelect(): MarkSelectDef {
    return (GatherLightAbility.abilityTimings![0] as unknown as { targetDef: MarkSelectDef }).targetDef;
}

function tick(engine: GameEngine, seconds: number): void {
    const steps = Math.ceil(seconds / FIXED_DT);
    for (let i = 0; i < steps; i++) {
        (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
    }
}

/**
 * A 20x20 tiny battle with a Light Core player on PLAYER_TILE under ambient light 2. Every tile in
 * `unlit` is darkened by 2 first, so it reads 0 once the grid settles; all others read 2.
 */
function setup(opts: { nodes?: string[]; unlit?: { col: number; row: number }[] } = {}) {
    const engine = buildTinyBattleEngine({ gridW: 20, gridH: 20, localPlayerId: TINY_BATTLE_PLAYER_ID });
    const { player } = placePlayerFromLoadout(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        world: centre(PLAYER_TILE.col, PLAYER_TILE.row),
        equipment: [CORE_ITEM_IDS.LightCore],
        researchTrees: { [LIGHT_TREE_ID]: opts.nodes ?? [LIGHT_NODE_CORE] },
    });
    engine.setMissionLightConfig(true, 2);
    for (const { col, row } of opts.unlit ?? []) engine.addTileDarkness(col, row, 2);
    engine.applyInstantLightingPass();
    // The pool is 5 by default; the wide patch gains more than that.
    const light = player.getResource('light')!;
    light.max = 50;
    light.current = 0;
    engine.waitingForOrders = null;
    engine.isPaused = false;
    return { engine, player, light };
}

function castAt(engine: GameEngine, player: Unit, col: number, row: number): void {
    executeUnitAbility(player, GatherLightAbility, [pixelAt(col, row)], engine);
    tick(engine, GATHER_LIGHT_PREFIRE_TIME + 0.2);
}

describe('Gather Light patch selection', () => {
    it('rejects a patch with no lit tile and accepts one with a lit tile', () => {
        // The pick patch is the 3x3 around (10, 12); darken all of it.
        const unlit = [];
        for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) unlit.push({ col: 10 + dc, row: 12 + dr });
        const { engine, player } = setup({ unlit });
        const def = markSelect();
        const ctx = (col: number, row: number) => ({
            caster: player,
            engine,
            pick: pixelAt(col, row),
            collectedTargets: {},
        });
        expect(def.validatePick(ctx(10, 12))).toBe(false);
        // Two tiles further along only overlaps the dark patch's edge: some tiles are lit.
        expect(def.validatePick(ctx(10, 13))).toBe(true);
    });

    it('reaches a patch centre 3 tiles away but pulls a pick 4 tiles away back to 3', () => {
        const { player } = setup();
        const { hitbox } = markSelect();
        expect(GATHER_LIGHT_MAX_TILE_OFFSET).toBe(3);
        const reach = (col: number, row: number) => hitbox.resolveAnchor(player, centre(col, row));
        expect(reach(PLAYER_TILE.col + 3, PLAYER_TILE.row)).toEqual({ col: PLAYER_TILE.col + 3, row: PLAYER_TILE.row });
        expect(reach(PLAYER_TILE.col + 4, PLAYER_TILE.row)).toEqual({ col: PLAYER_TILE.col + 3, row: PLAYER_TILE.row });
    });

    it('covers 9 tiles for the base patch', () => {
        const { player } = setup();
        expect(markSelect().hitbox.resolveCells(player, centre(10, 12))).toHaveLength(9);
    });
});

describe('Gather Light cast', () => {
    it('darkens a fully lit 3x3 patch and gives 0.5 Light per tile (4.5)', () => {
        const { engine, player, light } = setup();
        castAt(engine, player, 10, 13);
        const darkened = engine.state.tileDarkness.entries();
        expect(darkened).toHaveLength(9);
        expect(darkened.every((e) => e.amount === GATHER_LIGHT_TILE_DARKNESS)).toBe(true);
        expect(light.current).toBeCloseTo(9 * GATHER_LIGHT_LIGHT_PER_TILE);
        expect(light.current).toBeCloseTo(4.5);
    });

    it('only darkens and pays for the lit tiles of a half-lit patch', () => {
        // Darken the top row of the patch around (10, 13) beforehand: 3 of its 9 tiles go dark.
        const unlit = [9, 10, 11].map((col) => ({ col, row: 12 }));
        const { engine, player, light } = setup({ unlit });
        const before = engine.state.tileDarkness.entries().length;
        expect(before).toBe(3);
        castAt(engine, player, 10, 13);
        // 6 lit tiles gained 1 darkness each; the 3 unlit tiles keep the darkness the setup gave them.
        const after = engine.state.tileDarkness.entries();
        expect(after).toHaveLength(9);
        expect(after.filter((e) => e.amount === GATHER_LIGHT_TILE_DARKNESS)).toHaveLength(6);
        expect(light.current).toBeCloseTo(6 * GATHER_LIGHT_LIGHT_PER_TILE);
    });

    it('does nothing when no tile in the patch is lit at resolve', () => {
        const unlit = [];
        for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) unlit.push({ col: 10 + dc, row: 13 + dr });
        const { engine, player, light } = setup({ unlit });
        castAt(engine, player, 10, 13);
        expect(light.current).toBe(0);
        // Only the setup darkness remains (amount 2); nothing was added.
        expect(engine.state.tileDarkness.entries().every((e) => e.amount === 2)).toBe(true);
    });

    it('adds the Bright Reserves resourceGainFlat once per cast when a tile was darkened', () => {
        const { engine, player, light } = setup();
        player.abilityModifiers[GatherLightAbility.id] = {
            ...player.abilityModifiers[GatherLightAbility.id],
            resourceGainFlat: 1,
        };
        castAt(engine, player, 10, 13);
        expect(light.current).toBeCloseTo(9 * GATHER_LIGHT_LIGHT_PER_TILE + 1);
    });

    it('with the gather_light node takes a 13-tile diamond', () => {
        const { engine, player, light } = setup({ nodes: [LIGHT_NODE_CORE, LIGHT_NODE_GATHER_LIGHT] });
        expect(player.abilityModifiers[GatherLightAbility.id]?.addTags).toContain(GATHER_LIGHT_WIDE_TAG);
        castAt(engine, player, 10, 13);
        expect(engine.state.tileDarkness.entries()).toHaveLength(13);
        expect(light.current).toBeCloseTo(13 * GATHER_LIGHT_LIGHT_PER_TILE);
    });
});

/** The `mark` select's preview labels when aiming at a tile, as "text icon". */
function forecast(engine: GameEngine, caster: Unit, col: number, row: number): string[] {
    const timings = GatherLightAbility.getAbilityTimings!(caster, engine) as AbilityTimingInterval[];
    const def = timings.find((i) => i.id === 'mark')?.targetDef;
    if (!def || def.kind !== 'select' || !def.renderPreviewExtras) throw new Error('mark select has no forecast');
    const labels: string[] = [];
    const gr: IAbilityPreviewGraphics = {
        clear: () => {},
        moveTo: () => {},
        lineTo: () => {},
        circle: () => {},
        fill: () => {},
        stroke: () => {},
        label: (text, _x, _y, _color, options) => labels.push(`${text} ${options?.resourceIcon ?? ''}`),
    };
    def.renderPreviewExtras(gr, { caster, aim: centre(col, row), engine });
    return labels;
}

describe('Gather Light aim forecast', () => {
    it.each([
        ['base patch', [LIGHT_NODE_CORE]],
        ['wide patch', [LIGHT_NODE_CORE, LIGHT_NODE_GATHER_LIGHT]],
    ])('labels the Light the cast then gives, counting only lit tiles and the flat bonus (%s)', (_name, nodes) => {
        const { engine, player, light } = setup({ nodes, unlit: [9, 10, 11].map((col) => ({ col, row: 12 })) });
        player.abilityModifiers[GatherLightAbility.id] = {
            ...player.abilityModifiers[GatherLightAbility.id],
            resourceGainFlat: 1,
        };
        const labels = forecast(engine, player, 10, 13);
        expect(engine.state.tileDarkness.entries()).toHaveLength(3);
        castAt(engine, player, 10, 13);
        expect(light.current).toBeGreaterThan(1);
        expect(labels).toEqual([`+${light.current} light`]);
    });

    it('caps the label at the Light the caster has room for', () => {
        const { engine, player, light } = setup();
        light.current = light.max - 0.5;
        expect(forecast(engine, player, 10, 13)).toEqual(['+0.5 light']);
    });

    it('shows no gain, flat bonus included, when no tile is lit', () => {
        const unlit = [];
        for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) unlit.push({ col: 10 + dc, row: 13 + dr });
        const { engine, player } = setup({ unlit });
        player.abilityModifiers[GatherLightAbility.id] = { resourceGainFlat: 1 };
        expect(forecast(engine, player, 10, 13)).toEqual(['+0 light']);
    });
});

describe('Gather Light Light Imbuement gating', () => {
    function castGatherLight(nodes: string[]) {
        const { engine, player } = setup({ nodes });
        executeUnitAbility(player, GatherLightAbility, [pixelAt(10, 13)], engine);
        tick(engine, 3 * FIXED_DT);
        const circles = engine.state.effectManager.effects.filter((e) => e.effectType === LAYERED_SPELL_CIRCLE_EFFECT_TYPE);
        return { player, circles };
    }

    it('draws the Light spell circle over the windup only when the cast imbues (Light Imbuement)', () => {
        const imbuing = castGatherLight([LIGHT_NODE_CORE, LIGHT_NODE_GATHER_LIGHT, LIGHT_NODE_IMBUEMENT]);
        expect(imbuing.circles).toHaveLength(1);
        const circle = imbuing.circles[0]!;
        expect(circle.ownerActorId).toBe(imbuing.player.id);
        expect((circle.effectData.castAt as number) * circle.duration).toBeCloseTo(
            GATHER_LIGHT_PREFIRE_TIME - GATHER_LIGHT_MARK_INTERVAL,
            1,
        );
        expect(castGatherLight([LIGHT_NODE_CORE, LIGHT_NODE_GATHER_LIGHT]).circles).toHaveLength(0);
    });

    it('detects Light Imbuement from a researchTrees tooltip bag', () => {
        expect(hasLightImbuementResearch({
            researchTrees: { [LIGHT_TREE_ID]: [LIGHT_NODE_IMBUEMENT] },
        })).toBe(true);
        expect(hasLightImbuementResearch({ researchTrees: { [LIGHT_TREE_ID]: [] } })).toBe(false);
    });
});

describe('Gather Light tooltip', () => {
    it('describes the 3x3 area in one line, with no keyword', () => {
        const lines = GatherLightAbility.getTooltipText?.({});
        expect(lines?.[0]).toContain('3x3');
        expect(lines).toHaveLength(1);
        expect(GatherLightAbility.keywordUses ?? []).toEqual([]);
    });

    it('describes the diamond with the gather_light node', () => {
        const lines = GatherLightAbility.getTooltipText?.({
            researchTrees: { [LIGHT_TREE_ID]: [LIGHT_NODE_GATHER_LIGHT] },
        });
        expect(lines?.[0]).toContain('13-tile');
        expect(lines?.[0]).not.toContain('3x3');
    });

    it('adds the imbue line only with Light Imbuement researched', () => {
        const imbued = GatherLightAbility.getTooltipText?.({
            researchTrees: { [LIGHT_TREE_ID]: [LIGHT_NODE_IMBUEMENT] },
        });
        expect(imbued?.[1]).toBe('Imbue your weapon');
    });
});
