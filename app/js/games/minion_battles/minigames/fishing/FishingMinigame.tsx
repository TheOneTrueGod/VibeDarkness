/**
 * Fishing minigame view: a fixed-size grid of water tiles (never stretched to the screen), a box on the left
 * with the reward so far (rising "+X" as fish are caught) over a column of the fish caught, hooks left as small black tiles below, Restart, and Next once every hook is spent.
 * Rules live in `fishingBoard.ts`.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { Fish, FishSymbol, FishingHook, RotateCcw } from 'lucide-react';
import type { FishingFishSize, FishingMinigameDef } from '../minigameTypes';
import type { MinigameViewProps } from '../minigameViewProps';
import MinigameRewardCounter from '../MinigameRewardCounter';
import {
    createFishingBoard,
    fishingCaughtInOrder,
    fishingScore,
    isFishingDone,
    isInHookReach,
    placeHook,
    type FishingCell,
} from './fishingBoard';

/** Icon per fish size: large fish are the full `Fish`, small ones the slimmer `FishSymbol`. */
const FISH_ICONS: Record<FishingFishSize, typeof Fish> = { large: Fish, small: FishSymbol };
/** Board icon size per fish size (px). */
const BOARD_FISH_PX: Record<FishingFishSize, number> = { large: 26, small: 22 };

/** Pitch of one tile, in px (the tile itself is drawn 2px smaller). */
export const FISHING_TILE_PX = 44;
/** Fish swim with a short overshoot: quick and snappy. */
const SWIM_TRANSITION = 'transform 170ms cubic-bezier(0.34, 1.56, 0.64, 1), opacity 170ms ease-out';
/** Caught fish are reeled into the hook. */
const REEL_TRANSITION = 'transform 220ms cubic-bezier(0.55, 0, 0.75, 0.2), opacity 220ms ease-in';

const KEYFRAMES = [
    '@keyframes fishing-ripple { 0% { transform: scale(0.3); opacity: 0.9; } 100% { transform: scale(1.7); opacity: 0; } }',
    '@keyframes fishing-hook-drop { 0% { transform: translateY(-18px); opacity: 0; } 25% { transform: translateY(2px); opacity: 1; } 40% { transform: translateY(0); } 75% { opacity: 1; } 100% { transform: translateY(0); opacity: 0; } }',
].join('\n');

export type FishingMinigameProps = MinigameViewProps<FishingMinigameDef>;

