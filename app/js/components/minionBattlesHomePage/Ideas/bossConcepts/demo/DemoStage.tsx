/**
 * Plays one {@link DemoDef} on a canvas: the heroes look after themselves, and holding the mouse button takes over
 * the first one. Runs only near the viewport. `freezeAt` (0..1) shows a single frame instead, for links and reviews.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNearViewport } from '../../effectStage/useNearViewport';
import { DEMO_STEP, NO_INPUT, TILE, type DemoDef, type DemoInput, type DemoWorld } from './demoWorld';
import type { Vec } from './shapes';
import { Painter, paintTerrain } from './painter';
import { onSpriteLoaded } from './sprites';

const LIVE_MARGIN = '200px 0px';
/** Longest catch-up after a stall, so a hidden tab does not fast-forward. */
const MAX_FRAME_SECONDS = 0.1;
/** Terrain is painted at this many px per world px; the canvas scales it down. */
const FLOOR_SCALE = 1;

function makeCanvas(width: number, height: number): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(width));
    c.height = Math.max(1, Math.round(height));
    return c;
}

/** Runs `def` from the start to `seconds`, untouched. */
export function runDemo(def: DemoDef, seconds: number, players?: number): DemoWorld {
    const world = def.create(players);
    const steps = Math.round(seconds / DEMO_STEP);
    for (let i = 0; i < steps; i++) world.step(DEMO_STEP, NO_INPUT);
    return world;
}

