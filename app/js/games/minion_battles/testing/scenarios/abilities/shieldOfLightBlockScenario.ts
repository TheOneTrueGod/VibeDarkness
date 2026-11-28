/**
 * Shield of Light (0805) directional block: the caster picks a direction at cast start, and once the
 * block opens an enemy punching from that side hits nothing (no HP loss, HP shield untouched).
 */

import type { ScenarioDefinition } from '../../types';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../harness/buildTinyBattleEngine';
import { createUnitFromSpawnConfig } from '../../../game/units/index';
import { initializeAbilityRuntimeForUnit } from '../../../abilities/abilityUses';
import { Light } from '../../../resources/Light';
import { SHIELD_BUFF_TYPE, type ShieldBuff } from '../../../buffs/ShieldBuff';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import {
    LIGHT_SHIELD_BLOCK_INTERRUPT_AT,
    LIGHT_SHIELD_HP,
    LIGHT_SHIELD_LIGHT_COST,
    LIGHT_SHIELD_PREFIRE_TIME,
    SHIELD_OF_LIGHT_ABILITY_ID,
} from '../../../card_defs/08_light_core/0805_ShieldOfLight/0805Constants';

const P = TINY_BATTLE_PLAYER_ID;
const ATTACKER_ID = 'shield_of_light_attacker';
/** Wolf punch (melee strike). */
const PUNCH_ID = '0120';

const PLAYER_POS = { x: 4 * CELL_SIZE + CELL_SIZE / 2, y: 3 * CELL_SIZE + CELL_SIZE / 2 };
/** Within punch range, on the side the player blocks. */
const ATTACKER_POS = { x: PLAYER_POS.x + 30, y: PLAYER_POS.y };
const AIM_PIXEL = { x: PLAYER_POS.x + 4 * CELL_SIZE, y: PLAYER_POS.y };

/** The punch is ordered once the block is open. */
const ATTACK_AT = LIGHT_SHIELD_PREFIRE_TIME + 0.1;
/** Checked before the cast pauses at its break-off, with time for the punch to have landed. */
const CHECK_AT = LIGHT_SHIELD_PREFIRE_TIME + LIGHT_SHIELD_BLOCK_INTERRUPT_AT - 0.2;

function toTick(seconds: number): number {
    return Math.ceil(seconds * 60);
}

let attackerCast = false;

function playerShield(engine: { getLocalPlayerUnit(): { buffs: { _type: string }[] } | null | undefined }): ShieldBuff | undefined {
    return engine.getLocalPlayerUnit()?.buffs.find((b) => b._type === SHIELD_BUFF_TYPE) as ShieldBuff | undefined;
}

export const shieldOfLightBlockScenario: ScenarioDefinition = {
    id: 'shield_of_light_block_e2e',
    title: 'Shield of Light (0805): blocks a punch from the chosen side and keeps the HP shield',
    category: 'ability',
    maxDurationMs: 4000,

    buildEngine() {
        attackerCast = false;
        const engine = buildTinyBattleEngine({ gridW: 10, gridH: 8, localPlayerId: P, grass: true });
        const player = spawnTinyPlayerUnit(engine, {
            playerId: P,
            x: PLAYER_POS.x,
            y: PLAYER_POS.y,
            abilities: [SHIELD_OF_LIGHT_ABILITY_ID],
        });
        const light = new Light();
        player.attachResource(light, engine.eventBus);
        light.add(LIGHT_SHIELD_LIGHT_COST + 2);

        const attacker = createUnitFromSpawnConfig(
            {
                id: ATTACKER_ID,
                characterId: 'alpha_wolf',
                name: 'Attacker',
                x: ATTACKER_POS.x,
                y: ATTACKER_POS.y,
                teamId: 'enemy',
                ownerId: 'ai',
                abilities: [PUNCH_ID],
            },
            engine.eventBus,
        );
        initializeAbilityRuntimeForUnit(attacker);
        engine.addUnit(attacker, 'initialGameSpawn');

        // Pre-queued so the punch lands after the block opens (getInitialOrders takes one order per unit).
        engine.state.orderMgr.queueOrder(toTick(ATTACK_AT), {
            unitId: ATTACKER_ID,
            abilityId: PUNCH_ID,
            targets: [{ type: 'pixel', position: PLAYER_POS }],
        });
        return engine;
    },

    getInitialOrders(engine) {
        const player = engine.getLocalPlayerUnit()!;
        return [{
            unitId: player.id,
            abilityId: SHIELD_OF_LIGHT_ABILITY_ID,
            targets: [{ type: 'pixel' as const, position: AIM_PIXEL }],
        }];
    },

    assertPass(engine) {
        const attacker = engine.getUnit(ATTACKER_ID);
        if (attacker && attacker.activeAbilities.length > 0) attackerCast = true;
        if (engine.gameTime < CHECK_AT) return false;

        const player = engine.getLocalPlayerUnit();
        if (!player || !attackerCast) return false;
        const shield = playerShield(engine);
        return (
            player.hp === player.maxHp &&
            !!shield &&
            shield.theme === 'light' &&
            shield.remainingHp >= LIGHT_SHIELD_HP - 0.01
        );
    },

    failureMessage(engine) {
        const player = engine.getLocalPlayerUnit();
        const shield = playerShield(engine);
        return [
            `t=${engine.gameTime.toFixed(2)}s`,
            `attacker cast=${attackerCast}`,
            `hp=${player?.hp}/${player?.maxHp} (expected no loss)`,
            `shield=${shield ? shield.remainingHp.toFixed(2) : 'missing'} (expected ${LIGHT_SHIELD_HP})`,
        ].join('; ');
    },
};
