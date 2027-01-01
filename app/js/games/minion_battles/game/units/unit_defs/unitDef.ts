/**
 * Unit definitions own how units are drawn.
 * GameRenderer calls renderUnit(unit, context); the appropriate UnitDef creates the visual.
 */

import { PLAYER_BASE_HP, PLAYER_FOOD_HP } from '../../../character_defs/hungerHealth';
import { Container, Graphics, Sprite, Text, TextStyle, type Texture } from 'pixi.js';
import { createBadge, updateBadgeText } from '../../GameRenderer/PixiComponents';
import type { Unit } from '../Unit';
import type { TeamId } from '../../teams';
import { areEnemies } from '../../teams';
import {
    darkCreatureParticleBurstVFX,
    darkCreatureIconFlashVFX,
} from '../../deathEffects/darkCreatureDissolutionDef';
import type { VisualEffectDef } from '../../effects/visualEffectDef';
import { BUFF_PARTICLE_AURA_PRESETS, type BuffParticleAuraDef } from '../../effects/buffParticleAura';
import { getThemeById, themeGlowPair } from '../../../themes/abilityTheme';
import type { DeathSequenceDef } from '../../deathSequences/deathSequenceDef';
import { ALPHA_WOLF_DEATH_SEQUENCE, DISPLACER_SPIRIT_DEATH_SEQUENCE } from '../../deathSequences/deathSequencePresets';
import { DARK_CREATURE_CORRUPTION_TINT, DARK_CREATURE_ICON_TINT_ALPHA } from '../../deathEffects/darkCreatureVisualConstants';
import { getPortrait } from '../../../character_defs/portraitLoader';
import { DEFAULT_UNIT_SIZE, UNIT_SIZE_MAP, type UnitSize } from './unitConstants';
import type { CcResistKey } from '../../../crowdControl/ccTypes';
import { UnitTag, hidesWorldHpBar } from '../unitTag';
import { PROXIMITY_REVIVE_PRESETS, type ProximityReviveDef } from '../proximityReviveDef';
import { enragePreset, type UnitPhaseDef } from '../components/phaseDef';
import { PHASE_COMPONENT } from '../components/phaseComponent';
import {
    DISPLACER_CLONE_HP,
    DISPLACER_EXPOSED_DURATION_SEC,
    DISPLACER_FADE_IN_MS,
    DISPLACER_PHASES,
    DISPLACER_SPIRIT_MAX_HP,
} from '../../displacer/displacerConstants';
import type { LightHateDef } from '../../lightHate';
import { DarknessLevel } from '../../darknessLevels';
import { DEFAULT_UNIT_SENSES, PLAYER_SENSES, type SenseProfile } from '../../visibility/senses';
import type { EnemySpawnDef } from '../../../storylines/types';
import type { SentryWakeTrigger } from '../unitAI/sentryPatrol/context';
import { UNIT_SPRITE_URLS } from './unitSprites';
import { componentSpec, type UnitComponentSpec } from '../components/unitComponent';
import { LANTERNITE_COMPONENT } from '../components/lanterniteComponent';
import { SWARM_COMPONENT } from '../components/swarmComponent';
import { HP_STEP_COMPONENT, hpStepBarMarks, hpStepTriggersOf } from '../components/hpStepComponent';
import { FUSED_BODY_COMPONENT } from '../components/fusedBodyComponent';
import { SLIME } from '../dark_animals/slime';
import {
    ENEMY_DARK_WOLF,
    ENEMY_ALPHA_WOLF,
    ALPHA_WOLF_ENRAGE_THRESHOLD,
    ENEMY_BOAR,
    ENEMY_THORNBINDER,
    ENEMY_HUSK,
    ENEMY_IRON_WARDEN,
    ENEMY_HEAD_WARDEN,
    ENEMY_COURT_MAGICIAN,
    COURT_MAGICIAN_ENRAGE_THRESHOLD,
    COURT_MAGICIAN_SWAP_HP_STEP,
    COURT_MAGICIAN_SWAP_SHIELD,
    COURT_CRYSTAL_CONJURE_AT,
    COURT_MAGICIAN_HP,
    SEALED_MAGICIAN_BROKEN_VARIABLE,
    ENEMY_FAMILIAR_RAVEN,
    FAMILIAR_SHOUT_SEQUENCE_VARIABLE,
    ENEMY_SWARMLING,
    ALLY_LANTERNITE,
    ENEMY_GARDEN_HEART,
    ENEMY_THORNSPITTER,
    ENEMY_POD_MORTAR,
    ENEMY_HIVE_GOURD,
    ENEMY_CREEPER,
    ENEMY_SNAPJAW,
    ENEMY_GLOAM_LILY,
    ENEMY_CHESS_PAWN,
    ENEMY_CHESS_KNIGHT,
    ENEMY_CHESS_BISHOP,
    ENEMY_CHESS_ROOK,
    ENEMY_CHESS_QUEEN,
    ENEMY_CHESS_KING,
    CHESS_PAWN_HP,
    CHESS_KNIGHT_HP,
    CHESS_BISHOP_HP,
    CHESS_ROOK_HP,
    CHESS_QUEEN_HP,
    CHESS_KING_HP,
    CHESS_KING_LAST_STAND,
    COURT_CRYSTAL_CAST_TINT,
    ENEMY_JAILOR,
    ENEMY_GAOL_STAKE,
    ENEMY_CELL_RAT,
    ENEMY_FALLEN_KING,
    ENEMY_FALLEN_KING_LAST,
} from '../../../constants/enemyConstants';
import {
    CELL_RAT_BITE_ID,
    CELL_RAT_HP,
    CELL_RAT_SPEED,
    GAOL_STAKE_HP_SOLO,
    JAILOR_BASE_HP,
    JAILOR_BELL_ID,
    JAILOR_CHAIN_LANE_ID,
    JAILOR_CHAIN_RING_ID,
    JAILOR_CHARGE_ID,
    JAILOR_DEAD_WEIGHT_ID,
    JAILOR_DOUBLE_BELL_ID,
    JAILOR_HP_PER_PLAYER,
    JAILOR_KEYS,
    JAILOR_KEYS_ID,
    JAILOR_LAST_NAME_AT,
    JAILOR_LAST_NAME_ID,
    JAILOR_LOCKDOWN_AT,
    JAILOR_ON_ROUNDS_SPEED,
    JAILOR_RAT_PACKS,
    JAILOR_RATS_ID,
    JAILOR_REEL_ID,
    JAILOR_SHACKLE_ID,
    JAILOR_SLAM_ID,
    JAILOR_SPEED,
    JAILOR_TWIN_LANES_ID,
} from '../../../card_defs/19_enemy_jailor/jailorConstants';
import { JAILOR_ATTACK_SCRIPT } from '../../../card_defs/19_enemy_jailor/jailorScript';
import {
    ENEMY_KING_GHOST,
    GHOST_BITE_ID,
    KING_GHOST_ARC,
    KING_GHOST_HP,
    KING_GHOST_RADIUS,
    KING_GHOST_SPEED,
    KING_RADIUS,
    KING_SPEED,
    KING_VOID,
    TORN_SHADOW_RADIUS,
} from '../../../card_defs/21_enemy_king/kingConstants';
import { KING_LAST_PHASES, KING_LAST_SCRIPT, KING_PHASES, KING_SCRIPT } from '../../../card_defs/21_enemy_king/kingScripts';
import {
    HEAD_WARDEN_BASE_HP,
    HEAD_WARDEN_HP_PER_PLAYER,
    HEAD_WARDEN_SPEED,
    WARDEN_BASE_HP,
    WARDEN_CALL_AT,
    WARDEN_CALL_ID,
    WARDEN_FLICK,
    WARDEN_FLICK_ID,
    WARDEN_HP_PER_PLAYER,
    WARDEN_SPEED,
} from '../../../card_defs/12_enemy_warden/wardenConstants';
import { HEAD_WARDEN_ATTACK_SCRIPT, WARDEN_ATTACK_SCRIPT } from '../../../card_defs/12_enemy_warden/wardenScript';
import { PROXIMITY_CAST_COMPONENT } from '../components/proximityCast';
import { NODE_TREE_COMPONENT } from '../components/nodeTree';
import { NODE_REGROWTH_COMPONENT } from '../components/nodeRegrowth';
import { SPAWNER_COMPONENT } from '../components/spawnerComponent';
import { BURROW_HOP_COMPONENT } from '../components/burrowHop';
import { ROUND_HOP_COMPONENT } from '../components/roundHop';
import { CADENCE_CAST_COMPONENT } from '../components/cadenceCast';
import { BOARD_PIECE_COMPONENT, type BoardPieceOptions } from '../components/boardPiece';
import { REFLECTION_COMPONENT } from '../components/reflection';
import { LOOP_SEQUENCE_SHOUT_PROVIDER, SHOUT_ON_HIT_COMPONENT } from '../components/shoutOnHit';
import type { BoardLastStandDef, BoardMovesetId } from '../../boardPieces/boardTypes';
import { ONE_DAMAGE_PER_HIT, type DamageTakenMultiplier, type FlatDamageReduction } from '../flatDamageReduction';
import type { UnitRenderOptions } from '../unitRenderOptions';
import type { ApproachArc } from '../approachArc';
import type { AttackScriptDef } from '../unitAI/scriptedBoss/attackScript';
import {
    HIVE_GOURD_INTERVAL_SEC,
    HIVE_GOURD_BURST,
    HIVE_GOURD_MAX_CHILDREN,
    HIVE_GOURD_SPAWNER_ID,
    SHELL_OPEN_CALLBACK_ID,
    GARDEN_NODE_HOP,
    GARDEN_SPIKE_RING_RATE_RULE_ID,
    SPIKE_RING_ABILITY_ID,
    PINWHEEL_ABILITY_ID,
    PINWHEEL_DOUBLED_ABILITY_ID,
    BLOOM_BURST_ABILITY_ID,
    GARDEN_BARED_DAMAGE_MULTIPLIER,
    GARDEN_BARED_OPENED_CALLBACK_ID,
    GARDEN_BARED_SECONDS,
    GARDEN_BARED_TIMER_RING,
    GARDEN_REGROW_CALLBACK_ID,
    GARDEN_REGROWN_CALLBACK_ID,
    GARDEN_SEVERANCE_DAMAGE,
    GARDEN_TRICKLE_REGROW_SEC,
    POD_SEED_REACTION_LEAD_SEC,
    SHELL_REDUCTION,
    HEART_SHELL_REDUCTION,
    GARDEN_HEART_ROUND_HOP,
    GARDEN_TRICKLE_RULE_ID,
    GARDEN_NODE_RENDER_OPTIONS,
    gardenNodeLook,
    GARDEN_GROWTH,
    GARDEN_WILD_HIT_RULE,
    DRINK_LIGHT_ABILITY_ID,
    GLOAM_LILY_HP,
    SNAPJAW_HP,
    SNAPJAW_STEM_JOIN,
    SNAPJAW_LEASH_BEYOND_SPOT_PX,
    NIGHTBLOOM_PRIMARY,
    NIGHTBLOOM_SECONDARY,
} from '../../../card_defs/16_enemy_garden_heart/gardenHeartConstants';
import { GARDEN_HEART_MAX_HP, GARDEN_HEART_PHASES } from '../../../card_defs/16_enemy_garden_heart/gardenHeartPhases';
import { BOARD_MOVE_ABILITY_ID } from '../../../card_defs/18_enemy_chess/chessConstants';

/**
 * Defines the spawn animation played when a unit of this type enters the field via darknessSpawn.
 * Duration drives spawnTimer; all other animation parameters live here, not on Unit.
 */
export type SpawnAnimationDef =
    | { type: 'darkVortex'; duration: number }
    | { type: 'burstRise'; duration: number; riseHeight?: number };

type HpBarSize = 'large' | 'small' | 'hidden';

/** Top of the unit's world health bar, in its visual's local space (the bar sits above the body). */
export function getHpBarTopY(unit: Unit): number {
    return getHpBarSize(unit) === 'large' ? -unit.radius - 14 : -unit.radius - 8;
}

function getHpBarSize(unit: Unit): HpBarSize {
    // Intangible units (spirits, reflections) take no damage, so they get no bar and no name label.
    if (hidesWorldHpBar(unit) || isIntangibleCharacter(unit.characterId)) return 'hidden';
    if (unit.teamId === 'player') return 'large';
    return 'small';
}

/** Optional crowd-control tuning merged onto units at spawn (see `applyCombatCrowdControlProfile`). */
export type UnitCombatCcDef = {
    ccDurationResistPct?: Partial<Record<CcResistKey, number>>;
    ccDurationFlatSec?: Partial<Record<CcResistKey, number>>;
    hardCcArmourFloor?: number;
    chainCcResist?: number;
    chainCcDecayRounds?: number;
    /**
     * How much the per-break chain increment grows after each landed break. Default 1 (+1, +2, +3...);
     * 0 = every break adds a flat +1 CC resistance.
     */
    chainCcStackGrowth?: number;
    /** Fixed stun duration (seconds) applied when CC armour breaks. Overrides the incoming hit's duration. */
    ccArmourBreakStunDuration?: number;
    /** Subtracts from the incoming knockback tier before CC armour is checked. Default 0. */
    knockbackResistance?: number;
};

/** Color for non-player allied units (pets, summoned NPCs). */
const ALLY_PET_GLOW_COLOR = 0x3b82f6; // blue-500
/** Color for allied player-controlled units. */
const ALLY_PLAYER_GLOW_COLOR = 0x9ca3af; // gray-400
/** Color for enemy unit glows. */
export const ENEMY_GLOW_COLOR = 0xef4444; // red-500
/** Color for nature-faction unit glows. */
const NATURE_GLOW_COLOR = 0x22c55e; // green-500
/** Glow radius around units. */
export const GLOW_RADIUS = 6;
/** Scale of character sprite relative to hitbox diameter (1 = same size). */
export const CHARACTER_SPRITE_SCALE = 0.85;

