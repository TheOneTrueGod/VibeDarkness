import React, { useEffect, useState, type ReactNode } from 'react';
import type { IAbilityPreviewGraphics } from '../../../../../games/minion_battles/abilities/Ability';
import { groundTrailSchedule } from '../../../../../games/minion_battles/abilities/CastBehaviours/GroundTrailBehaviour';
import { drawGroundTilesTelegraph } from '../../../../../games/minion_battles/abilities/groundTilesTelegraph';
import {
    drawRootbreakTile,
    rootbreakSeed,
    ROOTBREAK_BEATS,
    ROOTBREAK_GARDEN_STYLE,
    ROOTBREAK_LEAD_SEC,
} from '../../../../../games/minion_battles/abilities/rootbreakTelegraph';
import { CELL_SIZE } from '../../../../../games/minion_battles/terrain/TerrainGrid';
import { controlBoolean, controlNumber, type StorybookControlValues } from '../storybookTypes';

const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

/** An `IAbilityPreviewGraphics` that collects what the telegraph painters draw as SVG elements. */
class SvgPreviewGraphics implements IAbilityPreviewGraphics {
    readonly nodes: ReactNode[] = [];
    private path = '';
    private circles: Array<{ x: number; y: number; r: number }> = [];
    clear(): void {
        this.nodes.length = 0;
        this.path = '';
        this.circles = [];
    }
    moveTo(x: number, y: number): void {
        this.path += `M${x} ${y}`;
    }
    lineTo(x: number, y: number): void {
        this.path += `L${x} ${y}`;
    }
    circle(x: number, y: number, radius: number): void {
        this.circles.push({ x, y, r: radius });
    }
    fill({ color, alpha = 1 }: { color: number; alpha?: number }): void {
        for (const c of this.circles) {
            this.nodes.push(<circle key={this.nodes.length} cx={c.x} cy={c.y} r={c.r} fill={hex(color)} fillOpacity={alpha} />);
        }
        this.circles = [];
        this.path = '';
    }
    stroke({ color, width, alpha = 1 }: { color: number; width: number; alpha?: number }): void {
        const common = { stroke: hex(color), strokeWidth: width, strokeOpacity: alpha, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
        if (this.path) this.nodes.push(<path key={this.nodes.length} d={this.path} {...common} />);
        for (const c of this.circles) this.nodes.push(<circle key={this.nodes.length} cx={c.x} cy={c.y} r={c.r} {...common} />);
        this.circles = [];
        this.path = '';
    }
}

/** Dark ground with the tile grid under whatever `draw` paints, in tile units around a `cols` x 1 strip. */
function Scene({ cols, label, draw, scale = 1 }: { cols: number; label?: string; draw: (gr: SvgPreviewGraphics) => void; scale?: number }) {
    const gr = new SvgPreviewGraphics();
    draw(gr);
    const pad = CELL_SIZE * 0.7;
    const w = cols * CELL_SIZE + pad * 2;
    const h = CELL_SIZE + pad * 2;
    return (
        <figure className="flex flex-col items-center gap-1">
            <svg width={w * scale} height={h * scale} viewBox={`${-pad} ${-pad} ${w} ${h}`} className="rounded-md border border-white/10" style={{ background: '#14170f' }}>
                {Array.from({ length: cols }, (_, i) => (
                    <rect key={i} x={i * CELL_SIZE} y={0} width={CELL_SIZE} height={CELL_SIZE} fill="#2c3a22" stroke="#3b4c2e" strokeWidth={1} />
                ))}
                {gr.nodes}
            </svg>
            {label && <figcaption className="text-xs text-muted">{label}</figcaption>}
        </figure>
    );
}

const BEAT_SHOTS: ReadonlyArray<{ label: string; progress: number }> = [
    { label: 'Mark 0.10', progress: 0.1 },
    { label: `Crack ${(ROOTBREAK_BEATS.crack + 0.15).toFixed(2)}`, progress: ROOTBREAK_BEATS.crack + 0.15 },
    { label: `Heave ${(ROOTBREAK_BEATS.heave + 0.15).toFixed(2)}`, progress: ROOTBREAK_BEATS.heave + 0.15 },
    { label: `Burst ${(ROOTBREAK_BEATS.burst + 0.1).toFixed(2)}`, progress: ROOTBREAK_BEATS.burst + 0.1 },
    { label: 'Landing 0.99', progress: 0.99 },
];

const TRAIL_TILES = Array.from({ length: 5 }, (_, i) => ({ col: i, row: 0 }));
/** The trail window as Runner Vine has it (after a 0.8 s windup, over 1.6 s), shifted to start after the first lead. */
const TRAIL_WINDOW_START = ROOTBREAK_LEAD_SEC;
const TRAIL_WINDOW_END = TRAIL_WINDOW_START + 1.6;
const TRAIL_SCHEDULE = groundTrailSchedule({ tiles: TRAIL_TILES }, TRAIL_WINDOW_START, TRAIL_WINDOW_END);
const TRAIL_LOOP_SEC = TRAIL_WINDOW_END + 1;

/** Seconds on a wall clock that restarts at 0 (a frame loop), or the fixed `frozen` time. */
function useLoopClock(frozen: number | null): number {
    const [t, setT] = useState(0);
    useEffect(() => {
        if (frozen !== null || typeof requestAnimationFrame !== 'function') return;
        let raf = 0;
        const start = performance.now();
        const frame = (now: number) => {
            setT((now - start) / 1000);
            raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);
        return () => cancelAnimationFrame(raf);
    }, [frozen]);
    return frozen ?? t;
}

/** The Rootbreak tile telegraph (Runner Vine's per-tile tell): one scrubbable tile, its beats, and an animated trail. */
export function RootbreakSection({ values }: { values: StorybookControlValues }) {
    const progress = controlNumber(values, 'progress') / 100;
    const frozen = controlBoolean(values, 'paused');
    const at = controlNumber(values, 'at');
    const clock = useLoopClock(frozen ? at : null);
    const elapsed = frozen ? clock : clock % TRAIL_LOOP_SEC;
    const tileCentre = CELL_SIZE / 2;

    return (
        <section className="flex flex-col gap-3" data-testid="rootbreak-section">
            <div>
                <h4 className="text-sm font-semibold text-white">Rootbreak tile telegraph (Runner Vine)</h4>
                <p className="text-xs text-muted">
                    One tile's tell over its {ROOTBREAK_LEAD_SEC} s lead: brackets closing in, cracks, a heaving mound, then thorns and a flash as the real thorns land.
                    Scrub it with Progress; Freeze + Time scrubs the trail below.
                </p>
            </div>
            <div className="flex flex-wrap items-end gap-4">
                <Scene
                    cols={1}
                    scale={3}
                    label={`progress ${progress.toFixed(2)}`}
                    draw={(gr) => drawRootbreakTile(gr, tileCentre, tileCentre, CELL_SIZE, progress, progress * ROOTBREAK_LEAD_SEC, rootbreakSeed(0, 0), ROOTBREAK_GARDEN_STYLE)}
                />
                {BEAT_SHOTS.map((s) => (
                    <Scene
                        key={s.label}
                        cols={1}
                        scale={1.4}
                        label={s.label}
                        draw={(gr) => drawRootbreakTile(gr, tileCentre, tileCentre, CELL_SIZE, s.progress, s.progress * ROOTBREAK_LEAD_SEC, rootbreakSeed(0, 0), ROOTBREAK_GARDEN_STYLE)}
                    />
                ))}
            </div>
            <Scene
                cols={TRAIL_TILES.length}
                scale={1.6}
                label={`Trail of ${TRAIL_TILES.length} staggered tiles (${elapsed.toFixed(2)} s): each tell ends as its thorns land`}
                draw={(gr) => {
                    // Landed thorns first (a dark mark per tile), then the running tells on top.
                    for (const e of TRAIL_SCHEDULE) {
                        if (elapsed < e.layAt) continue;
                        gr.circle((e.tile.col + 0.5) * CELL_SIZE, (e.tile.row + 0.5) * CELL_SIZE, CELL_SIZE * 0.3);
                        gr.fill({ color: ROOTBREAK_GARDEN_STYLE.thorn ?? 0x2a1438, alpha: 0.95 });
                    }
                    drawGroundTilesTelegraph(gr, { kind: 'groundTiles', style: ROOTBREAK_GARDEN_STYLE }, TRAIL_SCHEDULE, elapsed, elapsed);
                }}
            />
        </section>
    );
}
