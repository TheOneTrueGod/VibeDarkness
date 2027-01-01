/**
 * Canonical enemy templates for Minion Battles.
 * Baseline hp/speed come from unit defs (`getDefaultHp` / `getDefaultSpeed`); missions may override.
 */

import type { EnemySpawnDef } from '../storylines/types';
import { UnitTag } from '../game/units/unitTag';
import type { CastTintDef, StepShieldDef } from '../game/units/unitRenderOptions';
import type { BoardLastStandDef, BoardMovesetId } from '../game/boardPieces/boardTypes';
import { CROWD_SPACING_PLAYER_RADIUS_PADDING } from '../game/crowdSpacing/crowdSpacingConstants';
import {
    CELL_RAT_BITE,
    CELL_RAT_BITE_ID,
    CELL_RAT_CHARACTER_ID,
    GAOL_STAKE_CHARACTER_ID,
    JAILOR_BELL_ID,
    JAILOR_CHAIN_LANE_ID,
    JAILOR_CHAIN_RING_ID,
    JAILOR_CHARACTER_ID,
    JAILOR_ON_ROUNDS_CHARACTER_ID,
    JAILOR_CHARGE_ID,
    JAILOR_DEAD_WEIGHT_ID,
    JAILOR_DOUBLE_BELL_ID,
    JAILOR_KEYS_ID,
    JAILOR_LAST_NAME_ID,
    JAILOR_RATS_ID,
    JAILOR_REEL_ID,
    JAILOR_SHACKLE_ID,
    JAILOR_SLAM_ID,
    JAILOR_TWIN_LANES_ID,
} from '../card_defs/19_enemy_jailor/jailorConstants';
import {
    HEAD_WARDEN_CHARACTER_ID,
    HEAD_WARDEN_SHACKLE_ID,
    HEAD_WARDEN_SLAM_ID,
    HEAD_WARDEN_STRIP_ID,
    WARDEN_CALL_ID,
    WARDEN_CHARACTER_ID,
    WARDEN_FLICK_ID,
    WARDEN_SHACKLE_ID,
    WARDEN_SLAM_ID,
    WARDEN_STRIP_ID,
} from '../card_defs/12_enemy_warden/wardenConstants';

import { attackScriptAbilityIds } from '../game/units/unitAI/scriptedBoss/attackScript';
import { KING_CHARACTER_ID, KING_LAST_CHARACTER_ID } from '../card_defs/21_enemy_king/kingConstants';
import { KING_LAST_SCRIPT, KING_SCRIPT } from '../card_defs/21_enemy_king/kingScripts';

/** Enemy health multiplier by player count (2–6 players). 1 player uses 1.0. */
export const ENEMY_HEALTH_MULTIPLIER_BY_PLAYER_COUNT: Readonly<Record<number, number>> = {
    2: 2,
    3: 3,
    4: 4,
    5: 5,
    6: 6,
};

/** Returns the enemy health multiplier for the given player count. Defaults to 1.0 for 1 or unknown. */
export function getEnemyHealthMultiplier(playerCount: number): number {
    return ENEMY_HEALTH_MULTIPLIER_BY_PLAYER_COUNT[playerCount] ?? 1;
}

export { SLIME } from '../game/units/dark_animals/slime';

/** Wolf: small fast enemy with DarkWolfBite (0003). Baseline hp/speed in unit defs. */
export const ENEMY_DARK_WOLF: EnemySpawnDef = {
    characterId: 'dark_wolf',
    name: 'Wolf',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: ['0003'],
    aiSettings: { maxRange: 80 },
    unitAITreeId: 'hunt',
};

/** Boar: Charge (0006), radius 22, aggroWander. Baseline hp/speed in unit defs. */
export const ENEMY_BOAR: EnemySpawnDef = {
    characterId: 'boar',
    name: 'Boar',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: ['0006'],
    aiSettings: { maxRange: 90 },
    radius: 22,
    unitAITreeId: 'aggroWander',
};

