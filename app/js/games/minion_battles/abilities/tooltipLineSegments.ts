/**
 * Splits a legacy ability tooltip line (`getAbilityTooltipLines`) into its static and dynamic spans,
 * the shape `AbilityTooltip` draws and the research inline diff compares.
 */

/** A `getTooltipText` entry that draws as a blank line, to set a card's separate effects apart. */
export const TOOLTIP_BLANK_LINE = '';

/** One drawn span of a tooltip line. `dynamic` spans are the amber values; `color` overrides the colour. */
export interface TooltipLineSegment {
    text: string;
    dynamic: boolean;
    color?: string;
    /**
     * A strength (`{*4}` in the source), such as a shield's value. Verbal tooltips say a word for it.
     * Damage figures are not marked: the word before "damage" is enough to find them.
     */
    magnitude?: boolean;
}

/** Light red for a health figure, written `{24:${TOOLTIP_HEALTH_COLOR}}`. */
export const TOOLTIP_HEALTH_COLOR = '#fca5a5';

/** Splits the inside of a `{text:#hex}` token into its text and colour (no colour: the text as it is). */
export function splitTooltipColor(content: string): { text: string; color?: string } {
    const colonIdx = content.indexOf(':');
    if (colonIdx === -1 || content[colonIdx + 1] !== '#') return { text: content };
    return { text: content.slice(0, colonIdx), color: content.slice(colonIdx + 1) };
}

/**
 * Splits a line into static and dynamic segments. Dynamic parts are inside {}.
 * Supports optional colour override: {text:#RRGGBB} renders that segment in the given hex colour
 * instead of the default amber. Any content with a colon where the part after is a hex colour
 * (#RRGGBB or #RGB) is treated as a coloured segment.
 */
export function parseTooltipLine(line: string): TooltipLineSegment[] {
    const segments: TooltipLineSegment[] = [];
    const re = /\{([^}]*)\}/g;
    let lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line)) !== null) {
        if (m.index > lastIndex) {
            segments.push({ text: line.slice(lastIndex, m.index), dynamic: false });
        }
        const { text: body, color } = splitTooltipColor(m[1]);
        // `{*4}` is a strength (shield value, heal). The star is not drawn; verbal tooltips say a word.
        const magnitude = body.startsWith('*') && /^-?\d+(?:\.\d+)?$/.test(body.slice(1));
        const text = magnitude ? body.slice(1) : body;
        segments.push({ text, dynamic: true, ...(magnitude ? { magnitude } : {}), ...(color ? { color } : {}) });
        lastIndex = m.index + m[0].length;
    }
    if (lastIndex < line.length) {
        segments.push({ text: line.slice(lastIndex), dynamic: false });
    }
    return segments;
}
