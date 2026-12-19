/**
 * Corpses, and reviving a fallen player by standing near or with Resurrect. First scenario: a boar dies beside two players and sends its food to the nearest; then one player falls and the other
 * Resurrects them through the real order path.
 */
import { RESURRECT_ABILITY_ID, RESURRECT_HP_FRACTION } from '../../../card_defs/utility/0602_Resurrect/0602Constants';
import { PROXIMITY_REVIVE_PRESETS } from '../../../game/units/proximityReviveDef';
import type { GameEngine } from '../../../game/GameEngine';
import { createUnitFromSpawnConfig } from '../../../game/units/index';
import { buildTinyBattleEngine, MOVE_ONLY_ABILITY_ID, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../harness/buildTinyBattleEngine';
import type { ScenarioDefinition } from '../../types';

const BOAR_ID = 'corpse_boar';
const ALLY_PLAYER_ID = 'corpse_ally';

const ally = (engine: GameEngine) => engine.units.find((u) => u.ownerId === ALLY_PLAYER_ID);

export const resurrectFallenPlayerScenario: ScenarioDefinition = {
    id: 'resurrect_fallen_player',
    title: 'Resurrect (0602): a fallen player leaves a corpse and is brought back; a boar leaves its own',
    category: 'general',
    generalSection: 'Corpses',
    maxDurationMs: 4000,

    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 16, gridH: 8, localPlayerId: TINY_BATTLE_PLAYER_ID });
        spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, x: 220, y: 180, abilities: [RESURRECT_ABILITY_ID] });
        const fallen = spawnTinyPlayerUnit(engine, { playerId: ALLY_PLAYER_ID, name: 'Ally', x: 320, y: 180, abilities: [] });
        const boar = createUnitFromSpawnConfig(
            { id: BOAR_ID, characterId: 'boar', name: 'Boar', x: 420, y: 100, teamId: 'enemy', ownerId: 'ai', abilities: [] },
            engine.eventBus,
            engine,
        );
        engine.addUnit(boar, 'initialGameSpawn');
        for (const unit of [boar, fallen]) unit.takeDamage(unit.hp, null, engine.eventBus);
        engine.state.unitManager.cleanupInactive();
        return engine;
    },

    getInitialOrders(engine) {
        const caster = engine.getLocalPlayerUnit()!;
        const corpse = engine.getCorpses().find((r) => r.unit.ownerId === ALLY_PLAYER_ID)!;
        return [{ unitId: caster.id, abilityId: RESURRECT_ABILITY_ID, targets: [{ type: 'unit', unitId: corpse.unit.id }] }];
    },

    assertPass(engine) {
        const revived = ally(engine);
        return (
            revived?.isAlive() === true &&
            revived.hp === Math.round(revived.getEffectiveMaxHp() * RESURRECT_HP_FRACTION) &&
            engine.getCorpses().map((r) => r.unit.id).join() === BOAR_ID
        );
    },

    failureMessage(engine) {
        return `t=${engine.gameTime.toFixed(2)}s; ally hp=${ally(engine)?.hp ?? 'dead'}; corpses=[${engine.getCorpses().map((r) => r.unit.name).join(',')}]`;
    },
};

/** A player walks up to a fallen friend and waits there until the revive bar is full. */
export const proximityReviveScenario: ScenarioDefinition = {
    id: 'proximity_revive',
    title: 'Standing by a fallen player fills their revive bar and brings them back',
    category: 'general',
    generalSection: 'Corpses',
    maxDurationMs: 9000,

    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 16, gridH: 8, localPlayerId: TINY_BATTLE_PLAYER_ID });
        spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, x: 100, y: 180, abilities: [] });
        const fallen = spawnTinyPlayerUnit(engine, { playerId: ALLY_PLAYER_ID, name: 'Ally', x: 340, y: 180, abilities: [] });
        fallen.takeDamage(fallen.hp, null, engine.eventBus);
        engine.state.unitManager.cleanupInactive();
        return engine;
    },

    getInitialOrders(engine) {
        const path = [2, 3, 4, 5, 6, 7].map((col) => ({ col, row: 4 }));
        return [{ unitId: engine.getLocalPlayerUnit()!.id, abilityId: MOVE_ONLY_ABILITY_ID, targets: [], movePath: path }];
    },

    assertPass(engine) {
        return ally(engine)?.hp === PROXIMITY_REVIVE_PRESETS.player().hp
            && engine.getLocalPlayerUnit()?.statistics.playersRevived === 1;
    },

    failureMessage(engine) {
        return `t=${engine.gameTime.toFixed(2)}s; bar=${engine.getCorpses()[0]?.reviveProgress.toFixed(2)}; ally hp=${ally(engine)?.hp ?? 'dead'}`;
    },
};