/** HP fraction at which the Alpha Wolf enrages (gains UnitTag.Enraged). */
export const ALPHA_WOLF_ENRAGE_THRESHOLD = 0.5;

/** Alpha Wolf: boss — baseline hp/speed in unit defs. Summon (0005), Charge (0007, pre-enrage), Frenzied Charge (0011, post-enrage), Scratch (0012, lowest-priority fallback). radius 26. */
export const ENEMY_ALPHA_WOLF: EnemySpawnDef = {
    characterId: 'alpha_wolf',
    name: 'Beast',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: ['0005', '0007', '0011', '0012'],
    aiSettings: { maxRange: 100 },
    radius: 26,
    unitTags: [UnitTag.Boss, UnitTag.CrowdSpacingAnchor],
    unitAITreeId: 'alphaWolfBoss',
};

/**
 * Displacer Spirit boss: slime-style ranged bolt (0017, same targeting/AI range as the slime) that
 * flies four times as far as it aims, Light Eater (0018), the super-bar Phantom Decoy (0019: 2 to 8 clones by lost health) and the passive
 * Phantom Echo (0021: a decoy on the first projectile each round, 4 alive at most, rising to 8 by its last phase).
 * Baseline hp/speed/starting super bars in unit defs. Own AI tree: kites at ~70% bolt range.
 */
export const ENEMY_DISPLACER_SPIRIT: EnemySpawnDef = {
    characterId: 'displacer_spirit',
    name: 'Displacer Spirit',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: ['0017', '0018', '0019', '0020', '0021'],
    aiSettings: { maxRange: 140 },
    unitTags: [UnitTag.Boss, UnitTag.ShowHpBar],
    unitAITreeId: 'displacerBoss',
};

/** Displacer clone: illusory copy; echoes the boss's bolts (0017). Not a boss, low hp. */
export const ENEMY_DISPLACER_CLONE: EnemySpawnDef = {
    characterId: 'displacer_clone',
    name: 'Displacer Clone',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: ['0017'],
    aiSettings: { maxRange: 140 },
    unitAITreeId: 'displacerClone',
};

/** Thornbinder crawler — one bramble AoE per round, Thorn Burst (0022) fallback; Light Hate. */
export const ENEMY_THORNBINDER: EnemySpawnDef = {
    characterId: 'thornbinder',
    name: 'Thornbinder',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: ['0008', '0016', '0022'],
    aiSettings: { minRange: 80, maxRange: 320 },
    unitAITreeId: 'hunt',
};

/**
 * Husk: slow, tough former castle resident. Grasp (1101) up close; Miasma (1102) leaves a gas
 * cloud wherever it walks; Disease Cloud (1103) lobs three 2x2 clouds beside a distant target to fence it in.
 * Usually placed with `unitAITreeId: 'sentryPatrol'` and a `sentryPatrol` route so it walks its old rounds until disturbed.
 */
export const ENEMY_HUSK: EnemySpawnDef = {
    characterId: 'husk',
    name: 'Husk',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: ['1101', '1102', '1103'],
    aiSettings: { maxRange: 70 },
    unitAITreeId: 'hunt',
};

/**
 * Iron Warden: a gaoler of the prison wing, an elite. He stands guard until a hero comes near, then his attack script
 * (`wardenScript.ts`, run by the `scriptedBoss` tree) picks what he casts; the chain flick and the call go off from his
 * def's components. No `aiSettings`, like the Jailor. Abilities and numbers in `card_defs/12_enemy_warden/`.
 */
export const ENEMY_IRON_WARDEN: EnemySpawnDef = {
    characterId: WARDEN_CHARACTER_ID,
    name: 'Iron Warden',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: [WARDEN_SHACKLE_ID, WARDEN_SLAM_ID, WARDEN_STRIP_ID, WARDEN_FLICK_ID, WARDEN_CALL_ID],
    unitAITreeId: 'scriptedBoss',
};

