/**
 * Pet follow formations: where a guarding pet stands round its owner when its def has a `followFormation`
 * (see `PetFollowFormation` in `pet_defs/petDef.ts`). Pure geometry; `pet_follow` walks the pet to the slot.
 */

import type { Unit } from '../../Unit';
import type { PetFollowFormation } from '../../pet_defs/petDef';
import { peekPetState } from '../../components/petComponent';

/** Heading assumed before the owner has ever walked: facing up the screen, so pets trail below. */
const DEFAULT_OWNER_HEADING = { x: 0, y: -1 } as const;

/**
 * The owner's living pets of `petDefId`, in the order they joined (`petState.unitIds`). A pet's index here is
 * its formation slot, so slots stay stable while pets live and close up when one dies.
 */
export function getFormationMates(owner: Unit, petDefId: string, getUnit: (id: string) => Unit | undefined | null): Unit[] {
    const ids = peekPetState(owner)?.unitIds ?? [];
    const mates: Unit[] = [];
    for (const id of ids) {
        const pet = getUnit(id);
        if (!pet?.isAlive()) continue;
        if (peekPetState(pet)?.defId !== petDefId) continue;
        mates.push(pet);
    }
    return mates;
}

/**
 * World point of slot `index` of `count` in `formation` round `owner`. `trailingArc`: an arc `distance` px behind the
 * owner's last walking direction, the slots spread evenly over `arcDegrees` (one pet stands straight behind).
 */
export function resolveFormationSlot(
    owner: Pick<Unit, 'x' | 'y' | 'lastMoveHeading'>,
    formation: PetFollowFormation,
    index: number,
    count: number,
): { x: number; y: number } {
    const heading = owner.lastMoveHeading ?? DEFAULT_OWNER_HEADING;
    const behind = Math.atan2(-heading.y, -heading.x);
    const arc = (formation.arcDegrees * Math.PI) / 180;
    const offset = count <= 1 ? 0 : -arc / 2 + (arc * index) / (count - 1);
    const angle = behind + offset;
    return {
        x: owner.x + Math.cos(angle) * formation.distance,
        y: owner.y + Math.sin(angle) * formation.distance,
    };
}

/** The formation slot `pet` should hold round `owner`, or null when the pet is not one of the owner's mates. */
export function resolvePetFormationSlot(
    pet: Unit,
    owner: Unit,
    formation: PetFollowFormation,
    getUnit: (id: string) => Unit | undefined | null,
): { x: number; y: number } | null {
    const defId = peekPetState(pet)?.defId;
    if (!defId) return null;
    const mates = getFormationMates(owner, defId, getUnit);
    const index = mates.findIndex((m) => m.id === pet.id);
    if (index < 0) return null;
    return resolveFormationSlot(owner, formation, index, mates.length);
}