/** Context passed to unit def when creating a visual. */
export interface IUnitRenderContext {
    /** Team ID used to determine friend/foe glow colors. */
    localTeamId: TeamId;
    /** Get a cached character texture by character ID (e.g. 'slime' for the slime unit). */
    getCharacterTexture(characterId: string): Texture | null;
    /** Preloaded portrait texture for player units (portrait ID from campaign). */
    getPlayerPortraitTexture(portraitId: string): Texture | null;
}

/** Unit definition: responsible for drawing one unit type. */
export interface IUnitDef {
    /** Create the Pixi container for this unit (glow, body, label, HP bar placeholders). */
    createVisual(unit: Unit, context: IUnitRenderContext): Container;
}

/** Single runtime ID for all player-controlled battle units. */
export type PlayerUnitDefId = 'player';

/** Enemy unit character IDs. */
export type EnemyUnitId =
    | 'slime'
    | 'dark_wolf'
    | 'alpha_wolf'
    | 'boar'
    | 'thornbinder'
    | 'swarmling'
    | 'displacer_spirit'
    | 'displacer_clone'
    | 'lanternite'
    | 'lanternite_nest'
    | 'lanternite_bound'
    | 'swarm_nest'
    | 'dog'
    | 'spirit_clone'
    | 'target_dummy'
    | 'husk'
    | 'iron_warden'
    | 'head_warden'
    | 'court_magician'
    | 'court_magician_sealed'
    | 'court_crystal'
    | 'familiar_raven'
    | 'familiar_raven_reflection'
    | 'pod_seed'
    | 'garden_heart'
    | 'thornspitter'
    | 'pod_mortar'
    | 'hive_gourd'
    | 'creeper'
    | 'snapjaw'
    | 'gloam_lily'
    | 'chess_pawn'
    | 'chess_knight'
    | 'chess_bishop'
    | 'chess_rook'
    | 'chess_queen'
    | 'chess_king'
    | 'jailor'
    | 'jailor_on_rounds'
    | 'gaol_stake'
    | 'cell_rat'
    | 'fallen_king'
    | 'fallen_king_last'
    | 'king_ghost'
    | 'torn_shadow';
export type UnitDefId = PlayerUnitDefId | EnemyUnitId;

/**
 * Narrative / VFX hint for enemy categorization (see writing-style-enemies skill).
 * Set on every enemy unit def when the category is clear; if ambiguous, prompt the user before locking copy or visuals.
 */
export type CreatureType = 'dark_creature' | 'beast' | 'nature';

/** Serialized on units; all players share baseline stats from UNIT_DEFS.player. */
export const PLAYER_CHARACTER_ID: PlayerUnitDefId = 'player';

/**
 * Per-character static definition. Properties here are universal for all units of that characterId.
 * Add a property here (not on Unit) when its value is the same for every spawn of a given character type.
 * Expose it via a typed accessor function and a getter on Unit (see `knockbackResistance` for the pattern).
 */
/**
 * A spirit-like presentation: the sprite is drawn with additive blending and tinted, so its light parts
 * glow in `tint` and its black parts drop out, over a body disc that is only partly opaque. Made for
 * white-on-black sprites (such as the dog). See `presets` below.
 */
export interface SpectralSpriteDef {
    /** Colour the sprite's white parts glow in. */
    tint: number;
    bodyColor: number;
    /** Opacity of the body disc under the silhouette (0..1). */
    bodyAlpha: number;
}

/** A theme's spectral look: a silhouette in its lighter colour over a translucent body in its darker one. */
export function themedSpectralSprite(themeId: string, bodyAlpha = 0.55): SpectralSpriteDef {
    const { light, dark } = themeGlowPair(getThemeById(themeId));
    return { tint: light, bodyColor: dark, bodyAlpha };
}

/**
 * How far a boss fight has got, for a boss whose health says nothing about it (nobody can hurt it): what the boss bar
 * shows instead of health. Read by `useBossHudPolling`.
 */
export interface BossProgressDef {
    /** A crystal for every light of the battle's nightfall director: not lit yet, burning, or taken by the dark. */
    source: 'nightfallLights';
    /** What they are, for screen readers, e.g. "Crystals". */
    label: string;
}

/**
 * A long shadow on the floor in the shape of a crowned figure, drawn beneath the body. It points at the dark edge
 * (`engine.getDarkEdge`), or straight down while there is none. See `GameRenderer/renderers/longShadowVisual.ts`.
 */
export interface LongShadowDef {
    /** From the unit's centre to the tips of the crown. */
    lengthPx: number;
    color: number;
    rimColor: number;
}

export interface UnitDefEntry {
    bodyColor: number;
    /** Name shown in the Bestiary and other UI. Required for every enemy (see unitDefRegistry.test). */
    displayName?: string;
    /**
     * Text on the unit's in-battle HP bar label instead of its name (only large bars, i.e. player-team units,
     * draw one; shown upper-case like every label). E.g. 'Friend' on bound Lanternites.
     */
    hpBarLabel?: string;
    /** Art URL for icons (Bestiary, timeline). Required for every enemy. Values come from `UNIT_SPRITE_URLS`. */
    sprite?: string;
    /** Draw the character sprite as a glowing silhouette over a translucent body (render-only). */
    spectralSprite?: SpectralSpriteDef;
    /**
     * Render-only particles every unit of this character sheds (e.g. spirit motes). Same shape as
     * `Buff.particleAura`; a buff's aura wins while the buff is on.
     */
    particleAura?: BuffParticleAuraDef;
    /**
     * Always Intangible (a spirit, a reflection): never aimed at or hit, takes no damage, not moved by force,
     * and has no unit collision (crowd spacing and pathing skip it). Feeds `Unit.isIntangible()`.
     */
    intangible?: boolean;
    /**
     * Skip summoning sickness: units of this character may start casts the moment they spawn (e.g. clones that
     * echo a cast made the same instant). See `units/summoningSickness.ts`.
     */
    noSummoningSickness?: boolean;
    /**
     * Can't walk while any cast is winding up or active (its cooldown frees it), whether or not the ability
     * declares a movement lock of its own. Read by `getUnitEffectiveSpeed`; dashes and lunges still move it.
     */
    rootedWhileCasting?: boolean;
    /**
     * Draw the cast-state ring inside the body: a red ring fills while a cast winds up and strikes, then a
     * thinner pale-red ring drains over its cooldown; no ring when ready. See `units/castStateRing.ts`.
     */
    castStateRing?: boolean;
    /**
     * Bestiary listing. Every enemy needs one unless `hidden: true`. The section comes from
     * `creatureType` (dark_creature -> Dark Creatures, beast/nature -> Beasts, otherwise Other).
     */
    bestiary?: { abilityIds: string[]; hidden?: boolean };
    /** Light Hate keyword parameters; absent = not weakened by light. */
    lightHate?: LightHateDef;
    /** Base spawn template used by wave/continuous spawns (`LevelEventManager`); absent = not spawnable by characterId. */
    baseSpawn?: EnemySpawnDef;
    characterSpriteKey?: string;
    hp?: number;
    speed?: number;
    /** Size category; radius derived from UNIT_SIZE_MAP. Overrides radius if both set. */
    size?: UnitSize;
    radius?: number;
    stamina?: number;
    stackSize?: number;
    perceptionRange?: number;
    /**
     * Baseline senses (vision, hearing, tremorsense) for team perception. Absent = `DEFAULT_UNIT_SENSES`.
     * Instance and buff grants merge on top (see `game/visibility/senses.ts`). Presentation-only: AI still
     * uses `perceptionRange`.
     */
    senses?: SenseProfile;
    /** Hunter AI (`alphaWolfBoss` tree) locks onto one random visible enemy as prey and keeps chasing it, instead of attacking the first enemy in sight. */
    huntsSinglePrey?: boolean;
    onDeathVisualEffects?: VisualEffectDef[];
    /**
     * Leaves a corpse where it dies (see `units/corpses.ts`). Default false. Ignored for `creatureType:
     * 'dark_creature'`: the darkness takes its own back.
     */
    leavesCorpse?: boolean;
    /** Its corpse comes back when an ally player stands by it (see `units/proximityRevive.ts`). Needs `leavesCorpse`. */
    proximityRevive?: ProximityReviveDef;
    /**
     * Components this character carries (see `units/components/unitComponent.ts`): per-unit state slices that
     * serialize themselves and may hook tick, round milestones and death. Build entries with `componentSpec`.
     * Death behaviour that is not a visual effect belongs in a component's `onDeath` hook.
     */
    components?: UnitComponentSpec<any, any>[];
    /**
     * Per-hit flat damage reductions every spawn of this character starts with (see `units/flatDamageReduction.ts`).
     * Copied onto the unit at construction and serialized with it, so a restored unit keeps them.
     */
    flatDamageReductions?: readonly FlatDamageReduction[];
    /**
     * Conditional damage-taken multipliers every spawn of this character starts with (see
     * `units/flatDamageReduction.ts`): e.g. `{ multiplier: 1.5, condition: 'noLivingChildren' }`. Copied onto the unit
     * and serialized with it.
     */
    damageTakenMultipliers?: readonly DamageTakenMultiplier[];
    /**
     * Def-level render options (plated shell look, burrow colours; see `units/unitRenderOptions.ts`). Pure data the
     * renderer reads; the engine never does.
     */
    renderOptions?: UnitRenderOptions;
    /** Cinematic death (pause → animation → resume), e.g. bosses. Replaces onDeathVisualEffects. */
    deathSequence?: DeathSequenceDef;
    /** Darkness vs natural beast; drives expectations for death/damage presentation and copy. */
    creatureType?: CreatureType;
    /** What wakes this unit when it runs the `sentryPatrol` AI tree. Omit for the tree default (hurt + sight). */
    sentryWakeOn?: readonly SentryWakeTrigger[];
    /** Short flavor text for battle UI (e.g. timeline hover). */
    uiDescription?: string;
    combatCc?: UnitCombatCcDef;
    /**
     * Ordered, one-way phases (boss phases, elite enrages) for units of this character type; work on any unit, not
     * only bosses. State lives in the serialized `phase` unit component, attached automatically (see
     * `getUnitComponentSpecs`). A plain enrage is `[enragePreset(threshold)]`. See `units/components/phaseDef.ts`.
     */
    phases?: UnitPhaseDef[];
    /** Max unit objects of this type that can share one tile (tile-space share = 1/maxPerTile per object).
     *  undefined = exempt from the occupancy system entirely. */
    maxPerTile?: number;
    /** It comes at whoever it chases in a curve instead of a straight line. See `units/approachArc.ts`. */
    approachArc?: ApproachArc;
    /** Z-index-like shove priority. A unit can enter cells occupied by units with strictly lower priority,
     *  displacing them reactively. undefined = cannot shove. */
    shovePriority?: number;
    /** Spawn animation played when this unit enters via darknessSpawn. Absent = default dark vortex (0.5 s). */
    spawnDef?: SpawnAnimationDef;
    /** Opts this character into `MapNetworkManager`'s per-tick node membership tracking.
     *  undefined/false = invisible to the network, exactly like unmanaged units and `CellOccupancyManager`. */
    participatesInMapNetwork?: boolean;
    /** Static tags every spawn of this character type carries (e.g. `UnitTag.Structure`). Merged
     *  with any per-spawn `SpawnDefinition.unitTags` at construction time in
     *  `createUnitFromSpawnConfig` — additive only, never removes a tag a spawn config also sets. */
    tags?: UnitTag[];
    /**
     * Resources attached to every spawn of this character, with their starting `current` value
     * (e.g. `{ super: 2 }` for the Displacer Spirit). Applied in `createUnitFromSpawnConfig`.
     */
    startingResources?: Partial<Record<'super', number>>;
    /**
     * One-time damage a unit that cannot be pushed out of a wall (`UnitTag.Structure`) takes when
     * rock rises on its tile. Instead of being slingshotted out (or bouncing for repeated wall
     * damage), the structure shatters the rock (it becomes rubble) and takes this damage once.
     * Defaults to `DEFAULT_STRUCTURE_TERRAIN_CRUSH_DAMAGE`. See `unitWallUnstick.ts`.
     */
    terrainCrushDamage?: number;
    /**
     * CrowdSpacing mass override (mass resolver only). Absent = mass from the unit's size tier
     * (`CROWD_MASS_BY_SIZE`). The `Boss` multiplier still applies on top. See `game/crowdSpacing/mass/crowdMass.ts`.
     */
    crowdMass?: number;
    /**
     * Characters this one walks through: CrowdSpacing never pushes the pair apart nor counts it as a bump. Declaring
     * it on one side is enough. Both still collide with everyone else. See `canCrowdSpacingPairCollide`.
     */
    crowdPassThrough?: readonly UnitDefId[];
    /**
     * Display-only wiggle radius (px). When set, the renderer eases the unit's sprite around a
     * random point within this radius. Purely local presentation: never touches engine state.
     */
    displayWiggleRadius?: number;
    /**
     * Display-only fade-in (wall-time ms) when this unit first appears on screen, e.g. a conjured decoy.
     * Never touches engine state. A running fade can also be started with the `unit_fade_in` event.
     */
    appearFadeInMs?: number;
    /**
     * Display-only opacity (0..1) the whole unit is drawn at, e.g. a translucent illusion. Multiplies the
     * renderer's other fades. Default 1.
     */
    displayAlpha?: number;
    /**
     * A landmark: enemies of this character are always seen, whatever darkness, walls or range say, and are not
     * drawn fainter in the dark. Display-only; the special-tile field of the same name does this for tiles.
     */
    visibleInDarkness?: boolean;
    /**
     * This character belongs to a master of another character type on its team (e.g. the Court
     * Magician's crystals). Its master's abilities find it with `getBoundUnits`, and the `boundFixture`
     * AI tree despawns it once no master of that type is alive. See `units/boundUnits.ts`.
     */
    boundToCharacterId?: string;
    /**
     * This character counts as a living master of that character id for its team's bound units, so they
     * don't fade while it is alive. See `units/boundUnits.ts`.
     */
    standsInFor?: string;
    /** Health ignores the number of players (no player-count multiplier). See `units/enemyHealthScaling.ts`. */
    fixedHealth?: boolean;
    /**
     * Health added per player instead of the player-count multiplier: a spawn has `hp + healthPerPlayer * players`.
     * See `units/enemyHealthScaling.ts`.
     */
    healthPerPlayer?: number;
    /**
     * Who a hunting unit goes for first: enemies with a chain on them (`chainBind`), then the nearest. It leaves
     * whoever it is chasing the moment somebody is chained. `'tornShadow'`: shadows cut loose (`game/tornShadows/`),
     * which it bites instead of fighting. Default: the nearest, until that one is gone.
     */
    prefersPrey?: 'chained' | 'tornShadow';
    /** Attacks a unit on the `scriptedBoss` AI tree works through, per phase. See `unitAI/scriptedBoss/attackScript.ts`. */
    attackScript?: AttackScriptDef;
    /** Lights on the boss bar in place of health and crowd-control armour. See {@link BossProgressDef}. */
    bossProgress?: BossProgressDef;
    /** Display-only long shadow. See {@link LongShadowDef}. */
    longShadow?: LongShadowDef;
}