/**
 * Head Warden: the one above the Iron Wardens. Stronger, on a longer chain, and he stands no guard: he goes for the
 * party from wherever he is raised (`HEAD_WARDEN_ATTACK_SCRIPT`). No boss HUD: he has a health bar like the others.
 */
export const ENEMY_HEAD_WARDEN: EnemySpawnDef = {
    characterId: HEAD_WARDEN_CHARACTER_ID,
    name: 'Head Warden',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: [HEAD_WARDEN_SHACKLE_ID, HEAD_WARDEN_SLAM_ID, HEAD_WARDEN_STRIP_ID, WARDEN_FLICK_ID, WARDEN_CALL_ID],
    unitAITreeId: 'scriptedBoss',
};

/**
 * Court Magician: castle boss who fights through his dark crystals (`ENEMY_COURT_CRYSTAL`, placed by
 * the mission). He orders them one at a time to ram, burst or leap (`COURT_MAGICIAN_COMMANDS`). Blink (1405, ordered by
 * his AI tree), Mirror Swap (1406, cast every 10% HP lost by the `hpStep` component) and, enraged, the Crystal Laser super (1490). Keeps his distance (`aiSettings`), lets
 * the party land a few hits up close, then blinks away. Abilities and numbers in
 * `card_defs/14_enemy_court_magician/`.
 */
export const COURT_MAGICIAN_HP = 170;
/** HP he loses in each stretch before his final phase; a new crystal (Conjure Crystal 1407) ends each one. */
export const COURT_MAGICIAN_STRETCH_HP = [18, 19, 20, 22, 23] as const;
/** HP fractions at which he conjures a crystal: the end of each stretch. */
export const COURT_CRYSTAL_CONJURE_AT: readonly number[] = COURT_MAGICIAN_STRETCH_HP.map(
    (_, i) => 1 - COURT_MAGICIAN_STRETCH_HP.slice(0, i + 1).reduce((sum, hp) => sum + hp, 0) / COURT_MAGICIAN_HP,
);
/** HP fraction at which he enrages, with the last crystal (denser bursts, Crystal Laser). The rest is his final phase. */
export const COURT_MAGICIAN_ENRAGE_THRESHOLD = COURT_CRYSTAL_CONJURE_AT[COURT_CRYSTAL_CONJURE_AT.length - 1]!;
/** He casts Mirror Swap (1406) every time he loses this fraction of max HP. */
export const COURT_MAGICIAN_SWAP_HP_STEP = 0.1;
/** The shimmer that shows his next Mirror Swap is ready. */
export const COURT_MAGICIAN_SWAP_SHIELD: StepShieldDef = { triggerId: 'mirrorSwap', color: 0xf0abfc, glintColor: 0xffffff };
/** Crystals he starts with; Conjure Crystal (1407) adds one at each of `COURT_CRYSTAL_CONJURE_AT`. */
export const COURT_CRYSTAL_START_COUNT = 2;

export const ENEMY_COURT_MAGICIAN: EnemySpawnDef = {
    characterId: 'court_magician',
    name: 'Court Magician',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: ['1405', '1406', '1407', '1490'],
    aiSettings: { minRange: 160, maxRange: 300 },
    unitTags: [UnitTag.Boss, UnitTag.CrowdSpacingAnchor],
    unitAITreeId: 'courtMagician',
};

/** Battle variable that counts his broken seals: each point drops one of his chains (`renderOptions.anchorChains`). */
export const SEALED_MAGICIAN_BROKEN_VARIABLE = 'wt_seals_broken';

/**
 * The Court Magician bound in his circle: seen but never fought. Nothing can hit, target or move him, and he has no
 * abilities of his own. While he stands, dark crystals on his team have a living master (`standsInFor`) and do not fade.
 */
export const ENEMY_COURT_MAGICIAN_SEALED: EnemySpawnDef = {
    characterId: 'court_magician_sealed',
    name: 'Bound Figure', // TODO(story)
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: [],
    aiSettings: { maxRange: 0 },
    unitAITreeId: 'boundFixture',
};

