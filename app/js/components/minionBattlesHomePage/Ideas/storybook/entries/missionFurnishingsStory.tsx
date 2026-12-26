/**
 * Storybook: a mission's map as furnished at battle start, fully lit: its composed terrain, map doodads and special
 * tiles and gates on the real renderers, with no units. For judging doodad art and placement without playing to a dark
 * room.
 */
import { useEffect, useRef } from 'react';
import { Application, Container } from 'pixi.js';
import { AssetRegistry } from '../../../../../games/minion_battles/game/GameRenderer/AssetRegistry';
import { GATE_DIRECTOR } from '../../../../../games/minion_battles/game/directors/gate/gateDirector';
import { DoodadRenderer } from '../../../../../games/minion_battles/game/GameRenderer/renderers/DoodadRenderer';
import { GateRenderer } from '../../../../../games/minion_battles/game/GameRenderer/renderers/GateRenderer';
import { SpecialTileRenderer } from '../../../../../games/minion_battles/game/GameRenderer/renderers/SpecialTileRenderer';
import { GameEngine } from '../../../../../games/minion_battles/game/GameEngine';
import { MISSION_MAP } from '../../../../../games/minion_battles/storylines';
import { CELL_SIZE } from '../../../../../games/minion_battles/terrain/TerrainGrid';
import { TerrainManager } from '../../../../../games/minion_battles/terrain/TerrainManager';
import { TerrainRenderer } from '../../../../../games/minion_battles/terrain/TerrainRenderer';
import { TerrainType } from '../../../../../games/minion_battles/terrain/TerrainType';
import { controlBoolean, controlNumber, controlString, type StorybookEntry } from '../storybookTypes';

/** Largest canvas side, in screen px: a whole castle block at zoom 1. */
const MAX_VIEW_PX = 1800;

const FURNISHED_MISSIONS = Object.values(MISSION_MAP)
    .filter((m) => m.doodads?.length || m.directors?.length)
    .sort((a, b) => a.missionId.localeCompare(b.missionId));

interface FurnishedMapProps {
    missionId: string;
    zoom: number;
    /** Top-left cell of the view, and how many cells it spans each way. */
    col: number;
    row: number;
    span: number;
    doodads: boolean;
    tiles: boolean;
    gates: string;
    /** 0-1: how far the `open` choice opens them. */
    openness: number;
}

/**
 * Put every gate of the opening state at `openness`, with the floor its director would have there: its own floor when
 * all the way open, sealed otherwise. Only for the picture; nothing ticks.
 */
function poseGates(engine: GameEngine, openness: number): void {
    for (const { id } of engine.directorManager.list()) {
        const state = engine.directorManager.getState(id, GATE_DIRECTOR);
        if (!state) continue;
        const { col, row, cols, rows } = state.area;
        for (let i = 0; i < cols * rows; i++) {
            const c = col + (i % cols);
            const r = row + Math.floor(i / cols);
            // A gate that starts open has no floor remembered: what is there now is its floor.
            const floor = state.floor?.[i] ?? engine.terrainManager!.getEffectiveTerrainType(c, r);
            engine.terrainManager!.replaceFloorTile(c, r, openness >= 1 ? floor : TerrainType.SealedFloor);
        }
        state.openness = openness;
    }
}

/** The mission's opening battle state, for its terrain, doodads, special tiles and gates. */
function openingState(missionId: string): GameEngine | null {
    const mission = MISSION_MAP[missionId];
    if (!mission) return null;
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 1 });
    mission.initializeGameState(engine, {
        playerUnits: [{ playerId: 'p1', name: 'P1', portraitId: 'warrior' }],
        localPlayerId: 'p1',
        eventBus: engine.eventBus,
        equippedItemsByPlayer: {},
        terrainManager: new TerrainManager(mission.createTerrain()),
    });
    return engine;
}

