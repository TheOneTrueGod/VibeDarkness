import { getCastElapsed } from '../../time/actorClock';
import { lockTintFor } from '../../activeFrameLock/lockPresentation';
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { GameEngine } from '../../GameEngine';
import { getUnitDetection, isDetectionVisible, isPerceptionActive } from '../../visibility/teamPerception';
import { enemyUnitAlpha } from './visibilityRenderRules';
import { strokeClockwiseArc } from './castStateRingVisual';
import type { AssetRegistry } from '../AssetRegistry';
import type { OverlayRenderer } from './OverlayRenderer';
import type { TeamId } from '../../teams';
import { areEnemies } from '../../teams';
import { hidesWorldHpBar } from '../../units/unitTag';
import { syncBuffBadges } from './unitBuffBadges';
import { getAbility } from '../../../abilities/AbilityRegistry';
import { normalizeAbilityTimingsToIntervals, resolveAbilityTimingEntries, getEffectiveCastBehaviours } from '../../../abilities/abilityTimings';
import { resolveBehaviourTimingRef } from '../../../abilities/castBehaviourTypes';
import { resolveCastBehaviourTarget } from '../../../abilities/resolveCastBehaviourTarget';
import { HIT_STUN_BUFF_TYPE } from '../../../buffs/hitPause';
import { Z_UNITS, Z_UNITS_RAISED, computeUnitZIndex, Z_DEPARTING_UNIT } from './unitDrawLayers';
import { isDrawnAboveGrabPartner } from '../../../crowdControl/grab/grabRuntime';
import {
    LIFTED_BUFF_TYPE,
    LIFTED_RENDER_MAX_HEIGHT_PX,
    getLiftedRenderState,
} from '../../../buffs/LiftedBuff';
import { getHoverFlightRenderHeight } from '../../units/hoverFlight';
import type { Unit } from '../../units/Unit';
import { GRAVITY_VIOLET } from '../../effect_defs/aoeEffects';
import {
    renderUnit,
    updateUnitHpBar,
    getHpBarTopY,
    paintUnitBody,
    syncUnitCharacterSpriteIfNeeded,
    CHARACTER_SPRITE_SCALE,
    getUnitDisplayWiggleRadius,
    getUnitAppearFadeInMs,
    getUnitDisplayAlpha,
    type IUnitRenderContext,
} from '../../units/unit_defs/unitDef';
import { getSpawnRenderState } from '../../units/spawnVisuals';
import { getDepartureRenderState } from '../../units/components/departure';
import { getDrowningRenderState, type DrowningRenderState } from '../../terrainHazards/drowning';
import { resolveCastTint } from '../../units/castTint';
import { syncStepShield } from './stepShieldVisual';
import { getUnitRenderOptions, resolveBurrowRender, resolvePlantAim } from '../../units/unitRenderOptions';
import { syncAnchorChains, syncPlatedLook, syncTimerRing } from './unitRenderOptionsVisual';
import { syncLongShadow } from './longShadowVisual';
import { syncCastTint } from './castTintVisual';
import { DisplayWiggle } from '../displayWiggle';
import { shouldShowJuggernautRing, syncJuggernautRing } from './juggernautRing';
import { syncCastStateRing } from './castStateRingVisual';
import { getCastStateRing } from '../../units/castStateRing';
import { syncStackOutline } from './stackOutlineVisual';
import { burrowWindupShakeOffset, hitStunShakeOffset } from './hitStunShake';
import { getBuffVisualRenderer } from '../../../buffs/buffVisuals';
import type { DamageTakenEvent, UnitFadeInEvent } from '../../EventBus';
import { isUnitFadeInDone, unitFadeInAlpha, type UnitFadeInState } from './unitFadeIn';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { isLanterniteNest, lanterniteStateOf, peekLanterniteState } from '../../units/components/lanterniteComponent';
import { syncDarknessNeedles } from './darknessNeedleVisual';

const HIT_FLASH_DURATION = 0.3;
const HIT_FLASH_COLOR = 0xff0000;
/** Flash colour when a shield buff soaked the whole hit (no HP lost). */
const SHIELD_HIT_FLASH_COLOR = 0x3b82f6;

const Z_KNOCKBACK_SHADOW = 9;
/** Hit flash on an invisible unit: above the darkness overlay (5), sense pulses (8) and unit bodies. */
const Z_HIDDEN_HIT_FLASH = Z_UNITS + 0.2;

export class UnitRenderer {
    private unitVisuals: Map<string, Container> = new Map();
    /** The kind each visual was drawn for: a unit that turns into another kind is drawn anew (`transformUnit`). */
    private unitVisualKinds: Map<string, string> = new Map();
    /** Local-only display wiggle per unit (defs with `displayWiggleRadius`); never serialized or synced. */
    private unitWiggles: Map<string, DisplayWiggle> = new Map();
    /** Running wall-time fade-ins, by unit id (`unitFadeIn.ts`). */
    private unitFadeIns: Map<string, UnitFadeInState> = new Map();
    /** Wall-clock time (ms) of the previous renderUnits call; wiggle runs on real time so it moves while paused. */
    private lastWiggleRealTimeMs: number | null = null;
    private knockbackShadowVisuals: Map<string, Graphics> = new Map();
    /** Violet ring, motes and trail while a unit is in a hover carry. Render-only. */
    private hoverFlightVisuals: Map<string, Graphics> = new Map();
    private hoverMotePhase: Map<string, number> = new Map();
    /** World-space clip masks for units sinking into water (see `updateDrowningMask`). */
    private drowningMasks: Map<string, Graphics> = new Map();
    private constructionGhostVisuals: Map<string, Container> = new Map();
    private hitFlashState: Map<string, { startTime: number; rafId: number; graphics: Graphics }> = new Map();
    /** Standalone hit flashes for units invisible to the local team (their container is hidden). */
    private hiddenHitFlashVisuals: Map<string, Graphics> = new Map();