/**
 * Court Magician's dark crystal: an untouchable fixture that never acts by itself. It rams (1404), bursts (1408) or
 * leaps (1409) when the magician, or whatever else commands it (a director, a trap), says so.
 */
export const ENEMY_COURT_CRYSTAL: EnemySpawnDef = {
    characterId: 'court_crystal',
    name: 'Dark Crystal',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: ['1404', '1408', '1409'],
    aiSettings: { maxRange: 0 },
    unitAITreeId: 'boundFixture',
};

/**
 * Prefix of the battle variables a familiar shouts from, one rune per hit: `<prefix>_0`, `<prefix>_1`, ... hold the
 * symbols. While they are unset it only screeches. See the `loopSequence` shout provider.
 */
export const FAMILIAR_SHOUT_SEQUENCE_VARIABLE = 'wt_rune_answer';

/**
 * Familiar raven: a quick nuisance that takes 1 damage from any hit and cannot be stunned or pushed. It trades places
 * with its see-through reflection (`reflection` component, which spawns `familiar_raven_reflection`) and calls out
 * (`shoutOnHit`) each time it is hit. It hovers just out of reach, and Forked Bolt (1410)
 * comes from both bodies at once.
 */
export const ENEMY_FAMILIAR_RAVEN: EnemySpawnDef = {
    characterId: 'familiar_raven',
    name: 'Twisted Raven',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: ['1410'],
    aiSettings: { edgeDistance: 20 },
    unitAITreeId: 'hunt',
};

/** The colour a dark crystal takes for its next attack, whoever commands it. */
export const COURT_CRYSTAL_ATTACK_COLORS = { ram: 0xef4444, nova: 0xff6ec7, glide: 0x8b3dff } as const;

/** Crystal attacks by ability id: the crystal's own (1404, 1408, 1409) and the magician's through it (1401, 1402). */
export const COURT_CRYSTAL_CAST_TINT: CastTintDef = {
    own: {
        '1404': COURT_CRYSTAL_ATTACK_COLORS.ram,
        '1408': COURT_CRYSTAL_ATTACK_COLORS.nova,
        '1409': COURT_CRYSTAL_ATTACK_COLORS.glide,
    },
    master: {
        '1401': COURT_CRYSTAL_ATTACK_COLORS.glide,
        '1402': COURT_CRYSTAL_ATTACK_COLORS.nova,
    },
};

/** Swarmling: fast small biter — two copies of Bite (0013) per round. */
export const ENEMY_SWARMLING: EnemySpawnDef = {
    characterId: 'swarmling',
    name: 'Swarmling',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: ['0013', '0013'],
    aiSettings: { maxRange: 70 },
    unitAITreeId: 'hunt',
};

/** Wild Lanternite — nature faction; neutral to players, hostile to shadow enemies. */
export const ALLY_LANTERNITE: EnemySpawnDef = {
    characterId: 'lanternite',
    name: 'Lanternite',
    position: { x: 0, y: 0 },
    teamId: 'nature',
    abilities: ['0010'],
    aiSettings: { maxRange: 600 },
    unitAITreeId: 'lanterniteNetwork',
};

/** Nest object — nature faction; spawns timed Lanternites; stays put (lanterniteNest mission field required). */
export const ALLY_LANTERNITE_NEST: EnemySpawnDef = {
    characterId: 'lanternite_nest',
    name: 'Lanternite Nest',
    position: { x: 0, y: 0 },
    teamId: 'nature',
    abilities: ['0014'],
    aiSettings: { maxRange: 0 },
    unitAITreeId: 'lanterniteNestIdle',
};

