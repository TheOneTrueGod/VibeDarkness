/**
 * Registry of in-game previews for plan `stage:` lines (see `PlanFxOptions`). Add a tree's stages in their
 * own file and spread them in here; ids are global, so prefix them with the tree.
 */
import { useRef } from 'react';
import { fxColors, type FxPalette } from '../fxColors';
import { EffectStage, type StageGround } from '../effectStage/EffectStage';
import type { FxStagePiece } from './types';
import { GRAVITY_STAGES } from './gravityStages';
import { LIGHT_STAGES } from './lightStages';
import { WINDDANCER_STAGES } from './winddancerStages';
import { SINGULARITY_STAGES } from './singularityStages';

export type { FxStagePiece } from './types';

const ALL_STAGES: FxStagePiece[] = [...GRAVITY_STAGES, ...LIGHT_STAGES, ...WINDDANCER_STAGES, ...SINGULARITY_STAGES];
const BY_ID: ReadonlyMap<string, FxStagePiece> = new Map(ALL_STAGES.map((s) => [s.id, s]));

export function getFxStage(id: string): FxStagePiece | undefined {
    return BY_ID.get(id);
}

/** Every stage id, for tests and plan authors. */
export const FX_STAGE_IDS: readonly string[] = ALL_STAGES.map((s) => s.id);

/** One `stage:` entry drawn on the real renderers; palette and ground changes apply without a remount. */
export function FxStageTile({ id, palette, ground = 'dark', paused = false }: { id: string; palette: FxPalette; ground?: StageGround; paused?: boolean }) {
    const live = useRef({ colors: fxColors(palette), paused });
    live.current = { colors: fxColors(palette), paused };
    const piece = getFxStage(id);
    if (!piece) {
        return <div className="rounded border border-dashed border-red-500/60 px-2 py-1 text-xs text-red-300">Unknown stage: {id}</div>;
    }
    return (
        <figure className="flex flex-col gap-1">
            <figcaption className="text-xs text-muted">
                <span className="font-semibold text-gray-300">{piece.label}</span>
                {piece.caption && <> · {piece.caption}</>}
            </figcaption>
            <EffectStage key={id} ground={ground} isPaused={() => live.current.paused} makeScene={() => piece.makeScene(() => live.current.colors)} />
        </figure>
    );
}