export function DemoStage({
    def,
    freezeAt = null,
    speed = 1,
    width = 640,
    players,
}: {
    def: DemoDef;
    freezeAt?: number | null;
    speed?: number;
    width?: number;
    /** How many heroes, for demos that can show more than one party size. */
    players?: number;
}) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const worldRef = useRef<DemoWorld | null>(null);
    const inputRef = useRef<{ pointer: Vec | null; held: boolean; clicks: Vec[]; dodge: boolean; block: boolean }>({ pointer: null, held: false, clicks: [], dodge: false, block: false });
    const [playing, setPlaying] = useState(true);
    const [run, setRun] = useState(0);
    const live = useNearViewport(canvasRef, LIVE_MARGIN);
    const stateRef = useRef({ playing, speed });
    stateRef.current = { playing, speed };

    useEffect(() => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx || !live) return;
        let floor: HTMLCanvasElement | null = null;
        let floorVersion = -1;
        let painter: Painter | null = null;

        const begin = (world: DemoWorld) => {
            worldRef.current = world;
            const ratio = Math.min(2, window.devicePixelRatio || 1);
            canvas.width = Math.round(width * ratio);
            canvas.height = Math.round(((width * def.rows) / def.cols) * ratio);
            floor = makeCanvas(world.width * FLOOR_SCALE, world.height * FLOOR_SCALE);
            floorVersion = -1;
            painter = new Painter(ctx, world, makeCanvas(world.width / 2, world.height / 2));
        };
        const draw = () => {
            const world = worldRef.current;
            if (!world || !floor || !painter) return;
            if (floorVersion !== world.terrainVersion) {
                floorVersion = world.terrainVersion;
                const f = floor.getContext('2d');
                if (f) {
                    f.setTransform(FLOOR_SCALE, 0, 0, FLOOR_SCALE, 0, 0);
                    paintTerrain(f, world.terrain, world.width / world.terrain[0].length);
                }
            }
            const k = canvas.width / (def.cols * TILE);
            ctx.setTransform(k, 0, 0, k, 0, 0);
            ctx.clearRect(0, 0, def.cols * TILE, def.rows * TILE);
            ctx.save();
            ctx.translate(-world.view.x, -world.view.y);
            painter.paintWorld(floor);
            ctx.restore();
            painter.text(12, 18, world.status, { size: 15, align: 'left', color: '#e5e7eb' });
            const count = world.armed ? `Big hits: ${world.hits}   Light hits: ${world.lightHits}   Blocked: ${world.shielded}` : `Hits taken: ${world.hits}`;
            // Armed demos have more to count: at the foot of the stage it never runs into the status line.
            if (world.counts) painter.text(def.cols * TILE - 12, world.armed ? def.rows * TILE - 18 : 18, count, {
                size: world.armed ? 15 : 13,
                align: 'right',
                color: world.hits ? '#fca5a5' : '#86efac',
            });
        };

        if (freezeAt !== null) {
            begin(runDemo(def, freezeAt * def.seconds, players));
            draw();
            // Art may still be loading: draw again as each picture arrives.
            return onSpriteLoaded(draw);
        }

        begin(def.create(players));
        let raf = 0;
        let last: number | null = null;
        let owed = 0;
        let idle = 0;
        const frame = (now: number) => {
            raf = requestAnimationFrame(frame);
            const dt = last === null ? 0 : Math.min(MAX_FRAME_SECONDS, (now - last) / 1000);
            last = now;
            const { playing: go, speed: rate } = stateRef.current;
            const world = worldRef.current;
            if (go && world) {
                owed += dt * rate;
                while (owed >= DEMO_STEP) {
                    const input: DemoInput = inputRef.current;
                    world.step(DEMO_STEP, input);
                    inputRef.current.clicks = [];
                    inputRef.current.dodge = false;
                    owed -= DEMO_STEP;
                }
                idle = inputRef.current.held ? 0 : idle + dt;
                // Do not cut off someone who is playing.
                if (world.time >= def.seconds && idle > 1.5) begin(def.create(players));
            }
            draw();
        };
        raf = requestAnimationFrame(frame);
        return () => cancelAnimationFrame(raf);
    }, [def, freezeAt, live, players, run, width]);

    const toWorld = useCallback((e: React.PointerEvent<HTMLCanvasElement>): Vec | null => {
        const world = worldRef.current;
        if (!world) return null;
        const box = e.currentTarget.getBoundingClientRect();
        return {
            x: ((e.clientX - box.left) / box.width) * def.cols * TILE + world.view.x,
            y: ((e.clientY - box.top) / box.height) * def.rows * TILE + world.view.y,
        };
    }, [def]);

    const frozen = freezeAt !== null;
    const button = 'rounded border border-border-custom bg-surface-light px-3 py-1 text-xs font-semibold text-white hover:border-primary disabled:opacity-40';
    return (
        <div className="flex flex-col gap-2" style={{ width, maxWidth: '100%' }}>
            <canvas
                ref={canvasRef}
                data-demo={def.id}
                // Keys (dodge, shield) reach the demo once it has been clicked.
                tabIndex={0}
                className="block w-full touch-none select-none rounded-lg border border-border-custom bg-black"
                style={{ aspectRatio: `${def.cols} / ${def.rows}`, cursor: frozen ? 'default' : 'crosshair' }}
                onPointerDown={(e) => {
                    const at = toWorld(e);
                    e.currentTarget.setPointerCapture(e.pointerId);
                    e.currentTarget.focus({ preventScroll: true });
                    Object.assign(inputRef.current, { pointer: at, held: true, clicks: at ? [...inputRef.current.clicks, at] : inputRef.current.clicks });
                }}
                onKeyDown={(e) => {
                    if (!worldRef.current?.armed || (e.code !== 'Space' && e.code !== 'KeyF')) return;
                    e.preventDefault();
                    if (e.code === 'KeyF') inputRef.current.block = true;
                    else if (!e.repeat) inputRef.current.dodge = true;
                }}
                onKeyUp={(e) => {
                    if (e.code === 'KeyF') inputRef.current.block = false;
                }}
                onPointerMove={(e) => {
                    inputRef.current.pointer = toWorld(e);
                }}
                onPointerUp={() => {
                    inputRef.current.held = false;
                }}
                onPointerCancel={() => {
                    inputRef.current.held = false;
                }}
                onPointerLeave={() => {
                    if (!inputRef.current.held) inputRef.current.pointer = null;
                }}
            />
            <div className="flex items-center gap-2">
                <button type="button" className={button} disabled={frozen} onClick={() => setPlaying((p) => !p)}>
                    {playing && !frozen ? 'Pause' : 'Play'}
                </button>
                <button
                    type="button"
                    className={button}
                    disabled={frozen}
                    onClick={() => {
                        setPlaying(true);
                        setRun((n) => n + 1);
                    }}
                >
                    Restart
                </button>
                <span className="text-xs text-muted">{def.howTo ?? 'Hold the mouse button to lead the hero yourself.'}</span>
            </div>
        </div>
    );
}
