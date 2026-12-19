import { useRef, type ReactNode } from 'react';
import { Graphics, type Container } from 'pixi.js';
import { EffectStage, makeStageUnit as makeUnit } from '../../effectStage/EffectStage';
import { EventBus } from '../../../../../games/minion_battles/game/EventBus';
import type { EngineContext } from '../../../../../games/minion_battles/game/EngineContext';
import { DarknessLevel } from '../../../../../games/minion_battles/game/darknessLevels';
import { syncDarknessNeedles } from '../../../../../games/minion_battles/game/GameRenderer/renderers/darknessNeedleVisual';
import { drawPlantForm } from '../../../../../games/minion_battles/game/GameRenderer/renderers/plantFormVisual';
import { stalkVineEnd } from '../../../../../games/minion_battles/game/GameRenderer/renderers/TetherRenderer';
import { tetherVinePoints } from '../../../../../games/minion_battles/game/tethers/tether';
import type {
    PlantCastPose,
    PlantFormId,
    PlantFormLook,
} from '../../../../../games/minion_battles/game/units/unitRenderOptions';
import { syncStackOutline } from '../../../../../games/minion_battles/game/GameRenderer/renderers/stackOutlineVisual';
import {
    DARKNESS_CORRUPTION_LOOKS,
    type DarknessCorruptionLook,
} from '../../../../../games/minion_battles/game/units/darknessCorruptionLook';
import { createDamageTakenEffect } from '../../../../../games/minion_battles/game/createDamageTakenEffect';
import type { Effect } from '../../../../../games/minion_battles/game/effects/Effect';
import {
    createSpellCircleEffect,
    listSpellCircleStyles,
} from '../../../../../games/minion_battles/game/spellCircles/spellCircles';
import {
    drawTileDarknessPuffs,
    tileDarknessSeed,
} from '../../../../../games/minion_battles/game/GameRenderer/renderers/tileDarknessPuffs';
import { CELL_SIZE } from '../../../../../games/minion_battles/terrain/TerrainGrid';
import {
    GRAVITY_FORCED_MOVE_TRAIL,
    GRAVITY_SHIELD_PARTICLE_AURA,
    spawnGravityCastWave,
} from '../../../../../games/minion_battles/card_defs/09_gravity_core/gravitySpellCircle';
import {
    FORCE_PUSH_FLIGHT_DISTANCE,
    FORCE_PUSH_FLIGHT_SPEED,
    GRAVITY_ABILITY_MODE_PULL,
    GRAVITY_ABILITY_MODE_PUSH,
    GRAVITY_LOCUS_FIELD_DURATION,
    GRAVITY_LOCUS_WIDE_LENGTH_MULT,
    GRAVITY_LOCUS_WIDE_WIDTH_MULT,
    GRAVITY_INVERSION_AOE_RADIUS,
    GRAVITY_INVERSION_CAST_WAVE_SECONDS,
    GRAVITY_SHIELD_DURATION_SECONDS,
    GRAVITY_SHIELD_FLOOR,
} from '../../../../../games/minion_battles/card_defs/09_gravity_core/gravityConstants';
import { createConstantShield } from '../../../../../games/minion_battles/buffs/constantShield';
import {
    buildGravityLocusFieldGeometry,
    GravityLocusFieldBuff,
} from '../../../../../games/minion_battles/buffs/GravityLocusFieldBuff';
import { SHIELD_BUFF_TYPE, SHIELD_THEME_HUD } from '../../../../../games/minion_battles/buffs/ShieldBuff';
import { syncBuffBadges } from '../../../../../games/minion_battles/game/GameRenderer/renderers/unitBuffBadges';
import { getHpBarTopY, updateUnitHpBar } from '../../../../../games/minion_battles/game/units/unit_defs/unitDef';
import { BuffIcon } from '../../../../../games/minion_battles/ui/components/buffs/BuffIcon';
import { buffIconForeground, type BuffHudIconModel } from '../../../../../games/minion_battles/ui/components/buffs/buffHud';
import { numberToCssHex } from '../../../../../games/minion_battles/themes/colorUtils';
import type { Buff } from '../../../../../games/minion_battles/buffs/Buff';
import { getBuffVisualRenderer } from '../../../../../games/minion_battles/buffs/buffVisuals';
import { BuffRenderEmitterSystem } from '../../../../../games/minion_battles/game/effects/buffParticleAura';
import {
    ForcedMoveTrailSystem,
    registerForcedMoveTrail,
} from '../../../../../games/minion_battles/game/effects/forcedMoveTrails';
import type { KnockbackState } from '../../../../../games/minion_battles/game/units/unitTypes';
import { spawnGrabHoldVisuals } from '../../../../../games/minion_battles/crowdControl/grab/tryApplyGrab';
import { spawnSentryAlertCue } from '../../../../../games/minion_battles/game/units/unitAI/sentryPatrol/sentryAlertCue';
import { DEFAULT_SENTRY_ALERT_RADIUS_PX } from '../../../../../games/minion_battles/game/units/unitAI/sentryPatrol/sentryPatrolAlert';
import { HUSK_GRASP_GRAB } from '../../../../../games/minion_battles/card_defs/11_enemy_husk/1101_HuskGrasp/1101Ability';
import {
    PROJECTILE_PARTICLE_TRAIL_PRESETS,
    ProjectileParticleTrailSystem,
} from '../../../../../games/minion_battles/game/effects/projectileParticleTrails';
import { huskGlobDef } from '../../../../../games/minion_battles/game/projectiles/projectile_defs/brambleSpikeDef';
import type { Projectile } from '../../../../../games/minion_battles/game/projectiles/Projectile';
import { ABSORB_BURST_PRESETS, createAbsorbBurst } from '../../../../../games/minion_battles/game/effects/absorbBurst';
import {
    controlBoolean,
    controlString,
    type StorybookControlValues,
    type StorybookEntry,
    type StorybookSetValue,
} from '../storybookTypes';

type LookId = keyof typeof DARKNESS_CORRUPTION_LOOKS;
const LOOK_IDS = Object.keys(DARKNESS_CORRUPTION_LOOKS) as LookId[];
const SPELL_CIRCLE_STYLE_IDS = listSpellCircleStyles().map((s) => s.id);

