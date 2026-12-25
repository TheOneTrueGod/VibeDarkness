import { Container, Graphics } from 'pixi.js';
import type { GameEngine } from '../../GameEngine';
import type { TeamId } from '../../teams';
import { areEnemies } from '../../teams';
import { listLiveChains, type LiveChain } from '../../chains/chainGeometry';
import { drawChainLinks, IRON_CHAIN_STYLE, type ChainStyle } from '../../effect_defs/chainEffects';
import { getUnitDetection, isDetectionVisible } from '../../visibility/teamPerception';
import type { Unit } from '../../units/Unit';

/** Under units (10), with the vines. */
const Z_CHAINS = 9;

/** How far (px) the middle of a chain lying in a heap hangs out of line. */
const SLACK_SAG_PX = 26;
/** From this stretch on a chain reads as pulled tight. Something heavy can trip over it now. */
const TAUT_STRETCH = 0.85;
const TAUT_CHAIN_STYLE: ChainStyle = { color: 0xffb44d, shade: 0x5a3a12, alpha: 1 };
/** The links while they blink before the chain falls off. */
const ENDING_CHAIN_STYLE: ChainStyle = { color: 0xeef2f8, shade: 0x3b3f46, alpha: 0.45 };
/** World seconds before the end from which the links blink, and how often a (wall) second. */
const ENDING_SECONDS = 3;
const BLINKS_PER_SECOND = 2.5;

/** The iron ring round the chained unit's feet: this far (px) outside its body. */
const CUFF_GAP_PX = 1.5;
const CUFF_DARK = 0x24272d;

/** The circle the unit can move in: it shows from this stretch on and is full at `TAUT_STRETCH`. */
const REACH_CIRCLE_FROM_STRETCH = 0.6;
const REACH_CIRCLE_ALPHA = 0.55;
const REACH_CIRCLE_COLOR = 0xdbe4f0;
/** Length (px) of one dash and the gap after it. */
const REACH_DASH_PX = 14;
/** Steps the circle's fade is drawn in, so it is not redrawn for every hair of movement. */
const FADE_STEPS = 12;

type Point = { x: number; y: number };

/** The graphics of one chain, with what they were last drawn from: they are only redrawn when that changes. */
interface ChainVisual {
    root: Container;
    links: Graphics;
    linksKey: string;
    circle: Graphics;
    circleKey: string;
}

/**
 * Draws every live chain (`game/chains/chainGeometry.ts`): iron links that hang slack and straighten as the unit nears
 * the end, a cuff round its feet, the circle a hero can move in, and how long the chain still holds. A tight chain
 * lights up. Blinking runs on wall time, so it goes on while the game waits for an order. A chain is hidden when the
 * local team cannot see either end.
 */
export class ChainRenderer {
    private readonly root = new Container();
    /** By chained unit id: a unit carries at most one chain. */
    private readonly visuals = new Map<string, ChainVisual>();

    constructor(gameContainer: Container) {
        this.root.zIndex = Z_CHAINS;
        this.root.label = 'chains';
        this.root.eventMode = 'none';
        gameContainer.addChild(this.root);
    }

    setLayerVisible(visible: boolean): void {
        this.root.visible = visible;
    }

    render(engine: GameEngine, localTeamId: TeamId): void {
        const shown = new Set<string>();
        for (const chain of listLiveChains(engine)) {
            const unit = engine.getUnit(chain.unitId);
            const anchor = engine.getUnit(chain.bind.anchorUnitId);
            if (!unit || !anchor) continue;
            if (!isSeen(engine, localTeamId, unit) && !isSeen(engine, localTeamId, anchor)) continue;
            shown.add(unit.id);
            const visual = this.visualFor(unit.id);
            this.drawLinks(visual, chain, unit, isBlinkedOut(chain, engine.gameTime));
            const isOwnHero = unit.isPlayerControlled() && !areEnemies(localTeamId, unit.teamId);
            this.drawReachCircle(visual, chain, isOwnHero);
        }
        for (const [unitId, visual] of this.visuals) {
            if (shown.has(unitId)) continue;
            visual.root.destroy({ children: true });
            this.visuals.delete(unitId);
        }
    }

