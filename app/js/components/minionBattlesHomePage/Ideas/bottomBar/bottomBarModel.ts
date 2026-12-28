/**
 * Sample data and measurements for the bottom bar proposals (plan 0019). The hand and the first two items are real
 * abilities and items; the second utility item and the consumables do not exist yet and are stand-ins.
 */
import { ITEM_ICON_URLS } from '../../../../games/minion_battles/character_defs/items';
import { getAbilityUseConfig } from '../../../../games/minion_battles/abilities/abilityUses';
import type { ResourceDisplay } from '../../../../games/minion_battles/resources/Resource';
import { ALL_RESOURCE_DISPLAY_DEFS } from '../../../../games/minion_battles/resources/resourceDisplayDefs';

/** Which equipment slots the player has been given so far. */
export type SlotReveal = 'now' | 'utility' | 'all';

export const SLOT_REVEALS: readonly { value: SlotReveal; label: string }[] = [
    { value: 'now', label: 'Today: weapon + 1 utility' },
    { value: 'utility', label: '+ second utility' },
    { value: 'all', label: '+ four consumables' },
];

/** The use being recovered: how far along (0-1) and the seconds left. */
export interface SampleRecovery {
    fraction: number;
    secondsLeft: number;
}

export interface CardSample {
    abilityId: string;
    usesLeft: number;
    maxUses: number;
    recovery?: SampleRecovery;
    /** `unaffordable` greys the card and marks the missing resource. */
    state?: 'selected' | 'unaffordable';
}

export function sampleCard(abilityId: string, extra: Partial<CardSample> = {}): CardSample {
    const maxUses = getAbilityUseConfig(abilityId).maxUses;
    return { abilityId, usesLeft: maxUses, maxUses, ...extra };
}

/** A use part-way back, from the ability's own recovery time. */
export function recovering(abilityId: string, fraction: number): SampleRecovery {
    const seconds = getAbilityUseConfig(abilityId).recoverySeconds ?? 0;
    return { fraction, secondsLeft: Math.ceil(seconds * (1 - fraction)) };
}

export const LIGHT_BLAST_ID = '0801';

/** Five picked abilities: Punch, Light Blast (selected), Gather Light (one use recovering), Shield of Light, Rock Spike. */
export const HAND: readonly CardSample[] = [
    sampleCard('0120'),
    sampleCard(LIGHT_BLAST_ID, { state: 'selected' }),
    sampleCard('0804', { usesLeft: 1, recovery: recovering('0804', 0.6) }),
    sampleCard('0805'),
    sampleCard('0537', { state: 'unaffordable' }),
];

export type GearKind = 'weapon' | 'utility' | 'consumable';

export interface GearSample {
    id: string;
    kind: GearKind;
    name: string;
    /** Item art: a URL, or an inline SVG for the stand-ins. */
    iconUrl?: string;
    iconSvg?: string;
    /** The ability the item grants; stand-ins have none. */
    abilityId?: string;
    /** Weapons and utility items: uses that recover. Consumables: how many are carried. */
    usesLeft: number;
    maxUses: number;
    recovery?: SampleRecovery;
}

