/** How the king's fight looks in the sketches: crystals, his shadow, devoured floor, torn shadows, words on the map. */
import { CORRUPTED_CRYSTAL_LOOK, WALL_CRYSTAL_LOOK } from '../../../../../games/minion_battles/game/specialTiles/specialTileLook';
import { darknessNeedlePoses } from '../../../../../games/minion_battles/game/units/darknessCorruption';
import { TILE } from '../demo/demoWorld';
import type { Painter } from '../demo/painter';
import { clamp, tileShape, type TileCell, type Vec } from '../demo/shapes';
import { heroLook, sprite } from '../demo/sprites';

export const VIOLET = '#c9b3ff';
export const DEEP_VIOLET = '#8b5cf6';
export const GOLD = '#ffd36b';
/** Every hero token has this ring, and so does anything that belongs to a hero. */
export const HERO_RING = '#4ECDC4';
const VOID = 'rgba(13,7,25,0.86)';

function hex(color: number): string {
    return `#${color.toString(16).padStart(6, '0')}`;
}

/** The same 0..1 for the same tile every time, so puffs do not jump about. */
function grain(col: number, row: number, i: number): number {
    const v = Math.sin(col * 127.1 + row * 311.7 + i * 74.7) * 43758.5453;
    return v - Math.floor(v);
}

/** A wall crystal in the game's own shape: amber while lit, the corrupted violet once he has had it. `k` is how far. */
export function paintCrystal(p: Painter, at: Vec, k: number, size = 1.5): void {
    const { ctx } = p;
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.scale(size, size);
    const glow = k < 1 ? { color: hex(WALL_CRYSTAL_LOOK.glowColor), alpha: 0.32 * (1 - k) } : { color: DEEP_VIOLET, alpha: 0.2 };
    ctx.globalAlpha = glow.alpha;
    p.disc({ x: 0, y: 0 }, 14, glow.color);
    for (const [look, alpha] of [[WALL_CRYSTAL_LOOK, 1], [CORRUPTED_CRYSTAL_LOOK, k]] as const) {
        if (alpha <= 0) continue;
        const dead = look === CORRUPTED_CRYSTAL_LOOK;
        ctx.globalAlpha = alpha;
        p.poly(look.body.map(([x, y]) => ({ x, y })), dead ? hex(CORRUPTED_CRYSTAL_LOOK.corruptTint) : hex(look.fill), dead ? '#a56bff' : hex(look.stroke), 1.5);
        ctx.globalAlpha = alpha * (dead ? 0.45 : look.facetAlpha);
        p.poly(look.facet.map(([x, y]) => ({ x, y })), dead ? '#8f5bd8' : hex(look.facetFill));
    }
    ctx.restore();
}

/** His shadow lying along the floor: shoulders, a head, and a crown. */
export function paintKingShadow(p: Painter, king: Vec, angle: number, length: number, r: number, alpha = 0.72): void {
    const { ctx } = p;
    ctx.save();
    ctx.translate(king.x, king.y);
    ctx.rotate(angle);
    ctx.globalAlpha *= alpha;
    const neck = length * 0.62;
    const w = r * 1.35;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.8);
    ctx.quadraticCurveTo(neck * 0.6, -w * 1.25, neck, -w * 0.45);
    ctx.arc(neck + w * 0.55, 0, w * 0.7, Math.PI + 0.7, -0.75);
    ctx.lineTo(length + w * 0.75, -w * 0.95);
    ctx.lineTo(length + w * 0.1, -w * 0.42);
    ctx.lineTo(length + w, 0);
    ctx.lineTo(length + w * 0.1, w * 0.42);
    ctx.lineTo(length + w * 0.75, w * 0.95);
    ctx.arc(neck + w * 0.55, 0, w * 0.7, 0.75, Math.PI - 0.7);
    ctx.lineTo(neck, w * 0.45);
    ctx.quadraticCurveTo(neck * 0.6, w * 1.25, 0, r * 0.8);
    ctx.closePath();
    ctx.fillStyle = '#0d0719';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(201,179,255,0.4)';
    ctx.stroke();
    ctx.restore();
}

