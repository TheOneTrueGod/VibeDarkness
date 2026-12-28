/**
 * A strip of {@link BuffIcon}s.
 * `end` packs them to the right and reads right to left (the nameplate).
 * `start` packs them to the left and reads left to right (under the HP bar).
 * When the strip is narrower than the icons, they overlap instead of wrapping; the first icon stays on top.
 */
import type { Unit } from '../../../game/units/Unit';
import { TestIds } from '../../../../../testing/testIds';
import { BuffIcon } from './BuffIcon';
import { buffHudIcons, buffIconStackMargin, type BuffHudIconModel } from './buffHud';

export type BuffIconRowAlign = 'start' | 'end';

interface BuffIconRowProps {
    icons: readonly BuffHudIconModel[];
    align: BuffIconRowAlign;
}

export function BuffIconRow({ icons, align }: BuffIconRowProps) {
    if (icons.length === 0) return null;
    const margin = buffIconStackMargin(icons.length);
    const marginSide = align === 'end' ? 'marginInlineEnd' : 'marginInlineStart';
    return (
        <div
            data-classname="BuffIconRow"
            data-testid={TestIds.buffIconRow}
            data-align={align}
            className={`relative flex w-full min-w-0 overflow-hidden ${
                align === 'end' ? 'flex-row-reverse justify-start' : 'flex-row justify-start'
            }`}
        >
            {icons.map((icon, index) => (
                <div
                    key={icon.key}
                    className="relative shrink-0"
                    style={{
                        zIndex: icons.length - index,
                        ...(index > 0 && margin != null ? { [marginSide]: margin } : {}),
                    }}
                >
                    <BuffIcon icon={icon} />
                </div>
            ))}
        </div>
    );
}

/** The buffs to show for one unit. Remaining time uses the unit's own local clock when a buff asks for it. */
export function unitBuffHudIcons(unit: Unit, gameTime: number, roundNumber: number): BuffHudIconModel[] {
    return buffHudIcons(unit.buffs, { gameTime, roundNumber, ownerLocalTime: unit.localTime });
}

export function UnitBuffIconRow({
    unit,
    gameTime,
    roundNumber,
    align,
}: {
    unit: Unit;
    gameTime: number;
    roundNumber: number;
    align: BuffIconRowAlign;
}) {
    return <BuffIconRow align={align} icons={unitBuffHudIcons(unit, gameTime, roundNumber)} />;
}
