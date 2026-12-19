/**
 * Rules for the Ready that a Continue into the next mission lobby sends on its own (solo play only).
 * See `app/js/app/autoReadyLobby.ts` for the lobby mark.
 */
import { SPECTATOR_ID, isControlEnemy } from '../../../state';

/**
 * True when the handed-off lobby is a one-player party. Judged by the live player list AND the
 * carried character selections: right after a handoff the live list holds only the local player
 * until the first poll, while the selections already name the whole party.
 */
export function isSoloHandoff(
    players: Record<string, unknown>,
    characterSelections: Record<string, string>,
): boolean {
    if (Object.keys(players).length > 1) return false;
    const partyCharacters = Object.values(characterSelections).filter(
        (id) => !!id && id !== SPECTATOR_ID && !isControlEnemy(id),
    );
    return partyCharacters.length <= 1;
}

/**
 * Whether the loadout lets an automatic Ready go out. `prepAbilityReady` is null until the ability
 * picker has reported; an automatic Ready waits for that report (the manual button does not).
 */
export function loadoutAllowsAutoReady(hasLoadoutPicker: boolean, prepAbilityReady: boolean | null): boolean {
    return !hasLoadoutPicker || prepAbilityReady === true;
}

/**
 * Whether a Continue hand-off may skip Prepare for this loadout: only when every available ability
 * already fits in the slots. With more abilities than slots, picking which to bring is what Prepare is
 * for, so it is shown (e.g. a rest spot just granted a new ability). `selectionRequired` is null until
 * the ability picker reports; the skip waits for that report.
 */
export function handoffAllowsSkippingPrepare(hasLoadoutPicker: boolean, selectionRequired: boolean | null): boolean {
    return !hasLoadoutPicker || selectionRequired === false;
}
