import { Container, Graphics } from 'pixi.js';
import { isRenderLayerVisible } from '../../../../../debug/renderVisibilityStore';
import { TELEGRAPH_STYLES } from '../../../abilities/telegraphStyles';
import { getLightPaths, type LightPathView } from '../../arenas/lightPathView';
import { drawChainLinks, type ChainStyle } from '../../effect_defs/chainEffects';
import type { GameEngine } from '../../GameEngine';
import { drawDashedCircle } from './dashedCircle';

/** The pool of its light: over the darkness (5), under what lies on the ground (6). */
const Z_POOL = 5.3;
/** With the other warnings on the floor, under units (10). */
const Z_CRUSH = 6.8;
/** Standing on the floor: over units, or a hero in its light would hide it. */
const Z_STANDING = 10.4;
/** Hanging: over units and effects (12). */
const Z_HANGING = 12.5;
const Z_PIPS = 12.6;

const GOLD = 0xffd36b;
const CANDLE_GLOW = 0xffbe5a;
const BRASS = 0xb98a3a;
const BRASS_DARK = 0x8a6526;
const EDGE = 0x2a1c08;
const DUST = 0xb5ada1;
const PIP_OUT = 0x2a2238;
const BRASS_CHAIN: ChainStyle = { color: 0xa98a52, shade: 0x22262d, alpha: 0.85 };

/** It hangs this far over the floor it lights. */
const HANG_PX = 84;
/** Its chain goes up out of sight this far above the hook's place on the floor. */
const CHAIN_TOP_PX = 330;
/** What is left of the chain once it has given way. */
const BROKEN_CHAIN_PX = 90;
const CHAIN_PIECES = 4;
const WHEEL_PX = 34;
const WHEEL_CANDLES = 6;
/** Dust as it lands: this share of the time it then lies there. */
const DUST_SHARE = 0.35;
/** What flies when it is broken: bits of the rim, and its candles. They come to lie this far out. */
const SHARDS = { rim: 9, candles: 6, outPx: 66, hopPx: 34 } as const;
const PIP = { radius: 7, apart: 20, abovePx: 46 } as const;

interface LampVisual {
    pool: Graphics;
    poolRadius: number;
    crush: Graphics;
    chain: Graphics;
    chainKey: string;
    /** Hung from its chain, and standing on its rim as a wheel. Each with its candles as a layer that flickers. */
    hung: Container;
    standing: Container;
    dust: Graphics;
    pips: Graphics;
    pipsKey: string;
}

/**
 * Draws the moving lights of a battle, the floor one is about to land on, and the small lights over the place it was
 * headed for (`game/arenas/lightPathView.ts`). Its light marker is hidden, so its flames are drawn here. Reads game
 * state only; positions go by world time, the flicker by wall time. Bodies are drawn once and only moved.
 */
export class LightPathRenderer {
    private readonly pools = new Container({ label: 'light-path-pools', zIndex: Z_POOL, eventMode: 'none' });
    private readonly warnings = new Container({ label: 'light-path-warnings', zIndex: Z_CRUSH, eventMode: 'none' });
    private readonly standing = new Container({ label: 'light-path-standing', zIndex: Z_STANDING, eventMode: 'none' });
    private readonly hanging = new Container({ label: 'light-path-hanging', zIndex: Z_HANGING, eventMode: 'none' });
    private readonly pips = new Container({ label: 'light-path-pips', zIndex: Z_PIPS, eventMode: 'none' });
    /** By light path id. */
    private readonly visuals = new Map<string, LampVisual>();

    constructor(gameContainer: Container) {
        gameContainer.addChild(...this.layers());
    }

    render(engine: GameEngine): void {
        const visible = isRenderLayerVisible('terrainEffects');
        for (const layer of this.layers()) layer.visible = visible;
        this.renderViews(getLightPaths(engine), performance.now() / 1000);
    }