interface DarknessProps {
    look: DarknessCorruptionLook;
    paused: boolean;
    /** Ring fill (0-1) held while paused. */
    fill: number;
}

/** The real corruption tick on one player in full darkness; while paused the ring holds at `fill`. */
function DarknessCorruptionPreview(props: DarknessProps) {
    const propsRef = useRef(props);
    propsRef.current = props;
    return (
        <EffectStage
            isPaused={() => propsRef.current.paused}
            makeScene={() => {
                const hero = makeUnit('hero', 'player', 'p1', 'player');
                const eventBus = new EventBus();
                const engine = { getLightLevelAt: () => DarknessLevel.FULL_DARKNESS, eventBus } as unknown as EngineContext;
                const effects: Effect[] = [];
                eventBus.on('damage_taken', (ev) =>
                    createDamageTakenEffect(
                        {
                            addEffect: (fx) => effects.push(fx),
                            generateRandomInteger: (a, b) => a + Math.floor(Math.random() * (b - a + 1)),
                            getUnit: (id) => (id === hero.id ? hero : undefined),
                        },
                        ev,
                    ),
                );
                return {
                    hero,
                    effects,
                    tick(dt, paused) {
                        if (paused) {
                            hero.corruptionProgress = propsRef.current.fill;
                            hero.darknessStrikeElapsed = null;
                            return;
                        }
                        hero.tickDarknessCorruption(dt, engine);
                        hero.hp = hero.maxHp;
                    },
                    decorateHero(visual, wallSeconds) {
                        syncDarknessNeedles(visual, hero, wallSeconds, propsRef.current.look);
                    },
                };
            }}
        />
    );
}

interface SpellCircleProps {
    style: string;
    /** Seconds from the circle appearing to the cast landing. */
    castSeconds: number;
    /** 0..1, for styles that read it (Gravity, Light). */
    intensity: number;
    paused: boolean;
}

/** Pause between one circle finishing and the next starting. */
const SPELL_CIRCLE_GAP_SECONDS = 0.5;

/** A spell circle on a casting player, started again each time it finishes. Holds while paused, as in battle. */
function SpellCirclePreview(props: SpellCircleProps) {
    const propsRef = useRef(props);
    propsRef.current = props;
    return (
        <EffectStage
            isPaused={() => propsRef.current.paused}
            makeScene={() => {
                const hero = makeUnit('hero', 'player', 'p1', 'player');
                const effects: Effect[] = [];
                let gap = 0;
                return {
                    hero,
                    effects,
                    tick(dt, paused) {
                        if (paused || effects.length > 0) return;
                        gap -= dt;
                        if (gap > 0) return;
                        gap = SPELL_CIRCLE_GAP_SECONDS;
                        const { style, castSeconds, intensity } = propsRef.current;
                        const circle = createSpellCircleEffect(hero, { style, intensity }, { castSeconds, abilityId: 'storybook' });
                        if (circle) effects.push(circle);
                    },
                };
            }}
        />
    );
}

/** Lift's cast wave on a player, played again a moment after each one fades. Holds while paused. */
function CastWavePreview({ paused }: { paused: boolean }) {
    const pausedRef = useRef(paused);
    pausedRef.current = paused;
    return (
        <EffectStage
            isPaused={() => pausedRef.current}
            makeScene={() => {
                const hero = makeUnit('hero', 'player', 'p1', 'player');
                const effects: Effect[] = [];
                let gap = 0;
                let clock = 0;
                return {
                    hero,
                    effects,
                    tick(dt, isPaused) {
                        if (isPaused || effects.length > 0) return;
                        clock += dt;
                        gap -= dt;
                        if (gap > 0) return;
                        gap = SPELL_CIRCLE_GAP_SECONDS;
                        spawnGravityCastWave(
                            { addEffect: (fx) => effects.push(fx), gameTime: clock },
                            hero,
                            GRAVITY_INVERSION_AOE_RADIUS,
                            GRAVITY_INVERSION_CAST_WAVE_SECONDS,
                        );
                    },
                };
            }}
        />
    );
}

/** A player under a real Gravity Shield buff: the buff's own painter on the body and its aura's specks. */
function GravityShieldPreview({ paused }: { paused: boolean }) {
    const pausedRef = useRef(paused);
    pausedRef.current = paused;
    return (
        <EffectStage
            isPaused={() => pausedRef.current}
            makeScene={() => {
                const hero = makeUnit('hero', 'player', 'p1', 'player');
                const shield = createConstantShield({
                    floor: 2,
                    seconds: 1e9,
                    gameTime: 0,
                    theme: 'gravity',
                    particleAura: GRAVITY_SHIELD_PARTICLE_AURA,
                });
                (hero as { buffs: Buff[] }).buffs = [shield];
                const effects: Effect[] = [];
                const emitters = new BuffRenderEmitterSystem();
                const shells = new WeakMap<Container, Graphics>();
                let clock = 0;
                return {
                    hero,
                    effects,
                    tick(dt, isPaused) {
                        clock += dt;
                        // Wall time, emitting while paused too, as in battle.
                        emitters.update([hero], dt, (fx) => effects.push(fx), { gameTime: clock, halted: isPaused });
                    },
                    decorateHero(visual, wallSeconds) {
                        let g = shells.get(visual);
                        if (!g) {
                            g = new Graphics();
                            visual.addChild(g);
                            shells.set(visual, g);
                        }
                        g.clear();
                        getBuffVisualRenderer(SHIELD_BUFF_TYPE)(g, hero, shield, { gameTime: wallSeconds, wallTime: wallSeconds });
                    },
                };
            }}
        />
    );
}

const STORYBOOK_TRAIL_ABILITY_ID = 'storybook_gravity_trail';
registerForcedMoveTrail(STORYBOOK_TRAIL_ABILITY_ID, GRAVITY_FORCED_MOVE_TRAIL);

/**
 * A player carried like a Force Push flight, by the real trail system. The view follows the player, so the
 * specks stream away behind it; then a pause and again.
 */