    /** Cached engine set each render — used by onDamageTaken. */
    private currentEngine: GameEngine | null = null;
    /** Local team set each render — used by onDamageTaken to route the flash by detection. */
    private currentLocalTeamId: TeamId = 'player';
    private debugUnitOutlineId: string | null = null;
    /**
     * Planning views (Mission Overview) draw every unit, including enemies the local team cannot
     * perceive. The darkness overlay is unchanged.
     */
    private showAllUnits = false;

    constructor(
        private readonly gameContainer: Container,
        private readonly assets: AssetRegistry,
        private readonly overlayRenderer: OverlayRenderer,
        /** Display-only per-unit draw offsets, owned by `GameRenderer.setUnitDrawOffset`. */
        private readonly drawOffsets: ReadonlyMap<string, { x: number; y: number }> = new Map(),
    ) {}

    setDebugUnitOutline(unitId: string | null): void {
        this.debugUnitOutlineId = unitId;
    }

    /** Draw unit bodies even when team perception would hide them. */
    setShowAllUnits(show: boolean): void {
        this.showAllUnits = show;
    }

    private getUnitRenderContext(localTeamId: TeamId): IUnitRenderContext {
        return {
            localTeamId,
            getCharacterTexture: (characterId: string) => this.assets.getCharacterTexture(characterId),
            getPlayerPortraitTexture: (portraitId: string) => this.assets.getPlayerPortraitTexture(portraitId),
        };
    }

    render(engine: GameEngine, localTeamId: TeamId, debugUnitOutlineId: string | null): void {
        this.currentEngine = engine;
        this.currentLocalTeamId = localTeamId;
        this.debugUnitOutlineId = debugUnitOutlineId;

        if (this.assets.pendingUnitSync) {
            this.syncAllUnitCharacterSprites(engine, localTeamId);
            this.assets.pendingUnitSync = false;
        }

        this.renderUnits(engine, localTeamId);
        this.renderConstructionGhosts(engine);
        this.cleanup(engine);
    }

    onDamageTaken(data: DamageTakenEvent): void {
        const engine = this.currentEngine;
        const unit = engine?.getUnit(data.unitId);
        if (!engine || !unit || unit.isInvincible()) return;
        // Invisible to the local team (heard / felt / hidden): a standalone red circle at its position, so the
        // player still sees the attack connect without the flash revealing the body.
        if (!isDetectionVisible(getUnitDetection(engine, this.currentLocalTeamId, unit))) {
            this.startHitFlash(data.unitId, this.getHiddenHitFlash(data.unitId), unit.radius, HIT_FLASH_COLOR, true);
            return;
        }
        const container = this.unitVisuals.get(data.unitId);
        if (!container) return;
        // Shield buff soaked the hit with no HP loss -> blue; partial absorbs stay red.
        const shieldSoaked = (data.shieldAbsorbed ?? 0) > 0 && (data.hpDamage ?? 0) <= 0;
        this.startHitFlash(
            data.unitId,
            this.getUnitHitFlash(container),
            unit.radius,
            shieldSoaked ? SHIELD_HIT_FLASH_COLOR : HIT_FLASH_COLOR,
            false,
        );
    }

    /** `unit_fade_in` event: (re)start the unit's fade-in now, on wall time. */
    onUnitFadeIn(data: UnitFadeInEvent): void {
        this.unitFadeIns.set(data.unitId, { startMs: performance.now(), durationMs: data.durationMs });
    }

    clearHitFlashes(): void {
        for (const [, s] of this.hitFlashState) {
            cancelAnimationFrame(s.rafId);
            s.graphics.visible = false;
            s.graphics.clear();
        }
        this.hitFlashState.clear();
    }

    setLayerVisible(visible: boolean): void {
        if (visible) return;
        for (const visual of this.unitVisuals.values()) {
            visual.visible = false;
        }
        for (const shadow of this.knockbackShadowVisuals.values()) {
            shadow.visible = false;
        }
        for (const juice of this.hoverFlightVisuals.values()) {
            juice.visible = false;
        }
        for (const ghost of this.constructionGhostVisuals.values()) {
            ghost.visible = false;
        }
    }

    private syncAllUnitCharacterSprites(engine: GameEngine, localTeamId: TeamId): void {
        const context = this.getUnitRenderContext(localTeamId);
        for (const unit of engine.units) {
            const visual = this.unitVisuals.get(unit.id);
            if (!visual) continue;
            syncUnitCharacterSpriteIfNeeded(visual, unit, context);
        }
    }

    /** Hovered / highlighted units, drawn above the rest (see `unitZIndex`). */
    private raisedUnitIds: ReadonlySet<string> = new Set();

    /** Lift hovered / highlighted units above the rest; everyone else returns to the base unit layer. */
    setRaisedUnitIds(raised: ReadonlySet<string>): void {
        this.raisedUnitIds = raised;
        for (const [unitId, visual] of this.unitVisuals) {
            visual.zIndex = this.raisedUnitIds.has(unitId) ? Z_UNITS_RAISED : Z_UNITS;
        }
    }