    /** Draw these lights and drop any other. */
    renderViews(views: readonly LightPathView[], wallTime: number): void {
        for (const [id, visual] of this.visuals) {
            if (views.some((v) => v.id === id)) continue;
            const { pool, crush, chain, hung, standing, dust, pips } = visual;
            for (const node of [pool, crush, chain, hung, standing, dust, pips]) node.destroy({ children: true });
            this.visuals.delete(id);
        }
        for (const view of views) {
            const visual = this.visualFor(view.id);
            placePool(visual, view, wallTime);
            drawCrush(visual.crush, view);
            drawChain(visual, view);
            placeBody(visual, view, wallTime);
            drawPips(visual, view);
        }
    }

    destroy(): void {
        this.visuals.clear();
        for (const layer of this.layers()) layer.destroy({ children: true });
    }

    private layers(): Container[] {
        return [this.pools, this.warnings, this.standing, this.hanging, this.pips];
    }

    private visualFor(id: string): LampVisual {
        const existing = this.visuals.get(id);
        if (existing) return existing;
        const visual: LampVisual = {
            pool: new Graphics(),
            poolRadius: 0,
            crush: new Graphics(),
            chain: new Graphics(),
            chainKey: '',
            hung: hungChandelier(),
            standing: wheelChandelier(),
            dust: new Graphics(),
            pips: new Graphics(),
            pipsKey: '',
        };
        this.pools.addChild(visual.pool);
        this.warnings.addChild(visual.crush);
        this.standing.addChild(visual.dust, visual.standing);
        this.hanging.addChild(visual.chain, visual.hung);
        this.pips.addChild(visual.pips);
        this.visuals.set(id, visual);
        return visual;
    }
}

function isHanging({ phase }: LightPathView): boolean {
    return phase === 'swing' || phase === 'warn' || phase === 'fall';
}

/** Warm light on the floor, as far as it is full light. */
function placePool(visual: LampVisual, view: LightPathView, wallTime: number): void {
    const { x, y, radiusPx } = view;
    const { pool } = visual;
    if (visual.poolRadius !== radiusPx) {
        visual.poolRadius = radiusPx;
        pool.clear();
        for (const [share, alpha] of [[1, 0.07], [0.72, 0.08], [0.42, 0.1]] as const) {
            pool.circle(0, 0, radiusPx * share);
            pool.fill({ color: CANDLE_GLOW, alpha });
        }
        drawDashedCircle(pool, 0, 0, radiusPx, { dashPx: 10, gapPx: 7 });
        pool.stroke({ color: GOLD, width: 2, alpha: 0.85 });
    }
    pool.position.set(x, y);
    pool.visible = view.phase !== 'shattered';
    pool.alpha = 0.92 + 0.08 * Math.sin(wallTime * 5.1) * Math.sin(wallTime * 2.3);
}

/** The floor it lands on fills up until it does. A heavy blow, so in the colour of one. */
function drawCrush(g: Graphics, { crush, phase, progress }: LightPathView): void {
    g.clear();
    if (!crush) return;
    const { x, y, radiusPx } = crush;
    const k = phase === 'fall' ? 1 : progress;
    const { color } = TELEGRAPH_STYLES.danger;
    g.circle(x, y, radiusPx);
    g.fill({ color, alpha: 0.14 });
    g.circle(x, y, radiusPx * k);
    g.fill({ color, alpha: 0.22 });
    g.circle(x, y, radiusPx);
    g.stroke({ color, width: 2.5, alpha: 0.55 + 0.45 * k });
}

/** How high over its floor it is: it hangs, then falls faster and faster. */
function heightOf({ phase, progress }: LightPathView): number {
    if (phase === 'fall') return HANG_PX * (1 - progress * progress);
    return isHanging({ phase } as LightPathView) ? HANG_PX : 0;
}