function ForcedMoveTrailPreview({ paused }: { paused: boolean }) {
    const pausedRef = useRef(paused);
    pausedRef.current = paused;
    return (
        <EffectStage
            isPaused={() => pausedRef.current}
            makeScene={() => {
                const hero = makeUnit('hero', 'player', 'p1', 'player');
                const effects: Effect[] = [];
                const trails = new ForcedMoveTrailSystem();
                let carried = 0;
                let gap = 0;
                return {
                    hero,
                    effects,
                    tick(dt, isPaused) {
                        if (isPaused) return;
                        const h = hero as { x: number; knockback: KnockbackState | null };
                        if (gap > 0) {
                            gap -= dt;
                            if (gap <= 0) {
                                carried = 0;
                                h.knockback = {
                                    knockbackVector: { x: FORCE_PUSH_FLIGHT_DISTANCE, y: 0 },
                                    knockbackAirTime: 1,
                                    knockbackSlideTime: 0,
                                    knockbackSource: { unitId: 'storybook', abilityId: STORYBOOK_TRAIL_ABILITY_ID },
                                    knockbackElapsed: 0,
                                };
                            }
                        } else if (!h.knockback) {
                            gap = SPELL_CIRCLE_GAP_SECONDS;
                        } else {
                            const step = FORCE_PUSH_FLIGHT_SPEED * dt;
                            h.x += step;
                            carried += step;
                            if (carried >= FORCE_PUSH_FLIGHT_DISTANCE) h.knockback = null;
                        }
                        trails.update([hero], (fx) => effects.push(fx));
                    },
                };
            }}
        />
    );
}

/** Husk Grasp's hold on a player: the gas closes in, the player flashes, then a pause and again. Holds while paused. */
function GrabHoldPreview({ paused }: { paused: boolean }) {
    const pausedRef = useRef(paused);
    pausedRef.current = paused;
    return (
        <EffectStage
            ground="ground"
            isPaused={() => pausedRef.current}
            makeScene={() => {
                const hero = makeUnit('hero', 'player', 'p1', 'player');
                const effects: Effect[] = [];
                let gap = 0;
                return {
                    hero,
                    effects,
                    tick(dt, isPaused) {
                        if (isPaused || effects.length > 0) return;
                        gap -= dt;
                        if (gap > 0) return;
                        gap = SPELL_CIRCLE_GAP_SECONDS;
                        spawnGrabHoldVisuals(hero, 'storybook_husk', HUSK_GRASP_GRAB, HUSK_GRASP_GRAB.holdSeconds, (fx) => effects.push(fx));
                    },
                };
            }}
        />
    );
}

/** Tile (relative to the hero) the absorb burst breaks, as Gather Stone or Digging Claws would. */
const ABSORB_TILE = { dx: 1, dy: -1 };
const ABSORB_GAP_SECONDS = 0.6;

/**
 * Rock chips bursting out of a broken tile and flying into the player, as when Digging Claws or Gather Stone
 * breaks rock. Holds while paused.
 */
function AbsorbBurstPreview({ paused }: { paused: boolean }) {
    const pausedRef = useRef(paused);
    pausedRef.current = paused;
    return (
        <EffectStage
            ground="ground"
            isPaused={() => pausedRef.current}
            makeScene={() => {
                const hero = makeUnit('hero', 'player', 'p1', 'player');
                const effects: Effect[] = [];
                let gap = 0;
                let seed = 1;
                const tileGraphics = new Map<unknown, Graphics>();
                return {
                    hero,
                    effects,
                    tick(dt, isPaused) {
                        if (isPaused) return;
                        if (effects.length > 0) return;
                        gap -= dt;
                        if (gap > 0) return;
                        gap = ABSORB_GAP_SECONDS;
                        const x = hero.x + ABSORB_TILE.dx * CELL_SIZE;
                        const y = hero.y + ABSORB_TILE.dy * CELL_SIZE;
                        for (const fx of createAbsorbBurst({
                            x,
                            y,
                            target: { id: hero.id, x: hero.x, y: hero.y },
                            style: ABSORB_BURST_PRESETS.rockChips(),
                            seed: seed++,
                        })) {
                            effects.push(fx);
                        }
                    },
                    paintOverlay(layer) {
                        let g = tileGraphics.get(layer);
                        if (!g) {
                            g = new Graphics();
                            layer.addChildAt(g, 0);
                            tileGraphics.set(layer, g);
                        }
                        g.clear();
                        // Where the rock stood: a gravel tile outline.
                        g.rect(ABSORB_TILE.dx * CELL_SIZE - CELL_SIZE / 2, ABSORB_TILE.dy * CELL_SIZE - CELL_SIZE / 2, CELL_SIZE, CELL_SIZE);
                        g.stroke({ color: 0x8a8070, width: 1, alpha: 0.6 });
                    },
                };
            }}
        />
    );
}

/** A player with Gravity Shield: the map's buff badge above the health bar, refreshed as it runs out. */
function BuffBadgePreview({ paused }: { paused: boolean }) {
    const pausedRef = useRef(paused);
    pausedRef.current = paused;
    return (
        <EffectStage
            isPaused={() => pausedRef.current}
            makeScene={() => {
                const hero = makeUnit('hero', 'player', 'p1', 'player');
                let clock = 0;
                const freshShield = () => {
                    const shield = createConstantShield({
                        floor: GRAVITY_SHIELD_FLOOR,
                        seconds: GRAVITY_SHIELD_DURATION_SECONDS,
                        gameTime: clock,
                        theme: 'gravity',
                        source: { unitId: 'caster', abilityId: '0904' },
                    });
                    shield.appliedAtTime = clock;
                    (hero as { buffs: Buff[] }).buffs = [shield];
                    return shield;
                };
                let shield = freshShield();
                return {
                    hero,
                    effects: [],
                    tick(dt, isPaused) {
                        if (isPaused) return;
                        clock += dt;
                        if (shield.isExpired(clock, 1)) shield = freshShield();
                    },
                    decorateHero(visual) {
                        updateUnitHpBar(visual, hero);
                        syncBuffBadges(visual, hero, clock, getHpBarTopY(hero));
                    },
                };
            }}
        />
    );
}

/** The HUD icon for the same buff, for side-by-side comparison with the map badge. */
function gravityShieldHudIcon(): BuffHudIconModel {
    const hud = SHIELD_THEME_HUD.gravity!;
    return {
        key: 'hud-gravity-shield',
        polarity: hud.polarity,
        backgroundColor: numberToCssHex(hud.backgroundColor),
        icon: hud.icon,
        remainingSeconds: GRAVITY_SHIELD_DURATION_SECONDS,
        label: hud.label,
        description: hud.description,
        foreground: buffIconForeground(hud.backgroundColor),
    };
}

