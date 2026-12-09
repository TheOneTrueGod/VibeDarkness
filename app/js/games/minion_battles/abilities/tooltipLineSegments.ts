/**
 * Splits a legacy ability tooltip line (`getAbilityTooltipLines`) into its static and dynamic spans,
 * the shape `AbilityTooltip` draws and the research inline diff compares.
 */

/** One drawn span of a tooltip line. `dynamic` spans are the amber values; `color` overrides the colour. */
export interface TooltipLineSegment {
    text: string;
    dynamic: boolean;
    color?: string;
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
        const content = m[1];
        const colonIdx = content.indexOf(':');
        if (colonIdx !== -1 && content[colonIdx + 1] === '#') {
            segments.push({
                text: content.slice(0, colonIdx),
                dynamic: true,
                color: content.slice(colonIdx + 1),
            });
        } else {
            segments.push({ text: content, dynamic: true });
        }
        lastIndex = m.index + m[0].length;
    }
    if (lastIndex < line.length) {
        segments.push({ text: line.slice(lastIndex), dynamic: false });
    }
    return segments;
}
