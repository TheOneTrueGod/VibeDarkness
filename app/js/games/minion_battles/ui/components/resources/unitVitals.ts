/** What the HUD shows about one hero: health, movement, portrait and resources. */
import { useSyncExternalStore } from 'react';
import type { Unit } from '../../../game/units/Unit';
import { PLAYER_CHARACTER_ID } from '../../../game/units/unit_defs/unitDef';
import { getTotalShieldHp } from '../../../game/units/unitShield';
import { getPortrait } from '../../../character_defs/portraits';
import type { ResourceDisplay } from '../../../resources/Resource';
import { ALL_RESOURCE_DISPLAY_DEFS } from '../../../resources/resourceDisplayDefs';
import {
    getResourceBarDebugEnabled,
    getResourceBarDebugFill,
    subscribeResourceBarDebug,
} from '../../../../../debugFlags';

export interface UnitVitals {
    hp: number;
    maxHp: number;
    /** Max health once injury is taken off, rounded up. */
    effectiveMaxHp: number;
    injury: number;
    shieldHp: number;
    hungerPenalty: number;
    /** Null when the unit has no movement points. */
    movement: { current: number; max: number } | null;
    /** Set only while a combo is past its first step. */
    comboCount: number | undefined;
    portraitPicture: string | undefined;
    /** The resources to draw as rows or cells. */
    resources: ResourceDisplay[];
}

export function useUnitVitals(unit: Unit | null): UnitVitals | null {
    const debugEnabled = useSyncExternalStore(
        subscribeResourceBarDebug,
        getResourceBarDebugEnabled,
        getResourceBarDebugEnabled,
    );
    const debugFill = useSyncExternalStore(
        subscribeResourceBarDebug,
        getResourceBarDebugFill,
        getResourceBarDebugFill,
    );
    if (!unit) return null;

    const allResources: ResourceDisplay[] = debugEnabled
        ? ALL_RESOURCE_DISPLAY_DEFS.map((def) => ({
              ...def,
              current: Math.round((debugFill / 100) * def.max),
          }))
        : unit.resources;
    const movement = allResources.find((r) => r.id === 'movement_points');

    return {
        hp: debugEnabled ? Math.round((debugFill / 100) * unit.maxHp) : unit.hp,
        maxHp: unit.maxHp,
        effectiveMaxHp: Math.ceil(unit.getEffectiveMaxHp()),
        injury: debugEnabled ? 0 : unit.hpInjury,
        shieldHp: getTotalShieldHp(unit),
        hungerPenalty: unit.hungerPenalty,
        movement: movement ? { current: Math.floor(movement.current), max: movement.max } : null,
        comboCount: unit.activeAbilities.find((a) => (a.comboCount ?? 1) > 1)?.comboCount,
        portraitPicture:
            unit.characterId === PLAYER_CHARACTER_ID && unit.portraitId
                ? getPortrait(unit.portraitId)?.picture
                : undefined,
        // Movement has its own icons. A resource that reserves another's slots (Heat) is drawn inside
        // that resource's bar.
        resources: allResources.filter((r) => r.id !== 'movement_points' && !r.reservesSlotsOf),
    };
}