/**
 * Floor with the light eaten out of it. `deep` is how black a tile is right now, and `dim` how much of the thin dark
 * that stays behind is left on it, both 0..1.
 */
export function paintDevoured(p: Painter, tiles: readonly { cell: TileCell; deep: number; dim: number }[], time: number): void {
    if (tiles.length === 0) return;
    const { ctx } = p;
    ctx.save();
    for (const { cell: [col, row], deep, dim } of tiles) {
        if (dim > 0) {
            ctx.globalAlpha = 0.34 * dim;
            p.rect(col * TILE, row * TILE, TILE, TILE, '#07040f');
        }
        ctx.globalAlpha = deep;
        if (deep > 0) p.rect(col * TILE, row * TILE, TILE, TILE, VOID);
        for (let i = 0; i < 4; i++) {
            const t = time * (0.4 + grain(col, row, i) * 0.5) + i * 1.7;
            const at = { x: (col + 0.2 + grain(col, row, i + 9) * 0.6) * TILE + Math.sin(t) * 5, y: (row + 0.2 + grain(col, row, i + 21) * 0.6) * TILE + Math.cos(t * 1.2) * 5 };
            const [strong, faint] = [deep * (0.22 + 0.12 * Math.sin(t * 2)), i < 2 ? dim * (0.3 + 0.1 * Math.sin(t)) : 0];
            ctx.globalAlpha = Math.max(strong, faint);
            p.disc(at, 7 + grain(col, row, i + 40) * 6, deep > 0 ? (i % 2 ? '#3a2361' : '#241539') : '#140f1c');
        }
    }
    const black = tiles.filter((t) => t.deep > 0.25);
    if (black.length) {
        ctx.globalAlpha = 0.75;
        p.outline(tileShape(black.map((t) => t.cell), TILE));
        ctx.lineWidth = 2;
        ctx.strokeStyle = DEEP_VIOLET;
        ctx.stroke();
    }
    ctx.restore();
}

/** The altar's crystal, which nothing puts out. */
export function paintAltarLight(p: Painter, at: Vec, time: number, scale = 1): void {
    p.limit(at, (30 + Math.sin(time * 2) * 2) * scale, GOLD, { fill: 0.25, alpha: 0.9, dash: [] });
    paintCrystal(p, at, 0, 2.2 * scale);
}

/** The great hall's chandelier. `fallen` 0 hangs, 1 stands on its rim as a wheel of candles, turned by `turn`. */
export function paintChandelier(p: Painter, at: Vec, { fallen, turn, size = 1 }: { fallen: number; turn: number; size?: number }): void {
    const { ctx } = p;
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.scale(size, size);
    const flame = (x: number, y: number) => {
        p.disc({ x, y }, 9, 'rgba(255,190,90,0.38)');
        p.disc({ x, y }, 5, GOLD);
    };
    if (fallen < 1) {
        p.rect(-36, -6, 72, 11, '#8a6526', '#2a1c08', 5);
        for (const dx of [-30, -10, 10, 30]) flame(dx, -13);
    } else {
        ctx.rotate(turn);
        p.disc({ x: 0, y: 0 }, 34, 'rgba(0,0,0,0)', '#2a1c08', 12);
        p.disc({ x: 0, y: 0 }, 34, 'rgba(0,0,0,0)', '#b98a3a', 7);
        for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2;
            p.line({ x: 0, y: 0 }, { x: Math.cos(a) * 33, y: Math.sin(a) * 33 }, '#8a6526', 4);
            flame(Math.cos(a) * 34, Math.sin(a) * 34);
        }
    }
    ctx.restore();
}