    /** Base unit layer, raised when hovered, plus a small lift for the smaller unit of a grab pair. */
    private unitZIndex(unit: Unit, engine: GameEngine): number {
        return computeUnitZIndex(unit, {
            raised: this.raisedUnitIds.has(unit.id),
            drawnAboveGrabPartner: isDrawnAboveGrabPartner(unit, engine),
        });
    }

    private renderUnits(engine: GameEngine, localTeamId: TeamId): void {
        const units = engine.units;
        const context = this.getUnitRenderContext(localTeamId);
        const cellSize = CELL_SIZE;
        const gameTime = engine.gameTime;

        // Real frame time (not tick time): the wiggle keeps easing while the game is paused.
        const nowMs = performance.now();
        const wiggleDt = this.lastWiggleRealTimeMs === null
            ? 0
            : Math.min(0.1, (nowMs - this.lastWiggleRealTimeMs) / 1000);
        this.lastWiggleRealTimeMs = nowMs;

        const castRenderOffsets = collectCastRenderOffsets(engine);
        // Darkness-only styling (translucent enemies in the dark) applies only while perception is on.
        const perceptionActive = isPerceptionActive(engine);

        for (const unit of units) {
            let visual = this.unitVisuals.get(unit.id);
            if (visual && this.unitVisualKinds.get(unit.id) !== unit.characterId) {
                this.gameContainer.removeChild(visual);
                visual.destroy();
                visual = undefined;
            }
            if (!visual) {
                visual = renderUnit(unit, context);
                visual.zIndex = Z_UNITS;
                this.unitVisuals.set(unit.id, visual);
                this.unitVisualKinds.set(unit.id, unit.characterId);
                this.gameContainer.addChild(visual);
                const appearFadeMs = getUnitAppearFadeInMs(unit.characterId);
                if (appearFadeMs > 0 && !this.unitFadeIns.has(unit.id)) {
                    this.unitFadeIns.set(unit.id, { startMs: nowMs, durationMs: appearFadeMs });
                }
            }

            visual.zIndex = this.unitZIndex(unit, engine);

            const drawOffset = this.drawOffsets.get(unit.id);
            const drawX = unit.x + (drawOffset?.x ?? 0);
            const drawY = unit.y + (drawOffset?.y ?? 0);

            const castOffset = castRenderOffsets.get(unit.id);
            let renderOffsetX = castOffset?.x ?? 0;
            let renderOffsetY = castOffset?.y ?? 0;

            // Knockback air arc: quadratic Y lift during the airborne phase only.
            let knockupYOffset = 0;
            let knockupMaxHeight = 0;
            const departure = getDepartureRenderState(unit, engine.tickTime);
            if (departure) visual.zIndex = Z_DEPARTING_UNIT;
            if (unit.knockback !== null) {
                const kb = unit.knockback;
                const airTime = kb.knockbackAirTime;
                if (airTime > 0 && kb.knockbackElapsed < airTime) {
                    const progress = kb.knockbackElapsed / airTime;
                    const arcFactor = 4 * progress * (1 - progress);
                    const vx = kb.knockbackVector.x;
                    const vy = kb.knockbackVector.y;
                    const magnitude = Math.sqrt(vx * vx + vy * vy);
                    knockupMaxHeight = Math.min(magnitude * 0.25, LIFTED_RENDER_MAX_HEIGHT_PX);
                    knockupYOffset = -arcFactor * knockupMaxHeight;
                }
            } else if (departure) {
                knockupMaxHeight = departure.maxHeight;
                knockupYOffset = -departure.height;
            } else if (unit.hoverFlight) {
                const height = getHoverFlightRenderHeight(unit.hoverFlight);
                knockupMaxHeight = Math.max(unit.hoverFlight.hoverHeight, 1);
                knockupYOffset = -height;
            } else if (unit.hasBuff(LIFTED_BUFF_TYPE)) {
                const lifted = getLiftedRenderState(unit, engine.gameTime);
                if (lifted) {
                    knockupMaxHeight = lifted.maxHeight;
                    knockupYOffset = lifted.yOffset;
                }
            }

            // Shadow: rendered at ground level while unit is airborne, shrinking as unit rises.
            let knockbackShadow = this.knockbackShadowVisuals.get(unit.id);
            if (knockupYOffset < 0 && unit.active) {
                if (!knockbackShadow) {
                    knockbackShadow = new Graphics();
                    knockbackShadow.zIndex = Z_KNOCKBACK_SHADOW;
                    this.knockbackShadowVisuals.set(unit.id, knockbackShadow);
                    this.gameContainer.addChild(knockbackShadow);
                }
                knockbackShadow.visible = true;
                knockbackShadow.clear();
                const heightFraction = knockupMaxHeight > 0 ? -knockupYOffset / knockupMaxHeight : 0;
                const shadowScale = 1 - heightFraction * 0.65;
                const shadowRx = unit.radius * 1.1 * shadowScale;
                const shadowRy = unit.radius * 0.35 * shadowScale;
                knockbackShadow.ellipse(0, 0, shadowRx, shadowRy);
                knockbackShadow.fill({ color: 0x222222, alpha: 0.55 });
                knockbackShadow.x = drawX;
                knockbackShadow.y = drawY + unit.radius - 4;
            } else {
                if (knockbackShadow) knockbackShadow.visible = false;
            }

            // Display-only wiggle (def-flagged units): offsets the drawn position, not the unit.
            let wiggleX = 0;
            let wiggleY = 0;
            const wiggleRadius = getUnitDisplayWiggleRadius(unit.characterId);
            if (wiggleRadius > 0) {
                let wiggle = this.unitWiggles.get(unit.id);
                if (!wiggle) {
                    wiggle = new DisplayWiggle(wiggleRadius);
                    this.unitWiggles.set(unit.id, wiggle);
                }
                wiggle.update(wiggleDt);
                wiggleX = wiggle.offsetX;
                wiggleY = wiggle.offsetY;
            }

            // Hitstun shake: wall-time sprite jitter on the victim while the battle is running.
            // The order screen (engine paused) holds a still pose. Display-only; unit.x/y stay put.
            if (!engine.isPaused && unit.hasBuff(HIT_STUN_BUFF_TYPE)) {
                const shake = hitStunShakeOffset(nowMs, unit.id);
                renderOffsetX += shake.x;
                renderOffsetY += shake.y;
            }

            // Pre-burrow rattle (`BurrowTransitionDef.windup`). Held still on the order screen like the hitstun shake.
            if (!engine.isPaused) {
                const windupShake = resolveBurrowRender(unit, engine.tickTime)?.windup?.shakePx ?? 0;
                if (windupShake > 0) {
                    const shake = burrowWindupShakeOffset(nowMs, unit.id, windupShake);
                    renderOffsetX += shake.x;
                    renderOffsetY += shake.y;
                }
            }

            const spawnState = getSpawnRenderState(unit);
            const drowning = getDrowningRenderState(unit) ?? this.getBurrowSinkState(unit, engine.tickTime);
            visual.x = drawX + renderOffsetX + wiggleX;
            visual.y = drawY + renderOffsetY + wiggleY + knockupYOffset + (spawnState?.yOffset ?? 0) + (drowning?.sinkY ?? 0);
            this.drawHoverFlightJuice(unit, visual.x, visual.y, wiggleDt);
            visual.visible = unit.active && (spawnState ? spawnState.visible : true);
            let fadeAlpha = 1;
            const fadeIn = this.unitFadeIns.get(unit.id);
            if (fadeIn) {
                if (isUnitFadeInDone(nowMs, fadeIn)) {
                    this.unitFadeIns.delete(unit.id);
                } else {
                    fadeAlpha = unitFadeInAlpha(nowMs, fadeIn);
                }
            }
            const clip = drowning && drawOffset ? { ...drowning, waterLineY: drowning.waterLineY + drawOffset.y } : drowning;
            this.updateDrowningMask(unit.id, visual, clip, drawX, unit.radius);

            // Grow-in animation: scale from 0 → 1 over growAnimTimer duration (nestSpawn units)
            if (unit.growAnimTimer > 0) {
                const growProgress = 1 - unit.growAnimTimer / 0.3;
                const eased = 1 - Math.pow(1 - Math.min(1, growProgress), 3);
                visual.scale.set(eased);
            } else if (spawnState) {
                visual.scale.set(spawnState.scale);
            } else {
                visual.scale.set(1);
            }

            // Team perception decides whether the body is drawn (heard / felt / hidden enemies are not).
            // Planning views opt out and draw every body at full strength.
            const detection = this.showAllUnits ? 'seen' : getUnitDetection(engine, localTeamId, unit);
            if (!isDetectionVisible(detection)) {
                visual.visible = false;
                if (knockbackShadow) knockbackShadow.visible = false;
                const juice = this.hoverFlightVisuals.get(unit.id);
                if (juice) juice.visible = false;
                continue;
            }
            const isEnemy = areEnemies(localTeamId, unit.teamId);
            let perceptionAlpha = 1;
            if (isEnemy && !this.showAllUnits) {
                const light = perceptionActive && !unit.visibleInDarkness
                    ? this.overlayRenderer.getLightAt(Math.floor(unit.x / cellSize), Math.floor(unit.y / cellSize))
                    : null;
                perceptionAlpha = enemyUnitAlpha(detection, light);
            }
            visual.alpha = fadeAlpha * perceptionAlpha * getUnitDisplayAlpha(unit.characterId) * (departure?.alpha ?? 1);
            // Active Frame Time Lock: units the open lock freezes read cool grey; members keep full colour.
            visual.tint = lockTintFor(engine, unit.id);
            const isDebugOutlined = this.debugUnitOutlineId === unit.id;

            const body = visual.children.find((c) => c.label === 'body') as Graphics | undefined;
            const hpBg = visual.children.find((c) => c.label === 'hpBg');
            const hpFill = visual.children.find((c) => c.label === 'hpFill');
            const hpInjury = visual.children.find((c) => c.label === 'hpInjury');
            const characterSprite = visual.children.find((c) => c.label === 'characterSprite');
            const label = visual.children.find((c) => c.label === 'label');
            const glow = visual.children.find((c) => c.label === 'glow');
            const playerRing = visual.children.find((c) => c.label === 'playerRing');

            if (body) {
                body.clear();
                paintUnitBody(body, unit);
                if (isDebugOutlined) {
                    body.stroke({ color: 0xfacc15, width: 3 });
                    body.circle(0, 0, unit.radius + 4);
                    body.stroke({ color: 0xfacc15, width: 2 });
                }
            }
            const showHpBar = !unit.isInvincible() && !hidesWorldHpBar(unit) && !unit.isUntargetable();
            if (hpBg) hpBg.visible = showHpBar;
            if (hpFill) hpFill.visible = showHpBar;
            if (hpInjury) hpInjury.visible = showHpBar;
            if (characterSprite) characterSprite.visible = true;
            const darkTint = visual.children.find((c) => c.label === 'darkCreatureIconTint');
            if (darkTint) darkTint.visible = true;
            if (label) label.visible = true;
            if (glow) glow.visible = true;
            if (playerRing) playerRing.visible = true;
            // Uninterruptible enemy cast: solid red band with a juggernaut-blue inner border (hides the glow).
            syncJuggernautRing(visual, unit, shouldShowJuggernautRing(unit, engine.gameTime, isEnemy));
            // Acting / recovering ring (`UnitDefEntry.castStateRing`), or a real time player's cooldown ring.
            syncCastStateRing(visual, unit.radius, unit.isAlive() ? getCastStateRing(unit, engine) : null);
            // Stack-size ring (`STACK_OUTLINE_TIERS`), above the character sprite.
            syncStackOutline(visual, unit.radius, unit.stackSize);
            if (showHpBar) updateUnitHpBar(visual, unit);

            syncDarknessNeedles(visual, unit, nowMs / 1000);
            // Plated shell look (`UnitDefEntry.renderOptions.plated`): closed while a flat reduction is active, open after.
            // Plant forms (`renderOptions.plantForm`) are drawn here too; a turret aims at its AI target.
            syncPlatedLook(visual, unit, nowMs / 1000, resolvePlantAim(unit, (id) => engine.getUnit(id)));
            // Timer ring (`renderOptions.timerRing`): a thin arc outside the body draining over a status window (world time).
            syncTimerRing(visual, unit, engine.gameTime);
            // Chains to points around the body (`renderOptions.anchorChains`), one fewer per point of a battle variable.
            syncAnchorChains(visual, unit, engine);
            // A long shadow on the floor pointing at the dark (`UnitDefEntry.longShadow`).
            syncLongShadow(visual, unit, engine, drowning?.progress ?? 0, nowMs / 1000);
            // Colour of the attack it is making or about to make (`renderOptions.castTint`).
            if (getUnitRenderOptions(unit.characterId)?.castTint) syncCastTint(visual, unit.radius, resolveCastTint(unit, engine));
            // Shimmer while an HP-step cast is armed (`renderOptions.stepShield`); wall time, so it moves while paused.
            syncStepShield(visual, unit, nowMs / 1000);
            // Player units: timed buffs with a HUD presentation (e.g. Gravity Shield) above the health bar.
            syncBuffBadges(visual, unit, engine.gameTime, getHpBarTopY(unit));

            // Crystal corruption bar
            let crystalCorruptBar = visual.children.find((c) => c.label === 'crystalCorruptBar') as Graphics | undefined;
            if (unit.crystalCorruptionProgress > 0) {
                if (!crystalCorruptBar) {
                    crystalCorruptBar = new Graphics();
                    crystalCorruptBar.label = 'crystalCorruptBar';
                    visual.addChild(crystalCorruptBar);
                }
                crystalCorruptBar.visible = true;
                crystalCorruptBar.clear();
                const w = 24;
                const h = 4;
                const y = -unit.radius - 20;
                crystalCorruptBar.rect(-w / 2, y, w, h);
                crystalCorruptBar.fill({ color: 0x332244 });
                crystalCorruptBar.rect(-w / 2, y, w * unit.crystalCorruptionProgress, h);
                crystalCorruptBar.fill({ color: 0x663399 });
                crystalCorruptBar.rect(-w / 2, y, w, h);
                crystalCorruptBar.stroke({ color: 0x9966cc, width: 1 });
            } else {
                if (crystalCorruptBar) crystalCorruptBar.visible = false;
            }

            // Buff effects (e.g. stunned stars)
            let buffEffects = visual.children.find((c) => c.label === 'buffEffects') as Graphics | undefined;
            if (unit.buffs.length > 0) {
                if (!buffEffects) {
                    buffEffects = new Graphics();
                    buffEffects.label = 'buffEffects';
                    visual.addChild(buffEffects);
                }
                buffEffects.visible = true;
                buffEffects.clear();
                // .clear() resets drawing commands but not .filters — reset explicitly each
                // frame so a shield shimmer (buffVisuals.ts) doesn't linger after it expires.
                buffEffects.filters = null;
                const buffCtx = { gameTime, wallTime: nowMs / 1000, getUnit: (id: string) => engine.getUnit(id) };
                for (const buff of unit.buffs) {
                    const renderer = getBuffVisualRenderer(buff._type);
                    renderer(buffEffects, unit, buff, buffCtx);
                }
            } else {
                if (buffEffects) buffEffects.visible = false;
            }

            // Lanternite nest spawn progress arc
            if (isLanterniteNest(unit)) {
                let nestSpawnArc = visual.children.find((c) => c.label === 'nestSpawnArc') as Graphics | undefined;
                const nestCfg = lanterniteStateOf(unit).nestConfig;
                const nestState = lanterniteStateOf(unit).nestSpawnState;
                const showArc = nestCfg != null && nestState != null
                    && nestState.spawnedIds.length < nestCfg.maxLanternites
                    && gameTime < nestState.nextSpawnAtGameTime;
                if (showArc) {
                    if (!nestSpawnArc) {
                        nestSpawnArc = new Graphics();
                        nestSpawnArc.label = 'nestSpawnArc';
                        visual.addChild(nestSpawnArc);
                    }
                    nestSpawnArc.visible = true;
                    const arcR = unit.radius + 8;
                    const remaining = nestState!.nextSpawnAtGameTime - gameTime;
                    const arcProgress = Math.min(1, Math.max(0, 1 - remaining / Math.max(0.1, nestCfg!.spawnIntervalSec)));
                    nestSpawnArc.clear();
                    nestSpawnArc.circle(0, 0, arcR);
                    nestSpawnArc.stroke({ color: 0x064e3b, width: 2, alpha: 0.5 });
                    strokeClockwiseArc(nestSpawnArc, arcR, arcProgress, { color: 0x34d399, width: 2 });
                } else {
                    if (nestSpawnArc) nestSpawnArc.visible = false;
                }
            }

        }
    }

