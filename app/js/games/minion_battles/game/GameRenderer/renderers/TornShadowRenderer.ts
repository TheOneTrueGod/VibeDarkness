import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { isRenderLayerVisible } from '../../../../../debug/renderVisibilityStore';
import type { Point } from '../../../abilities/strikeShapes';
import { getPortrait } from '../../../character_defs/portraits';
import type { GameEngine } from '../../GameEngine';
import { listTornShadows, type LooseShadow } from '../../tornShadows/tornShadowOps';
import type { TornShadowState } from '../../units/components/tornShadow';
import { getBodyColorForUnit } from '../../units/unit_defs/unitDef';
import { drawDashedCircle } from './dashedCircle';

/** With the other marks on the floor: over the darkness (5), under units (10). */
const Z_FLOOR = 6.9;
/** Over units, and over the plain body of the unit that stands for it. */
const Z_BODY = 10.3;
/** Clocks: over units and effects (12). */
const Z_CLOCKS = 12.6;

const BODY_RADIUS = 19;
const CLOCK_RADIUS = BODY_RADIUS + 9;
const CLOCK_WIDTH = 5;
/** The clock is drawn again this many times on its way round. */
const CLOCK_STEPS = 90;

/** The colour of what belongs to a hero. */
const HERO_TEAL = 0x4ecdc4;
const DEEP_VIOLET = 0x8b5cf6;
const COLD = 0xd9ccff;
const GLOW = 0xa78bfa;
const WHITE = 0xffffff;
const PIP_LEFT = 0xf5f3ff;
const PIP_GONE = 0x3b1d1d;
const FALLBACK_BODY = 0x8b0000;

const FACE_PX = 96;

/** One loose shadow as it is right now. Plain data, so it can also be made up (a Storybook entry). */
export interface TornShadowScene extends Point {
    id: string;
    /** Null while its owner is off the field. */
    owner: Point | null;
    /** What its owner looks like. */
    portraitId: string | undefined;
    bodyColor: number;
    phase: TornShadowState['phase'];
    /** The way it moves (radians); it trails behind. */
    heading: number;
    /** Share of the guarding still to come, and of the winning back that is done. */
    guardLeft: number;
    reclaim: number;
    reachPx: number;
    bites: number;
    bitesLeft: number;
}

interface ShadowVisual {
    tether: Graphics;
    reach: Graphics;
    reachKey: string;
    body: Container;
    wisps: Graphics;
    face: Sprite;
    /** Ring and pips, redrawn on a bite. */
    clock: Container;
    ring: Graphics;
    ringKey: string;
    pips: Graphics;
    pipsKey: string;
}

/**
 * Draws torn shadows (`game/tornShadows/`), read live: the picture of the hero each belongs to as a cold negative, a
 * thin line to that hero, and round it a clock. The clock empties while the shadow must be guarded; then the circle to
 * stand in turns teal and the clock fills white. Under it one pip for every bite it can still take.
 *
 * Clocks go by world time, the way it floats and trails by wall time.
 */
export class TornShadowRenderer {
    private readonly floor = new Container({ label: 'torn-shadow-floor', zIndex: Z_FLOOR, eventMode: 'none' });
    private readonly bodies = new Container({ label: 'torn-shadow-bodies', zIndex: Z_BODY, eventMode: 'none' });
    private readonly clocks = new Container({ label: 'torn-shadow-clocks', zIndex: Z_CLOCKS, eventMode: 'none' });
    /** By id of the shadow's unit. */
    private readonly visuals = new Map<string, ShadowVisual>();
    private readonly faces = new ShadowFaces();

    constructor(gameContainer: Container) {
        gameContainer.addChild(this.floor, this.bodies, this.clocks);
    }

    render(engine: GameEngine): void {
        const visible = isRenderLayerVisible('units');
        for (const layer of [this.floor, this.bodies, this.clocks]) layer.visible = visible;
        this.renderScenes(listTornShadows(engine).map((shadow) => tornShadowScene(shadow, engine)), performance.now() / 1000);
    }

    /** Draw these shadows and drop any other. */
    renderScenes(scenes: readonly TornShadowScene[], wallTime: number): void {
        for (const [id, { tether, reach, body, clock }] of this.visuals) {
            if (scenes.some((s) => s.id === id)) continue;
            for (const node of [tether, reach, body, clock]) node.destroy({ children: true });
            this.visuals.delete(id);
        }
        for (const scene of scenes) {
            const visual = this.visualFor(scene.id);
            drawTether(visual.tether, scene);
            placeReach(visual, scene);
            this.placeBody(visual, scene, wallTime);
            placeClock(visual, scene);
        }
    }

