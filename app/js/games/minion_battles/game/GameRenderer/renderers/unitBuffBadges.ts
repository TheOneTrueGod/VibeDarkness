/**
 * Buff badges on the battle map: a row of small round badges above a player unit's health bar, one per
 * HUD indicator of a buff (`Buff.hudDefs`) that has a seconds timer (`Buff.hudTimer`).
 *
 * Each badge mirrors the HUD's `BuffIcon` (ui/components/buffs): the buff's colour, an outline glyph
 * near the top, and the seconds left in small white text on a dark band across the bottom. Its
 * polarity border (green for buffs, red for debuffs) doubles as the countdown: it drains clockwise
 * from the top as time runs out. Only player-controlled units show them. Render-only.
 */

import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { Unit } from '../../units/Unit';
import type { BuffHudIconId, BuffHudPolarity } from '../../../buffs/buffHudDef';
import { buffIconBandText } from '../../../ui/components/buffs/buffHud';
import { strokeClockwiseArc } from './castStateRingVisual';

const ROW_LABEL = 'buffBadges';
/** Outer radius, border included. */
export const BUFF_BADGE_RADIUS = 11;
const BUFF_BADGE_GAP = 3;
/** Gap between the bottom of the badge row and the top of the health bar. */
const ROW_GAP_ABOVE_HP_BAR = 4;
const BORDER_WIDTH = 2;
/** Tailwind green-500 / red-500, the HUD icon's polarity borders. */
const BORDER_COLOR: Record<BuffHudPolarity, number> = { buff: 0x22c55e, debuff: 0xef4444 };
/** The spent part of the border. */
const BORDER_TRACK_COLOR = 0x000000;
/** Height of the dark time band across the bottom, as a share of the diameter (HUD: 11 of 28 px). */
const TIME_BAND_SHARE = 0.4;
const TIME_BAND_ALPHA = 0.7;
const GLYPH_STROKE = 1.5;

const TIME_STYLE = new TextStyle({
    fontFamily: 'Arial, Helvetica, sans-serif',
    fontSize: 7,
    fontWeight: '600',
    fill: 0xffffff,
});

export interface BuffBadgeModel {
    key: string;
    icon: BuffHudIconId;
    polarity: BuffHudPolarity;
    backgroundColor: number;
    remainingSeconds: number;
    /** Share of the buff's time still left, 0 to 1 (the border). */
    fraction: number;
    /** Shown in the band in place of the time left when set. */
    count?: number;
}

/** Badges for a unit right now, newest first. Empty for units that are not player-controlled. */
export function buffBadgeModels(unit: Unit, gameTime: number): BuffBadgeModel[] {
    if (!unit.isPlayerControlled() || !unit.isAlive()) return [];
    const out: { model: BuffBadgeModel; appliedAt: number }[] = [];
    for (const buff of unit.buffs) {
        const defs = buff.hudDefs;
        if (defs.length === 0) continue;
        const timer = buff.hudTimer(gameTime, unit.localTime);
        if (!timer || timer.remaining <= 0 || timer.total <= 0) continue;
        for (const def of defs) {
            out.push({
                appliedAt: buff.appliedAtTime,
                model: {
                    key: def.key,
                    icon: def.icon,
                    polarity: def.polarity,
                    backgroundColor: def.backgroundColor,
                    remainingSeconds: timer.remaining,
                    fraction: Math.min(1, timer.remaining / timer.total),
                    ...(def.count !== undefined ? { count: def.count } : {}),
                },
            });
        }
    }
    out.sort((a, b) => b.appliedAt - a.appliedAt || a.model.key.localeCompare(b.model.key));
    return out.map((e) => e.model);
}

/** Outline glyph (lucide-style strokes), centred on (0, cy), about `size` px tall. */
function drawGlyph(g: Graphics, icon: BuffHudIconId, cy: number, size: number): void {
    const h = size / 2;
    const style = { color: 0xffffff, width: GLYPH_STROKE, join: 'round' as const, cap: 'round' as const };
    if (icon === 'shield') {
        // Lucide "Shield": flat-ish top with shoulders, tapering to a point.
        g.moveTo(0, cy - h);
        g.lineTo(h * 0.85, cy - h * 0.62);
        g.lineTo(h * 0.85, cy + h * 0.05);
        g.quadraticCurveTo(h * 0.8, cy + h * 0.65, 0, cy + h);
        g.quadraticCurveTo(-h * 0.8, cy + h * 0.65, -h * 0.85, cy + h * 0.05);
        g.lineTo(-h * 0.85, cy - h * 0.62);
        g.closePath();
        g.stroke(style);
        return;
    }
    // Lucide "Clock".
    g.circle(0, cy, h);
    g.moveTo(0, cy - h * 0.55);
    g.lineTo(0, cy);
    g.lineTo(h * 0.4, cy + h * 0.25);
    g.stroke(style);
}

