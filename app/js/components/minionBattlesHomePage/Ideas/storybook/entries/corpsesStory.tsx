import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ResurrectAbility } from '../../../../../games/minion_battles/card_defs/utility/0602_Resurrect/0602Ability';
import { RESURRECT_ABILITY_ID } from '../../../../../games/minion_battles/card_defs/utility/0602_Resurrect/0602Constants';
import { Camera } from '../../../../../games/minion_battles/game/Camera';
import type { GameEngine } from '../../../../../games/minion_battles/game/GameEngine';
import { GameRenderer } from '../../../../../games/minion_battles/game/GameRenderer';
import { MAX_NON_PLAYER_CORPSES } from '../../../../../games/minion_battles/game/units/corpses';
import { createUnitFromSpawnConfig } from '../../../../../games/minion_battles/game/units/index';
import { buildTinyBattleEngine, spawnTinyPlayerUnit } from '../../../../../games/minion_battles/testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../../../../games/minion_battles/testing/runner/SimulationRunner';
import BattleCanvas from '../../../../../games/minion_battles/ui/components/BattleCanvas';
import { controlBoolean, controlString, type StorybookEntry } from '../storybookTypes';

const LOCAL_PLAYER_ID = 'storybook_p1';
const ALLY_PLAYER_ID = 'storybook_p2';
const GRID_W = 18;
const GRID_H = 9;
const TICK_MS = 1000 / 60;

const SCENES = [
    { value: 'living', label: 'All alive' },
    { value: 'fallen', label: 'All fallen' },
    { value: 'full', label: 'Corpse limit reached' },
] as const;

let nextBoar = 0;

function spawnAt(engine: GameEngine, characterId: string, x: number, y: number) {
    const unit = createUnitFromSpawnConfig(
        {
            id: `${characterId}_${nextBoar++}`, characterId, name: characterId, x, y, teamId: 'enemy', ownerId: 'ai',
            abilities: [], unitAITreeId: 'static_test_no_ai', aiSettings: { minRange: 0, maxRange: 0 },
        },
        engine.eventBus,
        engine,
    );
    engine.addUnit(unit, 'initialGameSpawn');
    return unit;
}

function killAll(engine: GameEngine, characterId: string): void {
    for (const u of [...engine.units]) {
        if (u.characterId === characterId && u.id !== engine.getLocalPlayerUnit()?.id) u.takeDamage(u.hp, null, engine.eventBus);
    }
    engine.state.unitManager.cleanupInactive();
}

/** One boar per call, dropped dead on a spot that walks along the bottom rows. */
function dropBoarCorpse(engine: GameEngine): void {
    const i = nextBoar;
    const boar = spawnAt(engine, 'boar', 60 + (i % 11) * 60, 240 + (Math.floor(i / 11) % 2) * 60);
    boar.takeDamage(boar.hp, null, engine.eventBus);
    engine.state.unitManager.cleanupInactive();
}

function buildCorpseEngine(scene: string): GameEngine {
    nextBoar = 0;
    const engine = buildTinyBattleEngine({ gridW: GRID_W, gridH: GRID_H, localPlayerId: LOCAL_PLAYER_ID, grass: true });
    spawnTinyPlayerUnit(engine, { playerId: LOCAL_PLAYER_ID, x: 140, y: 140, abilities: [RESURRECT_ABILITY_ID] });
    spawnTinyPlayerUnit(engine, { playerId: ALLY_PLAYER_ID, name: 'Ally', x: 240, y: 140, abilities: [] });
    if (scene === 'full') {
        for (let i = 0; i < MAX_NON_PLAYER_CORPSES; i++) dropBoarCorpse(engine);
        for (const effect of engine.effects) effect.active = false;
    } else {
        spawnAt(engine, 'boar', 360, 140);
        spawnAt(engine, 'lanternite', 460, 140);
        spawnAt(engine, 'dark_wolf', 560, 140);
    }
    if (scene === 'fallen') for (const id of ['player', 'boar', 'lanternite', 'dark_wolf']) killAll(engine, id);
    return engine;
}

const BUTTON = 'rounded border border-dark-600 bg-dark-800 px-2 py-1 text-xs text-white hover:bg-dark-700';

