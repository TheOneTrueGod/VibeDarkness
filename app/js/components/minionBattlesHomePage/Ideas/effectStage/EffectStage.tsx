/**
 * A small Pixi stage that draws a scene with the **real battle renderers**: the hero (and, in the far view,
 * a few neighbours) from `renderUnit`, and the scene's effects from their registered effect defs, at the
 * battle camera's closest and farthest zoom. Used by the Storybook's Effects entry and by plan pages
 * (`[!FX_STUDIO]` `stage:` lines, see `fxStages/`), so a look can be judged at true game scale, top-down,
 * beside real units, before it is built.
 *
 * A stage only holds a Pixi app (and its WebGL context) while it is on screen or close to it: the browser
 * keeps about 16 contexts and drops the oldest past that, so a page with many stages would go blank. Off
 * screen, the app is destroyed (which releases the context) and the stage keeps its size as an empty box;
 * scrolling back builds a fresh scene.
 */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Application, Container, Graphics } from 'pixi.js';
import { Unit } from '../../../../games/minion_battles/game/units/Unit';
import { renderUnit, type IUnitRenderContext } from '../../../../games/minion_battles/game/units/unit_defs/unitDef';
import type { Effect } from '../../../../games/minion_battles/game/effects/Effect';
import { createEffectVisual, effectDrawsUnderUnits, updateEffectVisual } from '../../../../games/minion_battles/game/effect_defs';
import type { IEffectRenderContext } from '../../../../games/minion_battles/game/effect_defs/types';

/** The battle camera's closest and farthest zoom (`Camera.ZOOM_LEVELS`). */
const VIEWS = [
    { zoom: 2, label: 'Zoom 2.0 · closest', far: false },
    { zoom: 0.5, label: 'Zoom 0.5 · farthest', far: true },
] as const;
const VIEW_PX = 280;
const VIEW_GAP = 12;
const STAGE_WIDTH = VIEW_PX * VIEWS.length + VIEW_GAP * (VIEWS.length - 1);
/** How far outside the viewport a stage starts (and keeps) its Pixi app, so it is drawing before it scrolls in. */
const LIVE_MARGIN = '300px 0px';

/** Ground colours a stage can sit on. `dark` is the battle's unlit floor. */
export const STAGE_GROUNDS = { dark: 0x0a090e, ground: 0x3a4433 } as const;
export type StageGround = keyof typeof STAGE_GROUNDS;

/** Neighbours in the far view, so an effect is judged next to other units. */
const FAR_NEIGHBOURS = [
    { x: -95, y: 62, characterId: 'player', ownerId: 'p2', teamId: 'player' },
    { x: 112, y: -48, characterId: 'player', ownerId: 'p3', teamId: 'player' },
    { x: 70, y: 125, characterId: 'target_dummy', ownerId: 'ai', teamId: 'enemy' },
    { x: -150, y: -92, characterId: 'target_dummy', ownerId: 'ai', teamId: 'enemy' },
] as const;

export function makeStageUnit(id: string, characterId: string, ownerId: string, teamId: string, x = 0, y = 0): Unit {
    return new Unit({ id, x, y, hp: 1000, maxHp: 1000, speed: 100, teamId, ownerId, characterId, name: id } as ConstructorParameters<typeof Unit>[0]);
}

const UNIT_RENDER_CONTEXT: IUnitRenderContext = {
    localTeamId: 'player',
    getCharacterTexture: () => null,
    getPlayerPortraitTexture: () => null,
};
const EFFECT_RENDER_CONTEXT: IEffectRenderContext = { getEffectTexture: () => null };

/**
 * What a preview plays on the stage: one hero at the centre, effects it spawns into `effects`, and hooks to
 * draw on the hero's own visual or on an overlay. The stage advances effects on wall time unless paused
 * (spell circles and other world-time effects hold at a pause), and removes them when they finish.
 */
export interface EffectScene {
    hero: Unit;
    effects: Effect[];
    /** Advance world state. Called every frame; `paused` mirrors the Paused control. */
    tick(dt: number, paused: boolean): void;
    /** Draw on the hero's visual (e.g. the darkness ring). `wallSeconds` keeps running while paused. */
    decorateHero?(heroVisual: Container, wallSeconds: number): void;
    /**
     * Paint a not-yet-built look on a layer centred on the hero, at the effect layer (above units, as battle
     * effects are). Called every frame per view; the layer starts empty and is the scene's to fill and reuse.
     */
    paintOverlay?(layer: Container, view: number): void;
}

/** The nearest ancestor that scrolls vertically, or null for the page itself. */
function scrollParent(el: HTMLElement): HTMLElement | null {
    for (let p = el.parentElement; p; p = p.parentElement) {
        if (/(auto|scroll|overlay)/.test(getComputedStyle(p).overflowY)) return p;
    }
    return null;
}

/**
 * True while `ref`'s element is on screen or within `margin` of it. The margin is measured from the
 * nearest scrolling panel (the Storybook and plan pages scroll an inner panel, and an observer's margin
 * only widens its root, not the panels that clip it). Without IntersectionObserver (old browsers, jsdom)
 * it is always true.
 */
function useNearViewport(ref: RefObject<HTMLElement | null>, margin: string): boolean {
    const [near, setNear] = useState(() => typeof IntersectionObserver === 'undefined');
    useEffect(() => {
        const el = ref.current;
        if (!el || typeof IntersectionObserver === 'undefined') return;
        const observer = new IntersectionObserver(
            (entries) => {
                const entry = entries[entries.length - 1];
                if (entry) setNear(entry.isIntersecting);
            },
            { root: scrollParent(el), rootMargin: margin },
        );
        observer.observe(el);
        return () => observer.disconnect();
    }, [ref, margin]);
    return near;
}