/** Up from it into the dark under the roof. Once it has given way only its upper end is left, swaying and fading. */
function drawChain(visual: LampVisual, view: LightPathView): void {
    const { hook, x, y, phase, progress } = view;
    const key = isHanging(view) ? `${x.toFixed(1)},${y.toFixed(1)},${phase},${phase === 'fall' ? progress : 0}` : '';
    if (key === visual.chainKey) return;
    visual.chainKey = key;
    const g = visual.chain;
    g.clear();
    if (!key) return;
    const top = { x: hook.x, y: hook.y - CHAIN_TOP_PX };
    const lampTop = { x, y: y - HANG_PX - 8 };
    const broken = phase === 'fall';
    const reach = Math.hypot(lampTop.x - top.x, lampTop.y - top.y);
    const share = broken ? Math.max(0, 1 - (BROKEN_CHAIN_PX * (0.4 + progress)) / Math.max(1, reach)) : 1;
    for (let i = 0; i < CHAIN_PIECES; i++) {
        const at = (n: number) => ({
            x: top.x + (lampTop.x - top.x) * share * (n / CHAIN_PIECES),
            y: top.y + (lampTop.y - top.y) * share * (n / CHAIN_PIECES),
        });
        const [a, b] = [at(i), at(i + 1)];
        const alpha = BRASS_CHAIN.alpha * ((i + 1) / CHAIN_PIECES) * (broken ? 1 - progress * 0.8 : 1);
        drawChainLinks(g, a.x, a.y, b.x, b.y, { ...BRASS_CHAIN, alpha });
    }
}

function placeBody({ hung, standing, dust }: LampVisual, view: LightPathView, wallTime: number): void {
    const { x, y, tilt, phase, progress } = view;
    const hanging = isHanging(view);
    hung.visible = hanging;
    standing.visible = !hanging && phase !== 'shattered';
    const body = hanging ? hung : standing;
    // Stuck, it strains against what holds it.
    const strain = phase === 'stuck' ? Math.sin(wallTime * 21) * Math.max(0, Math.sin(wallTime * 2.4)) : 0;
    body.position.set(x + strain * 1.6, y - heightOf(view));
    body.rotation = tilt + strain * 0.05;
    const flames = body.children[1];
    if (flames) flames.alpha = 0.88 + 0.12 * Math.sin(wallTime * 9.7) * Math.sin(wallTime * 3.9);

    dust.clear();
    if (phase === 'shattered') {
        drawShards(dust, x, y, progress);
        return;
    }
    const k = phase === 'wait' ? progress / DUST_SHARE : 1;
    if (k >= 1) return;
    dust.circle(x, y, WHEEL_PX + 34 * k);
    dust.stroke({ color: DUST, width: 7 * (1 - k), alpha: 0.6 * (1 - k) });
    for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + (i % 3) * 0.2;
        const out = WHEEL_PX + (20 + (i % 4) * 9) * k;
        dust.circle(x + Math.cos(a) * out, y + Math.sin(a) * out, 5 + 5 * k);
    }
    dust.fill({ color: DUST, alpha: 0.35 * (1 - k) });
}

/** It bursts: a flash, bits of brass that hop over the floor and stay there, and candles that go out as they land. */
function drawShards(g: Graphics, x: number, y: number, progress: number): void {
    const out = 1 - (1 - progress) ** 3;
    const hop = SHARDS.hopPx * 4 * progress * (1 - progress);
    if (progress < 1) {
        g.circle(x, y, WHEEL_PX + 90 * out);
        g.stroke({ color: CANDLE_GLOW, width: 8 * (1 - progress), alpha: 0.7 * (1 - progress) });
        g.circle(x, y, WHEEL_PX + 24 * out);
        g.fill({ color: 0xfff6dc, alpha: 0.5 * (1 - progress) ** 2 });
    }
    for (let i = 0; i < SHARDS.rim; i++) {
        const a = (i / SHARDS.rim) * Math.PI * 2 + (i % 3) * 0.17;
        const far = WHEEL_PX + (SHARDS.outPx - WHEEL_PX) * out * (0.5 + 0.25 * (i % 3));
        const turn = a + Math.PI / 2 + out * (2 + (i % 4));
        const [px, py] = [x + Math.cos(a) * far, y + Math.sin(a) * far - hop * (0.6 + 0.2 * (i % 3))];
        const [dx, dy] = [Math.cos(turn) * 9, Math.sin(turn) * 9];
        for (const [color, width] of [[EDGE, 9], [BRASS, 5]] as const) {
            g.moveTo(px - dx, py - dy);
            g.lineTo(px + dx, py + dy);
            g.stroke({ color, width, alpha: 0.9 });
        }
    }
    for (let i = 0; i < SHARDS.candles; i++) {
        const a = (i / SHARDS.candles) * Math.PI * 2 + 0.3;
        const far = WHEEL_PX + SHARDS.outPx * 0.8 * out;
        const [px, py] = [x + Math.cos(a) * far, y + Math.sin(a) * far - hop * 1.3];
        g.circle(px, py, 9);
        g.fill({ color: CANDLE_GLOW, alpha: 0.38 * (1 - progress) });
        g.circle(px, py, 4);
        g.fill({ color: progress < 1 ? GOLD : BRASS_DARK });
    }
}