    private renderConstructionGhosts(engine: GameEngine): void {
        const activeScoutIds = new Set<string>();
        const nestRadius = 26;

        for (const unit of engine.units) {
            if (!unit.isAlive()) continue;
            const lanterniteState = peekLanterniteState(unit);
            if (lanterniteState?.constructionCompleteAtGameTime == null) continue;
            const targetPos = lanterniteState.patrolFarWorld;
            if (!targetPos) continue;

            activeScoutIds.add(unit.id);

            const totalSec = lanterniteState.nestConfig?.scoutConstructionSec ?? 10;
            const remaining = Math.max(0, lanterniteState.constructionCompleteAtGameTime - engine.gameTime);
            const progress = Math.min(1, Math.max(0, 1 - remaining / totalSec));

            let ghost = this.constructionGhostVisuals.get(unit.id);
            if (!ghost) {
                ghost = new Container();
                ghost.label = 'constructionGhost';

                const lanterniteNestTexture = this.assets.getCharacterTexture('curling_vines');
                const nestSprite = new Sprite(lanterniteNestTexture ?? Texture.EMPTY);
                nestSprite.label = 'ghostNestSprite';
                nestSprite.anchor.set(0.5, 0.5);
                const spriteSize = nestRadius * 2 * CHARACTER_SPRITE_SCALE;
                nestSprite.width = spriteSize;
                nestSprite.height = spriteSize;
                nestSprite.alpha = 0.3;
                ghost.addChild(nestSprite);

                const arcG = new Graphics();
                arcG.label = 'constructionArc';
                ghost.addChild(arcG);

                ghost.zIndex = Z_UNITS - 1;
                this.gameContainer.addChild(ghost);
                this.constructionGhostVisuals.set(unit.id, ghost);
            }

            ghost.visible = true;
            ghost.x = targetPos.x;
            ghost.y = targetPos.y;

            // Sync texture in case it loaded after the ghost was created
            const lanterniteNestTexture = this.assets.getCharacterTexture('curling_vines');
            const nestSprite = ghost.children.find((c) => c.label === 'ghostNestSprite') as Sprite | undefined;
            if (nestSprite && lanterniteNestTexture && nestSprite.texture !== lanterniteNestTexture) {
                nestSprite.texture = lanterniteNestTexture;
            }

            const arcG = ghost.children.find((c) => c.label === 'constructionArc') as Graphics | undefined;
            if (arcG) {
                arcG.clear();
                const arcRadius = nestRadius + 8;

                arcG.circle(0, 0, arcRadius);
                arcG.stroke({ color: 0x064e3b, width: 3, alpha: 0.5 });
                strokeClockwiseArc(arcG, arcRadius, progress, { color: 0x34d399, width: 3 });
            }
        }

        for (const [id, ghost] of this.constructionGhostVisuals) {
            if (!activeScoutIds.has(id)) {
                this.gameContainer.removeChild(ghost);
                ghost.destroy();
                this.constructionGhostVisuals.delete(id);
            }
        }
    }

