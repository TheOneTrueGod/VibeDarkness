/**
 * Draws a layered spell circle's shapes (`game/spellCircles/layeredCircle.ts`) as SVG, so the Ideas tiles
 * show exactly what the battle painter (`effect_defs/layeredSpellCircle.ts`) draws. Soft fills become
 * radial gradients, one per distinct stop list; a strip's `ramp` becomes a gradient centred on the circle.
 */
import type { ReactElement } from 'react';
import type { CircleShape, RampStop, SoftStop } from '../../../../games/minion_battles/game/spellCircles/layeredCircle';

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const f1 = (n: number) => n.toFixed(1);
const f2 = (n: number) => n.toFixed(2);

function points(left: readonly number[], right: readonly number[]): string {
    const out: string[] = [];
    for (let i = 0; i < left.length; i += 2) out.push(`${f1(left[i]!)},${f1(left[i + 1]!)}`);
    for (let i = right.length - 2; i >= 0; i -= 2) out.push(`${f1(right[i]!)},${f1(right[i + 1]!)}`);
    return out.join(' ');
}

/** `shapes` in circle space (centre at 0,0); `uid` keeps gradient ids unique on the page. */
export function CircleShapesSvg({ shapes, uid }: { shapes: readonly CircleShape[]; uid: string }): ReactElement {
    const defs: ReactElement[] = [];
    const ids = new Map<string, string>();
    const gradient = (key: string, make: (id: string) => ReactElement) => {
        let id = ids.get(key);
        if (!id) {
            id = `${uid}g${ids.size}`;
            ids.set(key, id);
            defs.push(make(id));
        }
        return id;
    };
    const softId = (stops: readonly SoftStop[]) =>
        gradient(`s${stops.map((s) => `${s.at}:${s.color}:${f2(s.alpha)}`).join('|')}`, (id) => (
            <radialGradient key={id} id={id}>
                {stops.map((s, i) => (
                    <stop key={i} offset={f2(s.at)} stopColor={hex(s.color)} stopOpacity={f2(s.alpha)} />
                ))}
            </radialGradient>
        ));
    const rampId = (ramp: readonly RampStop[]) => {
        const outer = ramp[ramp.length - 1]?.r ?? 1;
        return gradient(`r${ramp.map((s) => `${f1(s.r)}:${s.color}:${f2(s.alpha)}`).join('|')}`, (id) => (
            <radialGradient key={id} id={id} gradientUnits="userSpaceOnUse" cx={0} cy={0} r={f1(outer)}>
                {ramp.map((s, i) => (
                    <stop key={i} offset={f2(s.r / outer)} stopColor={hex(s.color)} stopOpacity={f2(s.alpha)} />
                ))}
            </radialGradient>
        ));
    };
    const els = shapes.map((s, i) => {
        switch (s.kind) {
            case 'soft':
                return <circle key={i} cx={f1(s.x)} cy={f1(s.y)} r={f1(s.r)} fill={`url(#${softId(s.stops)})`} opacity={f2(s.alpha)} />;
            case 'ring':
                return <circle key={i} cx={f1(s.x)} cy={f1(s.y)} r={f1(s.r)} fill="none" stroke={hex(s.color)} strokeWidth={f2(s.width)} opacity={f2(s.alpha)} />;
            case 'disc':
                return (
                    <circle
                        key={i}
                        cx={f1(s.x)}
                        cy={f1(s.y)}
                        r={f1(s.r)}
                        fill={hex(s.color)}
                        opacity={f2(s.alpha)}
                        {...(s.strokeColor !== undefined && s.strokeWidth ? { stroke: hex(s.strokeColor), strokeWidth: f2(s.strokeWidth) } : {})}
                    />
                );
            case 'line':
                return <line key={i} x1={f1(s.x1)} y1={f1(s.y1)} x2={f1(s.x2)} y2={f1(s.y2)} stroke={hex(s.color)} strokeWidth={f2(s.width)} strokeLinecap="round" opacity={f2(s.alpha)} />;
            case 'strip':
                return s.ramp ? (
                    <polygon key={i} points={points(s.left, s.right)} fill={`url(#${rampId(s.ramp)})`} opacity={f2(s.alpha)} />
                ) : (
                    <polygon key={i} points={points(s.left, s.right)} fill={hex(s.color)} opacity={f2(s.alpha)} />
                );
        }
    });
    return (
        <g>
            <defs>{defs}</defs>
            {els}
        </g>
    );
}