/** One small light for every count that is needed, lit for every one there is. */
function drawPips(visual: LampVisual, { goalPips }: LightPathView): void {
    const key = goalPips ? `${goalPips.x},${goalPips.y},${goalPips.lit}/${goalPips.of}` : '';
    if (key === visual.pipsKey) return;
    visual.pipsKey = key;
    const g = visual.pips;
    g.clear();
    if (!goalPips) return;
    for (let i = 0; i < goalPips.of; i++) {
        const x = goalPips.x + (i - (goalPips.of - 1) / 2) * PIP.apart;
        const y = goalPips.y - PIP.abovePx;
        const lit = i < goalPips.lit;
        if (lit) {
            g.circle(x, y, PIP.radius + 6);
            g.fill({ color: CANDLE_GLOW, alpha: 0.3 });
        }
        g.circle(x, y, PIP.radius);
        g.fill({ color: lit ? GOLD : PIP_OUT });
        g.stroke({ color: lit ? 0xfff1c9 : 0x6b5f86, width: 2 });
    }
}

// --- The chandelier: a brass bar of candles from the side, a wheel of them once it stands on its rim -----------------

function candles(spots: readonly { x: number; y: number }[]): Graphics {
    const g = new Graphics();
    for (const { x, y } of spots) {
        g.circle(x, y, 9);
        g.fill({ color: CANDLE_GLOW, alpha: 0.38 });
        g.circle(x, y, 5);
        g.fill({ color: GOLD });
        g.circle(x, y, 2.2);
        g.fill({ color: 0xfff6dc });
    }
    return g;
}

function hungChandelier(): Container {
    const g = new Graphics();
    for (const side of [-1, 1]) {
        g.moveTo(0, -20);
        g.lineTo(side * 30, -4);
    }
    g.stroke({ color: BRASS_DARK, width: 2 });
    g.roundRect(-36, -6, 72, 11, 5);
    g.fill({ color: BRASS_DARK });
    g.stroke({ color: EDGE, width: 2 });
    g.moveTo(-32, -3);
    g.lineTo(32, -3);
    g.stroke({ color: BRASS, width: 1.5 });
    const root = new Container();
    root.addChild(g, candles([-30, -10, 10, 30].map((x) => ({ x, y: -13 }))));
    return root;
}

function wheelChandelier(): Container {
    const g = new Graphics();
    const spots = Array.from({ length: WHEEL_CANDLES }, (_, i) => {
        const a = (i / WHEEL_CANDLES) * Math.PI * 2;
        return { x: Math.cos(a) * WHEEL_PX, y: Math.sin(a) * WHEEL_PX };
    });
    for (const { x, y } of spots) {
        g.moveTo(0, 0);
        g.lineTo(x, y);
    }
    g.stroke({ color: BRASS_DARK, width: 4 });
    g.circle(0, 0, WHEEL_PX);
    g.stroke({ color: EDGE, width: 12 });
    g.circle(0, 0, WHEEL_PX);
    g.stroke({ color: BRASS, width: 7 });
    g.circle(0, 0, 6);
    g.fill({ color: BRASS });
    g.stroke({ color: EDGE, width: 2 });
    const root = new Container();
    root.addChild(g, candles(spots));
    return root;
}