function FurnishedMap({ missionId, zoom, col, row, span, doodads, tiles, gates, openness }: FurnishedMapProps) {
    const hostRef = useRef<HTMLDivElement>(null);
    const size = Math.min(MAX_VIEW_PX, span * CELL_SIZE * zoom);

    useEffect(() => {
        const host = hostRef.current;
        const engine = openingState(missionId);
        const terrainManager = engine?.terrainManager;
        if (!host || !engine || !terrainManager) return;
        if (gates !== 'start') poseGates(engine, gates === 'open' ? openness : 0);
        const app = new Application();
        const assets = new AssetRegistry();
        let cancelled = false;
        let rafId = 0;
        void app
            .init({ width: size, height: size, background: '#000000', antialias: true, autoStart: false })
            .then(() => {
                if (cancelled) {
                    app.destroy({ removeView: true }, { children: true });
                    return;
                }
                host.appendChild(app.canvas);
                const world = new Container();
                world.sortableChildren = true;
                world.scale.set(zoom);
                world.position.set(-col * CELL_SIZE * zoom, -row * CELL_SIZE * zoom);
                app.stage.addChild(world);
                world.addChild(new TerrainRenderer().buildSprite(terrainManager));
                const doodadRenderer = new DoodadRenderer(world, assets);
                const tileRenderer = new SpecialTileRenderer(world, assets);
                const gateRenderer = new GateRenderer(world);
                doodadRenderer.setLayerVisible(doodads);
                tileRenderer.setLayerVisible(tiles);
                void assets.load();
                const loop = () => {
                    if (cancelled) return;
                    // Every frame: textures arrive one by one.
                    doodadRenderer.render(engine.doodads);
                    tileRenderer.render(engine.specialTiles);
                    gateRenderer.render(engine);
                    app.render();
                    rafId = requestAnimationFrame(loop);
                };
                loop();
            });
        return () => {
            cancelled = true;
            cancelAnimationFrame(rafId);
            if (app.renderer) app.destroy({ removeView: true }, { children: true });
        };
    }, [missionId, zoom, col, row, size, doodads, tiles, gates, openness]);

    return <div ref={hostRef} style={{ width: size, height: size }} />;
}

export const MISSION_FURNISHINGS_STORY: StorybookEntry = {
    id: 'mission-furnishings',
    name: 'Mission Furnishings',
    description: "A mission's map at battle start with its doodads, special tiles and gates, fully lit and without units. The prison's traps and bell have their own entries: castle-traps and shelter-strike.",
    controls: [
        {
            kind: 'select',
            id: 'mission',
            label: 'Mission',
            options: FURNISHED_MISSIONS.map((m) => ({ value: m.missionId, label: m.name })),
            defaultValue: 'wizards_tower',
        },
        { kind: 'range', id: 'zoom', label: 'Zoom', min: 0.25, max: 2, step: 0.25, defaultValue: 0.5 },
        { kind: 'range', id: 'col', label: 'Left column', min: 0, max: 100, defaultValue: 0 },
        { kind: 'range', id: 'row', label: 'Top row', min: 0, max: 100, defaultValue: 0 },
        { kind: 'range', id: 'span', label: 'Cells shown', min: 8, max: 66, defaultValue: 44 },
        { kind: 'toggle', id: 'doodads', label: 'Doodads', defaultValue: true },
        { kind: 'toggle', id: 'tiles', label: 'Special tiles', defaultValue: true },
        {
            kind: 'select',
            id: 'gates',
            label: 'Gates',
            options: [
                { value: 'start', label: 'as they start' },
                { value: 'open', label: 'open' },
                { value: 'shut', label: 'shut' },
            ],
            defaultValue: 'start',
        },
        { kind: 'range', id: 'openness', label: 'How far "open" opens', min: 0, max: 100, defaultValue: 100, unit: '%' },
    ],
    render: (values) => (
        <FurnishedMap
            missionId={controlString(values, 'mission')}
            zoom={controlNumber(values, 'zoom')}
            col={controlNumber(values, 'col')}
            row={controlNumber(values, 'row')}
            span={controlNumber(values, 'span')}
            doodads={controlBoolean(values, 'doodads')}
            tiles={controlBoolean(values, 'tiles')}
            gates={controlString(values, 'gates')}
            openness={controlNumber(values, 'openness') / 100}
        />
    ),
};