/** A chess piece breaking: its body shudders and wipes away while obsidian chips scatter. */
const CHESS_PIECE_DEATH_VFX: VisualEffectDef[] = [
    { type: 'remnant', duration: 0.45, dissolve: 'wipe', shakeAmplitudePx: 2.5, shakeAmplitudeEndPx: 0.5, corruptionTint: false },
    { type: 'particleRing', imageKey: 'rockChip', count: 7 },
    { type: 'particleRing', imageKey: 'darkBlob', count: 3 },
];

/** The heavy pieces: a light shove only shakes them. */
const HEAVY_CHESS_PIECE: Pick<UnitDefEntry, 'combatCc'> = { combatCc: { knockbackResistance: 1 } };

/**
 * Shared shape of the chess army's defs (`game/boardPieces/`): animated obsidian pieces that never walk (`speed: 0`)
 * and move only square to square through the `boardPiece` component. `GridBound`: a push moves them
 * whole squares, so they always stand on a cell centre; every radius stays under half a cell. Walking units go round them
 * (`CrowdSpacingAnchor`). The heavy ones (rook, queen, king) take `knockbackResistance`.
 */
function chessPieceDef(
    moveset: BoardMovesetId,
    def: Pick<UnitDefEntry, 'displayName' | 'baseSpawn' | 'hp' | 'uiDescription' | 'combatCc'> & { size?: UnitSize; radius?: number },
    special?: Pick<BoardPieceOptions, 'lastStand' | 'promotesTo'>,
): UnitDefEntry {
    const spriteKey = `chess_${moveset}` as const;
    return {
        bodyColor: 0x1a1024,
        sprite: UNIT_SPRITE_URLS[spriteKey],
        characterSpriteKey: spriteKey,
        bestiary: { abilityIds: [BOARD_MOVE_ABILITY_ID] },
        speed: 0,
        stamina: 1,
        perceptionRange: 520,
        creatureType: 'dark_creature',
        tags: [UnitTag.GridBound, UnitTag.CrowdSpacingAnchor, UnitTag.BoardPiece],
        components: [
            componentSpec(BOARD_PIECE_COMPONENT, {
                moveset,
                moveAbilityId: BOARD_MOVE_ABILITY_ID,
                ...special,
            }),
        ],
        onDeathVisualEffects: CHESS_PIECE_DEATH_VFX,
        ...def,
    };
}

/**
 * The Wardens (`card_defs/12_enemy_warden/`): the Jailor's lesser cousins, and like him no creatures of the dark. They
 * share the chain flick and the call; their own attacks are in their scripts.
 */
function wardenDef(
    characterId: 'iron_warden' | 'head_warden',
    def: Pick<UnitDefEntry, 'displayName' | 'hp' | 'healthPerPlayer' | 'speed' | 'attackScript' | 'uiDescription'> & {
        baseSpawn: EnemySpawnDef;
    },
): UnitDefEntry {
    return {
        bodyColor: 0x3b3f46,
        sprite: UNIT_SPRITE_URLS[characterId],
        characterSpriteKey: characterId,
        bestiary: { abilityIds: [...def.baseSpawn.abilities] },
        size: 'Large',
        stamina: 2,
        perceptionRange: 320,
        // Elites in plate: shoves do not move them and a stun wears off sooner, but it does stop them.
        combatCc: {
            ccDurationResistPct: { ALL: 0.3 },
            knockbackResistance: 1,
        },
        tags: [UnitTag.CrowdSpacingAnchor],
        components: [
            // Calls the husks once, at half health.
            componentSpec(HP_STEP_COMPONENT, {
                triggers: [{ id: 'call', atHpFractions: [WARDEN_CALL_AT], abilityId: WARDEN_CALL_ID, showOnHpBar: true }],
            }),
            // The chain flick on whoever stays beside him.
            componentSpec(PROXIMITY_CAST_COMPONENT, {
                triggers: [
                    {
                        id: 'flick',
                        abilityId: WARDEN_FLICK_ID,
                        radiusPx: WARDEN_FLICK.radius,
                        lingerSec: WARDEN_FLICK.lingerSec,
                        everySec: WARDEN_FLICK.everySec,
                    },
                ],
            }),
        ],
        // He wipes away from the top and his chain falls apart.
        onDeathVisualEffects: [
            {
                type: 'remnant',
                duration: 0.8,
                dissolve: 'wipe',
                shakeAmplitudePx: 1.5,
                shakeAmplitudeEndPx: 0,
                corruptionTint: false,
            },
            { type: 'effect', effectType: 'ChainBreak', duration: 0.6 },
        ],
        ...def,
    };
}

/** How long the Jailor stands untouchable as a new phase begins (tick seconds). */
const JAILOR_PHASE_BANNER_SEC = 1.5;

function jailorPhase(id: string, label: string, threshold: number, banner: string): UnitPhaseDef {
    return {
        id,
        label,
        enterWhen: { kind: 'health_below_percent', threshold },
        clampHitAtThreshold: true,
        transition: {
            kind: 'none',
            durationSeconds: JAILOR_PHASE_BANNER_SEC,
            invulnerableSeconds: JAILOR_PHASE_BANNER_SEC,
            banner,
        },
    };
}

/** He sinks to his knees (the sprite wipes away from the top) and his chains fall apart. */
const JAILOR_DEATH_SEQUENCE: DeathSequenceDef = {
    pauseSeconds: 3.2,
    pauseReason: 'jailor_death',
    remnant: {
        duration: 2.4,
        shakeFrequencyHz: 4,
        shakeAmplitudePx: 1.5,
        shakeAmplitudeEndPx: 0,
        dissolve: 'wipe',
        sizePx: 60,
        corruptionTint: false,
    },
    visualEffects: [{ type: 'effect', effectType: 'ChainBreak', duration: 0.7 }],
};

/** He comes apart from the crown down, like a shadow when the light comes on. */
const FALLEN_KING_DEATH_SEQUENCE: DeathSequenceDef = {
    pauseSeconds: 3.4,
    pauseReason: 'king_death',
    remnant: {
        duration: 2.8,
        shakeFrequencyHz: 5,
        shakeAmplitudePx: 1.5,
        shakeAmplitudeEndPx: 0,
        dissolve: 'wipe',
        sizePx: KING_RADIUS * 2,
        corruptionTint: false,
    },
};

/** The Fallen King, in both halves of his fight. Without `hp`: nobody can target him, and only his mission ends him. */
function fallenKingDef(
    { bestiary, baseSpawn, attackScript, phases }: Required<
        Pick<UnitDefEntry, 'bestiary' | 'baseSpawn' | 'attackScript' | 'phases'>
    >,
): UnitDefEntry {
    return {
        bodyColor: KING_VOID,
        displayName: 'The Fallen King',
        sprite: UNIT_SPRITE_URLS.fallen_king,
        bestiary,
        baseSpawn,
        characterSpriteKey: 'fallen_king',
        fixedHealth: true,
        speed: KING_SPEED,
        radius: KING_RADIUS,
        stamina: 2,
        perceptionRange: 900,
        intangible: true,
        // He stands at the edge of the dark, and nobody should have to look for him.
        visibleInDarkness: true,
        tags: [UnitTag.Boss],
        attackScript,
        phases,
        bossProgress: { source: 'nightfallLights', label: 'Crystals' },
        longShadow: { lengthPx: 120, color: KING_VOID, rimColor: 0xc9b3ff },
        renderOptions: { burrow: { leavesNoMarks: true } },
        deathSequence: FALLEN_KING_DEATH_SEQUENCE,
        uiDescription:
            'He keeps to the edge of the dark and drinks the light in front of him. Blades and spells pass through him. Only the altar can end him, and it answers to shadows that come home.',
    };
}

/** Court magic's lighter and darker colours, for the familiar's shouts and its reflection's pulse. */
const COURT_GLOW = themeGlowPair(getThemeById('court_magic'));