function BuffBadgeCard({ values }: { values: StorybookControlValues }) {
    return (
        <EffectCard
            dataClassname="BuffBadgeCard"
            title="Buff badge"
            description={`The battle map's buff badge above a player's health bar (Gravity Shield, ${GRAVITY_SHIELD_DURATION_SECONDS}s, refreshed as it runs out): the green border drains as the countdown. The HUD icon it mirrors is on the right.`}
        >
            <div className="flex items-center gap-4">
                <BuffBadgePreview paused={controlBoolean(values, 'paused')} />
                <div className="flex flex-col items-center gap-1">
                    <BuffIcon icon={gravityShieldHudIcon()} />
                    <span className="text-[10px] text-gray-400">HUD</span>
                </div>
            </div>
        </EffectCard>
    );
}

function AbsorbBurstCard({ values }: { values: StorybookControlValues }) {
    return (
        <EffectCard
            title="Absorb burst"
            description="Digging Claws or Gather Stone breaking a rock tile: 3-6 chips burst out, slow to a stop about a tile away, hang for a moment, then fly into the player. The outlined tile is where the rock stood."
        >
            <AbsorbBurstPreview paused={controlBoolean(values, 'paused')} />
        </EffectCard>
    );
}

/** A woken sentry's cry: the howl expands to the alert radius, and a red ! pops off the unit. */
function SentryAlertPreview({ paused }: { paused: boolean }) {
    const pausedRef = useRef(paused);
    pausedRef.current = paused;
    return (
        <EffectStage
            ground="ground"
            isPaused={() => pausedRef.current}
            makeScene={() => {
                const hero = makeUnit('husk', 'husk', 'ai', 'enemy');
                const effects: Effect[] = [];
                let gap = 0;
                return {
                    hero,
                    effects,
                    tick(dt, isPaused) {
                        if (isPaused || effects.length > 0) return;
                        gap -= dt;
                        if (gap > 0) return;
                        gap = 1.2;
                        spawnSentryAlertCue(hero, DEFAULT_SENTRY_ALERT_RADIUS_PX, (fx) => effects.push(fx));
                    },
                };
            }}
        />
    );
}

function SentryAlertCard({ values }: { values: StorybookControlValues }) {
    return (
        <EffectCard
            dataClassname="SentryAlertCard"
            title="Sentry alert"
            description={`A husk waking: a howl expands to the ${DEFAULT_SENTRY_ALERT_RADIUS_PX}px alert radius, and a red exclamation pops up off the unit.`}
        >
            <SentryAlertPreview paused={controlBoolean(values, 'paused')} />
        </EffectCard>
    );
}

function GrabCard({ values }: { values: StorybookControlValues }) {
    return (
        <EffectCard
            title="Grab"
            description="Husk Grasp holding a player: gas puffs close in on the held unit over the hold, then it flashes just before the release damage and throw. Paused holds it, as at a pause plane in battle."
        >
            <GrabHoldPreview paused={controlBoolean(values, 'paused')} />
        </EffectCard>
    );
}

/** The Husk's Disease Cloud glob lobbed across the stage, with its real visual and trail, again and again. */
function HuskGlobPreview({ paused }: { paused: boolean }) {
    const pausedRef = useRef(paused);
    pausedRef.current = paused;
    return (
        <EffectStage
            ground="ground"
            isPaused={() => pausedRef.current}
            makeScene={() => {
                const hero = makeUnit('hero', 'player', 'p1', 'player');
                const effects: Effect[] = [];
                const trails = new ProjectileParticleTrailSystem();
                const flight = { startX: -65, y: 45, distance: 130, speed: 90, radius: 6 };
                let shot = 0;
                const launch = () => ({
                    id: `storybook_glob_${shot++}`,
                    active: true,
                    x: flight.startX,
                    y: flight.y,
                    radius: flight.radius,
                    distanceTraveled: 0,
                    maxDistance: flight.distance,
                    arcHeight: 55,
                    particleTrail: PROJECTILE_PARTICLE_TRAIL_PRESETS.gasPuffs(),
                });
                let glob = launch();
                return {
                    hero,
                    effects,
                    tick(dt, isPaused) {
                        if (isPaused) return;
                        if (glob.distanceTraveled >= flight.distance) glob = launch();
                        glob.distanceTraveled = Math.min(flight.distance, glob.distanceTraveled + flight.speed * dt);
                        glob.x = flight.startX + glob.distanceTraveled;
                        trails.update([glob], dt, (fx) => effects.push(fx));
                    },
                    paintOverlay(layer) {
                        const proj = glob as unknown as Projectile;
                        const visual = layer.children[0] ?? layer.addChild(huskGlobDef.createVisual(proj));
                        visual.position.set(proj.x, proj.y);
                        huskGlobDef.updateVisual(visual, proj, 0);
                    },
                };
            }}
        />
    );
}

function HuskGlobCard({ values }: { values: StorybookControlValues }) {
    return (
        <EffectCard
            title="Husk glob"
            description="The Husk's Disease Cloud shot in flight: a small see-through bead that pulses and leaves little gas clouds along its arc."
        >
            <HuskGlobPreview paused={controlBoolean(values, 'paused')} />
        </EffectCard>
    );
}

function GravityParticlesCard({ values }: { values: StorybookControlValues }) {
    const paused = controlBoolean(values, 'paused');
    return (
        <EffectCard
            title="Gravity particles"
            description="Gravity's loose specks, in the spell circle's violet and starlight. Shield: the violet tinge and specks blinking over a player under Gravity Shield. Trail: specks left behind a player carried at Force Push speed (Collapse's pull leaves the same trail); the view follows the player."
        >
            <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1">
                    <span className="font-mono text-xs text-muted">shield</span>
                    <GravityShieldPreview paused={paused} />
                </div>
                <div className="flex flex-col gap-1">
                    <span className="font-mono text-xs text-muted">trail</span>
                    <ForcedMoveTrailPreview paused={paused} />
                </div>
            </div>
        </EffectCard>
    );
}