    /** The flash child inside a unit's container (visible units). */
    private getUnitHitFlash(container: Container): Graphics {
        let hitFlash = container.children.find((c) => c.label === 'hitFlash') as Graphics | undefined;
        if (!hitFlash) {
            hitFlash = new Graphics();
            hitFlash.label = 'hitFlash';
            hitFlash.eventMode = 'none';
            container.addChild(hitFlash);
        }
        return hitFlash;
    }

    /** Standalone world-space flash for a unit whose container is hidden (outside it, above the darkness overlay). */
    private getHiddenHitFlash(unitId: string): Graphics {
        let flash = this.hiddenHitFlashVisuals.get(unitId);
        if (!flash) {
            flash = new Graphics();
            flash.label = 'hiddenHitFlash';
            flash.eventMode = 'none';
            flash.zIndex = Z_HIDDEN_HIT_FLASH;
            flash.visible = false;
            this.hiddenHitFlashVisuals.set(unitId, flash);
            this.gameContainer.addChild(flash);
        }
        return flash;
    }

    /**
     * Fade a red (or shield-blue) circle in and out on wall time over {@link HIT_FLASH_DURATION}.
     * `followUnit` moves a standalone flash with the unit each frame (the in-container flash moves with it already).
     */
    private startHitFlash(unitId: string, hitFlash: Graphics, radius: number, color: number, followUnit: boolean): void {
        const existing = this.hitFlashState.get(unitId);
        if (existing) {
            cancelAnimationFrame(existing.rafId);
            if (existing.graphics !== hitFlash) {
                existing.graphics.visible = false;
                existing.graphics.clear();
            }
        }
        hitFlash.visible = true;

        const followPosition = (): void => {
            if (!followUnit) return;
            const unit = this.currentEngine?.getUnit(unitId);
            if (unit) {
                const offset = this.drawOffsets.get(unitId);
                hitFlash.x = unit.x + (offset?.x ?? 0);
                hitFlash.y = unit.y + (offset?.y ?? 0);
            }
        };
        followPosition();

        const startTime = Date.now();
        this.hitFlashState.set(unitId, { startTime, rafId: 0, graphics: hitFlash });

        const tick = (): void => {
            const state = this.hitFlashState.get(unitId);
            if (!state || hitFlash.destroyed) return;
            const elapsed = (Date.now() - state.startTime) / 1000;
            if (elapsed >= HIT_FLASH_DURATION) {
                this.hitFlashState.delete(unitId);
                hitFlash.visible = false;
                hitFlash.clear();
                return;
            }
            const alpha = elapsed < HIT_FLASH_DURATION / 2
                ? (elapsed / (HIT_FLASH_DURATION / 2))
                : (1 - (elapsed - HIT_FLASH_DURATION / 2) / (HIT_FLASH_DURATION / 2));
            followPosition();
            hitFlash.clear();
            hitFlash.circle(0, 0, radius);
            hitFlash.fill({ color, alpha: 1 });
            hitFlash.alpha = alpha;
            state.rafId = requestAnimationFrame(tick);
        };
        const state = this.hitFlashState.get(unitId)!;
        state.rafId = requestAnimationFrame(tick);
    }

