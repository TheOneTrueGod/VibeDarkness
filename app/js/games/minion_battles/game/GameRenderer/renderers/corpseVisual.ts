/** How a corpse is drawn: the unit's own token lying on its side, with an X through it, and its revive bar. */
import { Container, Graphics } from 'pixi.js';
import type { Unit } from '../../units/Unit';
import { strokeClockwiseArc } from './castStateRingVisual';
import { renderUnit, syncUnitCharacterSpriteIfNeeded, type IUnitRenderContext } from '../../units/unit_defs/unitDef';

/** Parts of a living unit's token a corpse does not show. */
const LIVING_ONLY_PARTS = new Set(['glow', 'hpBg', 'hpFill', 'hpInjury', 'stackBadge', 'label']);
const CORPSE_ROTATION = Math.PI / 2;
/** Half the X's width, as a share of the unit's radius (its tips stay inside the token). */
const X_REACH = 0.62;
const X_COLOR = 0xdc2626;
const X_OUTLINE_COLOR = 0x1c0505;

function paintX(g: Graphics, radius: number): void {
    const r = radius * X_REACH;
    const width = Math.max(2, radius * 0.16);
    for (const stroke of [
        { color: X_OUTLINE_COLOR, width: width + 2, alpha: 0.85 },
        { color: X_COLOR, width, alpha: 1 },
    ]) {
        g.moveTo(-r, -r).lineTo(r, r).moveTo(r, -r).lineTo(-r, r);
        g.stroke({ ...stroke, cap: 'round' });
    }
}

export function createCorpseVisual(corpse: Unit, context: IUnitRenderContext): Container {
    const visual = new Container();
    const token = renderUnit(corpse, context);
    token.label = 'token';
    token.rotation = CORPSE_ROTATION;
    for (const part of token.children) {
        if (LIVING_ONLY_PARTS.has(part.label)) part.visible = false;
    }
    const cross = new Graphics();
    cross.label = 'cross';
    paintX(cross, corpse.radius);
    visual.addChild(token, cross);
    return visual;
}

/** Attach the unit's art once it has loaded (the token is made before the sprites finish loading). */
export function syncCorpseVisual(visual: Container, corpse: Unit, context: IUnitRenderContext): void {
    const token = visual.children.find((c) => c.label === 'token') as Container | undefined;
    if (!token || token.children.some((c) => c.label === 'characterSprite')) return;
    syncUnitCharacterSpriteIfNeeded(token, corpse, context);
}

const REVIVE_RING_GAP = 6;
const REVIVE_RING_WIDTH = 5;
const REVIVE_TRACK_COLOR = 0x0f172a;
const REVIVE_FILL_COLOR = 0x4ade80;

/** The revive bar: a ring round the corpse, filled clockwise from the top by `progress` (0-1). Empty: hidden. */
export function drawReviveRing(g: Graphics, corpseRadius: number, progress: number): void {
    g.clear();
    if (progress <= 0) return;
    const r = corpseRadius + REVIVE_RING_GAP;
    g.circle(0, 0, r);
    g.stroke({ color: REVIVE_TRACK_COLOR, width: REVIVE_RING_WIDTH + 2, alpha: 0.75 });
    strokeClockwiseArc(g, r, progress, { color: REVIVE_FILL_COLOR, width: REVIVE_RING_WIDTH });
}