    private visualFor(unitId: string): ChainVisual {
        const existing = this.visuals.get(unitId);
        if (existing) return existing;
        const visual: ChainVisual = {
            root: new Container(),
            circle: new Graphics(),
            circleKey: '',
            links: new Graphics(),
            linksKey: '',
        };
        visual.root.addChild(visual.circle, visual.links);
        this.root.addChild(visual.root);
        this.visuals.set(unitId, visual);
        return visual;
    }

    private drawLinks(visual: ChainVisual, chain: LiveChain, unit: Unit, blinkedOut: boolean): void {
        const isTaut = chain.stretch >= TAUT_STRETCH;
        const style = blinkedOut ? ENDING_CHAIN_STYLE : isTaut ? TAUT_CHAIN_STYLE : IRON_CHAIN_STYLE;
        const cuffRadius = unit.radius + CUFF_GAP_PX;
        const from = { x: chain.ax, y: chain.ay };
        const cuff = { x: chain.bx, y: chain.by };
        // The chain is fastened to the near side of the cuff.
        const to = pointTowards(cuff, from, cuffRadius);
        const sag = (1 - chain.stretch) * SLACK_SAG_PX;

        const key = [from.x, from.y, cuff.x, cuff.y, sag, cuffRadius].map(tenths).join() + `|${style.color}`;
        if (key === visual.linksKey) return;
        visual.linksKey = key;

        const g = visual.links;
        g.clear();
        drawChainLinks(g, from.x, from.y, to.x, to.y, style, sag);
        g.circle(cuff.x, cuff.y, cuffRadius);
        g.stroke({ color: CUFF_DARK, width: 4, alpha: 0.85 });
        g.circle(cuff.x, cuff.y, cuffRadius);
        g.stroke({ color: style.color, width: 2, alpha: style.alpha });
    }

    private drawReachCircle(visual: ChainVisual, chain: LiveChain, wanted: boolean): void {
        const nearness = (chain.stretch - REACH_CIRCLE_FROM_STRETCH) / (TAUT_STRETCH - REACH_CIRCLE_FROM_STRETCH);
        const fade = wanted ? Math.round(Math.max(0, Math.min(1, nearness)) * FADE_STEPS) / FADE_STEPS : 0;
        const radius = chain.bind.lengthPx;
        const key = fade > 0 ? [chain.ax, chain.ay, radius, fade * 10].map(tenths).join() : '';
        if (key === visual.circleKey) return;
        visual.circleKey = key;

        const g = visual.circle;
        g.clear();
        if (fade <= 0) return;
        const dashes = Math.max(8, Math.round((Math.PI * 2 * radius) / (REACH_DASH_PX * 2)));
        const turn = (Math.PI * 2) / dashes;
        for (let i = 0; i < dashes; i++) {
            const a = i * turn;
            g.moveTo(chain.ax + Math.cos(a) * radius, chain.ay + Math.sin(a) * radius);
            g.arc(chain.ax, chain.ay, radius, a, a + turn / 2);
        }
        g.stroke({ color: REACH_CIRCLE_COLOR, width: 1.5, alpha: REACH_CIRCLE_ALPHA * fade });
    }

    destroy(): void {
        this.visuals.clear();
        this.root.destroy({ children: true });
    }
}

function isSeen(engine: GameEngine, localTeamId: TeamId, unit: Unit): boolean {
    return isDetectionVisible(getUnitDetection(engine, localTeamId, unit));
}

/** In its last seconds a chain's links go pale every other half blink. */
function isBlinkedOut({ bind }: LiveChain, gameTime: number): boolean {
    if (bind.expiresAt === null || bind.expiresAt - gameTime > ENDING_SECONDS) return false;
    return ((performance.now() / 1000) * BLINKS_PER_SECOND) % 1 < 0.5;
}

/** The point `distance` from `from` on the way to `to`, or `to` itself when that is nearer. */
function pointTowards(from: Point, to: Point, distance: number): Point {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (length <= distance) return { ...to };
    const share = distance / length;
    return { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
}

/** Rounded to a tenth of a pixel, for comparing what a visual was drawn from. */
function tenths(value: number): number {
    return Math.round(value * 10);
}