    private cleanup(engine: GameEngine): void {
        const activeUnitIds = new Set(engine.units.map((u) => u.id));

        for (const [id, visual] of this.unitVisuals) {
            if (!activeUnitIds.has(id)) {
                this.gameContainer.removeChild(visual);
                visual.destroy();
                this.unitVisuals.delete(id);
                this.unitVisualKinds.delete(id);
            }
        }

        for (const id of this.unitFadeIns.keys()) {
            if (!activeUnitIds.has(id)) this.unitFadeIns.delete(id);
        }
        for (const id of this.unitWiggles.keys()) {
            if (!activeUnitIds.has(id)) this.unitWiggles.delete(id);
        }

        for (const [id, shadow] of this.knockbackShadowVisuals) {
            if (!activeUnitIds.has(id)) {
                this.gameContainer.removeChild(shadow);
                shadow.destroy();
                this.knockbackShadowVisuals.delete(id);
            }
        }

        for (const [id, juice] of this.hoverFlightVisuals) {
            if (!activeUnitIds.has(id)) {
                this.gameContainer.removeChild(juice);
                juice.destroy();
                this.hoverFlightVisuals.delete(id);
                this.hoverMotePhase.delete(id);
            }
        }

        for (const [id, flash] of this.hiddenHitFlashVisuals) {
            if (!activeUnitIds.has(id)) {
                const state = this.hitFlashState.get(id);
                if (state?.graphics === flash) {
                    cancelAnimationFrame(state.rafId);
                    this.hitFlashState.delete(id);
                }
                this.gameContainer.removeChild(flash);
                flash.destroy();
                this.hiddenHitFlashVisuals.delete(id);
            }
        }

        for (const [id, mask] of this.drowningMasks) {
            if (!activeUnitIds.has(id)) {
                this.gameContainer.removeChild(mask);
                mask.destroy();
                this.drowningMasks.delete(id);
            }
        }
    }

