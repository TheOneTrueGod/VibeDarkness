/**
 * Storybook: the traps of the prison wing on the real `TrapRenderer`: every state side by side, and The Long Walk's own
 * slits, plates, rings and drains on its own floor, playing one loop of warnings and arrows. Nothing is ticked: a loop
 * is worked out from the time, with the traps' real numbers.
 */
import { useEffect, useRef } from 'react';
import { Application, Container, Graphics, Text } from 'pixi.js';
import {
    PLATE_RESET_SEC,
    RING_RESET_SEC,
    WALL_ARROW,
} from '../../../../../games/minion_battles/card_defs/20_castle_traps/trapConstants';
import type { FloorTriggersDirectorConfig } from '../../../../../games/minion_battles/game/directors/floorTriggers/floorTriggersDirector';
import type { PacksDirectorConfig } from '../../../../../games/minion_battles/game/directors/packs/packsDirector';
import type {
    ArrowSlit,
    SlitFacing,
    WallTrapsDirectorConfig,
} from '../../../../../games/minion_battles/game/directors/wallTraps/wallTrapsDirector';
import {
    spentLook,
    TrapRenderer,
    type TrapScene,
    type TrapTriggerLook,
} from '../../../../../games/minion_battles/game/GameRenderer/renderers/TrapRenderer';
import { ironBoltDef } from '../../../../../games/minion_battles/game/projectiles/projectile_defs/ironBoltDef';
import type { Projectile } from '../../../../../games/minion_battles/game/projectiles/Projectile';
import { MISSION_MAP } from '../../../../../games/minion_battles/storylines';
import { longWalkDirectors } from '../../../../../games/minion_battles/storylines/WorldOfDarkness/missions/castle/longWalkLayout';
import { CELL_SIZE } from '../../../../../games/minion_battles/terrain/TerrainGrid';
import { TerrainManager } from '../../../../../games/minion_battles/terrain/TerrainManager';
import { TerrainRenderer } from '../../../../../games/minion_battles/terrain/TerrainRenderer';
import { controlBoolean, controlNumber, controlString, type StorybookEntry } from '../storybookTypes';

const MISSION_ID = 'west_wall_walk';
const LOOP_SECONDS = 9;
/** How long somebody on a ring stays chained in this loop (in the game, until the stake is broken). */
const CHAINED_SECONDS = 2.5;
const STIR_SECONDS = 1.5;
/** When in the loop each plate and ring is stepped on, by director trigger id. */
const PRESSED_AT: Record<string, number> = {
    plate_lane: 0.8,
    plate_drain_west: 1.4,
    plate_drain_east: 3,
    plate_run_1: 0.8,
    plate_run_2: 2.4,
    plate_run_3: 4,
    plate_top: 5.6,
    ring_1: 1.2,
    ring_2: 3,
};
/** When in the loop the drains start to stir. */
const STIR_AT = 3.2;

/** Parts of the lane to look at, in cells. */
const VIEWS = {
    south: { col: 8, row: 27, cols: 15, rows: 16 },
    drain: { col: 9, row: 19, cols: 14, rows: 11 },
    lane: { col: 9, row: 4, cols: 14, rows: 16 },
} as const;
type ViewId = keyof typeof VIEWS | 'states';

interface Flying {
    id: string;
    x: number;
    y: number;
    angle: number;
    travelled: number;
}

interface Frame {
    scene: TrapScene;
    arrows: Flying[];
}

const FACINGS: Record<SlitFacing, { dc: number; dr: number; angle: number }> = {
    north: { dc: 0, dr: -1, angle: -Math.PI / 2 },
    east: { dc: 1, dr: 0, angle: 0 },
    south: { dc: 0, dr: 1, angle: Math.PI / 2 },
    west: { dc: -1, dr: 0, angle: Math.PI },
};

function cellRect(col: number, row: number, cols = 1, rows = 1) {
    return { x: col * CELL_SIZE, y: row * CELL_SIZE, w: cols * CELL_SIZE, h: rows * CELL_SIZE };
}

