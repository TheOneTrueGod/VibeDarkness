/** The large ability card: art, name, costs, and use pips on its bottom edge, with the mode strip under it. */
import React from 'react';
import { AbilityModeStrip } from '../AbilityModeStrip';
import { ComboLinkBadge } from '../ComboLinkBadge';
import { ensureSvgViewBox } from '../abilityIconSvg';
import {
    ABILITY_MODE_STRIP_GAP_PX,
    ABILITY_SLOT_HEIGHT_PX,
    ABILITY_USE_DIAMOND_SIZE_PX,
} from '../battleUiSlots/battleBottomBarLayout';
import { ResourceCostIcon } from '../resources/ResourceCostIcon';
import { CardUseDiamonds } from './CardUseDiamonds';
import { RecoveryChargeRows } from './RecoveryChargeRows';
import { ABILITY_MODE_STRIP_TOTAL_HEIGHT_PX, ABILITY_SLOT_ICON_SIZE_PX, ABILITY_SLOT_WIDTH_PX } from './slotSizes';
import type { AbilitySlotModel, SlotFaceProps } from './slotTypes';

/** Reserved name block: two tight 12px lines. */
const NAME_LINE_COUNT = 2;
const NAME_LINE_HEIGHT_EM = 1.25;

function toneClass({ tone, isSpecial, liftOnHover }: AbilitySlotModel): string {
    switch (tone) {
        case 'selected': {
            const lift = liftOnHover ? '-translate-y-2' : '';
            return isSpecial
                ? `border-cyan-400 bg-surface-light ${lift} shadow-lg shadow-cyan-400/25`
                : `border-yellow-400 bg-surface-light ${lift} shadow-lg shadow-yellow-400/25`;
        }
        case 'hovered':
            return `border-white bg-[#283a56] ${liftOnHover ? '-translate-y-1' : ''}`;
        case 'active':
            return 'border-green-500 bg-surface-light shadow-lg shadow-green-500/25';
        case 'disabled':
            return 'border-white/30 bg-surface-light';
        case 'idle':
            return isSpecial ? 'border-cyan-700/80 bg-surface-light' : 'border-white bg-surface-light';
    }
}

export function CardFace({ model, faceRef, heightPx = ABILITY_SLOT_HEIGHT_PX }: SlotFaceProps & { heightPx?: number }) {
    const { ability, isDisabled, costs, chargeRows, modeStrip, comboLink, hotkeyLabel } = model;
    return (
        <>
            <div
                ref={faceRef}
                className={`
                    relative rounded-lg border-2 transition-all duration-150
                    flex shrink-0 flex-col items-stretch p-1 overflow-visible pointer-events-none
                    ${toneClass(model)}
                `}
                style={{ width: ABILITY_SLOT_WIDTH_PX, height: modeStrip ? heightPx - ABILITY_MODE_STRIP_TOTAL_HEIGHT_PX : heightPx }}
            >
                {hotkeyLabel && (
                    <kbd className="pointer-events-none absolute -left-1.5 -top-1.5 z-20 min-w-[18px] rounded border border-gray-300 bg-black px-1 text-center font-sans text-[11px] font-bold leading-4 text-white">
                        {hotkeyLabel}
                    </kbd>
                )}

                {chargeRows.length > 0 && (
                    <div
                        className={`relative z-10 flex max-w-[calc(100%-32px)] shrink-0 items-center gap-0.5 pointer-events-none ${isDisabled ? 'opacity-50' : ''}`}
                    >
                        <RecoveryChargeRows model={model} />
                    </div>
                )}

                <CardUseDiamonds model={model} />

                {/* Resource cost — inset from top-right corner */}
                {costs.length > 0 && (
                    <div className="absolute top-1 right-1 z-10 flex flex-col items-end gap-0.5 pointer-events-none">
                        {costs.map((cost) => (
                            <ResourceCostIcon
                                key={cost.resourceId}
                                resourceId={cost.resourceId}
                                amount={cost.amount}
                            />
                        ))}
                    </div>
                )}

                <div
                    className={`flex min-h-0 flex-1 flex-col items-center px-0.5 ${isDisabled ? 'opacity-50' : ''}`}
                    style={{ paddingBottom: ABILITY_USE_DIAMOND_SIZE_PX / 2 }}
                >
                    <div className="relative flex min-h-0 w-full flex-1 items-center justify-center">
                        <div
                            className="flex shrink-0 items-center justify-center overflow-hidden [&>img]:h-full [&>img]:w-full [&>img]:object-contain [&>svg]:block [&>svg]:h-full [&>svg]:w-full"
                            style={{ width: ABILITY_SLOT_ICON_SIZE_PX, height: ABILITY_SLOT_ICON_SIZE_PX }}
                            dangerouslySetInnerHTML={{ __html: ensureSvgViewBox(ability.image) }}
                        />
                        {/* In the gap under the icon, so the card keeps its size. */}
                        {comboLink && (
                            <div className="absolute bottom-0 left-1/2 z-10 -translate-x-1/2">
                                <ComboLinkBadge status={comboLink} />
                            </div>
                        )}
                    </div>

                    <span
                        className="line-clamp-2 w-full shrink-0 break-words text-center text-[12px] font-medium leading-tight text-gray-100"
                        style={{ minHeight: `${NAME_LINE_COUNT * NAME_LINE_HEIGHT_EM}em` }}
                    >
                        {ability.name}
                    </span>
                </div>
            </div>

            {modeStrip && (
                <div style={{ width: ABILITY_SLOT_WIDTH_PX, marginTop: ABILITY_MODE_STRIP_GAP_PX }}>
                    <AbilityModeStrip {...modeStrip} />
                </div>
            )}
        </>
    );
}