export default function FishingMinigame({ def, seed, onComplete }: FishingMinigameProps) {
    const [board, setBoard] = useState(() => createFishingBoard(def, seed));
    const [hover, setHover] = useState<FishingCell | null>(null);
    const [submitted, setSubmitted] = useState(false);

    const caughtFish = fishingCaughtInOrder(board);
    const caught = caughtFish.length;
    const score = fishingScore(board);
    const done = isFishingDone(board);
    const boardPx = board.size * FISHING_TILE_PX;
    const lastHook = board.hooks.length > 0 ? board.hooks[board.hooks.length - 1]! : null;

    const restart = useCallback(() => {
        setBoard(createFishingBoard(def, seed));
        setSubmitted(false);
    }, [def, seed]);

    const handleTile = useCallback((col: number, row: number) => {
        setBoard((b) => placeHook(b, col, row));
    }, []);

    const handleNext = useCallback(() => {
        if (submitted) return;
        setSubmitted(true);
        onComplete(score);
    }, [submitted, onComplete, score]);

    const tiles = useMemo(() => {
        const out: FishingCell[] = [];
        for (let row = 0; row < board.size; row++) {
            for (let col = 0; col < board.size; col++) out.push({ col, row });
        }
        return out;
    }, [board.size]);

    return (
        <div className="flex flex-col items-center gap-3 select-none" data-testid="fishing-minigame">
            <style>{KEYFRAMES}</style>
            <div className="flex items-start gap-3">
                {/* One box: the reward so far on top, then a slot per fish on the board. */}
                <div className="flex flex-col items-center gap-2 rounded-lg border border-white/15 bg-black/40 p-1.5">
                    <MinigameRewardCounter def={def} score={score} />
                    <div className="w-full border-t border-white/10" />
                    <div className="flex flex-col gap-1.5" aria-label={`Fish caught: ${caught} of ${board.fish.length}`}>
                        {board.fish.map((_, i) => {
                            const fish = caughtFish[i];
                            const Icon = fish ? FISH_ICONS[fish.size] : null;
                            return (
                                <div
                                    key={i}
                                    data-testid="fishing-catch-slot"
                                    data-caught={fish ? '1' : '0'}
                                    data-size={fish?.size}
                                    className="w-8 h-8 rounded-md bg-black border border-white/10 flex items-center justify-center"
                                >
                                    {Icon && <Icon size={20} className="text-amber-300" />}
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* The pond. */}
                <div
                    className="relative rounded-lg border-2 border-sky-950 bg-sky-950 shadow-2xl"
                    style={{ width: boardPx + 4, height: boardPx + 4, padding: 0 }}
                    onMouseLeave={() => setHover(null)}
                >
                    <div
                        className="grid"
                        style={{
                            gridTemplateColumns: `repeat(${board.size}, ${FISHING_TILE_PX}px)`,
                            gridAutoRows: `${FISHING_TILE_PX}px`,
                            padding: 1,
                        }}
                    >
                        {tiles.map(({ col, row }) => {
                            const inReach = !done && hover != null && isInHookReach(hover, { col, row }, board.reach);
                            const shade = (col + row) % 2 === 0 ? 'bg-sky-800/90' : 'bg-sky-700/80';
                            return (
                                <button
                                    key={`${col},${row}`}
                                    type="button"
                                    data-testid="fishing-tile"
                                    aria-label={`Place hook at column ${col + 1}, row ${row + 1}`}
                                    disabled={done}
                                    onClick={() => handleTile(col, row)}
                                    onMouseEnter={() => setHover({ col, row })}
                                    className={`m-px rounded-sm transition-colors duration-75 ${
                                        inReach ? 'bg-sky-400/70' : shade
                                    } ${done ? 'cursor-default' : 'cursor-pointer'}`}
                                />
                            );
                        })}
                    </div>

                    {/* Fish and splashes, over the tiles; clicks go through to the tiles. */}
                    <div className="pointer-events-none absolute" style={{ left: 2, top: 2, width: boardPx, height: boardPx }}>
                        {lastHook && (
                            <div
                                key={board.hooks.length}
                                className="absolute flex items-center justify-center"
                                style={{
                                    left: lastHook.col * FISHING_TILE_PX,
                                    top: lastHook.row * FISHING_TILE_PX,
                                    width: FISHING_TILE_PX,
                                    height: FISHING_TILE_PX,
                                }}
                            >
                                <div
                                    className="absolute inset-0 rounded-full border-2 border-sky-100"
                                    style={{ animation: 'fishing-ripple 520ms ease-out forwards' }}
                                />
                                <FishingHook
                                    size={22}
                                    className="text-slate-100 drop-shadow"
                                    style={{ animation: 'fishing-hook-drop 900ms ease-out forwards' }}
                                />
                            </div>
                        )}
                        {board.fish.map((f) => {
                            const hook = f.caught && f.caughtByHook != null ? board.hooks[f.caughtByHook] : undefined;
                            const at = hook ?? f;
                            const FishIcon = FISH_ICONS[f.size];
                            return (
                                <div
                                    key={f.id}
                                    data-testid="fishing-fish"
                                    data-caught={f.caught ? '1' : '0'}
                                    data-size={f.size}
                                    className="absolute left-0 top-0 flex items-center justify-center"
                                    style={{
                                        width: FISHING_TILE_PX,
                                        height: FISHING_TILE_PX,
                                        transform: `translate(${at.col * FISHING_TILE_PX}px, ${at.row * FISHING_TILE_PX}px) scale(${f.caught ? 0.3 : 1})`,
                                        opacity: f.caught ? 0 : 1,
                                        transition: f.caught ? REEL_TRANSITION : SWIM_TRANSITION,
                                    }}
                                >
                                    <FishIcon
                                        size={BOARD_FISH_PX[f.size]}
                                        className="text-amber-300 drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)]"
                                        style={{ transform: `scaleX(${f.facing})`, transition: 'transform 120ms ease-out' }}
                                    />
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* Hooks left, Restart, Next. */}
            <div className="flex items-center justify-between gap-3 self-stretch">
                <div className="flex items-center gap-1.5" aria-label={`Hooks left: ${board.hooksLeft} of ${def.hooks}`}>
                    {Array.from({ length: def.hooks }, (_, i) => {
                        const unused = i < board.hooksLeft;
                        return (
                            <div
                                key={i}
                                data-testid="fishing-hook-slot"
                                data-unused={unused ? '1' : '0'}
                                className="w-7 h-7 rounded-md bg-black border border-white/10 flex items-center justify-center"
                            >
                                {unused && <FishingHook size={16} className="text-slate-100" />}
                            </div>
                        );
                    })}
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        data-testid="fishing-restart"
                        onClick={restart}
                        disabled={submitted}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-black/60 text-white text-sm font-semibold rounded-lg border border-white/30 hover:bg-black/80 disabled:opacity-50"
                    >
                        <RotateCcw size={14} />
                        Restart
                    </button>
                    {done && (
                        <button
                            type="button"
                            data-testid="fishing-next"
                            onClick={handleNext}
                            disabled={submitted}
                            className="px-5 py-1.5 bg-primary text-white font-semibold rounded-lg shadow-lg hover:opacity-90 disabled:opacity-60"
                        >
                            Next
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}