/**
 * Garden Heart node spawn templates. Every kind can sit anywhere in a tree (the Heart's Knots and Buds); the tree
 * layouts and growing live in `game/gardenHeart/`. Abilities and numbers in `card_defs/16_enemy_garden_heart/`.
 * All use the `gardenNode` AI tree: Buds drift toward the party on their Stem's leash, Knots and the Heart hold still. The Snapjaw (a fly-trap Bud)
 * lunges past its short leash and is reeled back.
 */
export const ENEMY_GARDEN_HEART: EnemySpawnDef = {
    characterId: 'garden_heart',
    name: 'The Garden Heart',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: [],
    aiSettings: { maxRange: 0 },
    unitTags: [UnitTag.Boss],
    unitAITreeId: 'gardenNode',
};

export const ENEMY_THORNSPITTER: EnemySpawnDef = {
    characterId: 'thornspitter',
    name: 'Thornspitter',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: ['1601'],
    aiSettings: { minRange: 120, maxRange: 380 },
    unitAITreeId: 'gardenNode',
};

export const ENEMY_POD_MORTAR: EnemySpawnDef = {
    characterId: 'pod_mortar',
    name: 'Pod Mortar',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: ['1602'],
    aiSettings: { minRange: 80, maxRange: 380 },
    unitAITreeId: 'gardenNode',
};

export const ENEMY_HIVE_GOURD: EnemySpawnDef = {
    characterId: 'hive_gourd',
    name: 'Hive Gourd',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: [],
    aiSettings: { maxRange: 0 },
    unitAITreeId: 'gardenNode',
};

export const ENEMY_CREEPER: EnemySpawnDef = {
    characterId: 'creeper',
    name: 'Creeper',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: ['1604'],
    aiSettings: { maxRange: 360 },
    unitAITreeId: 'gardenNode',
};

export const ENEMY_SNAPJAW: EnemySpawnDef = {
    characterId: 'snapjaw',
    name: 'Snapjaw',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: ['1610'],
    aiSettings: { maxRange: 200 },
    unitAITreeId: 'gardenNode',
};

export const ENEMY_GLOAM_LILY: EnemySpawnDef = {
    characterId: 'gloam_lily',
    name: 'Gloam Lily',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: ['1606'],
    aiSettings: { maxRange: 0 },
    unitAITreeId: 'gardenNode',
};

/**
 * Chess army: animated obsidian chess pieces (`game/boardPieces/`). Each carries the `boardPiece` component, which
 * plays its moves with Board Move (1801); nothing picks abilities for them. A director (the Chess Board) activates
 * them; without one, their own `boardPiece` AI tree does. Grid-bound: pushed whole squares, and always on a cell centre.
 */
export const CHESS_PAWN_HP = 24;
export const CHESS_KNIGHT_HP = 32;
export const CHESS_BISHOP_HP = 32;
export const CHESS_ROOK_HP = 50;
export const CHESS_QUEEN_HP = 70;
export const CHESS_KING_HP = 70;

function chessPieceSpawn(characterId: string, name: string): EnemySpawnDef {
    return {
        characterId,
        name,
        position: { x: 0, y: 0 },
        teamId: 'enemy',
        abilities: [],
        aiSettings: { maxRange: 0 },
        unitAITreeId: 'boardPiece',
    };
}

export const ENEMY_CHESS_PAWN: EnemySpawnDef = chessPieceSpawn('chess_pawn', 'Pawn');
export const ENEMY_CHESS_KNIGHT: EnemySpawnDef = chessPieceSpawn('chess_knight', 'Knight');
export const ENEMY_CHESS_BISHOP: EnemySpawnDef = chessPieceSpawn('chess_bishop', 'Bishop');
export const ENEMY_CHESS_ROOK: EnemySpawnDef = chessPieceSpawn('chess_rook', 'Rook');
export const ENEMY_CHESS_QUEEN: EnemySpawnDef = chessPieceSpawn('chess_queen', 'Queen');
export const ENEMY_CHESS_KING: EnemySpawnDef = chessPieceSpawn('chess_king', 'King');

