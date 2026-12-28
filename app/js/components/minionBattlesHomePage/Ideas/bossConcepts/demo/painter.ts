/** Canvas drawing for concept demos, in world px. Units, chains and floors follow the battle view's look. */
import { TerrainType, TERRAIN_PROPERTIES } from '../../../../../games/minion_battles/terrain/TerrainType';
import { LAYER_ORDER } from '../../../../../games/minion_battles/terrain/terrainLayerOrder';
import { getSharedTerrainLayerRenderer } from '../../../../../games/minion_battles/terrain/terrainCellPaint';
import type { TerrainArray } from '../../../../../games/minion_battles/terrain/mapTools';
import { tileKey, type Shape, type TileShape, type Vec } from './shapes';
import { TILE, type DemoFoe, type DemoHero, type DemoWorld, type Shot, type Strike } from './demoWorld';
import { heroLook, sprite } from './sprites';

const FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';

/** The terrain painted by the game's own layer renderers, `cell` px per tile. */
export function paintTerrain(ctx: CanvasRenderingContext2D, terrain: TerrainArray, cell: number, grid = true): void {
    const rows = terrain.length;
    const cols = terrain[0]?.length ?? 0;
    const typeAt = (col: number, row: number) => terrain[row]?.[col] ?? TerrainType.Rock;
    ctx.fillStyle = TERRAIN_PROPERTIES[TerrainType.Dirt].color;
    ctx.fillRect(0, 0, cols * cell, rows * cell);
    const present = new Set(terrain.flat());
    for (const type of LAYER_ORDER) {
        if (type !== TerrainType.Dirt && !present.has(type)) continue;
        getSharedTerrainLayerRenderer(type).drawLayer(ctx, typeAt, cols, rows, cell);
    }
    if (present.has(TerrainType.Impassable)) {
        ctx.fillStyle = TERRAIN_PROPERTIES[TerrainType.Impassable].color;
        terrain.forEach((line, r) => line.forEach((t, c) => {
            if (t === TerrainType.Impassable) ctx.fillRect(c * cell, r * cell, cell + 0.5, cell + 0.5);
        }));
    }
    if (!grid) return;
    ctx.strokeStyle = 'rgba(0,0,0,0.07)';
    ctx.lineWidth = Math.max(0.5, cell / 40);
    ctx.beginPath();
    for (let c = 0; c <= cols; c++) {
        ctx.moveTo(c * cell, 0);
        ctx.lineTo(c * cell, rows * cell);
    }
    for (let r = 0; r <= rows; r++) {
        ctx.moveTo(0, r * cell);
        ctx.lineTo(cols * cell, r * cell);
    }
    ctx.stroke();
}

export interface Light {
    x: number;
    y: number;
    r: number;
    /** 0..1 at the centre. */
    strength?: number;
    /** Warm tint laid over the lit floor. */
    glow?: string;
}

export class Painter {
    constructor(
        readonly ctx: CanvasRenderingContext2D,
        readonly world: DemoWorld,
        /** Spare canvas for light, as big as the world. */
        private readonly shade: HTMLCanvasElement | null,
    ) {}

    trace(shape: Shape): void {
        const { ctx } = this;
        ctx.beginPath();
        switch (shape.kind) {
            case 'circle':
                ctx.arc(shape.x, shape.y, Math.max(0, shape.r), 0, Math.PI * 2);
                break;
            case 'ring':
                ctx.arc(shape.x, shape.y, shape.r1, 0, Math.PI * 2);
                ctx.moveTo(shape.x + shape.r0, shape.y);
                ctx.arc(shape.x, shape.y, shape.r0, 0, Math.PI * 2, true);
                break;
            case 'cone':
                if (shape.from) ctx.arc(shape.x, shape.y, shape.from, shape.angle + shape.half, shape.angle - shape.half, true);
                else ctx.moveTo(shape.x, shape.y);
                ctx.arc(shape.x, shape.y, Math.max(shape.range, shape.from ?? 0), shape.angle - shape.half, shape.angle + shape.half);
                ctx.closePath();
                break;
            case 'lane': {
                const a = Math.atan2(shape.y1 - shape.y0, shape.x1 - shape.x0);
                const nx = (-Math.sin(a) * shape.w) / 2;
                const ny = (Math.cos(a) * shape.w) / 2;
                ctx.moveTo(shape.x0 + nx, shape.y0 + ny);
                ctx.lineTo(shape.x1 + nx, shape.y1 + ny);
                ctx.lineTo(shape.x1 - nx, shape.y1 - ny);
                ctx.lineTo(shape.x0 - nx, shape.y0 - ny);
                ctx.closePath();
                break;
            }
            case 'tiles':
                for (const [c, r] of shape.cells) ctx.rect(c * shape.size, r * shape.size, shape.size, shape.size);
                break;
        }
    }