const UNIT_DEFS: Record<UnitDefId, UnitDefEntry> = {
    // All player units: baseline stats; portrait defs may override body color and size on the token.
    player: {
        bodyColor: 0x4b5563,
        hp: PLAYER_BASE_HP + PLAYER_FOOD_HP,
        speed: 90,
        size: 'Medium',
        stamina: 2,
        senses: PLAYER_SENSES,
        leavesCorpse: true,
        proximityRevive: PROXIMITY_REVIVE_PRESETS.player(),
        uiDescription: 'Adventurer — stats and abilities from equipment and research.',
    },
    // Enemies
    slime: {
        bodyColor: 0x555555,
        displayName: 'Slime',
        sprite: UNIT_SPRITE_URLS.slime,
        bestiary: { abilityIds: ['0001'] },
        baseSpawn: SLIME,
        characterSpriteKey: 'slime',
        hp: 20,
        speed: 50,
        size: 'Medium',
        stamina: 1,
        perceptionRange: 400,
        creatureType: 'dark_creature',
        onDeathVisualEffects: darkCreatureIconFlashVFX(5),
        uiDescription: 'Gelatinous dark creature that keeps its distance and lobs globs of slime.',
        maxPerTile: 1,
    },
    dark_wolf: {
        bodyColor: 0x1a1a2e,
        displayName: 'Wolf',
        sprite: UNIT_SPRITE_URLS.dark_wolf,
        bestiary: { abilityIds: ['0003'] },
        baseSpawn: ENEMY_DARK_WOLF,
        characterSpriteKey: 'dark_wolf',
        hp: 12,
        speed: 120,
        size: 'Extra Small',
        stamina: 1,
        perceptionRange: 300,
        creatureType: 'dark_creature',
        onDeathVisualEffects: darkCreatureIconFlashVFX(5),
        uiDescription: 'Fast predator that lunges in for a quick bite.',
        maxPerTile: 2,
    },
    alpha_wolf: {
        bodyColor: 0x1a1a2e,
        displayName: 'Alpha Wolf',
        sprite: UNIT_SPRITE_URLS.alpha_wolf,
        bestiary: { abilityIds: ['0005', '0007', '0011', '0012'] },
        baseSpawn: ENEMY_ALPHA_WOLF,
        characterSpriteKey: 'alpha_wolf',
        hp: 173,
        speed: 135,
        size: 'Extra Large',
        stamina: 2,
        perceptionRange: 350,
        huntsSinglePrey: true,
        creatureType: 'dark_creature',
        uiDescription: 'Pack leader with heavy claws and howling support.',
        combatCc: {
            ccDurationResistPct: { ALL: 0.5 },
            hardCcArmourFloor: 2,
            chainCcDecayRounds: 0,
            ccArmourBreakStunDuration: 5,
            knockbackResistance: 2,
        },
        phases: [enragePreset(ALPHA_WOLF_ENRAGE_THRESHOLD)],
        deathSequence: ALPHA_WOLF_DEATH_SEQUENCE,
    },
    boar: {
        bodyColor: 0x4a3728,
        displayName: 'Boar',
        sprite: UNIT_SPRITE_URLS.boar,
        bestiary: { abilityIds: ['0006'] },
        baseSpawn: ENEMY_BOAR,
        characterSpriteKey: 'boar',
        hp: 54,
        speed: 100,
        size: 'Large',
        stamina: 2,
        perceptionRange: 280,
        onDeathVisualEffects: [{ type: 'homingIcons', icons: 'food' }],
        leavesCorpse: true,
        uiDescription: 'Tough charger that bowls through the front line.',
    },
    thornbinder: {
        bodyColor: 0x3d2c4a,
        displayName: 'Thornbinder',
        sprite: UNIT_SPRITE_URLS.thornbinder,
        bestiary: { abilityIds: ['0008', '0022'] },
        baseSpawn: ENEMY_THORNBINDER,
        lightHate: { threshold: DarknessLevel.BRIGHT_LIGHT },
        characterSpriteKey: 'thornbinder',
        hp: 42,
        speed: 34,
        size: 'Large',
        stamina: 1,
        perceptionRange: 380,
        creatureType: 'dark_creature',
        onDeathVisualEffects: darkCreatureIconFlashVFX(5),
        uiDescription:
            'Zone controller — slams bramble into the ground, slowing foes, and lobs thorn bursts while it recovers. Weakens in bright light (Light Hate).',
    },
    swarmling: {
        bodyColor: 0x1a1a2e,
        displayName: 'Swarmling',
        sprite: UNIT_SPRITE_URLS.swarmling,
        bestiary: { abilityIds: ['0013'] },
        baseSpawn: ENEMY_SWARMLING,
        characterSpriteKey: 'swarmling',
        hp: 4,
        speed: 45,
        size: 'Diminutive',
        stamina: 2,
        perceptionRange: 250,
        creatureType: 'dark_creature',
        onDeathVisualEffects: darkCreatureIconFlashVFX(4),
        uiDescription: 'Fast skittering biter — snaps twice per round.',
        maxPerTile: 3,
        spawnDef: { type: 'burstRise', duration: 0.6, riseHeight: 24 },
        participatesInMapNetwork: true,
        components: [componentSpec(SWARM_COMPONENT, { role: 'swarmling' })],
    },
    displacer_spirit: {
        bodyColor: 0x1e3a5f,
        displayName: 'Displacer Spirit',
        sprite: UNIT_SPRITE_URLS.displacer_spirit,
        bestiary: { abilityIds: ['0017', '0018', '0019', '0021'] },
        characterSpriteKey: 'displacer_spirit',
        hp: DISPLACER_SPIRIT_MAX_HP,
        // Slime is 50; a bit above that (no ghost unit def exists yet — see mission notes).
        speed: 65,
        size: 'Small',
        stamina: 1,
        perceptionRange: 400,
        creatureType: 'dark_creature',
        deathSequence: DISPLACER_SPIRIT_DEATH_SEQUENCE,
        uiDescription:
            'Boss spirit that hurls long-flying bolts, eats light to explode, and conjures wiggling decoys.',
        maxPerTile: 1,
        startingResources: { super: 2 },
        displayWiggleRadius: 5,
        combatCc: {
            hardCcArmourFloor: 3,
            ccArmourBreakStunDuration: DISPLACER_EXPOSED_DURATION_SEC,
            knockbackResistance: 2,
            ccDurationResistPct: { ALL: 0.5 },
            chainCcStackGrowth: 0,
        },
        // Four phases sized by DISPLACER_PHASE_HEALTH_SHARES. The last one is the enrage (bigger decoys, a
        // double-tap bolt, a denser light-eater ring) and recovers Light Eater and Phantom Decoy, cast at once off schedule.
        phases: DISPLACER_PHASES,
    },
    displacer_clone: {
        bodyColor: 0x1e3a5f,
        displayName: 'Displacer Clone',
        sprite: UNIT_SPRITE_URLS.displacer_spirit,
        bestiary: { abilityIds: ['0017'] },
        // Same sprite and size as the Displacer Spirit.
        characterSpriteKey: 'displacer_spirit',
        hp: DISPLACER_CLONE_HP,
        speed: 65,
        size: 'Small',
        stamina: 1,
        perceptionRange: 400,
        creatureType: 'dark_creature',
        onDeathVisualEffects: darkCreatureIconFlashVFX(5),
        uiDescription: 'Illusory copy of the Displacer Spirit. Mimics its bolts; fragile.',
        maxPerTile: 1,
        tags: [UnitTag.Clone],
        displayWiggleRadius: 5,
        // Decoys fade in quickly as they are conjured (display only, wall time).
        appearFadeInMs: DISPLACER_FADE_IN_MS,
        // Bolts are echoed from the boss the instant a clone is conjured.
        noSummoningSickness: true,
    },
    lanternite: {
        bodyColor: 0x34d399,
        displayName: 'Lanternite',
        sprite: UNIT_SPRITE_URLS.lanternite,
        bestiary: { abilityIds: ['0010'] },
        baseSpawn: ALLY_LANTERNITE,
        characterSpriteKey: 'lanternite',
        hp: 20,
        speed: 70,
        size: 'Extra Small',
        stamina: 1,
        perceptionRange: 260,
        creatureType: 'nature',
        components: [componentSpec(LANTERNITE_COMPONENT, { role: 'creature' })],
        crowdPassThrough: [PLAYER_CHARACTER_ID],
        leavesCorpse: true,
        uiDescription:
            'Lantern-bearing creature — strikes once each quarter round and wanders patrol routes beside its nest.',
        participatesInMapNetwork: true,
    },
    lanternite_nest: {
        bodyColor: 0x065f46,
        displayName: 'Lanternite Nest',
        sprite: UNIT_SPRITE_URLS.lanternite_nest,
        bestiary: { abilityIds: ['0014'] },
        characterSpriteKey: 'curling_vines',
        hp: 16, // playtest: -20% (was 20)
        speed: 0,
        size: 'Extra Large',
        stamina: 1,
        perceptionRange: 0,
        creatureType: 'nature',
        uiDescription:
            'Living nursery — births lantern scouts on a rhythm; needs protection when stirred.',
        participatesInMapNetwork: true,
        tags: [UnitTag.Structure],
        components: [componentSpec(LANTERNITE_COMPONENT, { role: 'nest' })],
    },
    /**
     * A Lanternite bound to a Light caster by Word: Command (pet def `lanternite`). The wild Lanternite's body
     * without its family component: no Soul Sap, no nest, no map network. Not intangible, so the
     * darkness can target and kill it (Word: Command shields it instead).
     */
    lanternite_bound: {
        bodyColor: 0x34d399,
        displayName: 'Bound Lanternite',
        hpBarLabel: 'Friend',
        sprite: UNIT_SPRITE_URLS.lanternite,
        bestiary: { abilityIds: ['0010'], hidden: true },
        characterSpriteKey: 'lanternite',
        hp: 20,
        // Quick enough to keep its place behind a walking caster.
        speed: 110,
        size: 'Extra Small',
        stamina: 1,
        perceptionRange: 260,
        creatureType: 'nature',
        crowdPassThrough: [PLAYER_CHARACTER_ID],
        leavesCorpse: true,
        uiDescription: 'A Lanternite bound by a word of light — trails its caster and strikes once each quarter round.',
    },
    swarm_nest: {
        bodyColor: 0x3d0000,
        displayName: 'Swarm Nest',
        sprite: UNIT_SPRITE_URLS.swarm_nest,
        bestiary: { abilityIds: [] },
        characterSpriteKey: 'lanternite_nest',
        hp: 80, // playtest: -20% (was 100)
        speed: 0,
        size: 'Extra Large',
        stamina: 1,
        perceptionRange: 0,
        creatureType: 'dark_creature',
        onDeathVisualEffects: darkCreatureParticleBurstVFX(5),
        uiDescription: 'Swarm Nest — spawns skittering swarmlings that seek out other nest sites.',
        participatesInMapNetwork: true,
        tags: [UnitTag.Structure],
        components: [componentSpec(SWARM_COMPONENT, { role: 'nest' })],
    },
    dog: {
        // The spirit animal (Command Core): a tiny glowing dog shedding Command-theme motes.
        bodyColor: themeGlowPair(getThemeById('command')).dark,
        displayName: 'Spirit Dog',
        sprite: UNIT_SPRITE_URLS.dog,
        spectralSprite: themedSpectralSprite('command'),
        particleAura: BUFF_PARTICLE_AURA_PRESETS.spiritMotes(),
        intangible: true,
        rootedWhileCasting: true,
        castStateRing: true,
        bestiary: { abilityIds: ['0701'] },
        characterSpriteKey: 'dog',
        hp: 48,
        speed: 140,
        size: 'Tiny',
        stamina: 2,
        perceptionRange: 250,
        creatureType: 'beast',
        uiDescription: 'Spirit animal — a loyal hound of light that fights close to its master, biting enemies that stray too near.',
    },
    /** Displacement Strike's short-lived copy of the spirit dog: the dog's body, drawn translucent. */
    spirit_clone: {
        bodyColor: themeGlowPair(getThemeById('command')).dark,
        displayName: 'Spirit Clone',
        sprite: UNIT_SPRITE_URLS.dog,
        spectralSprite: themedSpectralSprite('command'),
        particleAura: BUFF_PARTICLE_AURA_PRESETS.spiritMotes(),
        intangible: true,
        rootedWhileCasting: true,
        castStateRing: true,
        bestiary: { abilityIds: ['0701'], hidden: true },
        characterSpriteKey: 'dog',
        hp: 48,
        speed: 140,
        size: 'Tiny',
        stamina: 2,
        perceptionRange: 250,
        creatureType: 'beast',
        tags: [UnitTag.Clone],
        displayAlpha: 0.55,
        appearFadeInMs: 200,
        // Illusions fade out where they stood (expiry or a killing blow) instead of a death effect.
        onDeathVisualEffects: [{
            type: 'remnant',
            duration: 0.35,
            dissolve: 'fade',
            shakeAmplitudePx: 0,
            startAlpha: 0.55,
            corruptionTint: false,
        }],
        uiDescription: 'An illusory copy of the spirit dog that hunts on its own for a few seconds.',
    },
    /**
     * Test and Ability Test stand-in: the dog's old solid body (Small, targetable, collides). Fixtures use
     * this instead of the dog so they do not follow the spirit animal's def (Tiny, intangible).
     */
    target_dummy: {
        bodyColor: 0x8a5a2b,
        displayName: 'Target Dummy',
        sprite: UNIT_SPRITE_URLS.dog,
        bestiary: { abilityIds: [], hidden: true },
        characterSpriteKey: 'dog',
        hp: 48,
        speed: 140,
        size: 'Small',
        stamina: 2,
        perceptionRange: 250,
        creatureType: 'beast',
        uiDescription: 'A stand-in creature for ability tests.',
    },
    husk: {
        bodyColor: 0x4a5236,
        displayName: 'Husk',
        sprite: UNIT_SPRITE_URLS.husk,
        bestiary: { abilityIds: ['1101', '1102', '1103'] },
        baseSpawn: ENEMY_HUSK,
        characterSpriteKey: 'husk',
        hp: 42,
        speed: 40,
        size: 'Large',
        stamina: 1,
        perceptionRange: 300,
        creatureType: 'dark_creature',
        // Oblivious on patrol: only being hurt, bumped into or pushed wakes a Husk.
        sentryWakeOn: ['hurt', 'bump', 'push'],
        onDeathVisualEffects: darkCreatureParticleBurstVFX(5),
        uiDescription:
            'Hollowed former resident of the castle — slow and hard to put down, it trails a cloud of choking miasma wherever it walks.',
    },
    iron_warden: wardenDef('iron_warden', {
        displayName: 'Iron Warden',
        baseSpawn: ENEMY_IRON_WARDEN,
        hp: WARDEN_BASE_HP,
        healthPerPlayer: WARDEN_HP_PER_PLAYER,
        speed: WARDEN_SPEED,
        attackScript: WARDEN_ATTACK_SCRIPT,
        uiDescription:
            'A gaoler of the prison wing. Chains whoever is farthest from him, then strikes along the chain and slams. Pillars stop his chain. At half health he calls the husks from their cells.',
    }),
    head_warden: wardenDef('head_warden', {
        displayName: 'Head Warden',
        baseSpawn: ENEMY_HEAD_WARDEN,
        hp: HEAD_WARDEN_BASE_HP,
        healthPerPlayer: HEAD_WARDEN_HP_PER_PLAYER,
        speed: HEAD_WARDEN_SPEED,
        attackScript: HEAD_WARDEN_ATTACK_SCRIPT,
        uiDescription:
            'Keeper of the keys to the cell block. His chain is longer than an Iron Warden\'s and holds for longer, and he strikes along it twice before it lets go. Break the stake, or stand clear of the line. At half health he calls the husks from their cells.',
    }),
    court_magician: {
        bodyColor: 0x3b0764,
        displayName: 'Court Magician',
        sprite: UNIT_SPRITE_URLS.court_magician,
        bestiary: { abilityIds: ['1405', '1406', '1407', '1490'] },
        baseSpawn: ENEMY_COURT_MAGICIAN,
        characterSpriteKey: 'court_magician',
        hp: COURT_MAGICIAN_HP,
        // Barely walks, on purpose: the party can catch him, and Blink is how he gets away.
        speed: 22,
        size: 'Medium',
        stamina: 2,
        perceptionRange: 520,
        creatureType: 'dark_creature',
        deathSequence: DISPLACER_SPIRIT_DEATH_SEQUENCE,
        // Enraged: denser Crystal Bursts, and the Crystal Laser super
        // (which announces itself with an action title when it stops time).
        phases: [enragePreset(COURT_MAGICIAN_ENRAGE_THRESHOLD)],
        // Mirror Swap (1406) every 10% of max HP lost; held while the Crystal Laser (1490) wall is up.
        components: [
            componentSpec(HP_STEP_COMPONENT, {
                triggers: [
                    // Conjure Crystal (1407) first, so a swap in the same tick can pick the new crystal.
                    {
                        id: 'conjureCrystal',
                        atHpFractions: COURT_CRYSTAL_CONJURE_AT,
                        abilityId: '1407',
                        showOnHpBar: true,
                        castPerStep: true,
                    },
                    {
                        id: 'mirrorSwap',
                        stepFraction: COURT_MAGICIAN_SWAP_HP_STEP,
                        abilityId: '1406',
                        deferWhileCasting: ['1490'],
                    },
                ],
            }),
        ],
        // The next Mirror Swap is armed; the film forms again after each one.
        renderOptions: { stepShield: COURT_MAGICIAN_SWAP_SHIELD },
        uiDescription:
            'The castle\'s last illusionist. Fights through his dark crystals, ordering one after another to leap at you, ram you or burst into shards, faster the closer he is to defeat, and blinks away when cornered. Every tenth of his health lost, he swaps places with a crystal; the shimmer around him shows the next swap is ready.',
    },
    /** The magician bound in his circle: scenery with a body. Keeps his crystals alive (`standsInFor`). */
    court_magician_sealed: {
        bodyColor: 0x3b0764,
        displayName: 'Bound Figure', // TODO(story)
        sprite: UNIT_SPRITE_URLS.court_magician,
        bestiary: { abilityIds: [], hidden: true },
        characterSpriteKey: 'court_magician',
        hp: COURT_MAGICIAN_HP,
        fixedHealth: true,
        speed: 0,
        size: 'Medium',
        stamina: 1,
        perceptionRange: 0,
        creatureType: 'dark_creature',
        intangible: true,
        displayAlpha: 0.55,
        visibleInDarkness: true,
        // A structure is never pushed out of ground it cannot walk on (he stands on sealed floor).
        tags: [UnitTag.Structure],
        standsInFor: 'court_magician',
        renderOptions: { anchorChains: { count: 4, radiusPx: 180, brokenVariable: SEALED_MAGICIAN_BROKEN_VARIABLE } },
        uiDescription: 'Chained at the heart of his own circle. Nothing reaches him there.', // TODO(story)
    },
    court_crystal: {
        bodyColor: 0x3b0764,
        displayName: 'Dark Crystal',
        sprite: UNIT_SPRITE_URLS.court_crystal,
        bestiary: { abilityIds: ['1404', '1408', '1409'] },
        characterSpriteKey: 'court_crystal',
        hp: 1,
        speed: 0,
        size: 'Tiny',
        stamina: 1,
        perceptionRange: 0,
        creatureType: 'dark_creature',
        // Invincible fixture: hits land on it but never hurt it. A structure, so nothing pushes it; it moves only when the magician moves it.
        tags: [UnitTag.Invincible, UnitTag.Structure],
        boundToCharacterId: 'court_magician',
        renderOptions: { castTint: COURT_CRYSTAL_CAST_TINT },
        onDeathVisualEffects: darkCreatureParticleBurstVFX(3),
        uiDescription: 'A shard of the Court Magician\'s focus. It cannot be harmed, and shatters when he falls.',
    },
    familiar_raven: {
        bodyColor: 0x1e1030,
        displayName: 'Twisted Raven',
        sprite: UNIT_SPRITE_URLS.raven,
        bestiary: { abilityIds: ['1410'] },
        baseSpawn: ENEMY_FAMILIAR_RAVEN,
        characterSpriteKey: 'raven',
        hp: 4,
        fixedHealth: true,
        speed: 95,
        size: 'Small',
        stamina: 1,
        perceptionRange: 400,
        creatureType: 'dark_creature',
        tags: [UnitTag.CcImmune, UnitTag.BleedImmune],
        flatDamageReductions: [ONE_DAMAGE_PER_HIT],
        components: [
            componentSpec(REFLECTION_COMPONENT, {
                reflectionCharacterId: 'familiar_raven_reflection',
                offsetTiles: 2,
                pulseColors: [COURT_GLOW.light, COURT_GLOW.dark, 0x12001f],
            }),
            componentSpec(SHOUT_ON_HIT_COMPONENT, {
                provider: LOOP_SEQUENCE_SHOUT_PROVIDER,
                sequenceVariable: FAMILIAR_SHOUT_SEQUENCE_VARIABLE,
                emptyText: 'Kraaa!', // TODO(story)
                style: { color: COURT_GLOW.light, glow: COURT_GLOW.dark, emphasis: true },
            }),
        ],
        onDeathVisualEffects: darkCreatureIconFlashVFX(5),
        // TODO(story)
        uiDescription:
            'A raven that has kept strange company for too long. Any blow, heavy or light, hurts it just a little, and nothing knocks it off course. Its reflection cannot be touched.',
        maxPerTile: 1,
    },
    /** The raven's see-through double: spawned, moved and made to cast by its owner's `reflection` component. */
    familiar_raven_reflection: {
        bodyColor: 0x1e1030,
        displayName: 'Raven Reflection',
        sprite: UNIT_SPRITE_URLS.raven,
        bestiary: { abilityIds: ['1410'], hidden: true },
        characterSpriteKey: 'raven',
        hp: 4,
        fixedHealth: true,
        speed: 95,
        size: 'Small',
        stamina: 1,
        perceptionRange: 0,
        creatureType: 'dark_creature',
        intangible: true,
        displayAlpha: 0.45,
        appearFadeInMs: 200,
        tags: [UnitTag.Clone],
        boundToCharacterId: 'familiar_raven',
        noSummoningSickness: true,
        onDeathVisualEffects: [{
            type: 'remnant',
            duration: 0.35,
            dissolve: 'fade',
            shakeAmplitudePx: 0,
            startAlpha: 0.45,
            corruptionTint: false,
        }],
        uiDescription: 'A reflection with nothing solid in it.', // TODO(story)
    },
    pod_seed: {
        bodyColor: 0x134e4a,
        displayName: 'Pod Seed',
        sprite: UNIT_SPRITE_URLS.curling_vines,
        // Lobbed by the Garden Heart's Pod Mortar; no abilities of its own.
        bestiary: { abilityIds: [], hidden: true },
        characterSpriteKey: 'curling_vines',
        // Base health; spawn scales it by player count (`scaledFusedBodyHp`).
        hp: 20,
        speed: 0,
        size: 'Tiny',
        stamina: 1,
        perceptionRange: 0,
        creatureType: 'nature',
        // Drawn as a cracked seed whose cracks glow while its blast is telegraphed (no in-battle sprite).
        renderOptions: { plantForm: { form: 'seed' } },
        tags: [UnitTag.Structure, UnitTag.BleedImmune, UnitTag.GardenKin],
        // 5 s fuse, last 1.5 s telegraphed, reaction frame 0.2 s before the burst. Killing it first cancels the burst.
        components: [
            componentSpec(FUSED_BODY_COMPONENT, {
                fuseSeconds: 5,
                radiusPx: 96,
                reactable: true,
                // The frame is the last moment to dodge, not the start of the red warning.
                reactionLeadSeconds: POD_SEED_REACTION_LEAD_SEC,
                onExpiry: {
                    effectId: 'areaDamage',
                    params: { damage: 12 },
                    hitRule: GARDEN_WILD_HIT_RULE,
                    grow: GARDEN_GROWTH,
                    visuals: [{ type: 'particleRing', imageKey: 'darkBlob', count: 10 }],
                },
                onDeath: {
                    // The fizzle: a short puff, no damage.
                    effectId: 'none',
                    visuals: [
                        { type: 'particleRing', imageKey: 'darkBlob', count: 3 },
                        // A small cool ring where the red blast circle was, so the early kill reads as a fizzle.
                        {
                            type: 'effect',
                            effectType: 'Pulse',
                            effectData: { colors: [NIGHTBLOOM_SECONDARY, NIGHTBLOOM_PRIMARY, NIGHTBLOOM_PRIMARY], maxRadius: 40 },
                            duration: 0.45,
                        },
                    ],
                },
            }),
        ],
        uiDescription: 'A lobbed seed pod with a lit fuse. Shoot it before it bursts and the burst never comes.',
    },
    // ---- Garden Heart nodes (browser plan 0008). Placeholder sprite; every node kind carries the Shell. Every Garden
    // Heart unit is a Structure (no knockback, pushes or forced movement) and BleedImmune (plants do not bleed). ----
    garden_heart: {
        bodyColor: 0x134e4a,
        displayName: 'The Garden Heart',
        sprite: UNIT_SPRITE_URLS.curling_vines,
        bestiary: {
            abilityIds: [SPIKE_RING_ABILITY_ID, PINWHEEL_ABILITY_ID, PINWHEEL_DOUBLED_ABILITY_ID, BLOOM_BURST_ABILITY_ID],
        },
        baseSpawn: ENEMY_GARDEN_HEART,
        characterSpriteKey: 'curling_vines',
        // The sum of the per-phase health pools (`GARDEN_HEART_HEALTH_POOLS`).
        hp: GARDEN_HEART_MAX_HP,
        speed: 0,
        size: 'Colossal',
        stamina: 1,
        perceptionRange: 700,
        creatureType: 'nature',
        // CcImmune: stuns, staggers, lifts and knockbacks do nothing, so it is never Exposed. GardenKin: plant attacks (Wild) spare it.
        tags: [UnitTag.Boss, UnitTag.Structure, UnitTag.BleedImmune, UnitTag.CcImmune, UnitTag.GardenKin],
        // Its own Shell is far thicker than a node's: shelled, it shrugs off almost every hit (Severance still lands).
        flatDamageReductions: [HEART_SHELL_REDUCTION],
        // Bared: with no living node it takes more damage (the Shell is not up either, so this is the whole bonus).
        damageTakenMultipliers: [{ multiplier: GARDEN_BARED_DAMAGE_MULTIPLIER, condition: 'noLivingChildren' }],
        renderOptions: { ...GARDEN_NODE_RENDER_OPTIONS, timerRing: GARDEN_BARED_TIMER_RING },
        components: [
            // Severance: each node killed costs the Heart health. While it can regrow, a killed node's Stem withers (no Briar).
            componentSpec(NODE_TREE_COMPONENT, {
                onLastChildDied: SHELL_OPEN_CALLBACK_ID,
                severance: { damage: GARDEN_SEVERANCE_DAMAGE, scaleWithEnemyHealth: true },
                stemDeath: 'witherWhileRegrowing',
            }),
            // Bared when the last node dies; the whole tree regrows after the window, one node trickles back while shelled.
            componentSpec(NODE_REGROWTH_COMPONENT, {
                openSeconds: GARDEN_BARED_SECONDS,
                trickleSeconds: GARDEN_TRICKLE_REGROW_SEC,
                trickleSecondsRule: GARDEN_TRICKLE_RULE_ID,
                regrowCallback: GARDEN_REGROW_CALLBACK_ID,
                callbacks: { opened: GARDEN_BARED_OPENED_CALLBACK_ID, regrown: GARDEN_REGROWN_CALLBACK_ID },
            }),
            // Once a round, in the second half, it burrows 3-6 tiles clockwise around the pond's ring path, tree and all.
            componentSpec(ROUND_HOP_COMPONENT, GARDEN_HEART_ROUND_HOP),
            // Spike Ring: from phase 2, at the phase's base rate while shelled, never while Bared (`gardenSpikeRingRate`).
            componentSpec(CADENCE_CAST_COMPONENT, { abilityId: SPIKE_RING_ABILITY_ID, rateRule: GARDEN_SPIKE_RING_RATE_RULE_ID }),
        ],
        // Retreats when a phase's health pool is gone: the old tree dies to Briar, the Heart resurfaces elsewhere with the next tree.
        phases: GARDEN_HEART_PHASES,
        uiDescription:
            'A plated seed pod rooted in the garden. While anything grows from it, its Shell turns aside almost any hit, and every tip you cut costs it health. Cut the last tip and it is bared for five seconds: it spins thorns and takes extra damage, then the whole plant regrows. Stuns and knockbacks do nothing to it, and its thorns hurt everything but plants. Once a round it burrows a little way around the pond, bursting up where it surfaces, and leaves its plant to follow. When it has lost enough, it sinks into the ground and comes up farther round the pond with a bigger plant.',
    },
    thornspitter: {
        bodyColor: 0x134e4a,
        displayName: 'Thornspitter',
        sprite: UNIT_SPRITE_URLS.curling_vines,
        bestiary: { abilityIds: ['1601'] },
        characterSpriteKey: 'curling_vines',
        baseSpawn: ENEMY_THORNSPITTER,
        hp: 40,
        // Rooted: nodes never walk (`burrowHop` moves them).
        speed: 0,
        size: 'Medium',
        stamina: 1,
        perceptionRange: 520,
        creatureType: 'nature',
        tags: [UnitTag.Structure, UnitTag.BleedImmune, UnitTag.GardenKin, UnitTag.GardenNode],
        flatDamageReductions: [SHELL_REDUCTION],
        renderOptions: gardenNodeLook('turret'),
        components: [
            componentSpec(NODE_TREE_COMPONENT, { onLastChildDied: SHELL_OPEN_CALLBACK_ID }),
            componentSpec(BURROW_HOP_COMPONENT, GARDEN_NODE_HOP),
        ],
        uiDescription:
            'A garden node that spits two quick fans of slow thorns. Walk between them.',
    },
    pod_mortar: {
        bodyColor: 0x134e4a,
        displayName: 'Pod Mortar',
        sprite: UNIT_SPRITE_URLS.curling_vines,
        bestiary: { abilityIds: ['1602'] },
        characterSpriteKey: 'curling_vines',
        baseSpawn: ENEMY_POD_MORTAR,
        hp: 40,
        // Rooted: nodes never walk (`burrowHop` moves them).
        speed: 0,
        size: 'Medium',
        stamina: 1,
        perceptionRange: 520,
        creatureType: 'nature',
        tags: [UnitTag.Structure, UnitTag.BleedImmune, UnitTag.GardenKin, UnitTag.GardenNode],
        flatDamageReductions: [SHELL_REDUCTION],
        renderOptions: gardenNodeLook('mortar'),
        components: [
            componentSpec(NODE_TREE_COMPONENT, { onLastChildDied: SHELL_OPEN_CALLBACK_ID }),
            componentSpec(BURROW_HOP_COMPONENT, GARDEN_NODE_HOP),
        ],
        uiDescription:
            'A garden node that lobs a seed. It bursts after five seconds unless it is destroyed first.',
    },
    gloam_lily: {
        bodyColor: 0x134e4a,
        displayName: 'Gloam Lily',
        sprite: UNIT_SPRITE_URLS.curling_vines,
        bestiary: { abilityIds: [DRINK_LIGHT_ABILITY_ID] },
        characterSpriteKey: 'curling_vines',
        baseSpawn: ENEMY_GLOAM_LILY,
        hp: GLOAM_LILY_HP,
        // Rooted like every node: it moves only by burrowing (`burrowHop`).
        speed: 0,
        size: 'Medium',
        stamina: 1,
        perceptionRange: 520,
        creatureType: 'nature',
        tags: [UnitTag.Structure, UnitTag.BleedImmune, UnitTag.GardenKin, UnitTag.GardenNode],
        flatDamageReductions: [SHELL_REDUCTION],
        renderOptions: gardenNodeLook('lily'),
        components: [
            componentSpec(NODE_TREE_COMPONENT, { onLastChildDied: SHELL_OPEN_CALLBACK_ID }),
            componentSpec(BURROW_HOP_COMPONENT, GARDEN_NODE_HOP),
        ],
        uiDescription:
            'A rooted flower that drinks the garden\'s light, one point at a time, from any distance, and burrows to a new spot every few seconds. A light it drinks dry stays out, even after the flower is cut down.',
    },
    hive_gourd: {
        bodyColor: 0x134e4a,
        displayName: 'Hive Gourd',
        sprite: UNIT_SPRITE_URLS.curling_vines,
        bestiary: { abilityIds: [] },
        characterSpriteKey: 'curling_vines',
        baseSpawn: ENEMY_HIVE_GOURD,
        hp: 70,
        // Rooted: nodes never walk (`burrowHop` moves them).
        speed: 0,
        size: 'Large',
        stamina: 1,
        perceptionRange: 520,
        creatureType: 'nature',
        tags: [UnitTag.Structure, UnitTag.BleedImmune, UnitTag.GardenKin, UnitTag.GardenNode],
        flatDamageReductions: [SHELL_REDUCTION],
        renderOptions: gardenNodeLook('gourd'),
        components: [
            componentSpec(NODE_TREE_COMPONENT, { onLastChildDied: SHELL_OPEN_CALLBACK_ID }),
            componentSpec(BURROW_HOP_COMPONENT, GARDEN_NODE_HOP),
            componentSpec(SPAWNER_COMPONENT, {
                spawnerId: HIVE_GOURD_SPAWNER_ID,
                maxChildren: HIVE_GOURD_MAX_CHILDREN,
                intervalSec: HIVE_GOURD_INTERVAL_SEC,
                burstCount: HIVE_GOURD_BURST,
                // Its swarmlings and slimes are plant kin: the garden's Wild attacks spare them.
                childTags: [UnitTag.GardenKin],
            }),
        ],
        uiDescription:
            'A garden node that keeps a few swarmlings and slimes alive. Kill them and it grows more.',
    },
    creeper: {
        bodyColor: 0x134e4a,
        displayName: 'Creeper',
        sprite: UNIT_SPRITE_URLS.curling_vines,
        bestiary: { abilityIds: ['1604'] },
        characterSpriteKey: 'curling_vines',
        baseSpawn: ENEMY_CREEPER,
        hp: 45,
        // Rooted: nodes never walk (`burrowHop` moves them).
        speed: 0,
        size: 'Medium',
        stamina: 1,
        perceptionRange: 520,
        creatureType: 'nature',
        tags: [UnitTag.Structure, UnitTag.BleedImmune, UnitTag.GardenKin, UnitTag.GardenNode],
        flatDamageReductions: [SHELL_REDUCTION],
        renderOptions: gardenNodeLook('creeper'),
        components: [
            componentSpec(NODE_TREE_COMPONENT, { onLastChildDied: SHELL_OPEN_CALLBACK_ID }),
            componentSpec(BURROW_HOP_COMPONENT, GARDEN_NODE_HOP),
        ],
        uiDescription:
            'A garden node that sends a runner vine across the ground, laying dark thorns that stay behind.',
    },
    snapjaw: {
        bodyColor: 0x134e4a,
        displayName: 'Snapjaw',
        sprite: UNIT_SPRITE_URLS.curling_vines,
        bestiary: { abilityIds: ['1610'] },
        characterSpriteKey: 'curling_vines',
        baseSpawn: ENEMY_SNAPJAW,
        hp: SNAPJAW_HP,
        // Rooted: nodes never walk (`burrowHop` moves them); it lunges and its Stem reels it back.
        speed: 0,
        size: 'Medium',
        stamina: 1,
        perceptionRange: 520,
        creatureType: 'nature',
        tags: [UnitTag.Structure, UnitTag.BleedImmune, UnitTag.GardenKin, UnitTag.GardenNode],
        flatDamageReductions: [SHELL_REDUCTION],
        renderOptions: gardenNodeLook('flytrap', { stemJoin: SNAPJAW_STEM_JOIN }),
        components: [
            componentSpec(NODE_TREE_COMPONENT, {
                onLastChildDied: SHELL_OPEN_CALLBACK_ID,
                leashBeyondSpotPx: SNAPJAW_LEASH_BEYOND_SPOT_PX,
            }),
            componentSpec(BURROW_HOP_COMPONENT, GARDEN_NODE_HOP),
        ],
        uiDescription:
            'A garden node with a fly-trap head. It gapes, then lunges at whatever is nearest and hangs on for a second before its short stem yanks it back.',
    },
    // Chess army (`game/boardPieces/`): see `chessPieceDef`.
    chess_pawn: chessPieceDef('pawn', {
        displayName: 'Pawn',
        baseSpawn: ENEMY_CHESS_PAWN,
        hp: CHESS_PAWN_HP,
        size: 'Extra Small',
        uiDescription:
            'A stone pawn that only ever steps forward, and strikes only on the diagonal ahead of it. Stand straight in front of one and it cannot touch you. One that gets all the way across becomes a queen.',
    }, { promotesTo: 'chess_queen' }),
    chess_knight: chessPieceDef('knight', {
        displayName: 'Knight',
        baseSpawn: ENEMY_CHESS_KNIGHT,
        hp: CHESS_KNIGHT_HP,
        size: 'Small',
        uiDescription:
            'A stone knight that leaps in an L, two squares one way and one to the side, over anything in its path. Next to it is the safest place to be.',
    }),
    chess_bishop: chessPieceDef('bishop', {
        displayName: 'Bishop',
        baseSpawn: ENEMY_CHESS_BISHOP,
        hp: CHESS_BISHOP_HP,
        size: 'Small',
        uiDescription:
            'A stone bishop that glides any distance along the diagonals and strikes the first thing it reaches. Step off its diagonals.',
    }),
    chess_rook: chessPieceDef('rook', {
        displayName: 'Rook',
        baseSpawn: ENEMY_CHESS_ROOK,
        hp: CHESS_ROOK_HP,
        ...HEAVY_CHESS_PIECE,
        size: 'Small',
        uiDescription:
            'A stone tower that grinds any distance along a row or column and rams the first thing in its way. Never share its line.',
    }),
    chess_queen: chessPieceDef('queen', {
        displayName: 'Queen',
        baseSpawn: ENEMY_CHESS_QUEEN,
        hp: CHESS_QUEEN_HP,
        ...HEAVY_CHESS_PIECE,
        radius: 19,
        uiDescription:
            'A stone queen that glides any distance in any straight line, row, column or diagonal. Only the squares a knight would use are safe from her.',
    }),
    chess_king: chessPieceDef('king', {
        displayName: 'King',
        baseSpawn: ENEMY_CHESS_KING,
        hp: CHESS_KING_HP,
        ...HEAVY_CHESS_PIECE,
        radius: 19,
        uiDescription:
            'A stone king that keeps to the back of its army and moves one square at a time. Whatever comes next to it, it strikes. The blow that should fell it does not: it flees five squares, untouchable, and calls in rooks, pawns and a queen round itself.',
    }, { lastStand: CHESS_KING_LAST_STAND }),
    // ---- The Jailor's yard (`card_defs/19_enemy_jailor/`). Only the rat has a `creatureType`: none of them is a creature of the dark. ----
    jailor: {
        bodyColor: 0x3b3f46,
        displayName: 'The Jailor',
        sprite: UNIT_SPRITE_URLS.jailor,
        bestiary: {
            abilityIds: [
                JAILOR_SLAM_ID,
                JAILOR_SHACKLE_ID,
                JAILOR_CHAIN_LANE_ID,
                JAILOR_CHAIN_RING_ID,
                JAILOR_TWIN_LANES_ID,
                JAILOR_DEAD_WEIGHT_ID,
                JAILOR_CHARGE_ID,
                JAILOR_BELL_ID,
                JAILOR_DOUBLE_BELL_ID,
                JAILOR_LAST_NAME_ID,
                JAILOR_REEL_ID,
                JAILOR_KEYS_ID,
                JAILOR_RATS_ID,
            ],
        },
        baseSpawn: ENEMY_JAILOR,
        characterSpriteKey: 'jailor',
        hp: JAILOR_BASE_HP,
        healthPerPlayer: JAILOR_HP_PER_PLAYER,
        speed: JAILOR_SPEED,
        size: 'Giant',
        stamina: 2,
        perceptionRange: 900,
        attackScript: JAILOR_ATTACK_SCRIPT,
        combatCc: {
            ccDurationResistPct: { ALL: 0.3 },
            knockbackResistance: 1,
        },
        phases: [
            jailorPhase('lockdown', 'Lockdown', JAILOR_LOCKDOWN_AT, 'He locks the yard down.'),
            jailorPhase('last_name', 'The Last Name', JAILOR_LAST_NAME_AT, 'He takes every chain in his own hands.'),
        ],
        components: [
            // Open the Cells as his health drops, never over a bell or The Last Name.
            componentSpec(HP_STEP_COMPONENT, {
                triggers: [
                    {
                        id: 'openCells',
                        atHpFractions: JAILOR_RAT_PACKS.map((pack) => pack.healthBelow),
                        abilityId: JAILOR_RATS_ID,
                        castPerStep: true,
                        deferWhileCasting: [JAILOR_BELL_ID, JAILOR_DOUBLE_BELL_ID, JAILOR_LAST_NAME_ID],
                    },
                ],
            }),
            // The key ring on whoever stays beside him.
            componentSpec(PROXIMITY_CAST_COMPONENT, {
                triggers: [
                    {
                        id: 'keys',
                        abilityId: JAILOR_KEYS_ID,
                        radiusPx: JAILOR_KEYS.radius,
                        lingerSec: JAILOR_KEYS.lingerSec,
                        everySec: JAILOR_KEYS.everySec,
                        notDuring: [JAILOR_CHARGE_ID, JAILOR_BELL_ID, JAILOR_DOUBLE_BELL_ID, JAILOR_LAST_NAME_ID],
                    },
                ],
            }),
        ],
        deathSequence: JAILOR_DEATH_SEQUENCE,
        uiDescription:
            'Keeper of the castle cells. Chains whoever is farthest from him, strikes round the stake that holds them, and tolls the yard bell. Stay beside him and he swings his keys.',
    },
    /** The Jailor behind his bars: seen on his round (`rounds` director), never fought. Part of the map. */
    jailor_on_rounds: {
        bodyColor: 0x3b3f46,
        displayName: 'The Jailor',
        sprite: UNIT_SPRITE_URLS.jailor,
        bestiary: { abilityIds: [], hidden: true },
        characterSpriteKey: 'jailor',
        hp: JAILOR_BASE_HP,
        fixedHealth: true,
        speed: JAILOR_ON_ROUNDS_SPEED,
        size: 'Giant',
        stamina: 1,
        perceptionRange: 0,
        intangible: true,
        // The party watches him from wherever it is: he walks to his bell before it rings.
        visibleInDarkness: true,
        // He starts no casts, so nothing about him belongs on the timeline.
        noSummoningSickness: true,
        uiDescription: 'Keeper of the castle cells, on his round behind the bars. Nothing reaches him there.',
    },
    gaol_stake: {
        bodyColor: 0x2b2f36,
        displayName: 'Gaol Stake',
        sprite: UNIT_SPRITE_URLS.gaol_stake,
        bestiary: { abilityIds: [], hidden: true },
        baseSpawn: ENEMY_GAOL_STAKE,
        characterSpriteKey: 'gaol_stake',
        // The shackle sets the exact health, by party size.
        hp: GAOL_STAKE_HP_SOLO,
        fixedHealth: true,
        speed: 0,
        size: 'Small',
        stamina: 1,
        perceptionRange: 0,
        // Never pushed. It rises at its hero's feet, so the two may overlap.
        tags: [UnitTag.Structure, UnitTag.BleedImmune],
        crowdPassThrough: [PLAYER_CHARACTER_ID],
        onDeathVisualEffects: [{ type: 'particleRing', imageKey: 'rockChip', count: 5 }],
        uiDescription: 'An iron stake with a chain on it. Break it and the chain comes off.',
    },
    cell_rat: {
        bodyColor: 0x4a4038,
        displayName: 'Cell Rat',
        sprite: UNIT_SPRITE_URLS.cell_rat,
        bestiary: { abilityIds: [CELL_RAT_BITE_ID] },
        baseSpawn: ENEMY_CELL_RAT,
        characterSpriteKey: 'cell_rat',
        hp: CELL_RAT_HP,
        fixedHealth: true,
        speed: CELL_RAT_SPEED,
        size: 'Tiny',
        stamina: 1,
        perceptionRange: 900,
        creatureType: 'beast',
        prefersPrey: 'chained',
        maxPerTile: 3,
        spawnDef: { type: 'burstRise', duration: 0.5, riseHeight: 10 },
        onDeathVisualEffects: [{
            type: 'remnant',
            duration: 0.35,
            dissolve: 'fade',
            shakeAmplitudePx: 0,
            sizePx: 24,
            corruptionTint: false,
        }],
        uiDescription: 'A rat from under the cells. Small, quick, and fond of anyone who cannot get away.',
    },
    // ---- The Fallen King (`card_defs/21_enemy_king/`). He is no creature of the dark: it is the other way round. ----
    fallen_king: fallenKingDef({
        bestiary: { abilityIds: [...new Set([...ENEMY_FALLEN_KING.abilities, ...ENEMY_FALLEN_KING_LAST.abilities])].sort() },
        baseSpawn: ENEMY_FALLEN_KING,
        attackScript: KING_SCRIPT,
        phases: KING_PHASES,
    }),
    fallen_king_last: fallenKingDef({
        bestiary: { abilityIds: [], hidden: true },
        baseSpawn: ENEMY_FALLEN_KING_LAST,
        attackScript: KING_LAST_SCRIPT,
        phases: KING_LAST_PHASES,
    }),
    king_ghost: {
        bodyColor: 0x17131f,
        displayName: 'Ghost',
        sprite: UNIT_SPRITE_URLS.kings_ghost,
        bestiary: { abilityIds: [GHOST_BITE_ID] },
        baseSpawn: ENEMY_KING_GHOST,
        characterSpriteKey: 'kings_ghost',
        hp: KING_GHOST_HP,
        fixedHealth: true,
        speed: KING_GHOST_SPEED,
        radius: KING_GHOST_RADIUS,
        stamina: 1,
        perceptionRange: 900,
        creatureType: 'dark_creature',
        prefersPrey: 'tornShadow',
        maxPerTile: 3,
        approachArc: KING_GHOST_ARC,
        onDeathVisualEffects: darkCreatureIconFlashVFX(4),
        uiDescription: 'What is left of somebody whose shadow was taken. It goes for a loose shadow before anything else.',
    },
    /** A hero's shadow, cut loose (`game/tornShadows/`). Nothing but a place to stand by: `TornShadowRenderer` draws it. */
    torn_shadow: {
        bodyColor: KING_VOID,
        displayName: 'Torn Shadow',
        sprite: UNIT_SPRITE_URLS.kings_ghost,
        bestiary: { abilityIds: [], hidden: true },
        characterSpriteKey: 'kings_ghost',
        hp: 1,
        fixedHealth: true,
        speed: 0,
        radius: TORN_SHADOW_RADIUS,
        stamina: 1,
        perceptionRange: 0,
        intangible: true,
        noSummoningSickness: true,
        displayAlpha: 0,
        uiDescription: 'A shadow without its owner. Keep the ghosts off it, then stand by it to take it back.',
    },
};