/** The battle's own warning that full darkness is about to bite: a ring of needles that fills. */
export function paintNeedles(p: Painter, at: Vec, r: number, k: number): void {
    if (k <= 0) return;
    const { ctx } = p;
    p.limit(at, r * 1.55, DEEP_VIOLET, { alpha: 0.25 + 0.5 * k, fill: 0.12 + 0.2 * k, dash: [] });
    ctx.save();
    ctx.translate(at.x, at.y);
    for (const { visible, points } of darknessNeedlePoses(r, k, null)) {
        if (!visible) continue;
        const outline: Vec[] = [];
        for (let i = 0; i < points.length; i += 2) outline.push({ x: points[i], y: points[i + 1] });
        p.poly(outline, '#1a0d2e', '#c9b3ff', 1.4);
    }
    ctx.restore();
}

/**
 * Everything the dark has taken, up to its moving edge. `axis` is the way it moves: down the map, or to the right.
 * `rush` (0..1) makes it a breaking wave.
 */
export function paintDarkEdge(p: Painter, axis: 'x' | 'y', at: number, size: { w: number; h: number }, time: number, alpha = 0.7, rush = 0): void {
    if (at <= 0) return;
    const { ctx } = p;
    const across = axis === 'y' ? size.w : size.h;
    const wild = 1 + rush * 1.3;
    const edge = (s: number) => at + (Math.sin(s * 0.03 + time * 1.4) * 8 + Math.sin(s * 0.011 - time * 0.9) * 9) * wild + rush * Math.abs(Math.sin(s * 0.052 + time * 5)) * 16;
    const put = (along: number, s: number): [number, number] => (axis === 'y' ? [s, along] : [along, s]);
    ctx.save();
    for (const [back, color, a] of [[0, '#2a1650', 0.55], [16, '#150a2b', 0.75], [34, '#0a0516', 1]] as const) {
        ctx.beginPath();
        ctx.moveTo(...put(-20, 0));
        for (let s = 0; s <= across + 20; s += 20) ctx.lineTo(...put(edge(s) - back, s));
        ctx.lineTo(...put(-20, across + 20));
        ctx.closePath();
        ctx.globalAlpha = alpha * a;
        ctx.fillStyle = color;
        ctx.fill();
    }
    ctx.globalAlpha = 0.8;
    ctx.beginPath();
    for (let s = 0; s <= across + 20; s += 20) {
        const q = put(edge(s), s);
        if (s === 0) ctx.moveTo(...q);
        else ctx.lineTo(...q);
    }
    ctx.lineWidth = 2.5 + rush * 3;
    ctx.strokeStyle = 'rgba(165,120,255,0.75)';
    ctx.stroke();
    // Crests behind the first one, only while it runs.
    for (let i = 1; i <= 3 && rush > 0.05; i++) {
        ctx.globalAlpha = rush * (0.6 - i * 0.14);
        ctx.beginPath();
        for (let s = 0; s <= across + 20; s += 20) {
            const q = put(edge(s + i * 37) - i * 26, s);
            if (s === 0) ctx.moveTo(...q);
            else ctx.lineTo(...q);
        }
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#8b5cf6';
        ctx.stroke();
    }
    ctx.restore();
}

/** Words somebody says, over their head. */
export function paintBubble(p: Painter, over: Vec, text: string, color = '#f3f0ff', bounds = { x: 0, w: Infinity }): void {
    const { ctx } = p;
    ctx.save();
    ctx.font = '600 21px ui-sans-serif, system-ui, "Segoe UI", sans-serif';
    const lines: string[] = [''];
    for (const word of text.split(' ')) {
        const line = `${lines[lines.length - 1]} ${word}`.trim();
        if (ctx.measureText(line).width > 430 && lines[lines.length - 1]) lines.push(word);
        else lines[lines.length - 1] = line;
    }
    const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 32;
    const h = lines.length * 27 + 20;
    const x = clamp(over.x, bounds.x + w / 2 + 8, bounds.x + bounds.w - w / 2 - 8);
    const above = over.y - h - 18 > 4;
    const y = above ? over.y - h - 18 : over.y + 96;
    p.rect(x - w / 2, y, w, h, 'rgba(12,8,24,0.94)', color, 11, 2);
    const tip = above ? y + h : y;
    const dir = above ? 1 : -1;
    p.poly([{ x: over.x - 9, y: tip - dir }, { x: over.x + 9, y: tip - dir }, { x: over.x, y: tip + dir * 13 }], color);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    lines.forEach((l, i) => ctx.fillText(l, x, y + 24 + i * 27));
    ctx.restore();
}

