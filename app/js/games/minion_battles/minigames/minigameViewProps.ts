import type { MinigameDef } from './minigameTypes';

/** Props every minigame view takes. */
export interface MinigameViewProps<D extends MinigameDef = MinigameDef> {
    def: D;
    /** Seeds the board layout (`minigameSeed`: mission id + salt), so every attempt and every player gets the same board. */
    seed: string;
    /** The player pressed Next with this many points. Called once. */
    onComplete: (score: number) => void;
}
