/**
 * Storybook: the bell of the prison's cell block (`shelterStrike`), on the real `ShelterRenderer` over the real floor of
 * the two cell block rooms, with the area, cells and numbers of Lights Out. The dark over it is as deep as in the
 * mission with its lamps out (without the mission's fog texture and lamp pools).
 */
import { useEffect, useRef } from 'react';
import { Application, Container, Graphics } from 'pixi.js';
import { JAILOR_ON_ROUNDS_CHARACTER_ID } from '../../../../../games/minion_battles/card_defs/19_enemy_jailor/jailorConstants';
import { LIGHTS_OUT } from '../../../../../games/minion_battles/card_defs/20_castle_traps/bellConstants';
import type {
    ShelterStrikeDirectorConfig,
    ShelterStrikeState,
} from '../../../../../games/minion_battles/game/directors/shelterStrike/shelterStrikeDirector';
import { OverlayRenderer } from '../../../../../games/minion_battles/game/GameRenderer/renderers/OverlayRenderer';
import { STRIKE_SECONDS } from '../../../../../games/minion_battles/game/GameRenderer/renderers/shelterDrawing';
import { ShelterRenderer, shelterScene } from '../../../../../games/minion_battles/game/GameRenderer/renderers/ShelterRenderer';
import { renderUnit } from '../../../../../games/minion_battles/game/units/unit_defs/unitDef';
import { MISSION_MAP } from '../../../../../games/minion_battles/storylines';
import {
    LIGHTS_OUT_AMBIENT_LIGHT,
    lightsOutDirectors,
    lightsOutTerrain,
    YARD_BELL_CELL,
} from '../../../../../games/minion_battles/storylines/WorldOfDarkness/missions/castle/lightsOutLayout';
import { CELL_SIZE } from '../../../../../games/minion_battles/terrain/TerrainGrid';
import { TerrainManager } from '../../../../../games/minion_battles/terrain/TerrainManager';
import { TerrainRenderer } from '../../../../../games/minion_battles/terrain/TerrainRenderer';
import { TERRAIN_PROPERTIES } from '../../../../../games/minion_battles/terrain/TerrainType';
import { makeStageUnit } from '../../effectStage/EffectStage';
import { controlBoolean, controlNumber, controlString, type StorybookEntry } from '../storybookTypes';

/** What of the block is shown, in cells. */
const VIEWS = {
    south: { label: 'South corridor', col: 4, row: 10, cols: 20, rows: 12, zoom: 1 },
    block: { label: 'Whole block', col: 0, row: 0, cols: 44, rows: 22, zoom: 0.5 },
} as const;

/** Pairs of cells to spare. */
const SAFE_PAIRS = [
    ['south_1', 'south_3'],
    ['west_1', 'west_2'],
    ['west_2', 'south_2'],
    ['south_5', 'east_2'],
] as const;

type Moment = 'idle' | 'warning' | 'strike' | 'locked';

/** Who stands about, so it can be seen that nobody is hidden: a hero on the doomed floor, husks, the one who rings. */
const PEOPLE = [
    { id: 'hero', characterId: 'player', teamId: 'player', col: 10.5, row: 14.5 },
    { id: 'husk', characterId: 'husk', teamId: 'enemy', col: 15.5, row: 13.5 },
    { id: 'asleep', characterId: 'husk', teamId: 'enemy', col: 18, row: 19.5 },
    { id: 'ringer', characterId: JAILOR_ON_ROUNDS_CHARACTER_ID, teamId: 'enemy', col: YARD_BELL_CELL.col + 0.5, row: 4.5 },
] as const;

interface Look {
    moment: Moment;
    /** 0-1 through the moment. */
    at: number;
    loop: boolean;
    safe: number;
}

/** The loop: a quiet moment, then the warning, the strike and the time the bars stay shut. */
const IDLE_SECONDS = 1;

function momentAt(seconds: number): { moment: Moment; at: number } {
    let t = seconds % (IDLE_SECONDS + LIGHTS_OUT.warnSec + LIGHTS_OUT.lockSec);
    if (t < IDLE_SECONDS) return { moment: 'idle', at: 0 };
    t -= IDLE_SECONDS;
    if (t < LIGHTS_OUT.warnSec) return { moment: 'warning', at: t / LIGHTS_OUT.warnSec };
    t -= LIGHTS_OUT.warnSec;
    if (t < STRIKE_SECONDS) return { moment: 'strike', at: t / STRIKE_SECONDS };
    return { moment: 'locked', at: (t - STRIKE_SECONDS) / (LIGHTS_OUT.lockSec - STRIKE_SECONDS) };
}

/** The director's state at that moment, and the world time to read it at. */
function posedState(config: ShelterStrikeDirectorConfig, moment: Moment, at: number, safe: number) {
    const warning = moment === 'warning';
    const seconds = warning ? config.strike.warnSec : config.lockSec;
    let gameTime = 0;
    if (warning) gameTime = at * seconds;
    else if (moment === 'strike') gameTime = at * STRIKE_SECONDS;
    else gameTime = STRIKE_SECONDS + at * (seconds - STRIKE_SECONDS);
    const state: ShelterStrikeState = {
        config,
        phase: moment === 'idle' ? 'idle' : warning ? 'warning' : 'locked',
        since: 0,
        until: seconds,
        safe: [...(SAFE_PAIRS[safe] ?? SAFE_PAIRS[0])],
        begun: 1,
        cueSeen: 0,
        lampsOut: [],
    };
    return { state, gameTime };
}