const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${body}</svg>`;

export const MACE: GearSample = {
    id: 'mace', kind: 'weapon', name: 'Mace', iconUrl: ITEM_ICON_URLS['014'], abilityId: '0115',
    usesLeft: 2, maxUses: 3, recovery: recovering('0115', 0.55),
};
export const TORCH: GearSample = {
    id: 'torch', kind: 'utility', name: 'Torch', iconUrl: ITEM_ICON_URLS['005'], abilityId: '0601', usesLeft: 1, maxUses: 1,
};
export const LANTERN: GearSample = {
    id: 'lantern', kind: 'utility', name: 'Lantern', usesLeft: 2, maxUses: 2,
    iconSvg: svg('<path d="M22 16a10 9 0 0 1 20 0" fill="none" stroke="#9aa0aa" stroke-width="3"/><rect x="20" y="16" width="24" height="6" rx="2" fill="#6b7280"/><rect x="22" y="22" width="20" height="26" rx="3" fill="#fde68a"/><path d="M32 27c5 6 5 9 5 11a5 5 0 0 1-10 0c0-2 0-5 5-11z" fill="#f59e0b"/><path d="M28 22v26M36 22v26" stroke="#4b5563" stroke-width="2"/><rect x="18" y="48" width="28" height="7" rx="2" fill="#6b7280"/>'),
};
export const CONSUMABLES: readonly GearSample[] = [
    {
        id: 'draught', kind: 'consumable', name: 'Red Draught', usesLeft: 2, maxUses: 3,
        iconSvg: svg('<rect x="27" y="8" width="10" height="7" rx="2" fill="#a16207"/><path d="M28 15h8v10l11 20a8 8 0 0 1-7 12H24a8 8 0 0 1-7-12l11-20z" fill="#dbeafe" opacity=".35" stroke="#cbd5e1" stroke-width="2"/><path d="M23 38h18l5 9a6 6 0 0 1-5 9H23a6 6 0 0 1-5-9z" fill="#ef4444"/><circle cx="29" cy="46" r="2" fill="#fecaca"/><circle cx="36" cy="50" r="1.6" fill="#fecaca"/>'),
    },
    {
        id: 'bandage', kind: 'consumable', name: 'Bandage', usesLeft: 1, maxUses: 1,
        iconSvg: svg('<g transform="rotate(-35 32 32)"><rect x="8" y="23" width="48" height="18" rx="9" fill="#fcd9b6" stroke="#b98a5e" stroke-width="2"/><rect x="23" y="23" width="18" height="18" fill="#f3e0c8" stroke="#b98a5e" stroke-width="1.5"/><circle cx="29" cy="29" r="1.4" fill="#b98a5e"/><circle cx="35" cy="29" r="1.4" fill="#b98a5e"/><circle cx="29" cy="35" r="1.4" fill="#b98a5e"/><circle cx="35" cy="35" r="1.4" fill="#b98a5e"/></g>'),
    },
    {
        id: 'powder', kind: 'consumable', name: 'Flash Powder', usesLeft: 3, maxUses: 3,
        iconSvg: svg('<path d="M20 26c-8 8-10 28 12 30 22-2 20-22 12-30z" fill="#a78b5f" stroke="#6b5637" stroke-width="2"/><path d="M20 26h24" stroke="#7c2d12" stroke-width="4" stroke-linecap="round"/><path d="M24 24l-4-8 8 3 4-8 4 8 8-3-4 8z" fill="#fde047"/><path d="M33 34l-6 9h5l-2 8 8-10h-5l3-7z" fill="#fef9c3"/>'),
    },
    {
        id: 'smoke', kind: 'consumable', name: 'Smoke Pot', usesLeft: 0, maxUses: 2,
        iconSvg: svg('<ellipse cx="32" cy="42" rx="18" ry="15" fill="#475569" stroke="#1e293b" stroke-width="2"/><rect x="25" y="22" width="14" height="8" rx="2" fill="#64748b"/><path d="M32 22c-6-6 6-8 0-15" stroke="#cbd5e1" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M42 20c6-4-2-8 4-12" stroke="#94a3b8" stroke-width="2.5" fill="none" stroke-linecap="round"/>'),
    },
];

/** Weapons, then utility items, then consumables; a slot that is not revealed yet is simply absent. */
export function gearFor(reveal: SlotReveal): { worn: readonly GearSample[]; consumables: readonly GearSample[] } {
    return {
        worn: reveal === 'now' ? [MACE, TORCH] : [MACE, TORCH, LANTERN],
        consumables: reveal === 'all' ? CONSUMABLES : [],
    };
}

export const HERO = { portraitId: 'healer', hp: 74, maxHp: 74 } as const;

/** The Light bar, two of seven. */
export const LIGHT: ResourceDisplay = {
    ...ALL_RESOURCE_DISPLAY_DEFS.find((d) => d.id === 'light')!,
    current: 2,
    max: 7,
};

// ---- Measurements ----

/** Width the frames are drawn at: a 1920 px monitor at 125% scaling. */
export const FRAME_W = 1536;
export const FRAME_H = 440;
/** The battle's side columns (`w-80`). */
export const SIDE_W = 320;
/** `px-3` either side of the row. */
export const ROW_PADDING = 24;

export const COMPACT = { w: 76, h: 88, gap: 8, icon: 44 } as const;
/** A consumable drawn as half a compact card; two stack in one card's height. */
export const HALF = { w: 76, h: 40 } as const;
export const TILE = { w: 285, h: 66, gap: 8 } as const;
export const TRAY = { w: 128, rest: 66, full: 186, gap: 8 } as const;
export const GEAR = { weapon: 60, utility: 52, consumable: 40, gap: 8 } as const;

/** Width of `count` equal boxes with a gap between them. */
export function rowWidth(count: number, w: number, gap: number): number {
    return count <= 0 ? 0 : count * w + (count - 1) * gap;
}

/** Width of the worn items in a row (a weapon, then utility items). */
export function wornWidth(reveal: SlotReveal): number {
    const { worn } = gearFor(reveal);
    return GEAR.weapon + (worn.length - 1) * (GEAR.utility + GEAR.gap);
}

/** Two-by-two block of consumable squares, or 0 before they are revealed. */
export function consumableBlockWidth(reveal: SlotReveal): number {
    return gearFor(reveal).consumables.length > 0 ? rowWidth(2, GEAR.consumable, GEAR.gap) : 0;
}
