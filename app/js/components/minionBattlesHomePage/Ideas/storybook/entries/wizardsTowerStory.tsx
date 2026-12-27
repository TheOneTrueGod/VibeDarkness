/**
 * Storybook: the Wizard's Tower pieces on the real renderers. Rune stones (asleep, awake, and hidden in darkness),
 * rune and text shouts, seal and crucible brace, the mirror familiar with its reflection, and the bound wizard's
 * chains.
 */
import React, { useEffect, useRef } from 'react';
import { Application, Assets, Container, Graphics, type Texture } from 'pixi.js';
import { CELL_SIZE } from '../../../../../games/minion_battles/terrain/TerrainGrid';
import { AssetRegistry } from '../../../../../games/minion_battles/game/GameRenderer/AssetRegistry';
import {
    SpecialTileRenderer,
    type TileLightLookup,
} from '../../../../../games/minion_battles/game/GameRenderer/renderers/SpecialTileRenderer';
import { syncAnchorChains } from '../../../../../games/minion_battles/game/GameRenderer/renderers/unitRenderOptionsVisual';
import {
    drawStepShield,
    stepShieldGrowth,
    STEP_SHIELD_GROW_SEC,
    syncStepShield,
} from '../../../../../games/minion_battles/game/GameRenderer/renderers/stepShieldVisual';
import { peekHpStepState } from '../../../../../games/minion_battles/game/units/components/hpStepComponent';
import type { SpecialTile } from '../../../../../games/minion_battles/game/specialTiles/SpecialTile';
import { WALL_CRYSTAL_LIGHT_AMOUNT } from '../../../../../games/minion_battles/storylines/specialTileDefs';
import { RUNE_GLYPH_COUNT } from '../../../../../games/minion_battles/game/runes/runeGlyphs';
import { spawnShoutVfx, type ShoutContent } from '../../../../../games/minion_battles/game/shouts/shoutVfx';
import { Effect } from '../../../../../games/minion_battles/game/effects/Effect';
import { createEffectVisual, updateEffectVisual } from '../../../../../games/minion_battles/game/effect_defs';
import type { IEffectRenderContext } from '../../../../../games/minion_battles/game/effect_defs/types';
import type { Unit } from '../../../../../games/minion_battles/game/units/Unit';
import {
    getUnitDisplayAlpha,
    renderUnit,
    syncUnitCharacterSpriteIfNeeded,
    type IUnitRenderContext,
} from '../../../../../games/minion_battles/game/units/unit_defs/unitDef';
import { addUnitTag, UnitTag } from '../../../../../games/minion_battles/game/units/unitTag';
import { UNIT_SIZE_MAP } from '../../../../../games/minion_battles/game/units/unit_defs/unitConstants';
import { UNIT_SPRITE_URLS } from '../../../../../games/minion_battles/game/units/unit_defs/unitSprites';
import { reflectionOptionsOf } from '../../../../../games/minion_battles/game/units/components/reflection';
import { shoutOnHitOptionsOf } from '../../../../../games/minion_battles/game/units/components/shoutOnHit';
import { COURT_CRYSTAL_ATTACK_COLORS, COURT_MAGICIAN_SWAP_SHIELD, SEALED_MAGICIAN_BROKEN_VARIABLE } from '../../../../../games/minion_battles/constants/enemyConstants';
import { createConvergingCopies } from '../../../../../games/minion_battles/game/effects/convergingCopies';
import { syncCastTint } from '../../../../../games/minion_battles/game/GameRenderer/renderers/castTintVisual';
import { CRYSTAL_AMBUSH_ARRIVAL_SECONDS } from '../../../../../games/minion_battles/game/directors/courtCrystals/crystalAmbushDirector';
import { kinematicHopHeight } from '../../../../../games/minion_battles/abilities/CastBehaviours/kinematicTravelMath';
import {
    COURT_TELEGRAPH_RED,
    crystalLandingStrikeRadius,
    crystalSlam,
} from '../../../../../games/minion_battles/card_defs/14_enemy_court_magician/courtMagicianConstants';
import {
    CRYSTAL_LEAP_HEIGHT_PX,
    CRYSTAL_LEAP_SEC,
    crystalLeapArc,
    crystalLeapEasing,
} from '../../../../../games/minion_battles/card_defs/14_enemy_court_magician/crystalLeap';
import { makeStageUnit, STAGE_GROUNDS } from '../../effectStage/EffectStage';
import { controlNumber, controlString, type StorybookControlValues, type StorybookEntry } from '../storybookTypes';

