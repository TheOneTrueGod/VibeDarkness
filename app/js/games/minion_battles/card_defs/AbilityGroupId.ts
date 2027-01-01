/**
 * Character/group IDs for ability card numbering.
 * First 2 digits of a 4-digit card id (e.g. 00 = enemy, 01 = warrior, 02 = ranger).
 * **05 = Earth** skill tree (see `card_defs/05_earth_core/` and `EarthCore.md`). Generic utility cards use **06**.
 * **07 = Command** pet/companion tree (see `card_defs/07_command_core/`).
 * **08 = Light** skill tree (see `card_defs/08_light_core/`).
 * **09 = Gravity** skill tree (see `card_defs/09_gravity_core/` and `GravityCore.md`).
 * **10 = Armory** skill tree (see `card_defs/10_armory_core/AGENTS.md` and `ArmoryCore.md`).
 * **11 = Husk** enemy family (see `card_defs/11_enemy_husk/`).
 * **12 = Iron Warden** enemy family: a lesser gaoler with a chain (see `card_defs/12_enemy_warden/`).
 * **13 = Storm** skill tree (see `card_defs/13_storm_core/StormCore.md`).
 * **14 = Court Magician** enemy family (see `card_defs/14_enemy_court_magician/`).
 * **16 = Garden Heart** enemy family (see `card_defs/16_enemy_garden_heart/`).
 * **15 = Water** skill tree (see `card_defs/15_water/AGENTS.md`); its first cards overlap the Blood Mage.
 * **17 = Winddancer** skill tree (see card_defs/17_winddancer_core/WinddancerCore.md)
 * **18 = Chess** enemy family: the Great Hall's board pieces (see `card_defs/18_enemy_chess/AGENTS.md`).
 * **19 = Jailor** enemy family: the chained yard boss, his rats and the yard's own fire (see `card_defs/19_enemy_jailor/`).
 * **20 = Castle traps**: slits in the walls, rings in the floor, the bell; nobody casts them (see `card_defs/20_castle_traps/`).
 * **21 = Fallen King** enemy family: the last boss, his ghosts and the dark itself (see `card_defs/21_enemy_king/`).
 * **03 = Mage** is the Blood Mage tree (`card_defs/03_blood_mage/`, see its `AGENTS.md`).
 *
 * Convention for new groups (full rules in `card_defs/SKILL.md`, **Folder and id convention**): one group per
 * weapon line, core or enemy family; folder `card_defs/NN_slug/` where NN is the group's two digits; append the
 * next free member here first and add a doc line pointing at the folder. Flat `00xx`/`01xx`/`02xx` folders are
 * legacy and stay in place. Never reuse a retired id.
 */
export enum AbilityGroupId {
    Enemy = 0,
    Warrior = 1,
    Ranger = 2,
    Mage = 3,
    Healer = 4,
    Earth = 5,
    Utility = 6,
    Command = 7,
    Light = 8,
    Gravity = 9,
    Armory = 10,
    EnemyHusk = 11,
    EnemyWarden = 12,
    Storm = 13,
    EnemyCourtMagician = 14,
    Water = 15,
    EnemyGardenHeart = 16,
    Winddancer = 17,
    EnemyChess = 18,
    EnemyJailor = 19,
    CastleTraps = 20,
    EnemyKing = 21,
}

export function formatGroupId(group: AbilityGroupId): string {
    return String(group).padStart(2, '0');
}