    /** Violet ring, orbiting motes and a short trail. Wall time so the motes keep moving while targeting is paused. */
    private drawHoverFlightJuice(unit: Unit, x: number, y: number, dt: number): void {
        let juice = this.hoverFlightVisuals.get(unit.id);
        const flight = unit.hoverFlight;
        if (!flight || !unit.active) {
            if (juice) juice.visible = false;
            return;
        }
        if (!juice) {
            juice = new Graphics();
            juice.zIndex = Z_UNITS + 0.1;
            this.hoverFlightVisuals.set(unit.id, juice);
            this.gameContainer.addChild(juice);
        }
        juice.visible = true;
        juice.clear();
        juice.x = x;
        juice.y = y;

        const phase = (this.hoverMotePhase.get(unit.id) ?? 0) + dt * 4;
        this.hoverMotePhase.set(unit.id, phase);

        if (flight.phase === 'flight') {
            const speed = Math.hypot(flight.vx, flight.vy);
            if (speed > 1) {
                const tail = 36;
                juice.moveTo(0, 0);
                juice.lineTo((-flight.vx / speed) * tail, (-flight.vy / speed) * tail);
                juice.stroke({ color: GRAVITY_VIOLET, width: 6, alpha: 0.4 });
            }
        }

        juice.circle(0, 0, flight.collisionRadius);
        juice.stroke({ color: GRAVITY_VIOLET, width: 2, alpha: 0.75 });

        const orbit = flight.collisionRadius + 6;
        for (let i = 0; i < 6; i++) {
            const angle = phase + (i * Math.PI) / 3;
            juice.circle(Math.cos(angle) * orbit, Math.sin(angle) * orbit * 0.55, 2.2);
            juice.fill({ color: i % 2 === 0 ? GRAVITY_VIOLET : 0xe9d5ff, alpha: 0.85 });
        }
    }

    /**
     * A unit sinking into the ground mid burrow transition reuses the drowning clip (the body slides below a fixed
     * line); the hole and trail are drawn by `UnitGroundMarkRenderer`.
     */
    private getBurrowSinkState(unit: Unit, tickTime: number): DrowningRenderState | null {
        const burrow = resolveBurrowRender(unit, tickTime);
        // Still on top of the ground (the `close` stage): nothing to clip, and a long shadow would lose its edge.
        if (!burrow || burrow.visual.depth === 0) return null;
        return { progress: burrow.visual.depth, sinkY: burrow.sinkY, waterLineY: burrow.groundLineY };
    }

