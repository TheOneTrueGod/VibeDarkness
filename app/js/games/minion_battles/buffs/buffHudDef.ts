/**
 * What a buff shows on the battle HUD. Present only when a buff's {@link Buff.hudDef} returns one.
 * `description` is the tooltip line: what the buff does, not how long it has left.
 */

export type BuffHudPolarity = 'buff' | 'debuff';

/** Icon the HUD knows how to draw. Add a case in `BuffIcon` when a buff needs a new glyph. */
export type BuffHudIconId = 'clock' | 'shield';

export interface BuffHudDef {
    /** Stable key. Include a source id when the same buff type can sit on a unit more than once. */
    key: string;
    polarity: BuffHudPolarity;
    icon: BuffHudIconId;
    /** Fill colour, `0xrrggbb`. */
    backgroundColor: number;
    /** Short name, e.g. "Slowed". */
    label: string;
    /** Tooltip body: what this buff does. */
    description: string;
    /**
     * A count shown in place of the time left (e.g. hits a shield can still absorb). Omitted shows the time.
     * The polarity border still drains with the buff's timer either way.
     */
    count?: number;
}
