/**
 * CornerSlotPlayerStats - the Bottom-Left Corner slot's content: portrait, HP, and resource bars
 * for the player's active unit. Thin wrapper around UnitResourcePanel.
 */
import React from 'react';
import type { Unit } from '../../../game/units/Unit';
import { UnitResourcePanel } from '../resources/UnitResourcePanel';

interface CornerSlotPlayerStatsProps {
    unit: Unit | null;
    gameTime: number;
    roundNumber: number;
}

export default function CornerSlotPlayerStats({ unit, gameTime, roundNumber }: CornerSlotPlayerStatsProps) {
    return (
        <div data-classname="CornerSlotPlayerStats" className="flex h-full w-full items-start">
            <UnitResourcePanel unit={unit} gameTime={gameTime} roundNumber={roundNumber} />
        </div>
    );
}