/** Gravity Locus field variants: the two modes, and each under Wide Locus. */
const LOCUS_FIELD_VARIANTS = {
    pull: { mode: GRAVITY_ABILITY_MODE_PULL, wide: false },
    push: { mode: GRAVITY_ABILITY_MODE_PUSH, wide: false },
    'wide-pull': { mode: GRAVITY_ABILITY_MODE_PULL, wide: true },
    'wide-push': { mode: GRAVITY_ABILITY_MODE_PUSH, wide: true },
} as const;
type LocusFieldVariant = keyof typeof LOCUS_FIELD_VARIANTS;
const LOCUS_FIELD_VARIANT_IDS = Object.keys(LOCUS_FIELD_VARIANTS) as LocusFieldVariant[];
const DEFAULT_LOCUS_FIELD_VARIANT: LocusFieldVariant = 'push';

/**
 * A real Gravity Locus field buff laid on the hero, aimed up the page (the caster stands below, off the stage),
 * re-cast when it runs out. Its own render emitter paints the field; its pulses add the Push waves. No enemies,
 * so nothing is nudged.
 */
function GravityLocusFieldPreview({ variant, paused }: { variant: LocusFieldVariant; paused: boolean }) {
    const pausedRef = useRef(paused);
    pausedRef.current = paused;
    return (
        <EffectStage
            isPaused={() => pausedRef.current}
            makeScene={() => {
                const hero = makeUnit('hero', 'player', 'p1', 'player');
                const caster = makeUnit('caster', 'player', 'p1', 'player', 0, 120);
                const { mode, wide } = LOCUS_FIELD_VARIANTS[variant];
                const effects: Effect[] = [];
                const emitters = new BuffRenderEmitterSystem();
                let clock = 0;
                let field: GravityLocusFieldBuff | null = null;
                const engine = {
                    get gameTime() { return clock; },
                    units: [] as unknown[],
                    terrainManager: null,
                    eventBus: new EventBus(),
                    addEffect: (fx: Effect) => effects.push(fx),
                } as unknown as EngineContext;
                return {
                    hero,
                    effects,
                    tick(dt, isPaused) {
                        if (!isPaused) clock += dt;
                        if (!field || field.isExpired(clock, 1)) {
                            const locus = { x: hero.x, y: hero.y };
                            field = new GravityLocusFieldBuff(locus, mode, GRAVITY_LOCUS_FIELD_DURATION, undefined, undefined,
                                buildGravityLocusFieldGeometry({
                                    locus,
                                    mode,
                                    aimFrom: caster,
                                    lengthScale: wide ? GRAVITY_LOCUS_WIDE_LENGTH_MULT : 1,
                                    widthScale: wide ? GRAVITY_LOCUS_WIDE_WIDTH_MULT : 1,
                                }));
                            field.appliedAtTime = clock;
                            (caster as { buffs: Buff[] }).buffs = [field];
                        }
                        if (!isPaused) field.onGameTick(caster, engine, dt);
                        emitters.update([caster], dt, (fx) => effects.push(fx), { gameTime: clock, halted: isPaused });
                    },
                };
            }}
        />
    );
}

function GravityLocusFieldCard({ values, setValue }: { values: StorybookControlValues; setValue: StorybookSetValue }) {
    const raw = controlString(values, 'locusField') as LocusFieldVariant;
    const variant: LocusFieldVariant = LOCUS_FIELD_VARIANT_IDS.includes(raw) ? raw : DEFAULT_LOCUS_FIELD_VARIANT;
    return (
        <EffectCard
            title="Gravity Locus field"
            description="The deployed Gravity Locus field (Event Horizon), aimed up the page, in the Gravity spell circle's colours. Pull: the spell circle's vortex at its lightest, motes spiralling into a small black hole at the locus. Push: a square split down the aim line, starlight motes parting off it, and a wave rolling out to its sides on each 0.5s pulse. Wide variants are the Wide Locus research (Push grows forward only)."
            controls={
                <label className={LABEL_CLASS}>
                    Field
                    <select value={variant} onChange={(e) => setValue('locusField', e.target.value)} className={INPUT_CLASS}>
                        {LOCUS_FIELD_VARIANT_IDS.map((id) => (
                            <option key={id} value={id}>
                                {id}
                            </option>
                        ))}
                    </select>
                </label>
            }
        >
            <GravityLocusFieldPreview key={variant} variant={variant} paused={controlBoolean(values, 'paused')} />
        </EffectCard>
    );
}

function CastWaveCard({ values }: { values: StorybookControlValues }) {
    return (
        <EffectCard
            title="Cast waves"
            description="Lift going off: a Gravity ring rolls out from the caster to the edge of the circle, dropping violet and starlight particles that drift on and fade. Uses the Gravity spell circle's colours."
        >
            <CastWavePreview paused={controlBoolean(values, 'paused')} />
        </EffectCard>
    );
}

interface TileDarknessProps {
    /** Darkness on every tile of the patch. */
    darkness: number;
    paused: boolean;
}

/** A 3x3 patch of darkened tiles around the hero, painted by the real puff painter (the one battle uses). */
function TileDarknessPreview(props: TileDarknessProps) {
    const propsRef = useRef(props);
    propsRef.current = props;
    return (
        <EffectStage
            ground="ground"
            isPaused={() => propsRef.current.paused}
            makeScene={() => {
                const hero = makeUnit('hero', 'player', 'p1', 'player');
                const graphics = new Map<unknown, Graphics>();
                let wall = 0;
                return {
                    hero,
                    effects: [],
                    tick(dt) {
                        // Wall time keeps running while paused, as in battle.
                        wall += dt;
                    },
                    paintOverlay(layer, view) {
                        let g = graphics.get(layer);
                        if (!g) {
                            g = new Graphics();
                            layer.addChild(g);
                            graphics.set(layer, g);
                        }
                        g.clear();
                        for (let dy = -1; dy <= 1; dy++) {
                            for (let dx = -1; dx <= 1; dx++) {
                                // Tile (dx, dy) around a centre tile that sits on the hero.
                                drawTileDarknessPuffs(g, dx * CELL_SIZE, dy * CELL_SIZE, propsRef.current.darkness, wall, tileDarknessSeed(dx + view * 10, dy));
                            }
                        }
                    },
                };
            }}
        />
    );
}

const INPUT_CLASS =
    'rounded border border-border-custom bg-dark-900 px-2 py-1 text-sm text-white focus:border-primary focus:outline-none';