/** Fill the part of a circle of radius `r` below `topY` (a circular segment), as the HUD band clipped to the icon. */
function fillBottomSegment(g: Graphics, r: number, topY: number, color: number, alpha: number): void {
    const theta = Math.asin(Math.max(-1, Math.min(1, topY / r)));
    g.moveTo(Math.cos(theta) * r, topY);
    g.arc(0, 0, r, theta, Math.PI - theta);
    g.closePath();
    g.fill({ color, alpha });
}

function getOrCreateBadge(row: Container, key: string): { badge: Container; g: Graphics; text: Text } {
    let badge = row.children.find((c) => c.label === key) as Container | undefined;
    if (!badge) {
        badge = new Container();
        badge.label = key;
        const g = new Graphics();
        g.label = 'g';
        const text = new Text({ text: '', style: TIME_STYLE, resolution: 3 });
        text.label = 't';
        text.anchor.set(0.5, 0.5);
        badge.addChild(g, text);
        row.addChild(badge);
    }
    return {
        badge,
        g: badge.children.find((c) => c.label === 'g') as Graphics,
        text: badge.children.find((c) => c.label === 't') as Text,
    };
}

function drawBadge(g: Graphics, text: Text, m: BuffBadgeModel): void {
    const outer = BUFF_BADGE_RADIUS;
    const inner = outer - BORDER_WIDTH;
    const bandTop = inner - inner * 2 * TIME_BAND_SHARE;
    g.clear();
    g.circle(0, 0, inner);
    g.fill({ color: m.backgroundColor });
    drawGlyph(g, m.icon, (-inner + bandTop) / 2, inner * 0.85);
    fillBottomSegment(g, inner, bandTop, 0x000000, TIME_BAND_ALPHA);
    // Border: spent part dark, remaining part in the polarity colour, draining clockwise from the top.
    const borderR = outer - BORDER_WIDTH / 2;
    g.circle(0, 0, borderR);
    g.stroke({ color: BORDER_TRACK_COLOR, width: BORDER_WIDTH, alpha: 0.6 });
    strokeClockwiseArc(g, borderR, m.fraction, { color: BORDER_COLOR[m.polarity], width: BORDER_WIDTH });

    const label = buffIconBandText(m.remainingSeconds, m.count);
    if (text.text !== label) text.text = label;
    text.y = (bandTop + inner) / 2;
}

/**
 * Draw (or hide) the buff badge row on a unit visual. `hpBarTopY` is the top of the unit's health bar
 * in the visual's local space; the row sits just above it.
 */
export function syncBuffBadges(visual: Container, unit: Unit, gameTime: number, hpBarTopY: number): void {
    const models = buffBadgeModels(unit, gameTime);
    let row = visual.children.find((c) => c.label === ROW_LABEL) as Container | undefined;
    if (models.length === 0) {
        if (row) row.visible = false;
        return;
    }
    if (!row) {
        row = new Container();
        row.label = ROW_LABEL;
        row.eventMode = 'none';
        visual.addChild(row);
    }
    row.visible = true;
    row.y = hpBarTopY - ROW_GAP_ABOVE_HP_BAR - BUFF_BADGE_RADIUS;

    const keep = new Set(models.map((m) => m.key));
    for (const child of [...row.children]) {
        if (!keep.has(child.label)) child.destroy({ children: true });
    }
    const step = BUFF_BADGE_RADIUS * 2 + BUFF_BADGE_GAP;
    const startX = -((models.length - 1) * step) / 2;
    models.forEach((m, i) => {
        const { badge, g, text } = getOrCreateBadge(row!, m.key);
        badge.x = startX + i * step;
        drawBadge(g, text, m);
    });
}