/** Enemy def ids (every def except the player), in registry order. */
export function getEnemyUnitDefIds(): EnemyUnitId[] {
    return (Object.keys(UNIT_DEFS) as UnitDefId[]).filter((id): id is EnemyUnitId => id !== PLAYER_CHARACTER_ID);
}

/** Bestiary section for a def, derived from `creatureType`. */
export type BestiaryFaction = 'dark_creature' | 'beast' | 'other';

export function getBestiaryFaction(characterId: string): BestiaryFaction {
    const t = UNIT_DEFS[characterId as UnitDefId]?.creatureType;
    if (t === 'dark_creature') return 'dark_creature';
    if (t === 'beast' || t === 'nature') return 'beast';
    return 'other';
}

/** Enemy ids that appear in the Bestiary (have a `bestiary` entry that is not hidden), in registry order. */
export function getBestiaryUnitIds(): EnemyUnitId[] {
    return getEnemyUnitDefIds().filter((id) => {
        const b = UNIT_DEFS[id].bestiary;
        return b != null && !b.hidden;
    });
}

/** Art URL for a character id's icon (Bestiary, timeline), or undefined. */
export function getUnitSpriteUrl(characterId: string): string | undefined {
    return UNIT_DEFS[characterId as UnitDefId]?.sprite;
}

