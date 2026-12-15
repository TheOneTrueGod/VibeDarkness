import React, { useId } from 'react';
import type { BuiltMapFog } from './missionMapFog';
import type { MapBackgroundBounds } from './segmentGridBackground';

interface Props {
    fog: BuiltMapFog;
    /** Area the fog covers (the background block). */
    bounds: MapBackgroundBounds;
}

/** Fog of war over the chapter background, with soft-edged cleared areas cut out by an SVG mask. */
function MissionMapFogLayer({ fog, bounds }: Props) {
    const id = useId().replace(/:/g, '');
    const maskId = `mission-map-fog-mask-${id}`;
    const blurId = `mission-map-fog-blur-${id}`;
    const region = { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height };
    return (
        <g data-classname="MissionMapFogLayer" style={{ pointerEvents: 'none' }} aria-hidden>
            <defs>
                <filter id={blurId} filterUnits="userSpaceOnUse" {...region}>
                    <feGaussianBlur stdDeviation={fog.softness} />
                </filter>
                <mask id={maskId} maskUnits="userSpaceOnUse" {...region}>
                    <rect {...region} fill="white" />
                    <g filter={`url(#${blurId})`}>
                        {fog.holes.map((hole, i) => (
                            <rect key={i} {...hole} rx={fog.softness} fill="black" />
                        ))}
                    </g>
                </mask>
            </defs>
            <rect {...region} fill={fog.color} fillOpacity={fog.opacity} mask={`url(#${maskId})`} />
        </g>
    );
}

export default MissionMapFogLayer;