/** Spawn template per moveset, for missions and directors that lay out an army. */
export const CHESS_PIECE_TEMPLATES: Readonly<Record<BoardMovesetId, EnemySpawnDef>> = {
    pawn: ENEMY_CHESS_PAWN,
    knight: ENEMY_CHESS_KNIGHT,
    bishop: ENEMY_CHESS_BISHOP,
    rook: ENEMY_CHESS_ROOK,
    queen: ENEMY_CHESS_QUEEN,
    king: ENEMY_CHESS_KING,
};

/**
 * The king's last stand: a killing blow while any of his pieces stands makes him castle with one (30 HP back, half
 * of that out of the other piece). Alone, he lifts off the floor and flies out over the north end of the board.
 */
export const CHESS_KING_LAST_STAND: BoardLastStandDef = {
    castle: { heal: 30, partnerCostShare: 0.5, shout: 'castling' },
    exit: { riseSec: 1.5, riseHeightPx: 36, flySec: 3, flyHeightPx: 90, fadeSec: 0.8, holdsHeroes: true },
    exitRows: 4,
};

/**
 * The Jailor: chapter 3's boss. His attack script (`jailorScript.ts`, run by the `scriptedBoss` tree) picks what he
 * casts; the key ring and the rats go off from his def's components. He has no `aiSettings`: nothing keeps him at a
 * range or steps him back while a cast recovers. Abilities and numbers in `card_defs/19_enemy_jailor/`.
 */
export const ENEMY_JAILOR: EnemySpawnDef = {
    characterId: JAILOR_CHARACTER_ID,
    name: 'The Jailor',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: [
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
    unitTags: [UnitTag.Boss, UnitTag.CrowdSpacingAnchor],
    unitAITreeId: 'scriptedBoss',
};

/**
 * The Jailor as part of the map: on his round behind the bars, where nothing reaches him and he does nothing by
 * himself. A `rounds` director walks him. He is no enemy to beat.
 */
export const ENEMY_JAILOR_ON_ROUNDS: EnemySpawnDef = {
    characterId: JAILOR_ON_ROUNDS_CHARACTER_ID,
    name: 'The Jailor',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: [],
    aiSettings: { maxRange: 0 },
    unitAITreeId: 'boundFixture',
};

/** The stake a shackle holds a hero to. It only stands there to be broken. */
export const ENEMY_GAOL_STAKE: EnemySpawnDef = {
    characterId: GAOL_STAKE_CHARACTER_ID,
    name: 'Gaol Stake',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: [],
    aiSettings: { maxRange: 0 },
    unitAITreeId: 'boundFixture',
};

/** Cell rat: runs for whoever is chained and nips. */
export const ENEMY_CELL_RAT: EnemySpawnDef = {
    characterId: CELL_RAT_CHARACTER_ID,
    name: 'Cell Rat',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: [CELL_RAT_BITE_ID],
    // Units give a hero more room than its body takes up; the reach counts that in.
    aiSettings: { maxRange: CELL_RAT_BITE.reachPx + CROWD_SPACING_PLAYER_RADIUS_PADDING },
    unitAITreeId: 'hunt',
};

/**
 * The Fallen King. Nobody can target or hurt him; the battle variables his mission sets move him from room to room
 * (`card_defs/21_enemy_king/kingScripts.ts`). This one has the throne room and the board.
 */
export const ENEMY_FALLEN_KING: EnemySpawnDef = {
    characterId: KING_CHARACTER_ID,
    name: 'The Fallen King',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: attackScriptAbilityIds(KING_SCRIPT),
    unitTags: [UnitTag.Boss],
    unitAITreeId: 'scriptedBoss',
};

/** The king from the great hall to the altar, where three pulses end him. */
export const ENEMY_FALLEN_KING_LAST: EnemySpawnDef = {
    ...ENEMY_FALLEN_KING,
    characterId: KING_LAST_CHARACTER_ID,
    abilities: attackScriptAbilityIds(KING_LAST_SCRIPT),
};