/** Light Hate parameters for a character id, if it opts in. */
export function getUnitLightHateDef(characterId: string): LightHateDef | undefined {
    return UNIT_DEFS[characterId as UnitDefId]?.lightHate;
}

/** Base spawn templates keyed by characterId, for every def that declares `baseSpawn`. */
export function getBaseSpawnDefs(): Record<string, EnemySpawnDef> {
    const out: Record<string, EnemySpawnDef> = {};
    for (const id of getEnemyUnitDefIds()) {
        const t = UNIT_DEFS[id].baseSpawn;
        if (t) out[id] = t;
    }
    return out;
}

/** Display-only sprite wiggle radius (px) for a character id; 0 when it does not wiggle. */
export function getUnitDisplayWiggleRadius(characterId: string): number {
    return UNIT_DEFS[characterId as UnitDefId]?.displayWiggleRadius ?? 0;
}

/** Display-only fade-in (wall-time ms) when a unit of this character first appears; 0 = none. */
export function getUnitAppearFadeInMs(characterId: string): number {
    return UNIT_DEFS[characterId as UnitDefId]?.appearFadeInMs ?? 0;
}

/** Display-only opacity the unit is drawn at (`UnitDefEntry.displayAlpha`); 1 = opaque. */
export function getUnitDisplayAlpha(characterId: string): number {
    return UNIT_DEFS[characterId as UnitDefId]?.displayAlpha ?? 1;
}