/** The floor of the two rooms with the windows cut into the yard's wall. */
function blockTerrain(): TerrainManager {
    const terrain = new TerrainManager(MISSION_MAP.royal_chambers!.createTerrain());
    for (const { col, row, terrain: type } of lightsOutTerrain()) terrain.replaceFloorTile(col, row, type!);
    return terrain;
}

function BellStage({ view, ...look }: Look & { view: keyof typeof VIEWS }) {
    const hostRef = useRef<HTMLDivElement>(null);
    const lookRef = useRef<Look>(look);
    lookRef.current = look;
    const { col, row, cols, rows, zoom } = VIEWS[view];
    const width = cols * CELL_SIZE * zoom;
    const height = rows * CELL_SIZE * zoom;

    useEffect(() => {
        const host = hostRef.current;
        if (!host) return;
        const app = new Application();
        let cancelled = false;
        let rafId = 0;
        void app
            .init({ width, height, background: '#000000', antialias: true, autoStart: false })
            .then(() => {
                if (cancelled) {
                    app.destroy({ removeView: true }, { children: true });
                    return;
                }
                host.appendChild(app.canvas);
                app.canvas.style.maxWidth = '100%';
                app.canvas.style.height = 'auto';
                const terrain = blockTerrain();
                const isFloor = (c: number, r: number): boolean =>
                    !!TERRAIN_PROPERTIES[terrain.getEffectiveTerrainType(c, r)]?.passable;
                const config = lightsOutDirectors().find((d) => d.type === 'shelterStrike') as ShelterStrikeDirectorConfig;

                const world = new Container();
                world.sortableChildren = true;
                world.scale.set(zoom);
                world.position.set(-col * CELL_SIZE * zoom, -row * CELL_SIZE * zoom);
                app.stage.addChild(world);
                world.addChild(new TerrainRenderer().buildSprite(terrain));
                const dark = new Graphics();
                dark.rect(col * CELL_SIZE, row * CELL_SIZE, cols * CELL_SIZE, rows * CELL_SIZE);
                dark.fill({ color: 0x140023, alpha: OverlayRenderer.lightLevelToAlpha(LIGHTS_OUT_AMBIENT_LIGHT) });
                dark.zIndex = 5;
                world.addChild(dark);
                const shelters = new ShelterRenderer(world);
                const units = PEOPLE.map((p) => {
                    const unit = makeStageUnit(p.id, p.characterId, p.id, p.teamId, p.col * CELL_SIZE, p.row * CELL_SIZE);
                    const visual = renderUnit(unit, {
                        localTeamId: 'player',
                        getCharacterTexture: () => null,
                        getPlayerPortraitTexture: () => null,
                    });
                    visual.position.set(unit.x, unit.y);
                    visual.zIndex = 10;
                    world.addChild(visual);
                    return unit;
                });
                const ringer = units.find((u) => u.characterId === JAILOR_ON_ROUNDS_CHARACTER_ID) ?? null;

                const started = performance.now();
                const draw = () => {
                    if (cancelled) return;
                    const { loop, safe, ...posed } = lookRef.current;
                    const { moment, at } = loop ? momentAt((performance.now() - started) / 1000) : posed;
                    const { state, gameTime } = posedState(config, moment, at, safe);
                    const scene = shelterScene(state, gameTime, isFloor, ringer);
                    shelters.renderScenes(scene ? [scene] : []);
                    app.render();
                    rafId = requestAnimationFrame(draw);
                };
                draw();
            });
        return () => {
            cancelled = true;
            cancelAnimationFrame(rafId);
            if (app.renderer) app.destroy({ removeView: true }, { children: true });
        };
    }, [col, row, cols, rows, zoom, width, height]);

    return <div ref={hostRef} style={{ width, maxWidth: '100%' }} />;
}

export const SHELTER_STRIKE_STORY: StorybookEntry = {
    id: 'shelter-strike',
    name: 'Shelter Strike (Lights Out)',
    description: 'The bell of the cell block: the dark floor, the lit cells and their clocks.',
    controls: [
        {
            kind: 'select',
            id: 'moment',
            label: 'Moment',
            options: [
                { value: 'idle', label: 'idle' },
                { value: 'warning', label: 'warning' },
                { value: 'strike', label: 'the strike' },
                { value: 'locked', label: 'locked' },
            ],
            defaultValue: 'warning',
        },
        { kind: 'range', id: 'at', label: 'How far through it', min: 0, max: 100, defaultValue: 50, unit: '%' },
        {
            kind: 'select',
            id: 'safe',
            label: 'Safe cells',
            options: SAFE_PAIRS.map((pair, i) => ({ value: String(i), label: pair.join(' + ') })),
            defaultValue: '0',
        },
        {
            kind: 'select',
            id: 'view',
            label: 'View',
            options: Object.entries(VIEWS).map(([value, { label }]) => ({ value, label })),
            defaultValue: 'south',
        },
        { kind: 'toggle', id: 'loop', label: 'Loop', defaultValue: false },
    ],
    render: (values) => (
        <BellStage
            view={controlString(values, 'view') === 'block' ? 'block' : 'south'}
            moment={controlString(values, 'moment') as Moment}
            at={controlNumber(values, 'at') / 100}
            loop={controlBoolean(values, 'loop')}
            safe={Number(controlString(values, 'safe'))}
        />
    ),
};