const SYMBOLS = Array.from({ length: RUNE_GLYPH_COUNT }, (_, i) => i + 1);
const CHAIN_COUNT = 4;
const EFFECT_RENDER_CONTEXT: IEffectRenderContext = { getEffectTexture: () => null };

/** Sprite textures by `UNIT_SPRITE_URLS` key, filled in as they load. */
type SpriteTextures = Map<string, Texture>;

function loadSprites(keys: readonly (keyof typeof UNIT_SPRITE_URLS)[], into: SpriteTextures): void {
    for (const key of keys) {
        void Assets.load(UNIT_SPRITE_URLS[key]).then((texture) => into.set(key, texture as Texture));
    }
}

function unitContext(textures: SpriteTextures): IUnitRenderContext {
    return {
        localTeamId: 'player',
        getCharacterTexture: (id) => textures.get(id) ?? null,
        getPlayerPortraitTexture: () => null,
    };
}

/** A unit drawn by its def's own visual; `sync` attaches the sprite once loaded and hides what battle hides. */
function makeUnitVisual(unit: Unit, textures: SpriteTextures): { visual: Container; sync(): void } {
    const context = unitContext(textures);
    const visual = renderUnit(unit, context);
    return {
        visual,
        sync() {
            syncUnitCharacterSpriteIfNeeded(visual, unit, context);
            visual.alpha = getUnitDisplayAlpha(unit.characterId);
            if (unit.isUntargetable() || unit.isInvincible()) {
                for (const child of visual.children) {
                    if (child.label === 'hpBg' || child.label === 'hpFill' || child.label === 'hpInjury') child.visible = false;
                }
            }
        },
    };
}

/** Battle effects drawn by their registered defs into `world`, advanced and removed like the battle does. */
function makeEffectLayer(world: Container, context: IEffectRenderContext = EFFECT_RENDER_CONTEXT) {
    const effects: { effect: Effect; visual: Container }[] = [];
    return {
        count: () => effects.length,
        add(effect: Effect) {
            const visual = createEffectVisual(effect, context);
            visual.position.set(effect.x, effect.y);
            updateEffectVisual(visual, effect, context);
            world.addChild(visual);
            effects.push({ effect, visual });
        },
        update(dt: number) {
            for (let i = effects.length - 1; i >= 0; i--) {
                const { effect, visual } = effects[i]!;
                effect.renderUpdate(dt);
                if (!effect.active || effect.progress >= 1) {
                    visual.destroy();
                    effects.splice(i, 1);
                } else {
                    updateEffectVisual(visual, effect, context);
                }
            }
        },
    };
}

