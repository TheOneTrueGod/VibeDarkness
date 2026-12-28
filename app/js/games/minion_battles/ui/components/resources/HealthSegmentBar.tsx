import { SHIELD_RESOURCE_COLOR } from '../../../resources/resourceDisplayDefs';

interface HealthSegmentBarProps {
    hp: number;
    maxHp: number;
    hpInjury?: number;
    /** Total active shield HP (sum of ShieldBuff.remainingHp). Renders a light-blue overlay. */
    shieldHp?: number;
}

const SEGMENTS = 4;

const HEALTH_COLORS = {
    none: { className: 'bg-gray-600', hex: '#4b5563' },
    high: { className: 'bg-green-500', hex: '#22c55e' },
    mid: { className: 'bg-yellow-500', hex: '#eab308' },
    low: { className: 'bg-red-500', hex: '#ef4444' },
} as const;

/** The colour health is drawn in at this share of max, as a class for bars and a hex for SVG. */
export function healthColor(hp: number, maxHp: number): { className: string; hex: string } {
    if (maxHp <= 0) return HEALTH_COLORS.none;
    const pct = (hp / maxHp) * 100;
    if (pct > 60) return HEALTH_COLORS.high;
    if (pct > 30) return HEALTH_COLORS.mid;
    return HEALTH_COLORS.low;
}

export function HealthSegmentBar({
    hp,
    maxHp,
    hpInjury = 0,
    shieldHp = 0,
}: HealthSegmentBarProps) {
    const color = healthColor(hp, maxHp).className;
    const hpPerSegment = maxHp / SEGMENTS;
    const injuryStartGlobal = maxHp - hpInjury;
    // Shield width is capped at the available capacity, never bleeding into the injury region.
    const shieldGlobalWidth = Math.max(0, Math.min(shieldHp, injuryStartGlobal));

    return (
        <div className="relative flex w-full gap-0.5">
            {Array.from({ length: SEGMENTS }, (_, i) => {
                const segmentStart = i * hpPerSegment;
                const segmentEnd = (i + 1) * hpPerSegment;
                const fill = Math.max(0, Math.min(1, (hp - segmentStart) / hpPerSegment));
                const isEmpty = hp <= segmentStart;
                const injuryOverlapStart = Math.max(segmentStart, injuryStartGlobal);
                const injuryOverlapEnd = segmentEnd;
                const injuryFill = hpInjury > 0
                    ? Math.max(0, Math.min(1, (injuryOverlapEnd - injuryOverlapStart) / hpPerSegment))
                    : 0;
                const shieldFill = shieldGlobalWidth > 0
                    ? Math.max(0, Math.min(1, (shieldGlobalWidth - segmentStart) / hpPerSegment))
                    : 0;
                return (
                    <div
                        key={i}
                        className="relative h-3 flex-1 overflow-hidden rounded-sm bg-green-950"
                    >
                        {!isEmpty && (
                            <div
                                className={`absolute inset-y-0 left-0 ${color} transition-[width] duration-150`}
                                style={{ width: `${fill * 100}%` }}
                            />
                        )}
                        {shieldFill > 0 && (
                            <div
                                className="absolute inset-y-0 left-0 transition-[width] duration-150"
                                style={{ width: `${shieldFill * 100}%`, backgroundColor: SHIELD_RESOURCE_COLOR, opacity: 0.55 }}
                            />
                        )}
                        {injuryFill > 0 && (
                            <div
                                className="absolute inset-y-0 bg-black"
                                style={{ right: 0, width: `${injuryFill * 100}%` }}
                            />
                        )}
                    </div>
                );
            })}
        </div>
    );
}
