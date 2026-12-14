import { useCallback } from 'react';

/**
 * Registry of DOM elements that screen-space (DOM overlay) HUD effects can fly to.
 *
 * Unlike `registerHudFlightTarget` (canvas-clipped Pixi HUD), anchors here are real DOM elements, so a
 * `position: fixed` overlay portaled to `document.body` can travel to them from anywhere on screen.
 */
export type HudAnchorId =
    | 'objectives'
    /** The crowd control protection circles (or Exposed timer) under the boss health bar. */
    | 'bossCcArmour'
    /** The Reflex resource display on the local player's resource HUD (registered by Step 13). */
    | 'reflexDisplay'
    /** The reaction frame mark on the enemy timeline (registered by Step 13). */
    | 'reactionMark'
    /** The local player's ability bar (registered by Step 13). */
    | 'abilityBar'
    /** Prepare screen: the first Known Abilities card that is not prepared (equipped). */
    | 'prepFirstUnprepared'
    /** Prepare screen: the bar of prepared (equipped) ability slots. */
    | 'prepAbilitySlotBar'
    /** A card in the local player's battle hand (see {@link abilityCardHudAnchorId}). */
    | `abilityCard:${string}`
    /** A resource row on the local player's resource HUD (see {@link resourceBarHudAnchorId}). */
    | `resourceBar:${string}`;

/** Anchor id of the local player's hand card for `abilityId`. */
export function abilityCardHudAnchorId(abilityId: string): HudAnchorId {
    return `abilityCard:${abilityId}`;
}

/** Anchor id of the local player's resource row for `resourceId` (bottom-left resource panel). */
export function resourceBarHudAnchorId(resourceId: string): HudAnchorId {
    return `resourceBar:${resourceId}`;
}

const anchors = new Map<HudAnchorId, HTMLElement>();

export function registerHudAnchor(id: HudAnchorId, el: HTMLElement): void {
    anchors.set(id, el);
}

/** Unregister an anchor. When `el` is given, only removes it if that element is still the registered one. */
export function unregisterHudAnchor(id: HudAnchorId, el?: HTMLElement): void {
    if (el !== undefined && anchors.get(id) !== el) {
        return;
    }
    anchors.delete(id);
}

export function getHudAnchorRect(id: HudAnchorId): DOMRect | null {
    const el = anchors.get(id);
    return el ? el.getBoundingClientRect() : null;
}

/** Ref-callback hook: attach the returned callback to an element's `ref` to register it as the anchor. */
export function useHudAnchorRef(id: HudAnchorId): (el: HTMLElement | null) => void {
    return useCallback(
        (el: HTMLElement | null) => {
            if (el) {
                registerHudAnchor(id, el);
            } else {
                unregisterHudAnchor(id);
            }
        },
        [id],
    );
}