const LABEL_CLASS = 'flex items-center gap-2 text-xs text-muted';

const DEFAULT_LOOK: LookId = 'rupture';
const DEFAULT_FILL_PERCENT = 60;
const DEFAULT_WINDUP_SECONDS = 1;
const DEFAULT_CIRCLE_INTENSITY = 0.3;
const DEFAULT_TILE_DARKNESS = 1;

/** A `state` control value as a number in `[min, max]`, or `fallback` when blank or not a number. */
function stateNumber(values: StorybookControlValues, id: string, fallback: number, min: number, max: number): number {
    const raw = controlString(values, id).trim();
    const n = Number(raw);
    return raw === '' || !Number.isFinite(n) ? fallback : Math.min(max, Math.max(min, n));
}

/** One effect on the Effects page: a titled card with the effect's own controls on its title row. */
function EffectCard({ title, description, controls, children, dataClassname }: { title: string; description: string; controls?: ReactNode; children: ReactNode; dataClassname?: string }) {
    return (
        <section data-classname={dataClassname} className="flex flex-col gap-3 rounded-lg border border-border-custom bg-dark-900/40 p-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <h3 className="text-base font-semibold text-white">{title}</h3>
                {controls}
            </div>
            <p className="text-sm text-muted">{description}</p>
            {children}
        </section>
    );
}

