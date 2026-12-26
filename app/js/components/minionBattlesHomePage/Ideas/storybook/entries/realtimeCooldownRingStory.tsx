import React, { useEffect, useRef, useState } from 'react';
import { WIND_SLASH_ABILITY_ID } from '../../../../../games/minion_battles/card_defs/17_winddancer_core/winddancerConstants';
import { Camera } from '../../../../../games/minion_battles/game/Camera';
import type { GameEngine } from '../../../../../games/minion_battles/game/GameEngine';
import { GameRenderer } from '../../../../../games/minion_battles/game/GameRenderer';
import { localNow } from '../../../../../games/minion_battles/game/time/actorClock';
import { getCastBusyWindow } from '../../../../../games/minion_battles/game/units/castStateRing';
import type { Unit } from '../../../../../games/minion_battles/game/units/Unit';
import { buildTinyBattleEngine, spawnTinyPlayerUnit } from '../../../../../games/minion_battles/testing/harness/buildTinyBattleEngine';
import BattleCanvas from '../../../../../games/minion_battles/ui/components/BattleCanvas';
import { controlNumber, type StorybookEntry } from '../storybookTypes';

const LOCAL_PLAYER_ID = 'storybook_p1';
const GRID_W = 20;
const GRID_H = 10;
const START = { x: 400, y: 200 };
const TICK_MS = 1000 / 60;

/** Give `unit` a fresh cast from its starting spot. Pushed straight on, so the preview needs no uses, costs or targets. */
function startCast(unit: Unit, engine: GameEngine): void {
    unit.x = START.x;
    unit.y = START.y;
    unit.activeAbilities.push({
        abilityId: WIND_SLASH_ABILITY_ID,
        startTime: localNow(unit, engine.gameTime),
        targets: [{ type: 'pixel', position: { x: unit.x + 80, y: unit.y } }],
    });
}

/** Move the unit's cast to the point where `percentLeft` of its cooldown remains. */
function holdCooldownAt(unit: Unit, engine: GameEngine, percentLeft: number): void {
    const active = unit.activeAbilities[0];
    const window = active && getCastBusyWindow(unit, active, engine);
    if (!active || !window) return;
    const elapsed = window.end - (window.end - window.busyEnd) * (percentLeft / 100);
    active.startTime = localNow(unit, engine.gameTime) - elapsed;
}

function CooldownRingPreview({ at, zoom }: { at: number; zoom: number }) {
    const [renderer] = useState(() => new GameRenderer());
    const [battle, setBattle] = useState<{ engine: GameEngine; camera: Camera; unit: Unit } | null>(null);
    const targetingRef = useRef<object | null>(null);

    useEffect(() => {
        const engine = buildTinyBattleEngine({
            gridW: GRID_W, gridH: GRID_H, localPlayerId: LOCAL_PLAYER_ID, battleRules: { realTime: true },
        });
        const unit = spawnTinyPlayerUnit(engine, {
            playerId: LOCAL_PLAYER_ID, ...START, abilities: [WIND_SLASH_ABILITY_ID],
        });
        if (engine.terrainManager) renderer.setTerrain(engine.terrainManager);
        renderer.setMissionLightConfig(false, 0);
        const camera = new Camera(800, 400, GRID_W * 40, GRID_H * 40);
        setBattle({ engine, camera, unit });
        return () => {
            setBattle(null);
            engine.destroy();
        };
    }, [renderer]);

    useEffect(() => {
        if (!battle) return;
        battle.camera.setZoomLevel(zoom);
        battle.camera.snapTo(START.x, START.y);
    }, [battle, zoom]);

    useEffect(() => {
        if (!battle) return;
        const { engine, unit } = battle;
        if (at > 0) {
            if (unit.activeAbilities.length === 0) startCast(unit, engine);
            holdCooldownAt(unit, engine, at);
            return;
        }
        const id = window.setInterval(() => {
            if (unit.activeAbilities.length === 0) startCast(unit, engine);
            engine.stepSimulationFixedTicks(1);
        }, TICK_MS);
        return () => window.clearInterval(id);
    }, [battle, at]);

    return (
        <div className="flex h-[400px] w-full max-w-4xl flex-col overflow-hidden rounded-md border border-dark-700">
            {battle && (
                <BattleCanvas
                    engine={battle.engine}
                    camera={battle.camera}
                    renderer={renderer}
                    targetingStateRef={targetingRef}
                    followLocalPlayer={false}
                />
            )}
        </div>
    );
}

/** Real time battles: the ring around a player that drains until they can act again. */
export const REALTIME_COOLDOWN_RING_STORY: StorybookEntry = {
    id: 'realtime-cooldown-ring',
    name: 'Real Time Cooldown Ring',
    description:
        'The ring around a player in a real time battle, draining over the cooldown until they can act again. The player casts over and over on the real engine and renderer. ?at=60 holds the cooldown with 60% left; 0 plays it live.',
    controls: [
        { kind: 'range', id: 'at', label: 'Cooldown left', min: 0, max: 100, step: 5, defaultValue: 0, unit: '%' },
        { kind: 'range', id: 'zoom', label: 'Zoom', min: 0.5, max: 2, step: 0.5, defaultValue: 2 },
    ],
    render: (values) => <CooldownRingPreview at={controlNumber(values, 'at')} zoom={controlNumber(values, 'zoom')} />,
};
