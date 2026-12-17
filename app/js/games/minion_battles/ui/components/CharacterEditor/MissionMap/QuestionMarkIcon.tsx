import React from 'react';
import type { LucideProps } from 'lucide-react';

/**
 * A bare "?" map icon (no circle around it, since the node is the circle), in the Lucide stroke style the
 * other mission icons use (24x24, round caps, `color` / `strokeWidth`). Marks optional nodes that are not
 * battles (`optionalActivity`).
 */
export const QuestionMarkIcon = React.forwardRef<SVGSVGElement, LucideProps>(function QuestionMarkIcon(
    { color = 'currentColor', strokeWidth = 2, size = 24, width, height, ...rest },
    ref,
) {
    const sw = Number(strokeWidth) * 1.35;
    return (
        <svg
            ref={ref}
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            width={width ?? size}
            height={height ?? size}
            fill="none"
            stroke={color}
            strokeWidth={sw}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...rest}
        >
            <path d="M7.5 8a4.5 4.5 0 1 1 6.3 4.1c-1.1.5-1.8 1.4-1.8 2.6V15" />
            <path d="M12 20h.01" strokeWidth={sw * 1.3} />
        </svg>
    );
});