/**
 * The real battle renderers in a small Pixi stage, at zoom 2.0 and 0.5. The stage is live only near the
 * viewport (see the file header); `makeScene` runs each time it goes live, so read live control values
 * through a ref inside it and keep no state there that must survive scrolling away. `ground` may change
 * while mounted.
 */
export function EffectStage({
    makeScene,
    isPaused,
    ground = 'dark',
}: {
    makeScene: () => EffectScene;
    isPaused: () => boolean;
    ground?: StageGround;
}) {
    const hostRef = useRef<HTMLDivElement>(null);
    const argsRef = useRef({ makeScene, isPaused, ground });
    argsRef.current = { makeScene, isPaused, ground };
    const live = useNearViewport(hostRef, LIVE_MARGIN);

    useEffect(() => {
        const host = hostRef.current;
        if (!host || !live) return;
        const canvas = document.createElement('canvas');
        canvas.style.display = 'block';
        canvas.style.borderRadius = '6px';
        canvas.style.maxWidth = '100%';
        host.appendChild(canvas);
        const app = new Application();
        let cancelled = false;
        let rafId = 0;

        void app
            .init({
                canvas,
                width: STAGE_WIDTH,
                height: VIEW_PX,
                backgroundAlpha: 0,
                antialias: true,
                resolution: window.devicePixelRatio || 1,
                autoDensity: true,
                autoStart: false,
            })
            .then(() => {
                if (cancelled) {
                    app.destroy();
                    canvas.remove();
                    return;
                }
                const scene = argsRef.current.makeScene();
                const { hero, effects } = scene;
                let paintedGround: StageGround | null = null;

                const views = VIEWS.map((view, i) => {
                    const root = new Container();
                    root.x = i * (VIEW_PX + VIEW_GAP);
                    const groundG = new Graphics();
                    root.addChild(groundG);
                    const world = new Container();
                    world.position.set(VIEW_PX / 2, VIEW_PX / 2);
                    world.scale.set(view.zoom);
                    root.addChild(world);
                    const mask = new Graphics();
                    mask.roundRect(0, 0, VIEW_PX, VIEW_PX, 6);
                    mask.fill({ color: 0xffffff });
                    root.addChild(mask);
                    world.mask = mask;
                    // Effects that draw under units (a spell circle's glow and shadow), as in battle.
                    const underLayer = new Container();
                    world.addChild(underLayer);
                    if (view.far) {
                        for (const n of FAR_NEIGHBOURS) {
                            const u = makeStageUnit(`${n.ownerId}-${n.x}`, n.characterId, n.ownerId, n.teamId, n.x, n.y);
                            const visual = renderUnit(u, UNIT_RENDER_CONTEXT);
                            visual.position.set(n.x, n.y);
                            world.addChild(visual);
                        }
                    }
                    const heroVisual = renderUnit(hero, UNIT_RENDER_CONTEXT);
                    world.addChild(heroVisual);
                    const fxLayer = new Container();
                    world.addChild(fxLayer);
                    const overlay = new Container();
                    world.addChild(overlay);
                    app.stage.addChild(root);
                    return { groundG, heroVisual, underLayer, fxLayer, overlay, fxVisuals: new Map<Effect, Container>() };
                });

                let last = performance.now();
                const loop = (now: number) => {
                    if (cancelled) return;
                    const dt = Math.min(0.05, (now - last) / 1000);
                    last = now;
                    const { isPaused: paused_, ground: groundId } = argsRef.current;
                    if (groundId !== paintedGround) {
                        paintedGround = groundId;
                        for (const v of views) {
                            v.groundG.clear();
                            v.groundG.roundRect(0, 0, VIEW_PX, VIEW_PX, 6);
                            v.groundG.fill({ color: STAGE_GROUNDS[groundId] });
                        }
                    }
                    const paused = paused_();
                    scene.tick(dt, paused);
                    if (!paused) for (const fx of effects) fx.renderUpdate(dt);
                    for (let i = effects.length - 1; i >= 0; i--) {
                        const fx = effects[i]!;
                        if (fx.active && fx.progress < 1) continue;
                        effects.splice(i, 1);
                        for (const v of views) {
                            v.fxVisuals.get(fx)?.destroy();
                            v.fxVisuals.delete(fx);
                        }
                    }
                    views.forEach((v, vi) => {
                        scene.decorateHero?.(v.heroVisual, now / 1000);
                        scene.paintOverlay?.(v.overlay, vi);
                        for (const fx of effects) {
                            let visual = v.fxVisuals.get(fx);
                            if (!visual) {
                                visual = createEffectVisual(fx, EFFECT_RENDER_CONTEXT);
                                v.fxVisuals.set(fx, visual);
                                (effectDrawsUnderUnits(fx.effectType) ? v.underLayer : v.fxLayer).addChild(visual);
                            }
                            visual.position.set(fx.x - hero.x, fx.y - hero.y);
                            updateEffectVisual(visual, fx, EFFECT_RENDER_CONTEXT);
                        }
                    });
                    app.render();
                    rafId = requestAnimationFrame(loop);
                };
                rafId = requestAnimationFrame(loop);
            });

        return () => {
            cancelled = true;
            cancelAnimationFrame(rafId);
            if (app.renderer) app.destroy();
            canvas.remove();
        };
    }, [live]);

    return (
        <div className="flex flex-col gap-2">
            <div ref={hostRef} style={{ width: STAGE_WIDTH, maxWidth: '100%', minHeight: VIEW_PX }} />
            <div className="flex text-xs text-gray-400" style={{ gap: VIEW_GAP }}>
                {VIEWS.map((v) => (
                    <span key={v.zoom} style={{ width: VIEW_PX }}>
                        {v.label}
                    </span>
                ))}
            </div>
        </div>
    );
}