/** The mouth of a slit and how far its arrow gets over this terrain. */
function slitMouth(terrain: TerrainManager, { col, row, facing, reachTiles = Infinity }: ArrowSlit) {
    const { dc, dr, angle } = FACINGS[facing];
    let open = 0;
    while (open < reachTiles) {
        const x = (col + dc * (open + 1) + 0.5) * CELL_SIZE;
        const y = (row + dr * (open + 1) + 0.5) * CELL_SIZE;
        if (terrain.isProjectileObstructedAt(x, y)) break;
        open++;
    }
    return {
        x: (col + 0.5 + dc / 2) * CELL_SIZE,
        y: (row + 0.5 + dr / 2) * CELL_SIZE,
        angle,
        length: Math.min(open, reachTiles) * CELL_SIZE,
    };
}

/** The Long Walk at `time` seconds into the loop. */
function lanePlayback(terrain: TerrainManager) {
    const directors = longWalkDirectors();
    const walls = directors.find((d) => d.type === 'wallTraps') as WallTrapsDirectorConfig;
    const floor = directors.find((d) => d.type === 'floorTriggers') as FloorTriggersDirectorConfig;
    const drains = directors.find((d) => d.id === 'long_walk_rats') as PacksDirectorConfig;
    const slits = walls.volleys.flatMap((v) => v.slits);

    return (time: number): Frame => {
        const shots: TrapScene['shots'][number][] = [];
        const arrows: Flying[] = [];
        for (const volley of walls.volleys) {
            const { cue } = volley;
            // A beat announces over and over; a cue once, when its plate is stepped on.
            const announced: number[] = [];
            if (cue.kind === 'beat') {
                for (let at = cue.firstSec ?? 0; at < LOOP_SECONDS; at += cue.everySec) announced.push(at);
            } else {
                const at = PRESSED_AT[`plate_${volley.id.replace(/^row_/, '')}`];
                if (at !== undefined) announced.push(at);
            }
            volley.slits.forEach((slit, i) => {
                const mouth = slitMouth(terrain, slit);
                for (const at of announced) {
                    const since = time - at;
                    if (since < 0) continue;
                    if (since < WALL_ARROW.warnSec) {
                        shots.push({ ...mouth, progress: since / WALL_ARROW.warnSec });
                        continue;
                    }
                    const travelled = (since - WALL_ARROW.warnSec) * WALL_ARROW.speed;
                    if (travelled > mouth.length) continue;
                    arrows.push({
                        id: `${volley.id}/${i}/${at}`,
                        x: mouth.x + Math.cos(mouth.angle) * travelled,
                        y: mouth.y + Math.sin(mouth.angle) * travelled,
                        angle: mouth.angle,
                        travelled,
                    });
                }
            });
        }
        const triggers = floor.triggers.map(({ id, look, area }): TrapTriggerLook => {
            const at = PRESSED_AT[id];
            let spent: TrapTriggerLook['spent'] = null;
            if (at !== undefined && time >= at) {
                const readyAt = look === 'ring' ? at + CHAINED_SECONDS + RING_RESET_SEC : at + PLATE_RESET_SEC;
                if (look === 'ring' && time < at + CHAINED_SECONDS) spent = spentLook({ readyAt: null }, time);
                else if (time < readyAt) spent = spentLook({ readyAt }, time);
            }
            return { id, look, rect: cellRect(area.col, area.row, area.cols, area.rows), spent };
        });
        const progress = (time - STIR_AT) / STIR_SECONDS;
        const holes =
            progress < 0 || progress >= 1
                ? []
                : drains.holes.map(({ col, row }) => ({ x: (col + 0.5) * CELL_SIZE, y: (row + 0.5) * CELL_SIZE, progress }));
        return { scene: { slits, triggers, shots, holes }, arrows };
    };
}

// --- Every state side by side ----------------------------------------------------------

type Look = 'all' | 'slit' | 'plate' | 'ring' | 'hole';

interface StateRow {
    look: Exclude<Look, 'all'>;
    labels: readonly string[];
}

const STATE_ROWS: readonly StateRow[] = [
    { look: 'slit', labels: ['slit at rest', 'announced 30%', 'about to fire'] },
    { look: 'plate', labels: ['plate ready', 'pressed', 'coming back up'] },
    { look: 'ring', labels: ['ring ready', 'spent', 'chain out (nothing)'] },
    { look: 'hole', labels: ['stirring 10%', '50%', '95%', 'in a corridor'] },
];
const PANEL_CELLS = 6;
const ROW_CELLS = 3;
const STATES_COLS = PANEL_CELLS * 4;