function CorpsesPreview({ scene, pausePlane, aim }: { scene: string; pausePlane: boolean; aim: boolean }) {
    const [renderer] = useState(() => new GameRenderer());
    const [battle, setBattle] = useState<{ engine: GameEngine; camera: Camera } | null>(null);
    const targetingRef = useRef<object | null>(null);

    useEffect(() => {
        const engine = buildCorpseEngine(scene);
        const { terrainManager } = engine;
        if (terrainManager) renderer.setTerrain(terrainManager);
        renderer.setMissionLightConfig(false, 0);
        const camera = new Camera(800, 400, GRID_W * 40, GRID_H * 40);
        setBattle({ engine, camera });
        return () => {
            setBattle(null);
            engine.destroy();
        };
    }, [renderer, scene]);

    // On a pause plane nobody answers the order prompt, so the engine halts itself as it does in battle.
    useEffect(() => {
        if (!battle || pausePlane) return;
        const id = window.setInterval(() => {
            resolveParallelOrderPause(battle.engine);
            battle.engine.stepSimulationFixedTicks(1);
        }, TICK_MS);
        return () => window.clearInterval(id);
    }, [battle, pausePlane]);

    const aimAt = useCallback(
        (x: number, y: number) => {
            const caster = battle?.engine.getLocalPlayerUnit();
            targetingRef.current =
                aim && caster
                    ? { selectedAbility: ResurrectAbility, currentTargets: [], mouseWorld: { x, y }, waitingForOrders: { unitId: caster.id } }
                    : null;
        },
        [aim, battle],
    );
    useEffect(() => aimAt(240, 140), [aimAt]);

    const resurrect = () => {
        if (!battle) return;
        const { engine } = battle;
        const caster = engine.getLocalPlayerUnit();
        const fallen = engine.getCorpses().find((r) => r.unit.ownerId === ALLY_PLAYER_ID);
        if (!caster || !fallen) return;
        engine.state.orderMgr.applyOrder({ unitId: caster.id, abilityId: RESURRECT_ABILITY_ID, targets: [{ type: 'unit', unitId: fallen.unit.id }] });
    };
    /** Put the local player beside the ally (the revive bar fills) or back out of reach (it empties). */
    const stand = (engine: GameEngine, near: boolean) => {
        const me = engine.getLocalPlayerUnit();
        if (me) [me.x, me.y] = near ? [190, 140] : [80, 140];
    };
    const act = (fn: (engine: GameEngine) => void) => () => {
        if (battle) fn(battle.engine);
    };

    return (
        <div className="flex w-full max-w-4xl flex-col gap-2">
            <div className="flex flex-wrap gap-2">
                <button type="button" className={BUTTON} onClick={act((e) => killAll(e, 'player'))}>Ally falls</button>
                <button type="button" className={BUTTON} onClick={act((e) => stand(e, true))}>Stand by ally</button>
                <button type="button" className={BUTTON} onClick={act((e) => stand(e, false))}>Step away</button>
                <button type="button" className={BUTTON} onClick={resurrect}>Resurrect ally</button>
                <button type="button" className={BUTTON} onClick={act(dropBoarCorpse)}>A boar dies</button>
                <button type="button" className={BUTTON} onClick={act((e) => killAll(e, 'lanternite'))}>Lanternite dies</button>
                <button type="button" className={BUTTON} onClick={act((e) => killAll(e, 'dark_wolf'))}>Dark wolf dies</button>
            </div>
            <div className="flex h-[400px] flex-col overflow-hidden rounded-md border border-dark-700">
                {battle && (
                    <BattleCanvas
                        engine={battle.engine}
                        camera={battle.camera}
                        renderer={renderer}
                        targetingStateRef={targetingRef}
                        onCanvasMouseMove={(sx, sy) => {
                            const at = battle.camera.screenToWorld(sx, sy);
                            aimAt(at.x, at.y);
                        }}
                        followLocalPlayer={false}
                    />
                )}
            </div>
        </div>
    );
}

/** Corpses on a real engine and renderer: who leaves one, the corpse limit's fade, the boar's food, reviving and Resurrect. */
export const CORPSES_STORY: StorybookEntry = {
    id: 'corpses',
    name: 'Corpses',
    description:
        'Corpses in a tiny battle on the real engine and renderer. The buttons kill units, stand you by the fallen ally (their revive bar fills in 4s, empties in 8s) or cast Resurrect. ?scene=fallen starts with everyone down (the dark wolf leaves nothing), ?scene=full has 20 boar corpses so "A boar dies" fades out the oldest, ?pause=1 holds a pause plane (food and fades still play), ?aim=1 shows the Resurrect targeting preview.',
    controls: [
        { kind: 'select', id: 'scene', label: 'Scene', options: SCENES.map((s) => ({ ...s })), defaultValue: 'living' },
        { kind: 'toggle', id: 'pause', label: 'Pause plane', defaultValue: false },
        { kind: 'toggle', id: 'aim', label: 'Aim Resurrect', defaultValue: false },
    ],
    render: (values) => (
        <CorpsesPreview
            scene={controlString(values, 'scene')}
            pausePlane={controlBoolean(values, 'pause')}
            aim={controlBoolean(values, 'aim')}
        />
    ),
};