    /** Starts a path round the outside of a set of tiles, without the lines between them. */
    outline({ cells, keys, size }: TileShape): void {
        const { ctx } = this;
        ctx.beginPath();
        for (const [c, r] of cells) {
            const [x, y] = [c * size, r * size];
            for (const [dc, dr, x0, y0, x1, y1] of [
                [0, -1, x, y, x + size, y],
                [0, 1, x, y + size, x + size, y + size],
                [-1, 0, x, y, x, y + size],
                [1, 0, x + size, y, x + size, y + size],
            ]) {
                if (keys.has(tileKey(c + dc, r + dr))) continue;
                ctx.moveTo(x0, y0);
                ctx.lineTo(x1, y1);
            }
        }
    }

    strike(s: Strike): void {
        const { ctx } = this;
        const k = Math.min(1, s.age / s.windup);
        const { arena } = this.world;
        ctx.save();
        if (arena) {
            ctx.beginPath();
            ctx.rect(arena.x, arena.y, arena.w, arena.h);
            ctx.clip();
        }
        if (s.landed) {
            if (!s.quiet) {
                this.trace(s.shape);
                ctx.globalAlpha = 0.75;
                ctx.fillStyle = s.color;
                ctx.fill();
            }
            ctx.restore();
            return;
        }
        this.trace(s.shape);
        ctx.globalAlpha = (0.16 + 0.1 * k) * (s.light ? 0.7 : 1);
        ctx.fillStyle = s.color;
        ctx.fill();
        ctx.globalAlpha = 0.55 + 0.45 * k;
        ctx.lineWidth = s.light ? 1.5 : 2;
        ctx.strokeStyle = s.color;
        if (s.light) ctx.setLineDash([5, 5]);
        if (s.shape.kind === 'tiles') this.outline(s.shape);
        ctx.stroke();
        ctx.setLineDash([]);
        if (s.shape.kind === 'tiles') this.trace(s.shape);
        // The filling part shows how long is left.
        ctx.clip();
        ctx.globalAlpha = 0.3;
        const { shape } = s;
        if (shape.kind === 'lane') {
            this.trace({ ...shape, x1: shape.x0 + (shape.x1 - shape.x0) * k, y1: shape.y0 + (shape.y1 - shape.y0) * k });
        } else if (shape.kind === 'ring') {
            this.trace({ ...shape, r1: shape.r0 + (shape.r1 - shape.r0) * k });
        } else if (shape.kind === 'cone' && shape.from) {
            this.trace({ ...shape, range: shape.from + (shape.range - shape.from) * k });
        } else if (shape.kind === 'tiles') {
            // Every tile fills from its own middle, so the whole pattern comes due together.
            const inset = (shape.size * (1 - k)) / 2;
            ctx.beginPath();
            for (const [c, r] of shape.cells) ctx.rect(c * shape.size + inset, r * shape.size + inset, shape.size * k, shape.size * k);
        } else {
            ctx.beginPath();
            ctx.arc(shape.x, shape.y, (shape.kind === 'circle' ? shape.r : shape.range) * k, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.restore();
        if (s.label) {
            const at = shape.kind === 'lane' ? { x: (shape.x0 + shape.x1) / 2, y: (shape.y0 + shape.y1) / 2 } : shape;
            this.text(at.x, at.y, s.label, { size: 13, color: '#ffd9d2' });
        }
    }

    text(
        x: number,
        y: number,
        text: string,
        opts: { size?: number; color?: string; align?: CanvasTextAlign; alpha?: number; weight?: number } = {},
    ): void {
        const { ctx } = this;
        ctx.save();
        ctx.globalAlpha *= opts.alpha ?? 1;
        ctx.font = `${opts.weight ?? 700} ${opts.size ?? 14}px ${FONT}`;
        ctx.textAlign = opts.align ?? 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(0,0,0,0.8)';
        ctx.strokeText(text, x, y);
        ctx.fillStyle = opts.color ?? '#fff';
        ctx.fillText(text, x, y);
        ctx.restore();
    }

    /** A run of iron links, as the battle's chain painter draws them. `sag` bows the middle sideways. */
    chain(from: Vec, to: Vec, opts: { color?: string; shade?: string; alpha?: number; sag?: number; spacing?: number } = {}): void {
        const { ctx } = this;
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const len = Math.hypot(dx, dy);
        if (len < 2) return;
        const a = Math.atan2(dy, dx);
        const nx = -dy / len;
        const ny = dx / len;
        const count = Math.max(1, Math.floor(len / (opts.spacing ?? 8)));
        const sag = opts.sag ?? 0;
        const at = (t: number) => {
            const bow = Math.sin(t * Math.PI) * sag;
            return { x: from.x + dx * t + nx * bow, y: from.y + dy * t + ny * bow };
        };
        ctx.save();
        ctx.globalAlpha *= opts.alpha ?? 0.95;
        ctx.strokeStyle = opts.shade ?? '#22262d';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 0; i <= 12; i++) {
            const p = at(i / 12);
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
        ctx.strokeStyle = opts.color ?? '#b4bbc6';
        for (let i = 0; i < count; i++) {
            const p = at((i + 0.5) / count);
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(a);
            ctx.lineWidth = i % 2 ? 2.6 : 1.7;
            ctx.beginPath();
            ctx.ellipse(0, 0, 5, i % 2 ? 0.6 : 2.6, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }
        ctx.restore();
    }

    hero(h: DemoHero): void {
        const { ctx } = this;
        const look = heroLook(h.portrait);
        ctx.save();
        if (h.roll) {
            for (let i = 3; i > 0; i--) {
                ctx.globalAlpha = 0.3 - i * 0.07;
                this.disc({ x: h.x - h.roll.x * i * 16, y: h.y - h.roll.y * i * 16 }, h.r, '#8fe3ff');
            }
        }
        ctx.globalAlpha = h.alpha;
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
        ctx.fillStyle = look.body;
        ctx.fill();
        const img = look.url ? sprite(look.url) : null;
        if (img) {
            ctx.save();
            ctx.clip();
            ctx.drawImage(img, h.x - h.r, h.y - h.r, h.r * 2, h.r * 2);
            ctx.restore();
        }
        if (h.flash > 0) {
            ctx.fillStyle = `rgba(255,90,70,${Math.min(0.75, h.flash * 2.5)})`;
            ctx.fill();
        }
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#4ECDC4';
        ctx.stroke();
        this.bar(h.x, h.y - h.r - 9, 38, h.hp / h.maxHp, '#4ade80');
        // Shield uses (grey) and dodges (blue) left, under the health bar.
        const pips = h.maxBlocks + h.maxDodges;
        for (let i = 0; i < pips; i++) {
            const dodge = i >= h.maxBlocks;
            const full = dodge ? i - h.maxBlocks < h.dodges : i < h.blocks;
            this.disc({ x: h.x + (i - (pips - 1) / 2) * 8 + (dodge ? 2 : -2), y: h.y + h.r + 8 }, 2.8, full ? (dodge ? '#7dd3fc' : '#e5e7eb') : '#1f2430', '#000', 1);
        }
        if (h.shield) {
            const { angle } = h.shield;
            ctx.lineCap = 'round';
            for (const [width, color] of [[9, '#3f4654'], [5, '#dbe4f0']] as const) {
                ctx.beginPath();
                ctx.arc(h.x, h.y, h.r + 8, angle - 0.95, angle + 0.95);
                ctx.lineWidth = width;
                ctx.strokeStyle = color;
                ctx.stroke();
            }
        }
        ctx.restore();
    }

    /** Something flying at the heroes: a ball, or an arrow pointing the way it goes. */
    shot(s: Shot): void {
        if (s.look !== 'arrow') {
            this.disc(s, s.r + 2, 'rgba(0,0,0,0.45)');
            this.disc(s, s.r, s.color);
            return;
        }
        const { ctx } = this;
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(Math.atan2(s.vy, s.vx));
        ctx.lineCap = 'round';
        for (const [width, color] of [[6, 'rgba(0,0,0,0.6)'], [3, s.color]] as const) {
            ctx.lineWidth = width;
            ctx.strokeStyle = color;
            ctx.beginPath();
            ctx.moveTo(-17, 0);
            ctx.lineTo(9, 0);
            ctx.moveTo(-15, 0);
            ctx.lineTo(-19, -4);
            ctx.moveTo(-15, 0);
            ctx.lineTo(-19, 4);
            ctx.stroke();
        }
        this.poly([{ x: 20, y: 0 }, { x: 4, y: -8 }, { x: 8, y: 0 }, { x: 4, y: 8 }], s.color, '#000', 1.2);
        ctx.restore();
    }

    foe(f: DemoFoe): void {
        if (f.hidden) return;
        const { ctx } = this;
        ctx.save();
        ctx.globalAlpha = f.alpha;
        const img = sprite(f.sprite);
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = '#000';
        ctx.fill();
        if (img) ctx.drawImage(img, f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        if (f.flash > 0) {
            ctx.fillStyle = `rgba(255,255,255,${Math.min(0.7, f.flash * 4)})`;
            ctx.fill();
        }
        ctx.lineWidth = f.r > 24 ? 3 : 2.5;
        ctx.strokeStyle = f.ring;
        ctx.stroke();
        if (f.showBar) this.bar(f.x, f.y - f.r - 9, Math.max(34, f.r * 2), f.hp / f.maxHp, '#ef4444');
        if (f.name) this.text(f.x, f.y - f.r - 21, f.name, { size: 12, color: '#fecaca' });
        ctx.restore();
    }

    bar(x: number, y: number, w: number, k: number, color: string): void {
        const { ctx } = this;
        ctx.fillStyle = 'rgba(0,0,0,0.75)';
        ctx.fillRect(x - w / 2 - 1, y - 3, w + 2, 7);
        ctx.fillStyle = color;
        ctx.fillRect(x - w / 2, y - 2, w * Math.max(0, Math.min(1, k)), 5);
    }

    /** A dashed circle, for reach and limits. */
    limit(at: Vec, r: number, color: string, opts: { alpha?: number; fill?: number; dash?: number[]; width?: number } = {}): void {
        const { ctx } = this;
        ctx.save();
        ctx.beginPath();
        ctx.arc(at.x, at.y, Math.max(0, r), 0, Math.PI * 2);
        if (opts.fill) {
            ctx.globalAlpha = opts.fill;
            ctx.fillStyle = color;
            ctx.fill();
        }
        ctx.globalAlpha = opts.alpha ?? 0.8;
        ctx.setLineDash(opts.dash ?? [8, 7]);
        ctx.lineWidth = opts.width ?? 2;
        ctx.strokeStyle = color;
        ctx.stroke();
        ctx.restore();
    }

    /** A pie that empties: `k` is the share left. */
    clock(at: Vec, r: number, k: number, color: string): void {
        const { ctx } = this;
        ctx.save();
        ctx.beginPath();
        ctx.arc(at.x, at.y, r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(at.x, at.y);
        ctx.arc(at.x, at.y, r - 1.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, Math.min(1, k)));
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.restore();
    }

    poly(points: readonly Vec[], fill: string, stroke?: string, width = 2): void {
        const { ctx } = this;
        ctx.beginPath();
        points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        if (!stroke) return;
        ctx.lineWidth = width;
        ctx.strokeStyle = stroke;
        ctx.stroke();
    }

    disc(at: Vec, r: number, fill: string, stroke?: string, width = 2): void {
        const { ctx } = this;
        ctx.beginPath();
        ctx.arc(at.x, at.y, Math.max(0, r), 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
        if (!stroke) return;
        ctx.lineWidth = width;
        ctx.strokeStyle = stroke;
        ctx.stroke();
    }

    rect(x: number, y: number, w: number, h: number, fill: string, stroke?: string, radius = 0, width = 2): void {
        const { ctx } = this;
        ctx.beginPath();
        if (radius > 0) ctx.roundRect(x, y, w, h, radius);
        else ctx.rect(x, y, w, h);
        ctx.fillStyle = fill;
        ctx.fill();
        if (!stroke) return;
        ctx.lineWidth = width;
        ctx.strokeStyle = stroke;
        ctx.stroke();
    }

    line(from: Vec, to: Vec, color: string, width = 2, dash: number[] = []): void {
        const { ctx } = this;
        ctx.save();
        ctx.setLineDash(dash);
        ctx.lineCap = 'round';
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
        ctx.restore();
    }

    /** Iron bars along one tile edge or across a doorway. */
    bars(x: number, y: number, w: number, h: number, alpha = 1): void {
        const { ctx } = this;
        ctx.save();
        ctx.globalAlpha = alpha;
        const across = w >= h;
        const n = Math.max(2, Math.round((across ? w : h) / 9));
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(x, y, w, h);
        for (let i = 0; i <= n; i++) {
            const k = i / n;
            const px = across ? x + w * k : x + w / 2;
            const py = across ? y + h / 2 : y + h * k;
            ctx.beginPath();
            ctx.arc(px, py, 3.4, 0, Math.PI * 2);
            ctx.fillStyle = '#aab2bf';
            ctx.fill();
            ctx.lineWidth = 1.2;
            ctx.strokeStyle = '#1b1f26';
            ctx.stroke();
        }
        ctx.restore();
    }

    /**
     * Darkness over everything drawn so far, with holes where lights reach. `cut` may erase or re-darken parts of
     * the shade before it is laid down (shadows cast by things standing in the light).
     */
    darkness(alpha: number, lights: readonly Light[], cut?: (shade: CanvasRenderingContext2D) => void, color = '#05040a'): void {
        if (!this.shade) return;
        const s = this.shade.getContext('2d');
        if (!s) return;
        const { width, height } = this.world;
        s.setTransform(this.shade.width / width, 0, 0, this.shade.height / height, 0, 0);
        s.globalCompositeOperation = 'source-over';
        s.clearRect(0, 0, width, height);
        s.globalAlpha = 1;
        s.fillStyle = color;
        s.fillRect(0, 0, width, height);
        s.globalCompositeOperation = 'destination-out';
        for (const l of lights) {
            const g = s.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
            const k = l.strength ?? 1;
            g.addColorStop(0, `rgba(0,0,0,${k})`);
            g.addColorStop(0.55, `rgba(0,0,0,${k * 0.85})`);
            g.addColorStop(1, 'rgba(0,0,0,0)');
            s.fillStyle = g;
            s.beginPath();
            s.arc(l.x, l.y, l.r, 0, Math.PI * 2);
            s.fill();
        }
        s.globalCompositeOperation = 'source-over';
        cut?.(s);
        const { ctx } = this;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.drawImage(this.shade, 0, 0, width, height);
        ctx.globalAlpha = 1;
        for (const l of lights) {
            if (!l.glow) continue;
            const g = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
            g.addColorStop(0, l.glow);
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.globalCompositeOperation = 'lighter';
            ctx.beginPath();
            ctx.arc(l.x, l.y, l.r, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    /** Everything a world holds, in order: floor marks, strikes, units, shots, then what floats above. */
    paintWorld(floor: HTMLCanvasElement): void {
        const { ctx, world } = this;
        ctx.drawImage(floor, 0, 0, world.width, world.height);
        // The castle is dark: a dimmer floor also lets units and telegraphs stand out.
        ctx.fillStyle = `rgba(8,6,18,${world.dim})`;
        ctx.fillRect(0, 0, world.width, world.height);
        world.paintUnder(this);
        for (const s of world.strikes) this.strike(s);
        for (const f of [...world.foes].sort((a, b) => a.y - b.y)) this.foe(f);
        for (const h of world.heroes) this.hero(h);
        for (const s of world.shots) this.shot(s);
        world.paintOver(this);
        for (const f of world.fx) {
            const k = f.age / f.life;
            if (f.kind === 'text') {
                this.text(f.x, f.y - 22 * k, f.text, { size: f.size, color: f.color, alpha: 1 - k * k });
            } else if (f.kind === 'ring') {
                this.limit(f, f.r * (0.4 + 0.6 * k), f.color, { alpha: 1 - k, dash: [], width: 3 });
            } else {
                ctx.save();
                ctx.globalAlpha = 1 - k;
                for (const d of f.dots) this.disc({ x: f.x + d.x * f.r * k, y: f.y + d.y * f.r * k }, 4 * (1 - k * 0.6), f.color);
                ctx.restore();
            }
        }
    }
}

/** Tiles as px, for `rect` and friends. */
export function tiles(n: number): number {
    return n * TILE;
}
