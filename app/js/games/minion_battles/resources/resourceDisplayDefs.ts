import type { ResourceDisplay } from './Resource';
import { LIGHT_RESOURCE_COLOR, LIGHT_STARTING_MAX } from './Light';
import { CHARGE_MAX, CHARGE_PER_ROUND, CHARGE_RESOURCE_COLOR } from './Charge';
import { HEAT_BORDER_COLOR, HEAT_RESOURCE_COLOR } from './Heat';
import { MOVEMENT_BASE_MAX } from './Movement';
import { GRAVITY_DEFAULT_MAX, GRAVITY_TOOLTIP_NOTES } from './Gravity';
import { KINSHIP_EMPTY_COLOR, KINSHIP_MAX, KINSHIP_RESOURCE_COLOR, KINSHIP_TOOLTIP_LINES } from './Kinship';
import {
    MOMENTUM_MAX,
    MOMENTUM_PIP_ACCENT_COLOR,
    MOMENTUM_PIP_GUST_COLOR,
    MOMENTUM_RESOURCE_COLOR,
    MOMENTUM_TOOLTIP_LINES,
} from './Momentum';
import { ROCK_MAX } from './Rock';
import { REFLEX_MAX, REFLEX_PER_ROUND, REFLEX_RESOURCE_COLOR } from './Reflex';
import { STATIC_MAX, STATIC_PIP_CRACKLE_COLOR, STATIC_RESOURCE_COLOR } from './Static';
import { WATER_BAR_DEEP_COLOR, WATER_BAR_STYLE, WATER_DEFAULT_MAX, WATER_RESOURCE_COLOR, WATER_TOOLTIP_LINES } from './Water';

/** All known resource types with their display metadata, ordered for the debug panel. */
export const ALL_RESOURCE_DISPLAY_DEFS: Array<Omit<ResourceDisplay, 'current'>> = [
    // #f87171 matches Tailwind's red-400 — the colour UnitResourcePanel's bottom-left heart icon uses.
    { id: 'hp',          name: 'Health',      color: '#f87171', iconName: 'Heart',      max: 100 },
    { id: 'shield',      name: 'Shield',      color: '#0ea5e9', iconName: 'Shield',     max: 100 },
    { id: 'light',       name: 'Light',       color: LIGHT_RESOURCE_COLOR, iconName: 'Sun',        max: LIGHT_STARTING_MAX },
    { id: 'rock',        name: 'Rock',        color: '#92400e', iconName: 'Mountain',   max: ROCK_MAX },
    { id: 'ammo',        name: 'Ammo',        color: '#eab308', iconName: 'Crosshair',  max: 100 },
    { id: 'gravity',     name: 'Gravity',     color: '#a855f7', iconName: 'Atom',       max: GRAVITY_DEFAULT_MAX, tooltipNotes: GRAVITY_TOOLTIP_NOTES },
    { id: 'mana',        name: 'Mana',        color: '#3b82f6', iconName: 'Wand2',      max: 100 },
    { id: 'rage',        name: 'Rage',        color: '#ef4444', iconName: 'Flame',      max: 100 },
    { id: 'resonance',   name: 'Resonance',   color: '#84cc16', iconName: 'Layers',     max: 100 },
    { id: 'super',       name: 'Super',       color: '#38bdf8', iconName: 'Zap',        max: 3 },
    { id: 'movement_points', name: 'Movement Points', color: '#22c55e', iconName: 'Footprints', max: MOVEMENT_BASE_MAX },
    { id: 'charge', name: 'Charge', color: CHARGE_RESOURCE_COLOR, iconName: 'Swords', max: CHARGE_MAX, perRoundGain: CHARGE_PER_ROUND, barStyle: 'pips' },
    // Drawn inside Charge's bar (`reservesSlotsOf`), never on a row of its own.
    { id: 'heat', name: 'Heat', color: HEAT_RESOURCE_COLOR, iconName: 'Flame', max: CHARGE_MAX, barStyle: 'pips', pipShape: 'flame', pipBorderColor: HEAT_BORDER_COLOR, reservesSlotsOf: 'charge' },
    { id: 'static', name: 'Static', color: STATIC_RESOURCE_COLOR, iconName: 'CloudLightning', max: STATIC_MAX, barStyle: 'pips', pipCrackleColor: STATIC_PIP_CRACKLE_COLOR },
    { id: 'water', name: 'Water', color: WATER_RESOURCE_COLOR, iconName: 'Droplet', max: WATER_DEFAULT_MAX, barStyle: WATER_BAR_STYLE, barDeepColor: WATER_BAR_DEEP_COLOR, tooltipLines: WATER_TOOLTIP_LINES },
    { id: 'kinship', name: 'Kinship', color: KINSHIP_RESOURCE_COLOR, iconName: 'PawPrint', max: KINSHIP_MAX, tooltipLines: KINSHIP_TOOLTIP_LINES, barStyle: 'pips', pipShape: 'paw', pipEmptyColor: KINSHIP_EMPTY_COLOR },
    { id: 'momentum', name: 'Momentum', color: MOMENTUM_RESOURCE_COLOR, iconName: 'Wind', max: MOMENTUM_MAX, tooltipLines: MOMENTUM_TOOLTIP_LINES, barStyle: 'pips', pipShape: 'swirl', pipAccentColor: MOMENTUM_PIP_ACCENT_COLOR, pipGustColor: MOMENTUM_PIP_GUST_COLOR },
    { id: 'reflex', name: 'Reflex', color: REFLEX_RESOURCE_COLOR, iconName: 'Zap', max: REFLEX_MAX, perRoundGain: REFLEX_PER_ROUND, barStyle: 'pips' },
];

/** Convenience export for the handful of places that render a plain shield icon/overlay (not via ResourceIcon). */
export const SHIELD_RESOURCE_COLOR = ALL_RESOURCE_DISPLAY_DEFS.find((d) => d.id === 'shield')!.color;
