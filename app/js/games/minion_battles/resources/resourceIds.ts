/**
 * Canonical IDs for unit resources that serialize on checkpoints and must round-trip
 * through {@link createResourceFromId}. Add new entries here first — TypeScript will
 * flag any factory map that omits a case.
 */
export const ResourceId = {
    Light: 'light',
    Rock: 'rock',
    Ammo: 'ammo',
    Gravity: 'gravity',
    Mana: 'mana',
    Rage: 'rage',
    Resonance: 'resonance',
    MovementPoints: 'movement_points',
    Super: 'super',
    Charge: 'charge',
    Heat: 'heat',
    Static: 'static',
    Water: 'water',
    Reflex: 'reflex',
    Kinship: 'kinship',
    Momentum: 'momentum',
} as const;

export type ResourceId = (typeof ResourceId)[keyof typeof ResourceId];

/** Every {@link ResourceId} that can appear in unit checkpoint JSON. */
export const ALL_SERIALIZABLE_RESOURCE_IDS: readonly ResourceId[] = [
    ResourceId.Light,
    ResourceId.Rock,
    ResourceId.Ammo,
    ResourceId.Gravity,
    ResourceId.Mana,
    ResourceId.Rage,
    ResourceId.Resonance,
    ResourceId.MovementPoints,
    ResourceId.Super,
    ResourceId.Charge,
    ResourceId.Heat,
    ResourceId.Static,
    ResourceId.Water,
    ResourceId.Reflex,
    ResourceId.Kinship,
    ResourceId.Momentum,
];

const RESOURCE_ID_SET = new Set<string>(ALL_SERIALIZABLE_RESOURCE_IDS);

export function isResourceId(id: string): id is ResourceId {
    return RESOURCE_ID_SET.has(id);
}