function DarknessCard({ values, setValue }: { values: StorybookControlValues; setValue: StorybookSetValue }) {
    const raw = controlString(values, 'look') as LookId;
    const lookId: LookId = LOOK_IDS.includes(raw) ? raw : DEFAULT_LOOK;
    const fill = stateNumber(values, 'fill', DEFAULT_FILL_PERCENT, 0, 100);
    return (
        <EffectCard
            title="Darkness damage"
            description="The needle ring, ground pool and hit on a player in full darkness. Fill sets where the ring holds while paused."
            controls={
                <>
                    <label className={LABEL_CLASS}>
                        Look
                        <select value={lookId} onChange={(e) => setValue('look', e.target.value)} className={INPUT_CLASS}>
                            {LOOK_IDS.map((id) => (
                                <option key={id} value={id}>
                                    {id}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className={LABEL_CLASS}>
                        Fill while paused
                        <input
                            type="range"
                            min={0}
                            max={100}
                            step={5}
                            value={fill}
                            onChange={(e) => setValue('fill', e.target.value)}
                            className="accent-primary"
                        />
                        <span className="font-mono text-white">{fill}%</span>
                    </label>
                </>
            }
        >
            <DarknessCorruptionPreview
                look={DARKNESS_CORRUPTION_LOOKS[lookId]}
                paused={controlBoolean(values, 'paused')}
                fill={fill / 100}
            />
        </EffectCard>
    );
}

function SpellCirclesCard({ values, setValue }: { values: StorybookControlValues; setValue: StorybookSetValue }) {
    const windup = stateNumber(values, 'windup', DEFAULT_WINDUP_SECONDS, 0.3, 2);
    const intensity = stateNumber(values, 'intensity', DEFAULT_CIRCLE_INTENSITY, 0, 1);
    const paused = controlBoolean(values, 'paused');
    return (
        <EffectCard
            title="Spell circles"
            description="Every registered spell circle style on a casting player, from the circle appearing to the cast landing and its linger, then again. Intensity runs from 0 (the faintest everyday cast) to 1 (the strongest) for styles that read it (gravity, light). Paused holds them, as at a pause plane in battle."
            controls={
                <>
                <label className={LABEL_CLASS}>
                    Windup
                    <input
                        type="range"
                        min={0.3}
                        max={2}
                        step={0.1}
                        value={windup}
                        onChange={(e) => setValue('windup', e.target.value)}
                        className="accent-primary"
                    />
                    <span className="font-mono text-white">{windup.toFixed(1)}s</span>
                </label>
                <label className={LABEL_CLASS}>
                    Intensity
                    <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={intensity}
                        onChange={(e) => setValue('intensity', e.target.value)}
                        className="accent-primary"
                        aria-label="Spell circle intensity"
                    />
                    <span className="font-mono text-white">{intensity.toFixed(2)}</span>
                </label>
                </>
            }
        >
            <div className="flex flex-col gap-4">
                {SPELL_CIRCLE_STYLE_IDS.map((style) => (
                    <div key={style} className="flex flex-col gap-1">
                        <span className="font-mono text-xs text-muted">{style}</span>
                        <SpellCirclePreview style={style} castSeconds={windup} intensity={intensity} paused={paused} />
                    </div>
                ))}
            </div>
        </EffectCard>
    );
}

function TileDarknessCard({ values, setValue }: { values: StorybookControlValues; setValue: StorybookSetValue }) {
    const darkness = Math.round(stateNumber(values, 'darkness', DEFAULT_TILE_DARKNESS, 1, 4));
    return (
        <EffectCard
            title="Tile darkness"
            description="The dark puffs on tiles with Darkness (Gather Light), shown on a 3x3 patch. More darkness, more and darker puffs; wall-time motion keeps playing while paused."
            controls={
                <label className={LABEL_CLASS}>
                    Darkness
                    <input
                        type="range"
                        min={1}
                        max={4}
                        step={1}
                        value={darkness}
                        onChange={(e) => setValue('darkness', e.target.value)}
                        className="accent-primary"
                        aria-label="Tile darkness"
                    />
                    <span className="font-mono text-white">{darkness}</span>
                </label>
            }
        >
            <TileDarknessPreview darkness={darkness} paused={controlBoolean(values, 'paused')} />
        </EffectCard>
    );
}

const DEFAULT_STACK_SIZE = 6;
const MAX_STORY_STACK_SIZE = 100;

/** A dark wolf stack of `stackSize`, with its stack outline as the battle draws it. */
function StackOutlinePreview({ stackSize, paused }: { stackSize: number; paused: boolean }) {
    const pausedRef = useRef(paused);
    pausedRef.current = paused;
    const stackRef = useRef(stackSize);
    stackRef.current = stackSize;
    return (
        <EffectStage
            ground="ground"
            isPaused={() => pausedRef.current}
            makeScene={() => {
                const hero = makeUnit('wolf', 'dark_wolf', 'ai', 'enemy');
                return {
                    hero,
                    effects: [],
                    tick() {},
                    decorateHero(visual) {
                        syncStackOutline(visual, hero.radius, stackRef.current);
                    },
                };
            }}
        />
    );
}

function StackOutlineCard({ values, setValue }: { values: StorybookControlValues; setValue: StorybookSetValue }) {
    const stackSize = Math.round(stateNumber(values, 'stack', DEFAULT_STACK_SIZE, 1, MAX_STORY_STACK_SIZE));
    return (
        <EffectCard
            title="Stack outline"
            description="The ring on a unit stack, coloured by stack size: light gray under 10, dark gray under 25, bronze under 50, silver under 75, gold from 75. A lone unit has none."
            controls={
                <label className={LABEL_CLASS}>
                    Stack
                    <input
                        type="range"
                        min={1}
                        max={MAX_STORY_STACK_SIZE}
                        step={1}
                        value={stackSize}
                        onChange={(e) => setValue('stack', e.target.value)}
                        className="accent-primary"
                        aria-label="Stack size"
                    />
                    <span className="font-mono text-white">{stackSize}</span>
                </label>
            }
        >
            <StackOutlinePreview stackSize={stackSize} paused={controlBoolean(values, 'paused')} />
        </EffectCard>
    );
}

const PLANT_FORM_IDS: readonly PlantFormId[] = ['turret', 'mortar', 'gourd', 'creeper', 'lily', 'seed', 'flytrap'];
const PLANT_POSES = ['windup', 'lunge', 'latch'] as const;
type PlantPoseId = (typeof PLANT_POSES)[number];
const DEFAULT_PLANT_FORM: PlantFormId = 'flytrap';
const DEFAULT_PLANT_GAPE = 60;
/** Radius (px) the card draws a plant node at: the garden nodes' art radius, so one art unit is one px. */
const PLANT_NODE_RADIUS = 22;
/** How far left of the node the parent dot sits (px). */
const PLANT_PARENT_DISTANCE = 110;
/** `spin=1` sweeps the aim round at this rate (degrees per second). */
const PLANT_SPIN_DEG_PER_SEC = 45;
/** The Snapjaw's `SNAPJAW_STEM_JOIN` (art units behind the head's centre where the vine meets the stalk). */
const PLANT_STEM_JOIN = 16;
const PLANT_VINE_DARK = 0x1f4d2b;
const PLANT_VINE_LIGHT = 0x4f9a57;

interface PlantFormsProps {
    form: PlantFormId;
    pose: PlantPoseId;
    /** 0-100: how far through the windup, for `pose=windup`. */
    gape: number;
    aimDeg: number;
    shellOpen: boolean;
    spin: boolean;
    paused: boolean;
}

/** A hand-built look for the card: no unit behind it, so the cast pose comes from the controls. */
function plantLook(p: PlantFormsProps): PlantFormLook {
    const castPose: PlantCastPose | null =
        p.form !== 'flytrap'
            ? null
            : p.pose === 'windup'
              ? { timingId: 'windup', phase: 'windup', windupProgress: p.gape / 100 }
              : { timingId: p.pose, phase: 'active', windupProgress: 1 };
    return {
        form: p.form,
        castPose,
        stemJoin: p.form === 'flytrap' ? PLANT_STEM_JOIN : undefined,
        open: p.shellOpen,
        plated: null,
        bursting: null,
    };
}

/** One garden plant form drawn by the real `drawPlantForm`; the fly-trap also gets its Stem vine from a parent dot. */
function PlantFormsPreview(props: PlantFormsProps) {
    const propsRef = useRef(props);
    propsRef.current = props;
    return (
        <EffectStage
            ground="ground"
            isPaused={() => propsRef.current.paused}
            makeScene={() => {
                const hero = makeUnit('hero', 'player', 'p1', 'player');
                const graphics = new Map<unknown, Graphics>();
                let wall = 0;
                return {
                    hero,
                    effects: [],
                    tick(dt) {
                        wall += dt;
                    },
                    // The stage's own hero sprite would sit under the plant: hide it.
                    decorateHero(heroVisual) {
                        heroVisual.visible = false;
                    },
                    paintOverlay(layer) {
                        let g = graphics.get(layer);
                        if (!g) {
                            g = new Graphics();
                            layer.addChild(g);
                            graphics.set(layer, g);
                        }
                        g.clear();
                        const p = propsRef.current;
                        const aim = ((p.spin ? p.aimDeg + wall * PLANT_SPIN_DEG_PER_SEC : p.aimDeg) * Math.PI) / 180;
                        if (p.form === 'flytrap') {
                            const parent = { x: -PLANT_PARENT_DISTANCE, y: 0 };
                            const seg = { ax: parent.x, ay: parent.y, bx: 0, by: 0, childId: 'plant-forms-story' };
                            const stalk = stalkVineEnd(seg, { x: 0, y: 0, radius: PLANT_NODE_RADIUS }, PLANT_STEM_JOIN, aim);
                            const points = stalk
                                ? tetherVinePoints({ ...seg, bx: stalk.x, by: stalk.y }, wall, undefined, stalk.end)
                                : tetherVinePoints(seg, wall);
                            for (const [color, width, alpha] of [
                                [PLANT_VINE_DARK, 7, 0.95],
                                [PLANT_VINE_LIGHT, 3, 0.9],
                            ] as const) {
                                g.moveTo(points[0].x, points[0].y);
                                for (let i = 1; i < points.length; i++) g.lineTo(points[i].x, points[i].y);
                                g.stroke({ color, width, alpha, cap: 'round', join: 'round' });
                            }
                            g.circle(parent.x, parent.y, 8).fill({ color: 0x8b5cf6, alpha: 0.9 });
                        }
                        drawPlantForm(g, plantLook(p), PLANT_NODE_RADIUS, wall, aim);
                    },
                };
            }}
        />
    );
}

function PlantFormsCard({ values, setValue }: { values: StorybookControlValues; setValue: StorybookSetValue }) {
    const rawForm = controlString(values, 'plantForm') as PlantFormId;
    const form = PLANT_FORM_IDS.includes(rawForm) ? rawForm : DEFAULT_PLANT_FORM;
    const rawPose = controlString(values, 'pose') as PlantPoseId;
    const pose = PLANT_POSES.includes(rawPose) ? rawPose : 'windup';
    const gape = Math.round(stateNumber(values, 'gape', DEFAULT_PLANT_GAPE, 0, 100));
    const aimDeg = Math.round(stateNumber(values, 'aim', 0, 0, 359));
    const shellOpen = controlString(values, 'shell') !== 'closed';
    const spin = controlString(values, 'spin') === '1';
    return (
        <EffectCard
            title="Plant forms"
            description="The garden nodes' drawn plant bodies on the real painter. The fly-trap also shows a parent dot with its Stem vine ending at the stalk tip: aim 0 puts the stalk toward the parent, 180 makes the vine bend round the head (spin sweeps the aim). Gape is how far through the windup the jaws are; lunge holds them wide, latch shuts them."
            controls={
                <>
                    <label className={LABEL_CLASS}>
                        Form
                        <select value={form} onChange={(e) => setValue('plantForm', e.target.value)} className={INPUT_CLASS}>
                            {PLANT_FORM_IDS.map((id) => (
                                <option key={id} value={id}>
                                    {id}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className={LABEL_CLASS}>
                        Pose
                        <select value={pose} onChange={(e) => setValue('pose', e.target.value)} className={INPUT_CLASS}>
                            {PLANT_POSES.map((id) => (
                                <option key={id} value={id}>
                                    {id}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className={LABEL_CLASS}>
                        Gape
                        <input
                            type="range"
                            min={0}
                            max={100}
                            step={5}
                            value={gape}
                            onChange={(e) => setValue('gape', e.target.value)}
                            className="accent-primary"
                            aria-label="Windup progress"
                        />
                        <span className="font-mono text-white">{gape}%</span>
                    </label>
                    <label className={LABEL_CLASS}>
                        Aim
                        <input
                            type="range"
                            min={0}
                            max={359}
                            step={1}
                            value={aimDeg}
                            onChange={(e) => setValue('aim', e.target.value)}
                            className="accent-primary"
                            aria-label="Aim in degrees"
                        />
                        <span className="font-mono text-white">{aimDeg}°</span>
                    </label>
                    <label className={LABEL_CLASS}>
                        Shell
                        <select value={shellOpen ? 'open' : 'closed'} onChange={(e) => setValue('shell', e.target.value)} className={INPUT_CLASS}>
                            <option value="open">open</option>
                            <option value="closed">closed</option>
                        </select>
                    </label>
                    <label className={LABEL_CLASS}>
                        <input
                            type="checkbox"
                            checked={spin}
                            onChange={(e) => setValue('spin', e.target.checked ? '1' : '')}
                            className="accent-primary"
                        />
                        Spin
                    </label>
                </>
            }
        >
            <PlantFormsPreview
                form={form}
                pose={pose}
                gape={gape}
                aimDeg={aimDeg}
                shellOpen={shellOpen}
                spin={spin}
                paused={controlBoolean(values, 'paused')}
            />
        </EffectCard>
    );
}

/** The Effects page's cards in order; `id` is the `card` control value that shows one alone. */
const EFFECT_CARDS: readonly {
    id: string;
    Card: (props: { values: StorybookControlValues; setValue: StorybookSetValue }) => ReactNode;
}[] = [
    { id: 'darkness', Card: DarknessCard },
    { id: 'spell-circles', Card: SpellCirclesCard },
    { id: 'cast-waves', Card: CastWaveCard },
    { id: 'gravity-particles', Card: GravityParticlesCard },
    { id: 'gravity-locus', Card: GravityLocusFieldCard },
    { id: 'tile-darkness', Card: TileDarknessCard },
    { id: 'grab', Card: GrabCard },
    { id: 'husk-glob', Card: HuskGlobCard },
    { id: 'sentry-alert', Card: SentryAlertCard },
    { id: 'absorb-burst', Card: AbsorbBurstCard },
    { id: 'buff-badge', Card: BuffBadgeCard },
    { id: 'stack-outline', Card: StackOutlineCard },
    { id: 'plant-forms', Card: PlantFormsCard },
];

/**
 * The Effects page: one card per effect, each with its own controls on its title row. Only Paused is in the
 * bottom panel; the per-card values are `state` controls, so a link still reopens the page the same way.
 * Add an effect as another card built on `EffectStage`.
 */
export const EFFECTS_STORY: StorybookEntry = {
    id: 'effects',
    name: 'Effects',
    description: 'In-battle visual effects on the real renderers, at the closest and farthest zoom.',
    controls: [
        { kind: 'toggle', id: 'paused', label: 'Paused', defaultValue: false },
        { kind: 'state', id: 'look', defaultValue: DEFAULT_LOOK },
        { kind: 'state', id: 'fill', defaultValue: String(DEFAULT_FILL_PERCENT) },
        { kind: 'state', id: 'windup', defaultValue: String(DEFAULT_WINDUP_SECONDS) },
        { kind: 'state', id: 'intensity', defaultValue: String(DEFAULT_CIRCLE_INTENSITY) },
        { kind: 'state', id: 'darkness', defaultValue: String(DEFAULT_TILE_DARKNESS) },
        { kind: 'state', id: 'locusField', defaultValue: DEFAULT_LOCUS_FIELD_VARIANT },
        { kind: 'state', id: 'stack', defaultValue: String(DEFAULT_STACK_SIZE) },
        { kind: 'state', id: 'plantForm', defaultValue: DEFAULT_PLANT_FORM },
        { kind: 'state', id: 'pose', defaultValue: 'windup' },
        { kind: 'state', id: 'gape', defaultValue: String(DEFAULT_PLANT_GAPE) },
        { kind: 'state', id: 'aim', defaultValue: '0' },
        { kind: 'state', id: 'shell', defaultValue: 'open' },
        { kind: 'state', id: 'spin', defaultValue: '' },
        { kind: 'state', id: 'card', defaultValue: '' },
    ],
    render: (values, setValue) => {
        // `card=<id>` shows that card alone, for a link straight to one effect. (Every stage only holds its
        // WebGL context while near the viewport, so the full page stays live too.)
        const only = controlString(values, 'card');
        const shown = EFFECT_CARDS.filter((c) => !only || c.id === only);
        return (
            <div className="flex flex-col gap-4">
                {(shown.length > 0 ? shown : EFFECT_CARDS).map((c) => (
                    <c.Card key={c.id} values={values} setValue={setValue} />
                ))}
            </div>
        );
    },
};