/** How the boss bar counts a fight that health says nothing about (`UnitDefEntry.bossProgress`); undefined = health. */
export function getBossProgressDef(characterId: string): BossProgressDef | undefined {
    return UNIT_DEFS[characterId as UnitDefId]?.bossProgress;
}

/** Display-only long shadow (`UnitDefEntry.longShadow`), undefined when none. */
export function getUnitLongShadow(characterId: string): LongShadowDef | undefined {
    return UNIT_DEFS[characterId as UnitDefId]?.longShadow;
}

/** Whether this character is always seen and never fades in the dark (`UnitDefEntry.visibleInDarkness`). */
export function isCharacterVisibleInDarkness(characterId: string): boolean {
    return UNIT_DEFS[characterId as UnitDefId]?.visibleInDarkness === true;
}

/** Resources (and starting values) attached to every spawn of this character id. */
export function getUnitStartingResources(characterId: string): Partial<Record<'super', number>> {
    return UNIT_DEFS[characterId as UnitDefId]?.startingResources ?? {};
}

/** Optional CC spawn data for a character id (undefined when none). */
export function getUnitCombatCcDef(characterId: string): UnitCombatCcDef | undefined {
    return UNIT_DEFS[characterId as UnitDefId]?.combatCc;
}

/** Read-only access to a unit's static data (hp, speed, description, etc.). */
export function getUnitDefEntry(characterId: UnitDefId): UnitDefEntry | undefined {
    return UNIT_DEFS[characterId];
}

/**
 * Components a character's def declares (undefined when none). A def with `phases` also gets the `phase`
 * component (options = its phase list), so defs never declare it by hand.
 */
export function getUnitComponentSpecs(characterId: string): readonly UnitComponentSpec<any, any>[] | undefined {
    const def = UNIT_DEFS[characterId as UnitDefId];
    if (!def?.phases?.length) return def?.components;
    return [...(def.components ?? []), componentSpec(PHASE_COMPONENT, { phases: def.phases })];
}

/** Flat damage reductions a character's def starts its units with (undefined when none). */
export function getUnitFlatDamageReductions(characterId: string): readonly FlatDamageReduction[] | undefined {
    return UNIT_DEFS[characterId as UnitDefId]?.flatDamageReductions;
}

/** Conditional damage-taken multipliers a character's def starts its units with (undefined when none). */
export function getUnitDamageTakenMultipliers(characterId: string): readonly DamageTakenMultiplier[] | undefined {
    return UNIT_DEFS[characterId as UnitDefId]?.damageTakenMultipliers;
}

/** Phases a character's def declares (undefined when none). */
export function getUnitPhases(characterId: string): readonly UnitPhaseDef[] | undefined {
    return UNIT_DEFS[characterId as UnitDefId]?.phases;
}

function unitIsDarkCreature(unit: Unit): boolean {
    return UNIT_DEFS[unit.characterId as UnitDefId]?.creatureType === 'dark_creature';
}

/** True when this character uses dark-creature presentation (tint, quick death flash, etc.). */
export function isDarkCreatureCharacterId(characterId: string): boolean {
    return UNIT_DEFS[characterId as UnitDefId]?.creatureType === 'dark_creature';
}

function ensureDarkCreatureIconTint(visual: Container, unit: Unit, characterTexture: Texture): void {
    if (!unitIsDarkCreature(unit)) return;
    const charSprite = visual.children.find((c) => c.label === 'characterSprite') as Sprite | undefined;
    if (!charSprite) return;
    let tint = visual.children.find((c) => c.label === 'darkCreatureIconTint') as Sprite | undefined;
    if (!tint) {
        tint = new Sprite(characterTexture);
        tint.label = 'darkCreatureIconTint';
        tint.anchor.set(0.5, 0.5);
        tint.blendMode = 'multiply';
        tint.tint = DARK_CREATURE_CORRUPTION_TINT;
        tint.alpha = DARK_CREATURE_ICON_TINT_ALPHA;
        const tintMask = new Graphics();
        tintMask.circle(0, 0, unit.radius);
        tintMask.fill(0xffffff);
        tintMask.label = 'darkCreatureIconTintMask';
        const insertAt = visual.getChildIndex(charSprite) + 1;
        visual.addChildAt(tintMask, insertAt);
        visual.addChildAt(tint, insertAt + 1);
        tint.mask = tintMask;
    } else {
        tint.texture = characterTexture;
    }
    tint.width = charSprite.width;
    tint.height = charSprite.height;
}

/** Token fill behind the portrait sprite; portrait battle model may override. */
export function resolvePlayerBodyColor(portraitId: string | undefined): number {
    const base = UNIT_DEFS.player.bodyColor;
    if (!portraitId) return base;
    const p = getPortrait(portraitId);
    return p?.battleModel.bodyColor ?? base;
}

/** Hitbox radius from global player default and optional portrait size override. */
export function resolvePlayerUnitRadius(portraitId: string | undefined): number {
    const baseSize = UNIT_DEFS.player.size ?? DEFAULT_UNIT_SIZE;
    const baseR = UNIT_SIZE_MAP[baseSize];
    if (!portraitId) return baseR;
    const p = getPortrait(portraitId);
    if (p?.battleModel.size) return UNIT_SIZE_MAP[p.battleModel.size];
    return baseR;
}

export function getDefaultRadius(characterId: string, fallbackRadius: number): number {
    const def = UNIT_DEFS[characterId as UnitDefId];
    if (def?.size) return UNIT_SIZE_MAP[def.size];
    return def?.radius ?? fallbackRadius;
}

const DEFAULT_BODY_COLOR = 0x555555;

/** Default unit def: draws glow, optional player ring, body circle, optional character sprite, initial label, HP bar. */
class DefaultUnitDef implements IUnitDef {
    createVisual(unit: Unit, context: IUnitRenderContext): Container {
        const container = new Container();
        const isEnemy = areEnemies(context.localTeamId, unit.teamId);
        const glowColor = isEnemy
            ? ENEMY_GLOW_COLOR
            : unit.teamId === 'nature'
                ? NATURE_GLOW_COLOR
                : unit.isPlayerControlled()
                    ? ALLY_PLAYER_GLOW_COLOR
                    : ALLY_PET_GLOW_COLOR;
        const glowAlpha = isEnemy ? 0.3 : unit.teamId === 'nature' ? 0.45 : unit.isPlayerControlled() ? 0.4 : 0.55;
        const def = UNIT_DEFS[unit.characterId as UnitDefId] ?? { bodyColor: DEFAULT_BODY_COLOR };

        const playerPortrait =
            unit.characterId === PLAYER_CHARACTER_ID && unit.portraitId
                ? getPortrait(unit.portraitId)
                : undefined;

        const bodyColor = playerPortrait
            ? (playerPortrait.battleModel.bodyColor ?? UNIT_DEFS.player.bodyColor)
            : (def.bodyColor ?? DEFAULT_BODY_COLOR);

        let characterTexture: Texture | null = null;
        if (unit.characterId === PLAYER_CHARACTER_ID && unit.portraitId) {
            characterTexture = context.getPlayerPortraitTexture(unit.portraitId);
        } else if (def.characterSpriteKey && !def.renderOptions?.plantForm) {
            // A plant form (`renderOptions.plantForm`) is drawn instead of the sprite; the key stays for remnants and icons.
            characterTexture = context.getCharacterTexture(def.characterSpriteKey);
        }
        const showCharacterSprite = Boolean(characterTexture);

        // Glow circle
        const glow = new Graphics();
        glow.circle(0, 0, unit.radius + GLOW_RADIUS);
        glow.fill({ color: glowColor, alpha: glowAlpha });
        glow.label = 'glow';
        container.addChild(glow);

        // Player color ring (if player-owned)
        if (unit.isPlayerControlled()) {
            const playerRing = new Graphics();
            playerRing.circle(0, 0, unit.radius + 2);
            playerRing.stroke({ color: 0xffffff, width: 2, alpha: 0.5 });
            playerRing.label = 'playerRing';
            container.addChild(playerRing);
        }

        // Body circle
        const body = new Graphics();
        paintUnitBody(body, unit, bodyColor);
        body.label = 'body';
        container.addChild(body);

        // Inner circle (optional, from portrait battle model)
        const innerCircleDef = playerPortrait?.battleModel.innerCircle;
        if (innerCircleDef) {
            const inner = new Graphics();
            inner.circle(0, 0, unit.radius * innerCircleDef.radiusRatio);
            inner.fill(innerCircleDef.color);
            inner.label = 'innerCircle';
            container.addChild(inner);
        }

        // Character sprite (e.g. slime SVG for the slime unit, or model image for player portraits)
        if (showCharacterSprite && characterTexture) {
            ensureUnitCharacterSprite(container, unit, characterTexture, true);
        }

        const hpBarSize = getHpBarSize(unit);

        const hpBg = new Graphics();
        hpBg.label = 'hpBg';
        hpBg.visible = hpBarSize !== 'hidden';
        if (hpBarSize === 'large') {
            hpBg.rect(-unit.radius, -unit.radius - 14, unit.radius * 2, 10);
        } else if (hpBarSize === 'small') {
            hpBg.rect(-unit.radius, -unit.radius - 8, unit.radius * 2, 5);
        }
        if (hpBarSize !== 'hidden') hpBg.fill({ color: 0x333333, alpha: 0.8 });
        container.addChild(hpBg);

        const hpFill = new Graphics();
        hpFill.label = 'hpFill';
        hpFill.visible = hpBarSize !== 'hidden';
        container.addChild(hpFill);

        const hpInjury = new Graphics();
        hpInjury.label = 'hpInjury';
        hpInjury.visible = hpBarSize !== 'hidden';
        container.addChild(hpInjury);

        // Stack count badge: shown to the left of the HP bar when stackSize > 1
        if (hpBarSize !== 'hidden') {
            const stackBadge = createBadge('', { radius: 7 });
            stackBadge.label = 'stackBadge';
            stackBadge.visible = false;
            const barYCenter = hpBarSize === 'large' ? (-unit.radius - 14 + 5) : (-unit.radius - 8 + 2.5);
            stackBadge.x = -unit.radius - 10;
            stackBadge.y = barYCenter;
            container.addChild(stackBadge);
        }

        if (hpBarSize === 'large') {
            const style = new TextStyle({ fontSize: 8, fontWeight: 'bold', fill: 0x000000 });
            const label = new Text({ text: (def.hpBarLabel ?? unit.name.slice(0, 7)).toUpperCase(), style });
            label.anchor.set(0.5, 0.5);
            label.x = 0;
            label.y = -unit.radius - 9;
            label.label = 'label';
            container.addChild(label);
        }

        return container;
    }
}

const defaultUnitDef = new DefaultUnitDef();

/** Get the unit def for a character ID. */
export function getUnitDef(_characterId: string): IUnitDef {
    return defaultUnitDef;
}

/** Character sprite key for a character ID (for effects that mimic unit appearance). */
export function getCharacterSpriteKey(characterId: string): string | undefined {
    const def = UNIT_DEFS[characterId as UnitDefId];
    return def?.characterSpriteKey;
}

/** Body color for a character ID (for restoring unit visual after full-darkness mode). */
export function getBodyColor(characterId: string): number {
    const def = UNIT_DEFS[characterId as UnitDefId];
    return def?.bodyColor ?? DEFAULT_BODY_COLOR;
}

