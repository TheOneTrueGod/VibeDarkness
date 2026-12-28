import React from 'react';
import { ChargeIcon } from '../ChargeIcon';
import { STACKED_ICON_OVERLAP_PX } from '../resources/ResourceCostIcon';
import type { AbilitySlotModel, ChargeRow } from './slotTypes';

/** `ChargeIcon`'s fixed size, and the size it is shrunk to on a rune or gear slot. */
const ICON_PX = 22;
const COMPACT_ICON_PX = 13;

function ChargePips({ row }: { row: ChargeRow }) {
    return (
        <>
            {row.pips.map((fillPct, i) => (
                <ChargeIcon
                    key={i}
                    chargeType={row.chargeType}
                    showFill={fillPct > 0}
                    fillOpacity="opacity-100"
                    innerWidthPct={fillPct}
                    marginLeft={i === 0 ? 0 : -STACKED_ICON_OVERLAP_PX}
                    zIndex={row.pips.length - i}
                />
            ))}
        </>
    );
}

/** The recovery charges toward the next use, one row per rule. The first row is where recovery particles land. */
export function RecoveryChargeRows({ model, compact = false }: { model: AbilitySlotModel; compact?: boolean }) {
    const primaryRef = model.onPrimaryRecoveryPillRef ?? null;
    if (compact) {
        const scale = COMPACT_ICON_PX / ICON_PX;
        return (
            <div className="flex flex-col gap-px">
                {model.chargeRows.map((row, ruleIndex) => {
                    const width = row.pips.length * ICON_PX - (row.pips.length - 1) * STACKED_ICON_OVERLAP_PX;
                    return (
                        <div
                            key={row.key}
                            ref={ruleIndex === 0 ? primaryRef : null}
                            style={{ width: width * scale, height: COMPACT_ICON_PX }}
                            title={row.title}
                            aria-label={row.title}
                        >
                            <div className="flex origin-top-left" style={{ width, transform: `scale(${scale})` }}>
                                <ChargePips row={row} />
                            </div>
                        </div>
                    );
                })}
            </div>
        );
    }
    return (
        <div className="flex min-w-0 flex-col justify-center gap-0.5">
            {model.chargeRows.map((row, ruleIndex) => (
                <div
                    key={row.key}
                    ref={ruleIndex === 0 ? primaryRef : null}
                    className="flex min-h-[14px] items-center py-px"
                    title={row.title}
                    aria-label={row.title}
                >
                    <ChargePips row={row} />
                </div>
            ))}
        </div>
    );
}