    /**
     * Drowning: clip the unit visual below the water line so it looks like it sinks into the water.
     * The mask lives in world space (a sibling in the game container), so the visual slides down
     * past a fixed line. Removed again as soon as the unit is out of the hazard.
     */
    private updateDrowningMask(
        unitId: string,
        visual: Container,
        drowning: DrowningRenderState | null,
        unitX: number,
        radius: number,
    ): void {
        let mask = this.drowningMasks.get(unitId);
        if (!drowning) {
            if (mask) {
                if (visual.mask === mask) visual.mask = null;
                this.gameContainer.removeChild(mask);
                mask.destroy();
                this.drowningMasks.delete(unitId);
            }
            return;
        }
        if (!mask) {
            mask = new Graphics();
            this.drowningMasks.set(unitId, mask);
            this.gameContainer.addChild(mask);
        }
        // Everything above the water line, wide and tall enough for the sprite, label and HP bar.
        const half = radius * 6;
        mask.clear();
        mask.rect(unitX - half, drowning.waterLineY - half * 2, half * 2, half * 2);
        mask.fill({ color: 0xffffff });
        visual.mask = mask;
    }

    destroy(): void {
        this.clearHitFlashes();
        for (const visual of this.unitVisuals.values()) visual.destroy();
        this.unitVisuals.clear();
        this.unitVisualKinds.clear();
        for (const shadow of this.knockbackShadowVisuals.values()) shadow.destroy();
        this.knockbackShadowVisuals.clear();
        for (const juice of this.hoverFlightVisuals.values()) juice.destroy();
        this.hoverFlightVisuals.clear();
        this.hoverMotePhase.clear();
        for (const mask of this.drowningMasks.values()) mask.destroy();
        this.drowningMasks.clear();
        for (const flash of this.hiddenHitFlashVisuals.values()) flash.destroy();
        this.hiddenHitFlashVisuals.clear();
        for (const ghost of this.constructionGhostVisuals.values()) ghost.destroy();
        this.constructionGhostVisuals.clear();
    }
}

/**
 * Render-only offsets from casts, keyed by unit id: each ability's `getCasterRenderOffset` and each
 * active cast behaviour's `getCasterRenderOffset` (the caster) and `getUnitRenderOffsets` (any unit the
 * behaviour moves visually, e.g. a pet spinning on its spot). Positions in the simulation never change.
 */
function collectCastRenderOffsets(engine: GameEngine): Map<string, { x: number; y: number }> {
    const out = new Map<string, { x: number; y: number }>();
    const add = (unitId: string, x: number, y: number): void => {
        const cur = out.get(unitId);
        if (cur) {
            cur.x += x;
            cur.y += y;
        } else {
            out.set(unitId, { x, y });
        }
    };
    for (const unit of engine.units) {
        for (const activeAbility of unit.activeAbilities) {
            const ability = getAbility(activeAbility.abilityId);
            if (!ability) continue;
            if (ability.getCasterRenderOffset) {
                const offset = ability.getCasterRenderOffset(unit, activeAbility, engine.gameTime, engine);
                if (offset) add(unit.id, offset.x, offset.y);
            }
            if (!activeAbility.castBehaviourPayloads) continue;
            const intervals = normalizeAbilityTimingsToIntervals(
                resolveAbilityTimingEntries(ability, unit, engine),
            );
            for (let iIdx = 0; iIdx < intervals.length; iIdx++) {
                const interval = intervals[iIdx]!;
                const effectiveBehaviours = getEffectiveCastBehaviours(interval);
                if (!effectiveBehaviours) continue;
                for (let bIdx = 0; bIdx < effectiveBehaviours.length; bIdx++) {
                    const entry = effectiveBehaviours[bIdx]!;
                    const behaviour = entry.behaviour;
                    if (!behaviour.getCasterRenderOffset && !behaviour.getUnitRenderOffsets) continue;
                    const elapsed = getCastElapsed(unit, activeAbility, engine);
                    const windowStart = resolveBehaviourTimingRef(entry.timingStart, interval.start, interval.end);
                    const windowEnd = entry.timingEnd !== undefined
                        ? resolveBehaviourTimingRef(entry.timingEnd, interval.start, interval.end)
                        : windowStart;
                    const windowLen = windowEnd - windowStart;
                    const rawProgress = windowLen > 0 ? (elapsed - windowStart) / windowLen : 0;
                    const windowProgress = Math.max(0, Math.min(1, rawProgress));
                    if (elapsed < windowStart - 0.05 || elapsed > windowEnd + 0.05) continue;
                    const behaviourPayload = activeAbility.castBehaviourPayloads[`${interval.id}_${bIdx}`];
                    const target = resolveCastBehaviourTarget(entry, interval, activeAbility, unit, ability, engine);
                    if (!target) continue;
                    const ctx = {
                        caster: unit,
                        abilityId: activeAbility.abilityId,
                        target,
                        allTargets: activeAbility.targets,
                        castPayload: activeAbility.castPayload,
                        behaviourPayload,
                        setBehaviourPayload: () => { },
                        engine,
                        gameTime: engine.gameTime,
                        windowProgress,
                    };
                    const own = behaviour.getCasterRenderOffset?.(ctx);
                    if (own) add(unit.id, own.x, own.y);
                    for (const o of behaviour.getUnitRenderOffsets?.(ctx) ?? []) add(o.unitId, o.x, o.y);
                }
            }
        }
    }
    return out;
}
