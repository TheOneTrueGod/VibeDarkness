import React, { useEffect, useState } from 'react';
import { JAILOR_CHARACTER_ID } from '../../../../../games/minion_battles/card_defs/19_enemy_jailor/jailorConstants';
import { KING_CHARACTER_ID } from '../../../../../games/minion_battles/card_defs/21_enemy_king/kingConstants';
import { Camera } from '../../../../../games/minion_battles/game/Camera';
import { createEchoEffects } from '../../../../../games/minion_battles/game/effect_defs/echoEffects';
import { createSpeechEffects } from '../../../../../games/minion_battles/game/effect_defs/speechEffects';
import type { GameEngine } from '../../../../../games/minion_battles/game/GameEngine';
import { GameRenderer } from '../../../../../games/minion_battles/game/GameRenderer';
import { createUnitFromSpawnConfig } from '../../../../../games/minion_battles/game/units/index';
import type { Unit } from '../../../../../games/minion_battles/game/units/Unit';
import { buildTinyBattleEngine, spawnTinyPlayerUnit } from '../../../../../games/minion_battles/testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../../../../games/minion_battles/testing/runner/SimulationRunner';
import BattleCanvas from '../../../../../games/minion_battles/ui/components/BattleCanvas';
import { controlBoolean, controlString, type StorybookEntry } from '../storybookTypes';

const LOCAL_PLAYER_ID = 'storybook_p1';
const GRID_W = 40;
const GRID_H = 30;
const HERO_AT = { x: 800, y: 950 };
const SPEAKER_AT = { x: 800, y: 250 };
const ECHO_AT = { x: 250, y: 700 };
const ECHO_SECONDS = 4.5;
const TICK_MS = 1000 / 60;

const SPEAKERS = [
    { value: KING_CHARACTER_ID, label: 'The Fallen King' },
    { value: JAILOR_CHARACTER_ID, label: 'The Jailor' },
] as const;

interface Battle {
    engine: GameEngine;
    camera: Camera;
    speaker: Unit;
}

function buildBattle(speakerId: string, realTime: boolean): Battle {
    const engine = buildTinyBattleEngine({ gridW: GRID_W, gridH: GRID_H, localPlayerId: LOCAL_PLAYER_ID, battleRules: { realTime } });
    spawnTinyPlayerUnit(engine, { playerId: LOCAL_PLAYER_ID, ...HERO_AT, abilities: [] });
    const speaker = createUnitFromSpawnConfig(
        {
            id: 'speaker', characterId: speakerId, name: 'Speaker', ...SPEAKER_AT, teamId: 'enemy', ownerId: 'ai',
            abilities: [], unitAITreeId: 'static_test_no_ai', aiSettings: { minRange: 0, maxRange: 0 },
        },
        engine.eventBus,
        engine,
    );
    engine.addUnit(speaker, 'initialGameSpawn');
    // A battle that has not begun counts as paused, which holds the lines.
    engine.isPaused = false;
    const camera = new Camera(800, 400, GRID_W * 40, GRID_H * 40);
    camera.snapTo(HERO_AT.x, HERO_AT.y);
    return { engine, camera, speaker };
}

function speak({ engine, speaker }: Battle): void {
    const line = (text: string, voice?: 'shadow') => ({ characterId: speaker.characterId, text, ...(voice ? { voice } : {}) });
    const { effects, seconds } = createSpeechEffects([line('Everybody looks at me now.'), line('And nobody looks away.', 'shadow')], () => speaker);
    for (const effect of effects) engine.addEffect(effect);
    engine.startTimeStop({ durationTickSeconds: seconds, scene: true });
}

function playEcho({ engine }: Battle): void {
    const echo = { id: 'storybook_echo', line: 'Something that happened here.', seconds: ECHO_SECONDS, figures: [{ sprite: 'chess_king', dx: 0, dy: 0 }] };
    for (const effect of createEchoEffects(echo, ECHO_AT)) engine.addEffect(effect);
    engine.startTimeStop({ durationTickSeconds: ECHO_SECONDS, scene: true });
}

const BUTTON = 'rounded border border-dark-600 bg-dark-800 px-2 py-1 text-xs text-white hover:bg-dark-700 disabled:opacity-40';

function SceneCameraPreview({ speakerId, realTime }: { speakerId: string; realTime: boolean }) {
    const [renderer] = useState(() => new GameRenderer());
    const [battle, setBattle] = useState<Battle | null>(null);
    const [view, setView] = useState({ text: '', playing: false });

    useEffect(() => {
        const next = buildBattle(speakerId, realTime);
        if (next.engine.terrainManager) renderer.setTerrain(next.engine.terrainManager);
        renderer.setMissionLightConfig(false, 0);
        setBattle(next);
        const id = window.setInterval(() => {
            resolveParallelOrderPause(next.engine);
            next.engine.stepSimulationFixedTicks(1);
            const { x, y, zoom } = next.camera;
            const playing = next.engine.isSceneActive;
            const text = `Camera ${x.toFixed(0)}, ${y.toFixed(0)}, zoom ${zoom}${playing ? ' (scene)' : ''}`;
            setView((old) => (old.text === text && old.playing === playing ? old : { text, playing }));
        }, TICK_MS);
        return () => {
            window.clearInterval(id);
            setBattle(null);
            next.engine.destroy();
        };
    }, [renderer, speakerId, realTime]);

    return (
        <div className="flex w-full max-w-4xl flex-col gap-2">
            <div className="flex items-center gap-2">
                <button type="button" className={BUTTON} disabled={view.playing} onClick={() => battle && speak(battle)}>Speak</button>
                <button type="button" className={BUTTON} disabled={view.playing} onClick={() => battle && playEcho(battle)}>Echo</button>
                <span className="text-xs text-white">{view.text}</span>
            </div>
            <div className="flex h-[400px] flex-col overflow-hidden rounded-md border border-dark-700">
                {battle && (
                    <BattleCanvas
                        engine={battle.engine}
                        camera={battle.camera}
                        renderer={renderer}
                        controlScheme={realTime ? 'realTime' : 'turnBased'}
                    />
                )}
            </div>
        </div>
    );
}

/** Who has the camera while a scene plays: the speaker or the echo, and nobody's mouse or keys. */
export const SCENE_CAMERA_STORY: StorybookEntry = {
    id: 'scene-camera',
    name: 'Scene Camera',
    description:
        'A scene takes the camera: it glides to whoever is speaking (or to an echo), ignores drag, keys and zoom until the scene is over, and glides back to where it was. Real engine, renderer and battle canvas. The line beside the buttons shows where the camera is. ?speaker=jailor has the Jailor speak, ?realtime=1 uses the real time controls.',
    controls: [
        { kind: 'select', id: 'speaker', label: 'Speaker', options: SPEAKERS.map((s) => ({ ...s })), defaultValue: KING_CHARACTER_ID },
        { kind: 'toggle', id: 'realtime', label: 'Real time', defaultValue: false },
    ],
    render: (values) => <SceneCameraPreview speakerId={controlString(values, 'speaker')} realTime={controlBoolean(values, 'realtime')} />,
};