    destroy(): void {
        this.visuals.clear();
        for (const layer of [this.floor, this.bodies, this.clocks]) layer.destroy({ children: true });
        this.faces.destroy();
    }

    private placeBody({ body, wisps, face }: ShadowVisual, scene: TornShadowScene, wallTime: number): void {
        body.position.set(scene.x, scene.y + Math.sin(wallTime * 2.6) * BODY_RADIUS * 0.14);
        drawWisps(wisps, scene.heading, wallTime);
        const texture = this.faces.get(scene.portraitId, scene.bodyColor);
        if (face.texture === texture) return;
        face.texture = texture;
        face.width = face.height = BODY_RADIUS * 2;
    }

    private visualFor(id: string): ShadowVisual {
        const existing = this.visuals.get(id);
        if (existing) return existing;
        const edge = new Graphics();
        drawDashedCircle(edge, 0, 0, BODY_RADIUS, { dashPx: 7, gapPx: 4 });
        edge.stroke({ color: HERO_TEAL, width: 2.4 });
        const visual: ShadowVisual = {
            tether: new Graphics(),
            reach: new Graphics(),
            reachKey: '',
            body: new Container(),
            wisps: new Graphics(),
            face: new Sprite({ anchor: 0.5 }),
            clock: new Container(),
            ring: new Graphics(),
            ringKey: '',
            pips: new Graphics(),
            pipsKey: '',
        };
        visual.body.addChild(visual.wisps, visual.face, edge);
        visual.clock.addChild(visual.ring, visual.pips);
        this.floor.addChild(visual.tether, visual.reach);
        this.bodies.addChild(visual.body);
        this.clocks.addChild(visual.clock);
        this.visuals.set(id, visual);
        return visual;
    }
}

/** One shadow and its state as a scene. */
function tornShadowScene({ unit, state }: LooseShadow, engine: GameEngine): TornShadowScene {
    const { settings, phase, from, to, drift, readyAt, ownerId } = state;
    const onField = engine.getUnit(ownerId);
    const owner = onField ?? engine.getExiledUnit(ownerId) ?? engine.getCorpse(ownerId);
    const way = phase === 'fling' ? { x: to.x - from.x, y: to.y - from.y } : drift;
    return {
        id: unit.id,
        x: unit.x,
        y: unit.y,
        owner: onField?.isAlive() ? { x: onField.x, y: onField.y } : null,
        portraitId: owner?.portraitId,
        bodyColor: owner ? getBodyColorForUnit(owner) : FALLBACK_BODY,
        phase,
        heading: Math.atan2(way.y, way.x),
        guardLeft: settings.guardSec > 0 ? Math.max(0, Math.min(1, (readyAt - engine.gameTime) / settings.guardSec)) : 0,
        reclaim: state.reclaim,
        reachPx: settings.reclaimReachPx,
        bites: settings.bites,
        bitesLeft: state.bitesLeft,
    };
}

// --- Drawing ----------------------------------------------------------------------------------

function drawTether(g: Graphics, { x, y, owner }: TornShadowScene): void {
    g.clear();
    if (!owner) return;
    g.moveTo(owner.x, owner.y);
    g.lineTo(x, y);
    g.stroke({ color: HERO_TEAL, width: 1.5, alpha: 0.5 });
}

/** Where its owner has to stand: violet and dashed while that is no use yet, then solid in the owner's colour. */
function placeReach(visual: ShadowVisual, { x, y, phase, reachPx }: TornShadowScene): void {
    const { reach } = visual;
    reach.position.set(x, y);
    const key = `${phase}${reachPx}`;
    if (key === visual.reachKey) return;
    visual.reachKey = key;
    reach.clear();
    if (phase === 'fling') return;
    const ready = phase === 'reclaim';
    const color = ready ? HERO_TEAL : DEEP_VIOLET;
    reach.circle(0, 0, reachPx);
    reach.fill({ color, alpha: ready ? 0.16 : 0.1 });
    if (ready) reach.circle(0, 0, reachPx);
    else drawDashedCircle(reach, 0, 0, reachPx, { dashPx: 7, gapPx: 7 });
    reach.stroke({ color, width: ready ? 3 : 2, alpha: ready ? 1 : 0.7 });
}

