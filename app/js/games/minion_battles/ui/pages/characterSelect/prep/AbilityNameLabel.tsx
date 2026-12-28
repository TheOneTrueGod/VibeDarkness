/** The name under a slot, on up to two lines. Runes carry no name of their own, and here the player is choosing by it. */
import { GEAR_LABEL_LINE_PX, GEAR_LABEL_MAX_LINES, GEAR_UNDER_GAP_PX } from '../../../components/abilitySlot/slotSizes';

export function AbilityNameLabel({ name, widthPx, muted = false }: { name: string; widthPx: number; muted?: boolean }) {
    return (
        <span
            className={`overflow-hidden break-words text-center text-[11px] font-medium ${muted ? 'capitalize text-gray-500' : 'text-gray-200'}`}
            style={{
                width: widthPx,
                marginTop: GEAR_UNDER_GAP_PX,
                height: GEAR_LABEL_LINE_PX * GEAR_LABEL_MAX_LINES,
                lineHeight: `${GEAR_LABEL_LINE_PX}px`,
                display: '-webkit-box',
                WebkitBoxOrient: 'vertical',
                WebkitLineClamp: GEAR_LABEL_MAX_LINES,
            }}
        >
            {name}
        </span>
    );
}