/** One Pixi canvas on the battle's unlit floor. `build` fills the stage and returns the per-frame update. */
function PixiPanel({
    width,
    height,
    build,
}: {
    width: number;
    height: number;
    build: (stage: Container) => (dt: number) => void;
}) {
    const hostRef = useRef<HTMLDivElement>(null);
    const buildRef = useRef(build);
    buildRef.current = build;

    useEffect(() => {
        const host = hostRef.current;
        if (!host) return;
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
                width,
                height,
                background: STAGE_GROUNDS.dark,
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
                const tick = buildRef.current(app.stage);
                let last = performance.now();
                const loop = (now: number) => {
                    if (cancelled) return;
                    const dt = Math.min(0.05, (now - last) / 1000);
                    last = now;
                    tick(dt);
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
    }, [width, height]);

    return <div ref={hostRef} style={{ width, maxWidth: '100%', minHeight: height }} />;
}

/** Cells between the centres of neighbouring tiles in a panel. */
const TILE_STEP_CELLS = 2;
const TILE_COLUMN_PX = TILE_STEP_CELLS * CELL_SIZE;
const TILE_ZOOM = 1.5;

interface TileSpec {
    defId: 'RuneStone' | 'Seal' | 'CrucibleBrace';
    /** Position in the panel's grid of tiles. */
    column: number;
    row: number;
    /** Dormant = asleep rune, or a whole seal or brace. */
    dormant: boolean;
    symbol?: number;
}

function toSpecialTile(spec: TileSpec, index: number): SpecialTile {
    return {
        id: `story-${index}`,
        defId: spec.defId,
        col: spec.column * TILE_STEP_CELLS,
        row: spec.row * TILE_STEP_CELLS,
        hp: 1,
        maxHp: 1,
        dormant: spec.dormant,
        symbol: spec.symbol,
    };
}

/** Special tiles drawn by the battle's own renderer, in columns with a caption under each. */
function TilePanel({
    tiles,
    captions,
    lightAt,
}: {
    tiles: readonly TileSpec[];
    captions: readonly string[];
    lightAt?: TileLightLookup;
}) {
    const argsRef = useRef({ tiles, lightAt });
    argsRef.current = { tiles, lightAt };
    const rows = Math.max(...tiles.map((t) => t.row)) + 1;
    const columnPx = TILE_COLUMN_PX * TILE_ZOOM;
    const width = captions.length * columnPx;
    // Tiles of different kinds or symbols need fresh visuals; asleep/awake and light update in place.
    const key = tiles.map((t) => `${t.defId}:${t.symbol ?? ''}`).join('|');

    return (
        <div className="flex max-w-full flex-col gap-1">
            <PixiPanel
                key={key}
                width={width}
                height={rows * columnPx}
                build={(stage) => {
                    const world = new Container();
                    world.sortableChildren = true;
                    world.scale.set(TILE_ZOOM);
                    // The renderer centres a tile in its cell; shift so column 0 sits in the middle of its caption.
                    world.position.set((columnPx - CELL_SIZE * TILE_ZOOM) / 2, (columnPx - CELL_SIZE * TILE_ZOOM) / 2);
                    stage.addChild(world);
                    const renderer = new SpecialTileRenderer(world, new AssetRegistry());
                    return () => renderer.render(argsRef.current.tiles.map(toSpecialTile), null, argsRef.current.lightAt);
                }}
            />
            <div className="flex text-center text-xs text-gray-400" style={{ width, maxWidth: '100%' }}>
                {captions.map((caption, i) => (
                    <span key={i} style={{ width: columnPx }}>
                        {caption}
                    </span>
                ))}
            </div>
        </div>
    );
}

/** Seconds of quiet between one shout fading and the next. */
const SHOUT_GAP_SECONDS = 0.5;
const SHOUT_VIEW_PX = 260;
const SHOUT_ZOOM = 2;
/** How far down its view the raven sits, leaving room above for the shout to rise. */
const SHOUT_RAVEN_Y = 0.8;

/** A raven shouting `content` again and again (null = its screech), in the style its `shoutOnHit` component uses. */
function ShoutPreview({ content }: { content: ShoutContent | null }) {
    const contentRef = useRef(content);
    contentRef.current = content;
    return (
        <PixiPanel
            width={SHOUT_VIEW_PX}
            height={SHOUT_VIEW_PX}
            build={(stage) => {
                const textures: SpriteTextures = new Map();
                loadSprites(['raven'], textures);
                const world = new Container();
                world.position.set(SHOUT_VIEW_PX / 2, SHOUT_VIEW_PX * SHOUT_RAVEN_Y);
                world.scale.set(SHOUT_ZOOM);
                stage.addChild(world);

                const raven = makeStageUnit('raven', 'familiar_raven', 'ai', 'enemy');
                const options = shoutOnHitOptionsOf(raven);
                const ravenView = makeUnitVisual(raven, textures);
                world.addChild(ravenView.visual);

                const effects = makeEffectLayer(world);
                let wait = 0;
                return (dt) => {
                    ravenView.sync();
                    effects.update(dt);
                    if (effects.count() > 0 || !options?.style) return;
                    wait -= dt;
                    if (wait > 0) return;
                    wait = SHOUT_GAP_SECONDS;
                    const shout = contentRef.current ?? { kind: 'text' as const, text: options.emptyText ?? '' };
                    spawnShoutVfx({ gameTime: 0, addEffect: effects.add }, raven, shout, options.style);
                };
            }}
        />
    );
}

const FAMILIAR_VIEW_PX = 360;
const FAMILIAR_ZOOM = 2;
const FAMILIAR_ORBIT_PX = 60;
const FAMILIAR_ORBIT_SPEED = 0.7;
const FAMILIAR_SWAP_SECONDS = 3;

/** The raven circling a hero, its reflection mirrored through them, trading places with a pulse as on a hit. */
function FamiliarPreview() {
    return (
        <PixiPanel
            width={FAMILIAR_VIEW_PX}
            height={FAMILIAR_VIEW_PX}
            build={(stage) => {
                const textures: SpriteTextures = new Map();
                loadSprites(['raven'], textures);
                const world = new Container();
                world.position.set(FAMILIAR_VIEW_PX / 2, FAMILIAR_VIEW_PX / 2);
                world.scale.set(FAMILIAR_ZOOM);
                stage.addChild(world);

                const hero = makeStageUnit('hero', 'player', 'p1', 'player');
                const raven = makeStageUnit('raven', 'familiar_raven', 'ai', 'enemy');
                const reflection = makeStageUnit('reflection', 'familiar_raven_reflection', 'ai', 'enemy');
                const pulseColors = reflectionOptionsOf(raven)?.pulseColors;
                const heroView = makeUnitVisual(hero, textures);
                const ravenView = makeUnitVisual(raven, textures);
                const reflectionView = makeUnitVisual(reflection, textures);
                world.addChild(heroView.visual, reflectionView.visual, ravenView.visual);

                const effects = makeEffectLayer(world);
                let angle = 0;
                let untilSwap = FAMILIAR_SWAP_SECONDS;
                return (dt) => {
                    angle += dt * FAMILIAR_ORBIT_SPEED;
                    untilSwap -= dt;
                    const swapped = untilSwap <= 0;
                    if (swapped) {
                        untilSwap += FAMILIAR_SWAP_SECONDS;
                        angle += Math.PI;
                    }
                    const dx = Math.cos(angle) * FAMILIAR_ORBIT_PX;
                    const dy = Math.sin(angle) * FAMILIAR_ORBIT_PX;
                    ravenView.visual.position.set(dx, dy);
                    reflectionView.visual.position.set(-dx, -dy);
                    for (const view of [heroView, ravenView, reflectionView]) view.sync();

                    if (swapped) {
                        for (const side of [1, -1]) {
                            effects.add(
                                new Effect({
                                    x: dx * side,
                                    y: dy * side,
                                    duration: 0.45,
                                    effectType: 'Pulse',
                                    effectData: pulseColors ? { colors: [...pulseColors] } : {},
                                }),
                            );
                        }
                    }
                    effects.update(dt);
                };
            }}
        />
    );
}

const CRYSTAL_LOOKS: readonly { label: string; color: number | null }[] = [
    { label: 'Idle', color: null },
    { label: 'Ram', color: COURT_CRYSTAL_ATTACK_COLORS.ram },
    { label: 'Burst', color: COURT_CRYSTAL_ATTACK_COLORS.nova },
    { label: 'Glide', color: COURT_CRYSTAL_ATTACK_COLORS.glide },
];
const CRYSTAL_VIEW_PX = 190;
const CRYSTAL_ZOOM = 1.6;
const CRYSTAL_STAND_SECONDS = 1;

/** Dark crystals, one per look, arriving again and again; `speed` slows the arrival down (1 = as in battle). */
function CrystalsPreview({ speed }: { speed: number }) {
    const speedRef = useRef(speed);
    speedRef.current = speed;
    const width = CRYSTAL_LOOKS.length * CRYSTAL_VIEW_PX;
    return (
        <div className="flex max-w-full flex-col gap-1">
            {/* One canvas for all: the page is close to the browser's limit of live WebGL contexts. */}
            <PixiPanel
                width={width}
                height={CRYSTAL_VIEW_PX}
                build={(stage) => {
                    const textures: SpriteTextures = new Map();
                    loadSprites(['court_crystal'], textures);
                    const updates = CRYSTAL_LOOKS.map(({ label, color }, i) => {
                        const world = new Container();
                        world.position.set((i + 0.5) * CRYSTAL_VIEW_PX, CRYSTAL_VIEW_PX / 2);
                        world.scale.set(CRYSTAL_ZOOM);
                        stage.addChild(world);
                        return buildCrystal(world, textures, label, color);
                    });
                    return (dt) => updates.forEach((update) => update(dt, speedRef.current));
                }}
            />
            <div className="flex text-center text-xs text-gray-400" style={{ width, maxWidth: '100%' }}>
                {CRYSTAL_LOOKS.map(({ label }) => (
                    <span key={label} style={{ width: CRYSTAL_VIEW_PX }}>
                        {label}
                    </span>
                ))}
            </div>
        </div>
    );
}

/** One crystal in the middle of `world`, coloured for its attack; without one it just stands there. */
function buildCrystal(
    world: Container,
    textures: SpriteTextures,
    id: string,
    color: number | null,
): (dt: number, speed: number) => void {
    const crystal = makeStageUnit(id, 'court_crystal', 'ai', 'enemy');
    crystal.radius = UNIT_SIZE_MAP.Tiny;
    addUnitTag(crystal, UnitTag.Invincible);
    const view = makeUnitVisual(crystal, textures);
    world.addChild(view.visual);
    const effects = makeEffectLayer(world, {
        ...EFFECT_RENDER_CONTEXT,
        getCharacterTexture: (key) => textures.get(key) ?? null,
    });
    let standing = CRYSTAL_STAND_SECONDS;
    return (dt, speed) => {
        view.sync();
        syncCastTint(view.visual, crystal.radius, color);
        effects.update(dt * speed);
        if (color === null || effects.count() > 0) return;
        view.visual.visible = true;
        standing -= dt;
        if (standing > 0) return;
        standing = CRYSTAL_STAND_SECONDS;
        view.visual.visible = false;
        effects.add(
            createConvergingCopies({
                x: 0,
                y: 0,
                seconds: CRYSTAL_AMBUSH_ARRIVAL_SECONDS,
                sprite: 'court_crystal',
                unitRadius: crystal.radius,
                color,
            }),
        );
    };
}

const SLAM_VIEW = { width: 760, height: 260, zoom: 1.6 };
/** How far each leap goes, and the pause between two. */
const SLAM_LEAP_PX = 260;
const SLAM_REST_SECONDS = 1.1;

/** A dark crystal leaping back and forth as Rearrange and Crystal Glide throw it, at `speed` (1 = as in battle). */
function CrystalSlamPreview({ speed }: { speed: number }) {
    const speedRef = useRef(speed);
    speedRef.current = speed;
    return (
        <PixiPanel
            width={SLAM_VIEW.width}
            height={SLAM_VIEW.height}
            build={(stage) => {
                const textures: SpriteTextures = new Map();
                loadSprites(['court_crystal'], textures);
                const world = new Container();
                world.position.set(SLAM_VIEW.width / 2, SLAM_VIEW.height * 0.65);
                world.scale.set(SLAM_VIEW.zoom);
                stage.addChild(world);
                const crystal = makeStageUnit('slam', 'court_crystal', 'ai', 'enemy', -SLAM_LEAP_PX / 2);
                crystal.radius = UNIT_SIZE_MAP.Tiny;
                const radius = crystalLandingStrikeRadius(crystal.radius);
                const effects = makeEffectLayer(world, { ...EFFECT_RENDER_CONTEXT, getUnitPosition: () => crystal });
                const area = new Graphics();
                const view = makeUnitVisual(crystal, textures);
                world.addChild(area, view.visual);
                let from = crystal.x;
                /** Seconds into the leap; negative while resting before it. */
                let t = -SLAM_REST_SECONDS;
                return (dt) => {
                    const before = t;
                    t += dt * speedRef.current;
                    if (before < 0 && t >= 0) effects.add(crystalLeapArc(crystal, { x: -from, y: 0 }));
                    const share = crystalLeapEasing(Math.max(0, t) / CRYSTAL_LEAP_SEC);
                    crystal.x = from + (-from - from) * share;
                    if (t >= CRYSTAL_LEAP_SEC) {
                        crystal.x = -from;
                        from = crystal.x;
                        t = -SLAM_REST_SECONDS;
                        effects.add(crystalSlam(crystal, radius));
                    }
                    area.clear().circle(-from, 0, radius).stroke({ color: COURT_TELEGRAPH_RED, width: 1.5, alpha: 0.5 });
                    view.visual.position.set(
                        crystal.x,
                        t < 0 ? 0 : -kinematicHopHeight('arc', CRYSTAL_LEAP_HEIGHT_PX, share),
                    );
                    view.sync();
                    effects.update(dt * speedRef.current);
                };
            }}
        />
    );
}

const WIZARD_LARGE_PX = 400;
const WIZARD_SMALL_PX = 150;
const WIZARD_SMALL_ZOOM = 0.37;

/** The bound wizard with `broken` of his chains gone, through the battle's own chain painter. */
function WizardPanel({ broken, size, zoom }: { broken: number; size: number; zoom: number }) {
    const brokenRef = useRef(broken);
    brokenRef.current = broken;
    return (
        <PixiPanel
            width={size}
            height={size}
            build={(stage) => {
                const textures: SpriteTextures = new Map();
                loadSprites(['court_magician'], textures);
                const world = new Container();
                world.position.set(size / 2, size / 2);
                world.scale.set(zoom);
                stage.addChild(world);
                const wizard = makeStageUnit('wizard', 'court_magician_sealed', 'ai', 'enemy');
                const view = makeUnitVisual(wizard, textures);
                world.addChild(view.visual);
                return () => {
                    view.sync();
                    syncAnchorChains(view.visual, wizard, {
                        battleVariables: { [SEALED_MAGICIAN_BROKEN_VARIABLE]: brokenRef.current },
                    });
                };
            }}
        />
    );
}

const SHIELD_VIEW_PX = 170;
const SHIELD_ZOOM = 2.2;
/** Seconds between the live panel's HP steps. */
const SHIELD_STEP_SECONDS = 2;
const SHIELD_STAGES = [0.05, 0.25, 0.5, 1] as const;

/** The magician's swap shield: live, losing an HP step every couple of seconds, or held `stage` of the way through forming. */
function SwapShieldPanel({ stage }: { stage?: number }) {
    return (
        <PixiPanel
            width={SHIELD_VIEW_PX}
            height={SHIELD_VIEW_PX}
            build={(root) => {
                const textures: SpriteTextures = new Map();
                loadSprites(['court_magician'], textures);
                const world = new Container();
                world.position.set(SHIELD_VIEW_PX / 2, SHIELD_VIEW_PX / 2);
                world.scale.set(SHIELD_ZOOM);
                root.addChild(world);
                const mage = makeStageUnit('swap-mage', 'court_magician', 'ai', 'enemy');
                const view = makeUnitVisual(mage, textures);
                world.addChild(view.visual);
                const held = new Graphics();
                world.addChild(held);
                let time = 0;
                return (dt) => {
                    time += dt;
                    view.sync();
                    if (stage !== undefined) {
                        held.clear();
                        drawStepShield(held, COURT_MAGICIAN_SWAP_SHIELD, mage.radius, stepShieldGrowth(stage * STEP_SHIELD_GROW_SEC), time);
                        return;
                    }
                    const state = peekHpStepState(mage);
                    if (state) state.reached[COURT_MAGICIAN_SWAP_SHIELD.triggerId] = Math.floor(time / SHIELD_STEP_SECONDS) % 9;
                    syncStepShield(view.visual, mage, time);
                };
            }}
        />
    );
}

function Section({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
    return (
        <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold text-gray-200">{title}</h3>
            <p className="text-xs text-gray-400">{note}</p>
            {children}
        </section>
    );
}

function WizardsTowerPreview({ values }: { values: StorybookControlValues }) {
    const light = controlNumber(values, 'light');
    const broken = controlNumber(values, 'broken');
    const arrivalSpeed = controlNumber(values, 'arrival');
    const symbol = Number(controlString(values, 'symbol'));
    const lightLevel = (light / 100) * WALL_CRYSTAL_LIGHT_AMOUNT;

    const runes: TileSpec[] = SYMBOLS.flatMap((s, column) =>
        [true, false].map((dormant, row) => ({ defId: 'RuneStone' as const, column, row, dormant, symbol: s })),
    );
    const litRunes: TileSpec[] = [true, false].map((dormant, column) => ({
        defId: 'RuneStone',
        column,
        row: 0,
        dormant,
        symbol,
    }));
    const marks: TileSpec[] = [
        { defId: 'Seal', column: 0, row: 0, dormant: true },
        { defId: 'Seal', column: 1, row: 0, dormant: false },
        { defId: 'CrucibleBrace', column: 2, row: 0, dormant: true },
        { defId: 'CrucibleBrace', column: 3, row: 0, dormant: false },
    ];

    return (
        <div className="flex flex-col gap-6">
            <Section title="Rune stones" note="The eight glyphs in full firelight. Top row asleep, bottom row awake.">
                <TilePanel tiles={runes} captions={SYMBOLS.map((s) => String(s))} />
            </Section>
            <Section
                title="Rune under light"
                note={`Symbol ${symbol} at ${light}% of a wall crystal's light (controls: Symbol, Light). Without firelight the symbol is hidden.`}
            >
                <TilePanel tiles={litRunes} captions={['Asleep', 'Awake']} lightAt={() => lightLevel} />
            </Section>
            <Section title="Shouts" note="The raven's rune shout (the chosen symbol), and its screech when there is no answer.">
                <div className="flex flex-wrap gap-3">
                    <ShoutPreview content={{ kind: 'rune', symbol }} />
                    <ShoutPreview content={null} />
                </div>
            </Section>
            <Section title="Seal and crucible brace" note="Whole, then broken.">
                <TilePanel tiles={marks} captions={['Seal', 'Broken seal', 'Brace', 'Broken brace']} />
            </Section>
            <Section
                title="Twisted raven and its reflection"
                note="The reflection stays on the far side of the hero; the two trade places as they would on a hit."
            >
                <FamiliarPreview />
            </Section>
            <Section
                title="Dark crystals"
                note={`Coloured for the attack to come, arriving as an ambush does, at ${arrivalSpeed}% speed (control: Arrival speed).`}
            >
                <CrystalsPreview speed={arrivalSpeed / 100} />
            </Section>
            <Section
                title="Crystal slam"
                note={`How Rearrange and Crystal Glide throw a crystal, at ${arrivalSpeed}% speed (control: Arrival speed). The ring is the hit area.`}
            >
                <CrystalSlamPreview speed={arrivalSpeed / 100} />
            </Section>
            <Section
                title="Swap shield"
                note={`Shows Mirror Swap is ready. First: live, with a swap every ${SHIELD_STEP_SECONDS} s. Then held at stages of its ${STEP_SHIELD_GROW_SEC} s forming.`}
            >
                <div className="flex flex-wrap gap-2">
                    <SwapShieldPanel />
                    {SHIELD_STAGES.map((stage) => (
                        <SwapShieldPanel key={stage} stage={stage} />
                    ))}
                </div>
            </Section>
            <Section
                title="Bound wizard"
                note={`${broken} of ${CHAIN_COUNT} chains broken (control: Chains broken). Below: every count from 0 to ${CHAIN_COUNT}.`}
            >
                <WizardPanel broken={broken} size={WIZARD_LARGE_PX} zoom={1} />
                <div className="flex flex-wrap gap-2">
                    {Array.from({ length: CHAIN_COUNT + 1 }, (_, n) => (
                        <figure key={n} className="flex flex-col items-center gap-1">
                            <WizardPanel broken={n} size={WIZARD_SMALL_PX} zoom={WIZARD_SMALL_ZOOM} />
                            <figcaption className="text-xs text-gray-400">{n} broken</figcaption>
                        </figure>
                    ))}
                </div>
            </Section>
        </div>
    );
}

export const WIZARDS_TOWER_STORY: StorybookEntry = {
    id: 'wizards-tower',
    name: "Wizard's Tower",
    description: 'Runes, shouts, seals and braces, the mirrored raven and the bound wizard, on the real renderers.',
    controls: [
        { kind: 'range', id: 'light', label: 'Light', min: 0, max: 100, step: 5, defaultValue: 50, unit: '%' },
        { kind: 'range', id: 'broken', label: 'Chains broken', min: 0, max: CHAIN_COUNT, step: 1, defaultValue: 0 },
        { kind: 'range', id: 'arrival', label: 'Arrival speed', min: 5, max: 100, step: 5, defaultValue: 100, unit: '%' },
        {
            kind: 'select',
            id: 'symbol',
            label: 'Symbol',
            options: SYMBOLS.map((s) => ({ value: String(s), label: String(s) })),
            defaultValue: '1',
        },
    ],
    render: (values) => <WizardsTowerPreview values={values} />,
};
