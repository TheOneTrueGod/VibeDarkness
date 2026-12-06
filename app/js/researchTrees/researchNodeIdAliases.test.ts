import { describe, expect, it } from 'vitest';
import { applyResearchNodeIdAliases } from './researchNodeIdAliases';
import { EARTH_NODE_ROCK_WALL } from './trees/earth';

describe('applyResearchNodeIdAliases', () => {
    it('renames a legacy node id in owned lists and per-node maps', () => {
        expect(applyResearchNodeIdAliases({ earth: ['earth_core', 'earth_tomb_wall'] })).toEqual({
            earth: ['earth_core', EARTH_NODE_ROCK_WALL],
        });
        expect(applyResearchNodeIdAliases({ earth: { earth_tomb_wall: 1 }, fire: { earth_tomb_wall: 1 } })).toEqual({
            earth: { [EARTH_NODE_ROCK_WALL]: 1 },
            fire: { earth_tomb_wall: 1 },
        });
    });
});