/** Additive color blend clamping each channel at 255. */
function blendAdditive(base: number, add: number): number {
    const r = Math.min(255, ((base >> 16) & 0xff) + ((add >> 16) & 0xff));
    const g = Math.min(255, ((base >> 8) & 0xff) + ((add >> 8) & 0xff));
    const b = Math.min(255, (base & 0xff) + (add & 0xff));
    return (r << 16) | (g << 8) | b;
}

/** Body color for a unit instance (player tokens use portrait overrides). */
export function getBodyColorForUnit(unit: Unit): number {
    const base = unit.characterId === PLAYER_CHARACTER_ID
        ? resolvePlayerBodyColor(unit.portraitId)
        : getBodyColor(unit.characterId);
    if (unit.tags.includes(UnitTag.Enraged)) {
        return blendAdditive(base, 0x550000);
    }
    return base;
}

/** Default HP for a character ID. Used when creating units without explicit hp. Returns 50 if not configured. */
export function getDefaultHp(characterId: string): number {
    const def = UNIT_DEFS[characterId as UnitDefId];
    return def?.hp ?? 50;
}

/** Battle UI blurb for tooltips (timeline hover, etc.). Placeholder when not configured. */
export function getUnitUiDescription(characterId: string): string {
    const def = UNIT_DEFS[characterId as UnitDefId];
    return def?.uiDescription ?? 'No unit description yet.';
}

/** Default speed for a character ID. Used when creating units without explicit speed. Returns 100 if not configured. */
export function getDefaultSpeed(characterId: string): number {
    const def = UNIT_DEFS[characterId as UnitDefId];
    return def?.speed ?? 100;
}

/** Default stamina for a character ID. */
export function getDefaultStamina(characterId: string): number {
    const def = UNIT_DEFS[characterId as UnitDefId];
    return def?.stamina ?? 1;
}

/**
 * Single source of truth for enemy baseline hp/speed: unit defs, with optional mission/spawn overrides.
 */
export function resolveEnemySpawnStats(partial: {
    characterId: string;
    hp?: number;
    speed?: number;
    stackSize?: number;
}): { hp: number; speed: number; stackSize: number } {
    const def = UNIT_DEFS[partial.characterId as UnitDefId];
    return {
        hp: partial.hp ?? getDefaultHp(partial.characterId),
        speed: partial.speed ?? getDefaultSpeed(partial.characterId),
        stackSize: partial.stackSize ?? def?.stackSize ?? 1,
    };
}

/** Perception range in px for AI (line-of-sight targeting). Returns 300 if not configured. */
export function getPerceptionRange(characterId: string): number {
    const def = UNIT_DEFS[characterId as UnitDefId];
    return def?.perceptionRange ?? 300;
}

/** True when the character's hunter AI picks and keeps a single prey (see `UnitDefEntry.huntsSinglePrey`). */
export function getUnitHuntsSinglePrey(characterId: string): boolean {
    return UNIT_DEFS[characterId as UnitDefId]?.huntsSinglePrey === true;
}

/** Creature category from unit defs; undefined when unset (treat as uncategorized for new-enemy workflows). */
export function getCreatureType(characterId: string): CreatureType | undefined {
    const def = UNIT_DEFS[characterId as UnitDefId];
    return def?.creatureType;
}

/** What wakes this unit when it runs the sentryPatrol tree; undefined = the tree's default. */
export function getSentryWakeOn(characterId: string): readonly SentryWakeTrigger[] | undefined {
    return UNIT_DEFS[characterId as UnitDefId]?.sentryWakeOn;
}

/** Max unit objects of this type that can share one tile. undefined = exempt from occupancy system. */
export function getUnitMaxPerTile(characterId: string): number | undefined {
    return UNIT_DEFS[characterId as UnitDefId]?.maxPerTile;
}

/** How a unit of this type bends its way to whoever it chases. undefined = it walks straight. */
export function getUnitApproachArc(characterId: string): ApproachArc | undefined {
    return UNIT_DEFS[characterId as UnitDefId]?.approachArc;
}

/** Whether this character type opts into `MapNetworkManager` node-membership tracking. Defaults to false. */
export function getUnitParticipatesInMapNetwork(characterId: string): boolean {
    return UNIT_DEFS[characterId as UnitDefId]?.participatesInMapNetwork ?? false;
}

/** Default one-time damage a structure takes when it shatters rock raised on its tile. */
export const DEFAULT_STRUCTURE_TERRAIN_CRUSH_DAMAGE = 10;

/** Per-character `terrainCrushDamage`, falling back to `DEFAULT_STRUCTURE_TERRAIN_CRUSH_DAMAGE`. */
export function getUnitTerrainCrushDamage(characterId: string): number {
    return UNIT_DEFS[characterId as UnitDefId]?.terrainCrushDamage ?? DEFAULT_STRUCTURE_TERRAIN_CRUSH_DAMAGE;
}

/** Per-character `crowdMass` override (undefined = derive from size tier). */
export function getUnitCrowdMassOverride(characterId: string): number | undefined {
    return UNIT_DEFS[characterId as UnitDefId]?.crowdMass;
}

/** Whether this character's def lists `otherCharacterId` in `crowdPassThrough` (one direction only). */
export function unitDefPassesThroughCrowd(characterId: string, otherCharacterId: string): boolean {
    return UNIT_DEFS[characterId as UnitDefId]?.crowdPassThrough?.includes(otherCharacterId as UnitDefId) ?? false;
}

/** Whether units of this character leave a corpse. Darkness creatures never do. Per unit, read `leavesCorpse`. */
export function characterLeavesCorpse(characterId: string): boolean {
    return UNIT_DEFS[characterId as UnitDefId]?.leavesCorpse === true && !isDarkCreatureCharacterId(characterId);
}

/** How this character's corpse is revived by standing near it, if it can be. */
export function getProximityReviveDef(characterId: string): ProximityReviveDef | undefined {
    return UNIT_DEFS[characterId as UnitDefId]?.proximityRevive;
}

/** Per-character baseline senses, falling back to `DEFAULT_UNIT_SENSES`. Read through `Unit.baseSenses`. */
export function getUnitSensesDef(characterId: string): Readonly<SenseProfile> {
    return UNIT_DEFS[characterId as UnitDefId]?.senses ?? DEFAULT_UNIT_SENSES;
}

/**
 * Paint a unit's body disc into `body` (does not clear it). Spectral characters get a translucent disc with
 * a thin glowing rim; everyone else a solid disc with a black outline.
 */
export function paintUnitBody(body: Graphics, unit: Unit, bodyColor: number = getBodyColorForUnit(unit)): void {
    body.circle(0, 0, unit.radius);
    const spectral = getUnitSpectralSprite(unit.characterId);
    if (spectral) {
        body.fill({ color: spectral.bodyColor, alpha: spectral.bodyAlpha });
        body.stroke({ color: spectral.tint, width: 1, alpha: 0.6 });
        return;
    }
    body.fill(bodyColor);
    body.stroke({ color: 0x000000, width: 1 });
}

/** Per-character spectral sprite look (undefined = draw the sprite normally). */
export function getUnitSpectralSprite(characterId: string): SpectralSpriteDef | undefined {
    return UNIT_DEFS[characterId as UnitDefId]?.spectralSprite;
}

/** True when the character shows the cast-state ring (see `UnitDefEntry.castStateRing`). */
export function hasCastStateRing(characterId: string): boolean {
    return UNIT_DEFS[characterId as UnitDefId]?.castStateRing === true;
}

/** True when the character can't walk while casting (see `UnitDefEntry.rootedWhileCasting`). */
export function isRootedWhileCastingCharacter(characterId: string): boolean {
    return UNIT_DEFS[characterId as UnitDefId]?.rootedWhileCasting === true;
}

/** True when the character skips summoning sickness (see `UnitDefEntry.noSummoningSickness`). */
export function isExemptFromSummoningSickness(characterId: string): boolean {
    return UNIT_DEFS[characterId as UnitDefId]?.noSummoningSickness === true;
}

/** True when the character is always Intangible (see `UnitDefEntry.intangible`). */
export function isIntangibleCharacter(characterId: string): boolean {
    return UNIT_DEFS[characterId as UnitDefId]?.intangible === true;
}

/** Per-character render-only particle aura (undefined = none). */
export function getUnitParticleAura(characterId: string): BuffParticleAuraDef | undefined {
    return UNIT_DEFS[characterId as UnitDefId]?.particleAura;
}

/** Per-character `size` tier (undefined when the def sets none). */
export function getUnitDefSize(characterId: string): UnitSize | undefined {
    return UNIT_DEFS[characterId as UnitDefId]?.size;
}

/** Static per-characterId tags (e.g. `UnitTag.Structure`). Defaults to `[]`. */
export function getUnitStaticTags(characterId: string): UnitTag[] {
    return UNIT_DEFS[characterId as UnitDefId]?.tags ?? [];
}

/** Shove priority for the unit. undefined = cannot shove other units. */
export function getUnitShovePriority(characterId: string): number | undefined {
    return UNIT_DEFS[characterId as UnitDefId]?.shovePriority;
}

/** Spawn animation definition for a character (undefined = use default dark vortex 0.5 s). */
export function getUnitSpawnDef(characterId: string): SpawnAnimationDef | undefined {
    return UNIT_DEFS[characterId as UnitDefId]?.spawnDef;
}

/**
 * Create a unit visual. Uses the unit's characterId to look up the UnitDef and delegates drawing.
 */
export function renderUnit(unit: Unit, context: IUnitRenderContext): Container {
    const def = getUnitDef(unit.characterId);
    return def.createVisual(unit, context);
}

/** Where something happens on the way down (`showOnHpBar` of an `hpStep` trigger): a tick across the bar. */
const HP_BAR_MARK_PX = 2;
const HP_BAR_MARK_COLOR = 0xf8fafc;

/** Update the HP bar child inside a unit visual container. Call each frame from GameRenderer. */
export function updateUnitHpBar(visual: Container, unit: Unit): void {
    const hpFill = visual.children.find((c) => c.label === 'hpFill') as Graphics | undefined;
    if (!hpFill || !hpFill.visible) return;
    hpFill.clear();
    const ratio = unit.hp / unit.maxHp;
    const barWidth = unit.radius * 2 * ratio;
    const barColor = ratio > 0.5 ? 0x22c55e : ratio > 0.25 ? 0xeab308 : 0xef4444;
    const hpBarSize = getHpBarSize(unit);
    const barY = hpBarSize === 'large' ? -unit.radius - 14 : -unit.radius - 8;
    const barHeight = hpBarSize === 'large' ? 10 : 5;
    hpFill.rect(-unit.radius, barY, barWidth, barHeight);
    hpFill.fill(barColor);

    const barFullWidth = unit.radius * 2;
    const hpStepTriggers = hpStepTriggersOf(unit);
    if (hpStepTriggers.length > 0) {
        for (const mark of hpStepBarMarks(hpStepTriggers)) {
            hpFill.rect(-unit.radius + barFullWidth * mark - HP_BAR_MARK_PX / 2, barY, HP_BAR_MARK_PX, barHeight);
            hpFill.fill(HP_BAR_MARK_COLOR);
        }
    }

    const hpInjury = visual.children.find((c) => c.label === 'hpInjury') as Graphics | undefined;
    if (hpInjury) {
        hpInjury.clear();
        if (unit.hpInjury > 0 && unit.maxHp > 0) {
            const injuryWidth = Math.min(barFullWidth, barFullWidth * (unit.hpInjury / unit.maxHp));
            hpInjury.rect(unit.radius - injuryWidth, barY, injuryWidth, barHeight);
            hpInjury.fill(0x000000);
        }
    }

    const stackBadge = visual.children.find((c) => c.label === 'stackBadge') as Container | undefined;
    if (stackBadge) {
        const show = unit.stackSize > 1;
        stackBadge.visible = show;
        if (show) updateBadgeText(stackBadge, String(unit.stackSize));
    }
}

/**
 * Ensures a character sprite exists and uses `texture`, sized for the unit's radius.
 * Call when assets finish loading after the unit visual was created with a fallback label.
 */
export function ensureUnitCharacterSprite(visual: Container, unit: Unit, texture: Texture, clipToCircle = false): void {
    const spriteSize = clipToCircle ? unit.radius * 2 : unit.radius * 2 * CHARACTER_SPRITE_SCALE;
    let charSprite = visual.children.find((c) => c.label === 'characterSprite') as Sprite | undefined;
    if (!charSprite) {
        charSprite = new Sprite(texture);
        charSprite.anchor.set(0.5, 0.5);
        charSprite.label = 'characterSprite';
        const bodyIdx = visual.children.findIndex((c) => c.label === 'body');
        const insertAt = bodyIdx >= 0 ? bodyIdx + 1 : visual.children.length;
        if (clipToCircle) {
            const mask = new Graphics();
            mask.circle(0, 0, unit.radius);
            mask.fill(0xffffff);
            mask.label = 'characterSpriteMask';
            visual.addChildAt(mask, insertAt);
            visual.addChildAt(charSprite, insertAt + 1);
            charSprite.mask = mask;
        } else {
            visual.addChildAt(charSprite, insertAt);
        }
    } else {
        charSprite.texture = texture;
    }
    charSprite.width = spriteSize;
    charSprite.height = spriteSize;
    const spectral = getUnitSpectralSprite(unit.characterId);
    if (spectral) {
        charSprite.blendMode = 'add';
        charSprite.tint = spectral.tint;
    }
    ensureDarkCreatureIconTint(visual, unit, texture);
}

/** If a texture is now available for this unit's character sprite key, attach/update the sprite and hide the letter label. */
export function syncUnitCharacterSpriteIfNeeded(visual: Container, unit: Unit, context: IUnitRenderContext): void {
    if (unit.characterId === PLAYER_CHARACTER_ID && unit.portraitId) {
        const texture = context.getPlayerPortraitTexture(unit.portraitId);
        if (!texture) return;
        ensureUnitCharacterSprite(visual, unit, texture, true);
        return;
    }
    const key = getCharacterSpriteKey(unit.characterId);
    if (!key || UNIT_DEFS[unit.characterId as UnitDefId]?.renderOptions?.plantForm) return;
    const texture = context.getCharacterTexture(key);
    if (!texture) return;
    ensureUnitCharacterSprite(visual, unit, texture, true);
}
