/**
 * Live reward for a minigame score: one resource pill per resource the minigame pays (as the victory
 * screen draws them), updated as the score changes. Each rise pops a small "+X" up off the pill and
 * bumps it. Uses `minigameRewardDelta`, so it shows exactly what Next will pay (capped at the max score).
 */
import React, { useEffect, useRef, useState } from 'react';
import type { CampaignResourceKey } from '../../../types';
import ResourcePill, { RESOURCE_PILL_SIZE_SMALL } from '../../../components/ResourcePill';
import { campaignResourceDef } from '../../../campaignResources';
import type { MinigameDef } from './minigameTypes';
import { minigameMaxScore, minigameRewardDelta } from './minigameRewards';

/** How long a "+X" takes to rise and fade (ms). */
export const REWARD_POP_MS = 900;

const KEYFRAMES = [
    '@keyframes minigame-reward-pop { 0% { transform: translate(-50%, 0) scale(0.6); opacity: 0; } 15% { transform: translate(-50%, -6px) scale(1.2); opacity: 1; } 60% { opacity: 1; } 100% { transform: translate(-50%, -30px) scale(1); opacity: 0; } }',
    '@keyframes minigame-reward-bump { 0% { transform: scale(1); } 35% { transform: scale(1.25); } 100% { transform: scale(1); } }',
].join('\n');

interface RewardPop {
    id: number;
    resource: CampaignResourceKey;
    amount: number;
}

export interface MinigameRewardCounterProps {
    def: MinigameDef;
    score: number;
}

export default function MinigameRewardCounter({ def, score }: MinigameRewardCounterProps) {
    const resources = (Object.keys(def.rewardPerPoint) as CampaignResourceKey[]).filter((r) => def.rewardPerPoint[r]);
    const reward = minigameRewardDelta(def, score) ?? {};
    /** The most this minigame can pay: the widest the pills get, so their space is reserved up front. */
    const maxReward = minigameRewardDelta(def, minigameMaxScore(def)) ?? {};
    const prevRef = useRef(reward);
    const nextIdRef = useRef(0);
    const timersRef = useRef<number[]>([]);
    const [pops, setPops] = useState<RewardPop[]>([]);
    /** Bumped on each rise, to replay the pill's bump animation. */
    const [bumps, setBumps] = useState<Partial<Record<CampaignResourceKey, number>>>({});

    useEffect(() => {
        const prev = prevRef.current;
        prevRef.current = reward;
        const added: RewardPop[] = [];
        for (const resource of resources) {
            const amount = (reward[resource] ?? 0) - (prev[resource] ?? 0);
            if (amount > 0) added.push({ id: nextIdRef.current++, resource, amount });
        }
        if (added.length === 0) return;
        setPops((p) => [...p, ...added]);
        setBumps((b) => {
            const out = { ...b };
            for (const pop of added) out[pop.resource] = (out[pop.resource] ?? 0) + 1;
            return out;
        });
        const ids = new Set(added.map((p) => p.id));
        timersRef.current.push(window.setTimeout(() => setPops((p) => p.filter((x) => !ids.has(x.id))), REWARD_POP_MS));
        // Only a score change can change the reward.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [score]);

    useEffect(() => () => timersRef.current.forEach((t) => window.clearTimeout(t)), []);

    return (
        <div className="flex flex-col items-center gap-1" data-testid="minigame-reward">
            <style>{KEYFRAMES}</style>
            {resources.map((resource) => (
                // One grid cell holds an invisible pill at the max reward under the live one, so the cell is
                // always as wide as the widest total and nothing around it moves as the reward grows.
                <div key={resource} className="relative grid justify-items-center">
                    <div className="invisible" style={{ gridArea: '1 / 1' }} aria-hidden>
                        <ResourcePill resource={resource} count={maxReward[resource] ?? 0} size={RESOURCE_PILL_SIZE_SMALL} />
                    </div>
                    <div
                        key={bumps[resource] ?? 0}
                        style={{
                            gridArea: '1 / 1',
                            ...(bumps[resource] ? { animation: 'minigame-reward-bump 260ms ease-out' } : {}),
                        }}
                    >
                        <ResourcePill resource={resource} count={reward[resource] ?? 0} size={RESOURCE_PILL_SIZE_SMALL} />
                    </div>
                    {pops
                        .filter((p) => p.resource === resource)
                        .map((p) => (
                            <span
                                key={p.id}
                                data-testid="minigame-reward-pop"
                                className="pointer-events-none absolute left-1/2 top-0 text-sm font-bold whitespace-nowrap"
                                style={{
                                    color: campaignResourceDef(resource).color,
                                    textShadow: '0 1px 2px #000, 0 0 4px #000',
                                    animation: `minigame-reward-pop ${REWARD_POP_MS}ms ease-out forwards`,
                                }}
                            >
                                +{p.amount}
                            </span>
                        ))}
                </div>
            ))}
        </div>
    );
}