/** The made-up scene of the states view, with its labels and wall cells, for the rows `look` asks for. */
function statesBoard(look: Look) {
    const rows = STATE_ROWS.filter((r) => look === 'all' || r.look === look);
    const slits: TrapScene['slits'][number][] = [];
    const triggers: TrapTriggerLook[] = [];
    const shots: TrapScene['shots'][number][] = [];
    const holes: TrapScene['holes'][number][] = [];
    const labels: { text: string; x: number; y: number }[] = [];
    const walls: { col: number; row: number }[] = [];
    rows.forEach(({ look: kind, labels: names }, r) => {
        const row = r * ROW_CELLS + 1;
        names.forEach((text, i) => {
            const col = i * PANEL_CELLS;
            labels.push({ text, x: col * CELL_SIZE + 6, y: (row - 1) * CELL_SIZE + 14 });
            const cell = cellRect(col + 2, row);
            if (kind === 'slit') {
                walls.push({ col, row });
                slits.push({ col, row, facing: 'east' });
                const progress = [null, 0.3, 0.95][i];
                if (progress != null) {
                    const mouth = { x: (col + 1) * CELL_SIZE, y: (row + 0.5) * CELL_SIZE };
                    shots.push({ ...mouth, angle: 0, length: 4 * CELL_SIZE, progress });
                }
            } else if (kind === 'plate') {
                const spent = [null, { chain: false, sunk: 1 }, { chain: false, sunk: 0.4 }][i]!;
                triggers.push({ id: `plate${i}`, look: 'plate', rect: cell, spent });
            } else if (kind === 'ring') {
                const spent = [null, { chain: false, sunk: 0 }, { chain: true, sunk: 1 }][i]!;
                triggers.push({ id: `ring${i}`, look: 'ring', rect: cell, spent });
            } else {
                if (i === 3) for (let c = 0; c < 5; c++) walls.push({ col: col + c, row: row - 1 }, { col: col + c, row: row + 1 });
                holes.push({ x: cell.x + CELL_SIZE / 2, y: cell.y + CELL_SIZE / 2, progress: [0.1, 0.5, 0.95, 0.7][i]! });
            }
        });
    });
    return { scene: { slits, triggers, shots, holes }, labels, walls, rows: rows.length * ROW_CELLS };
}

// --- The stage -----------------------------------------------------------------------

interface TrapStageProps {
    view: ViewId;
    look: Look;
    zoom: number;
    /** 0-80 (%): the mission's darkness laid over the floor, under the warnings. */
    dim: number;
    paused: boolean;
    /** Percent through the loop while paused. */
    moment: number;
}

