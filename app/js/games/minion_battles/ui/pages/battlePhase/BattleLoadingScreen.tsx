import React from 'react';
import { GameLoadingScreen } from '../../../../../components/GameLoadingScreen';

interface BattleLoadingScreenProps {
    /** Optional status line shown under the spinner. */
    message?: string | null;
}

/** Full-size centered spinner used while a battle is loading or waiting on party members. */
export default function BattleLoadingScreen({ message }: BattleLoadingScreenProps) {
    return <GameLoadingScreen message={message ?? null} />;
}
