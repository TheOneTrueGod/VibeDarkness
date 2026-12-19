import { afterEach, describe, expect, it } from 'vitest';
import { registerAbilityForTest } from '../../../abilities/AbilityRegistry';
import { getSelectTargetDefsFromTimings, resolveSelectPickForAim } from '../../../abilities/targeting';
import type { GameEngine } from '../../../game/GameEngine';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../../testing/harness/buildTinyBattleEngine';
import { MAX_DASH_DISTANCE as MAX_POUNCE_RANGE } from '../0702_Pounce/0702Ability';
import { SicEmAbility } from './0704Ability';

let engine: GameEngine | null = null;

afterEach(() => {
    engine?.destroy();
    engine = null;
});

describe("Sic 'em target pick", () => {
    it("keeps a pick beyond the player's range where it was clicked (the pounce starts at the spirit)", () => {
        registerAbilityForTest(SicEmAbility);
        engine = buildTinyBattleEngine({ gridW: 16, gridH: 10, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: 120,
            y: 200,
            abilities: [SicEmAbility.id],
        });
        const selectDef = getSelectTargetDefsFromTimings(SicEmAbility, player, engine)[0]!;
        const click = { x: player.x + MAX_POUNCE_RANGE * 2.5, y: player.y + 30 };
        const pick = resolveSelectPickForAim(SicEmAbility, player, selectDef, click, click, {}, engine);
        expect(pick?.resolved).toEqual({ type: 'pixel', position: click });
    });
});