// --- Torn shadows ---------------------------------------------------------------------------------------------

/** A hero's shadow off its hero: their picture as a cold negative, with the teal ring that says it is theirs. */
const TORN = { glow: '#a78bfa', wisp: '#d9ccff', alpha: 0.95 };

const FACE = 96;
const faces = new Map<string, HTMLCanvasElement>();

/** The hero's token as a negative in two colours. Built once from canvas blend modes, so it works in every browser. */
function shadowFace(portrait: string): HTMLCanvasElement | null {
    const made = faces.get(portrait);
    if (made) return made;
    const look = heroLook(portrait);
    const img = look.url ? sprite(look.url) : null;
    if (look.url && !img) return null;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = FACE;
    const c = canvas.getContext('2d');
    if (!c) return null;
    const wash = (op: GlobalCompositeOperation, color: string) => {
        c.globalCompositeOperation = op;
        c.fillStyle = color;
        c.fillRect(0, 0, FACE, FACE);
    };
    c.beginPath();
    c.arc(FACE / 2, FACE / 2, FACE / 2, 0, Math.PI * 2);
    c.clip();
    wash('source-over', look.body);
    if (img) c.drawImage(img, 0, 0, FACE, FACE);
    // What was light is deep indigo, what was dark is pale violet.
    wash('saturation', '#808080');
    wash('difference', '#ffffff');
    wash('multiply', '#e9ddff');
    wash('screen', '#24134a');
    c.globalCompositeOperation = 'source-over';
    faces.set(portrait, canvas);
    return canvas;
}

/** A hero's shadow on its own. It trails away from where it is going, like smoke. */
export function paintTornShadow(p: Painter, at: Vec, portrait: string, opts: { r?: number; time: number; heading?: number }): void {
    const { ctx } = p;
    const { r = 20, time, heading = Math.PI / 2 } = opts;
    const bob = { x: at.x, y: at.y + Math.sin(time * 2.6) * r * 0.14 };
    ctx.save();
    ctx.globalAlpha *= TORN.alpha;
    const back = heading + Math.PI;
    const base = ctx.globalAlpha;
    for (let i = -1; i <= 1; i++) {
        const a = back + i * 0.42 + Math.sin(time * 3 + i * 2) * 0.12;
        const tip = { x: bob.x + Math.cos(a) * r * (2.25 - Math.abs(i) * 0.4), y: bob.y + Math.sin(a) * r * (2.25 - Math.abs(i) * 0.4) };
        const side = { x: -Math.sin(a) * r * 0.42, y: Math.cos(a) * r * 0.42 };
        const root = { x: bob.x + Math.cos(a) * r * 0.55, y: bob.y + Math.sin(a) * r * 0.55 };
        ctx.globalAlpha = base * 0.5;
        p.poly([{ x: root.x + side.x, y: root.y + side.y }, tip, { x: root.x - side.x, y: root.y - side.y }], TORN.wisp);
    }
    ctx.globalAlpha = base * (0.28 + 0.1 * Math.sin(time * 4));
    p.disc(bob, r * 1.35, TORN.glow);
    ctx.globalAlpha = base;
    const face = shadowFace(portrait);
    if (face) ctx.drawImage(face, bob.x - r, bob.y - r, r * 2, r * 2);
    else p.disc(bob, r, '#24134a');
    p.limit(bob, r, HERO_RING, { alpha: 1, dash: [r * 0.35, r * 0.22], width: Math.max(2.2, r * 0.12) });
    ctx.restore();
}