function TrapStage({ view, look, zoom, dim, paused, moment }: TrapStageProps) {
    const hostRef = useRef<HTMLDivElement>(null);
    const time = useRef({ paused, moment });
    time.current = { paused, moment };

    const area = view === 'states' ? { col: 0, row: 0, cols: STATES_COLS, rows: statesBoard(look).rows } : VIEWS[view];
    const width = area.cols * CELL_SIZE * zoom;
    const height = area.rows * CELL_SIZE * zoom;

    useEffect(() => {
        const host = hostRef.current;
        if (!host) return;
        const app = new Application();
        // Never `destroy(true)`: that also releases Pixi's shared pools, under any other app on the page (and this effect's
        // own second run).
        let cancelled = false;
        let rafId = 0;
        void app.init({ width, height, background: '#000000', antialias: true, autoStart: false }).then(() => {
            if (cancelled) {
                app.destroy({ removeView: true });
                return;
            }
            host.appendChild(app.canvas);
            const world = new Container();
            world.sortableChildren = true;
            world.scale.set(zoom);
            world.position.set(-area.col * CELL_SIZE * zoom, -area.row * CELL_SIZE * zoom);
            app.stage.addChild(world);

            let frameAt: (seconds: number) => Frame;
            const darkness = new Graphics();
            darkness.zIndex = 5;
            if (view === 'states') {
                const board = statesBoard(look);
                const ground = new Graphics();
                ground.rect(0, 0, area.cols * CELL_SIZE, area.rows * CELL_SIZE).fill({ color: 0x45413a });
                for (const { col, row } of board.walls) {
                    ground.rect(col * CELL_SIZE, row * CELL_SIZE, CELL_SIZE, CELL_SIZE).fill({ color: 0x25222b });
                }
                world.addChild(ground);
                for (const { text, x, y } of board.labels) {
                    const label = new Text({ text, style: { fill: '#e5e7eb', fontSize: 12, fontFamily: 'sans-serif' } });
                    label.position.set(x, y);
                    label.zIndex = 20;
                    world.addChild(label);
                }
                frameAt = () => ({ scene: board.scene, arrows: [] });
            } else {
                const terrain = new TerrainManager(MISSION_MAP[MISSION_ID]!.createTerrain());
                world.addChild(new TerrainRenderer().buildSprite(terrain));
                frameAt = lanePlayback(terrain);
            }
            darkness
                .rect(area.col * CELL_SIZE, area.row * CELL_SIZE, area.cols * CELL_SIZE, area.rows * CELL_SIZE)
                .fill({ color: 0x140023, alpha: dim / 100 });
            world.addChild(darkness);

            const traps = new TrapRenderer(world);
            const bolts = new Map<string, Container>();
            const start = performance.now();
            const loop = () => {
                if (cancelled) return;
                const wall = (performance.now() - start) / 1000;
                const { paused: held, moment: percent } = time.current;
                const { scene, arrows } = frameAt(held ? (percent / 100) * LOOP_SECONDS : wall % LOOP_SECONDS);
                traps.renderScene(scene, wall);
                for (const [id, bolt] of bolts) {
                    if (arrows.some((a) => a.id === id)) continue;
                    bolt.destroy({ children: true });
                    bolts.delete(id);
                }
                for (const { id, x, y, angle, travelled } of arrows) {
                    const flight = {
                        radius: WALL_ARROW.radius,
                        velocityX: Math.cos(angle),
                        velocityY: Math.sin(angle),
                        distanceTraveled: travelled,
                    } as Projectile;
                    let bolt = bolts.get(id);
                    if (!bolt) {
                        bolt = ironBoltDef.createVisual(flight);
                        bolt.zIndex = 11;
                        bolts.set(id, bolt);
                        world.addChild(bolt);
                    }
                    bolt.position.set(x, y);
                    ironBoltDef.updateVisual(bolt, flight, 0);
                }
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
        // `area` follows from `view` and `look`.
    }, [view, look, zoom, dim, width, height]); // eslint-disable-line react-hooks/exhaustive-deps

    return <div ref={hostRef} style={{ width, height }} />;
}

export const CASTLE_TRAPS_STORY: StorybookEntry = {
    id: 'castle-traps',
    name: 'Castle Traps',
    description: 'Arrow slits, floor plates, iron rings and rat holes, from warning to going off.',
    controls: [
        {
            kind: 'select',
            id: 'view',
            label: 'View',
            options: [
                { value: 'states', label: 'every state' },
                { value: 'south', label: 'first slits and first plate' },
                { value: 'drain', label: 'drain room' },
                { value: 'lane', label: 'long lane' },
            ],
            defaultValue: 'states',
        },
        {
            kind: 'select',
            id: 'look',
            label: 'Look (every state)',
            options: [
                { value: 'all', label: 'all' },
                { value: 'slit', label: 'arrow slit' },
                { value: 'plate', label: 'plate' },
                { value: 'ring', label: 'iron ring' },
                { value: 'hole', label: 'stirring hole' },
            ],
            defaultValue: 'all',
        },
        { kind: 'range', id: 'zoom', label: 'Zoom', min: 0.5, max: 2, step: 0.25, defaultValue: 1.25 },
        { kind: 'range', id: 'dim', label: 'Darkness over the floor', min: 0, max: 80, step: 5, defaultValue: 20, unit: '%' },
        { kind: 'toggle', id: 'paused', label: 'Paused', defaultValue: false },
        { kind: 'range', id: 'at', label: 'Moment of the loop (paused)', min: 0, max: 100, defaultValue: 20, unit: '%' },
    ],
    render: (values) => (
        <TrapStage
            view={controlString(values, 'view') as ViewId}
            look={controlString(values, 'look') as Look}
            zoom={controlNumber(values, 'zoom')}
            dim={controlNumber(values, 'dim')}
            paused={controlBoolean(values, 'paused')}
            moment={controlNumber(values, 'at')}
        />
    ),
};
