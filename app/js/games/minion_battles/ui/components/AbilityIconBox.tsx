import React from 'react';
import { ensureSvgViewBox } from './abilityIconSvg';

/**
 * Inline ability art (an `AbilityStatic.image` SVG / img string) scaled to fill a fixed box; size the box with
 * `className` (e.g. `h-5 w-5`). Flex min-size and explicit SVG attrs could otherwise block scaling.
 */
export function AbilityIconBox({ html, className = '' }: { html: string; className?: string }) {
    return (
        <div
            className={`flex min-h-0 min-w-0 items-center justify-center [&>img]:max-h-full [&>img]:max-w-full [&>img]:min-h-0 [&>img]:min-w-0 [&>img]:h-full [&>img]:w-full [&>img]:object-contain [&>svg]:block [&>svg]:h-full [&>svg]:w-full [&>svg]:max-h-full [&>svg]:max-w-full [&>svg]:min-h-0 [&>svg]:min-w-0 ${className}`}
            dangerouslySetInnerHTML={{ __html: ensureSvgViewBox(html) }}
        />
    );
}