/** It trails away from where it is going, like smoke, in a cold glow. */
function drawWisps(g: Graphics, heading: number, time: number): void {
    const r = BODY_RADIUS;
    g.clear();
    for (let i = -1; i <= 1; i++) {
        const a = heading + Math.PI + i * 0.42 + Math.sin(time * 3 + i * 2) * 0.12;
        const [cos, sin] = [Math.cos(a), Math.sin(a)];
        const tip = r * (2.8 - Math.abs(i) * 0.5);
        const [root, side] = [r * 0.55, r * 0.42];
        g.poly([cos * root - sin * side, sin * root + cos * side, cos * tip, sin * tip, cos * root + sin * side, sin * root - cos * side], true);
        g.fill({ color: COLD, alpha: 0.48 });
    }
    g.circle(0, 0, r * 1.35);
    g.fill({ color: GLOW, alpha: 0.28 + 0.1 * Math.sin(time * 4) });
}

function placeClock(visual: ShadowVisual, { x, y, phase, guardLeft, reclaim, bites, bitesLeft }: TornShadowScene): void {
    const { clock, ring, pips } = visual;
    clock.visible = phase !== 'fling';
    if (!clock.visible) return;
    clock.position.set(x, y);
    const winning = phase === 'reclaim';
    const step = Math.ceil((winning ? reclaim : guardLeft) * CLOCK_STEPS);
    const ringKey = `${winning}${step}`;
    if (ringKey !== visual.ringKey) {
        visual.ringKey = ringKey;
        ring.clear();
        ring.circle(0, 0, CLOCK_RADIUS);
        ring.stroke({ color: 0x000000, width: CLOCK_WIDTH + 2, alpha: 0.6 });
        if (step > 0) {
            const from = -Math.PI / 2;
            const share = step / CLOCK_STEPS;
            ring.moveTo(0, -CLOCK_RADIUS);
            ring.arc(0, 0, CLOCK_RADIUS, from, from + Math.PI * 2 * share);
            ring.stroke({ color: winning ? WHITE : GLOW, width: CLOCK_WIDTH });
        }
    }
    const pipsKey = `${bitesLeft}/${bites}`;
    if (pipsKey === visual.pipsKey) return;
    visual.pipsKey = pipsKey;
    pips.clear();
    for (let i = 0; i < bites; i++) {
        pips.circle((i - (bites - 1) / 2) * 11, CLOCK_RADIUS + 11, 3.8);
        pips.fill({ color: i < bitesLeft ? PIP_LEFT : PIP_GONE });
        pips.stroke({ color: 0x000000, width: 1.2 });
    }
}

// --- Faces ------------------------------------------------------------------------------------

/** Heroes' pictures as negatives in two colours, each made once. Until a picture has loaded, its body colour alone. */
class ShadowFaces {
    private readonly made = new Map<string, Texture>();
    private destroyed = false;

    get(portraitId: string | undefined, bodyColor: number): Texture {
        const key = `${portraitId ?? ''}|${bodyColor}`;
        const existing = this.made.get(key);
        if (existing) return existing;
        const plain = negative(null, bodyColor);
        this.made.set(key, plain);
        const url = portraitId ? getPortrait(portraitId)?.battleModel.modelImageUrl : undefined;
        if (url) this.load(key, url, bodyColor);
        return plain;
    }

    destroy(): void {
        this.destroyed = true;
        for (const texture of this.made.values()) destroyTexture(texture);
        this.made.clear();
    }

    private load(key: string, url: string, bodyColor: number): void {
        const picture = new Image();
        picture.crossOrigin = 'anonymous';
        picture.onload = () => {
            if (this.destroyed) return;
            // The plain one may still be on a sprite until the next frame: it goes with the rest in `destroy`.
            const plain = this.made.get(key);
            if (plain) this.made.set(`${key}|plain`, plain);
            this.made.set(key, negative(picture, bodyColor));
        };
        picture.src = url;
    }
}

function destroyTexture(texture: Texture): void {
    if (texture !== Texture.EMPTY) texture.destroy(true);
}

/** What was light turns deep indigo, what was dark pale violet. Canvas blend modes, so it costs nothing per frame. */
function negative(picture: HTMLImageElement | null, bodyColor: number): Texture {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = FACE_PX;
    const ctx = canvas.getContext('2d');
    if (!ctx) return Texture.EMPTY;
    const wash = (operation: GlobalCompositeOperation, color: string): void => {
        ctx.globalCompositeOperation = operation;
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, FACE_PX, FACE_PX);
    };
    ctx.beginPath();
    ctx.arc(FACE_PX / 2, FACE_PX / 2, FACE_PX / 2, 0, Math.PI * 2);
    ctx.clip();
    wash('source-over', `#${bodyColor.toString(16).padStart(6, '0')}`);
    if (picture) ctx.drawImage(picture, 0, 0, FACE_PX, FACE_PX);
    wash('saturation', '#808080');
    wash('difference', '#ffffff');
    wash('multiply', '#e9ddff');
    wash('screen', '#24134a');
    return Texture.from({ resource: canvas, label: 'torn-shadow-face' });
}
