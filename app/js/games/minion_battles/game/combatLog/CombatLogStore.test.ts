import { describe, expect, it, vi } from 'vitest';
import { EventBus, type DamageTakenEvent } from '../EventBus';
import type { TeamId } from '../teams';
import { CombatLogStore, type CombatLogEngine, type CombatLogUnitLike } from './CombatLogStore';

const LOCAL = 'p1';

function fakeEngine(gameTick = 0): CombatLogEngine & { eventBus: EventBus; gameTick: number; gameTime: number; roundNumber: number; units: Map<string, CombatLogUnitLike> } {
    const units = new Map<string, CombatLogUnitLike>([
        ['hero', { id: 'hero', characterId: 'player', portraitId: 'portrait_a', teamId: 'player', ownerId: LOCAL }],
        ['friend', { id: 'friend', characterId: 'player', portraitId: 'portrait_b', teamId: 'player', ownerId: 'p2' }],
        ['wolf', { id: 'wolf', characterId: 'dark_wolf', teamId: 'enemy', ownerId: 'ai' }],
    ]);
    return {
        eventBus: new EventBus(),
        gameTick,
        gameTime: gameTick / 60,
        roundNumber: 1,
        localPlayerId: LOCAL,
        units,
        getUnit: (id: string) => units.get(id),
        getLocalPlayerTeamId: (): TeamId => 'player',
    };
}

function hit(overrides: Partial<DamageTakenEvent> = {}): DamageTakenEvent {
    return { unitId: 'wolf', amount: 12, sourceUnitId: 'hero', incomingDamage: 12, ...overrides };
}

describe('CombatLogStore', () => {
    it('logs a unit_alerted event as an alert entry for that unit', () => {
        const engine = fakeEngine(3);
        const store = new CombatLogStore();
        store.attach(engine);
        engine.eventBus.emit('unit_alerted', { unitId: 'wolf' });
        expect(store.getSnapshot()).toHaveLength(1);
        expect(store.getSnapshot()[0]).toMatchObject({
            kind: 'alert',
            gameTick: 3,
            attacker: null,
            target: { unitId: 'wolf', allegiance: 'enemy' },
        });
    });

    it('drops entries once the lifetime in rounds has passed, from state alone', () => {
        const engine = fakeEngine();
        const store = new CombatLogStore({ lifetimeRounds: 2 });
        store.attach(engine);
        engine.eventBus.emit('damage_taken', hit());
        engine.roundNumber = 2;
        engine.eventBus.emit('unit_alerted', { unitId: 'wolf' });
        expect(store.getSnapshot()).toHaveLength(2);
        engine.roundNumber = 3; // round 1 entry is now 2 rounds old
        store.attach(engine);
        expect(store.getSnapshot().map((e) => e.roundNumber)).toEqual([2]);
        engine.roundNumber = 4;
        store.attach(engine);
        expect(store.getSnapshot()).toHaveLength(0);
    });

    it('prunes when attaching a fresh engine already past the lifetime (recovery)', () => {
        const first = fakeEngine();
        const store = new CombatLogStore();
        store.attach(first);
        first.eventBus.emit('damage_taken', hit());
        const second = fakeEngine();
        second.roundNumber = 3;
        store.attach(second);
        expect(store.getSnapshot()).toHaveLength(0);
    });

    it('records a hit with snapshots of both units and its source', () => {
        const engine = fakeEngine(5);
        engine.gameTime = 12.5;
        const store = new CombatLogStore();
        store.attach(engine);
        engine.eventBus.emit('damage_taken', hit({ source: { kind: 'ability', abilityId: '0109' } }));

        const [entry] = store.getSnapshot();
        expect(entry).toMatchObject({
            gameTick: 5,
            gameTime: 12.5,
            amount: 12,
            sourceUnitId: 'hero',
            targetUnitId: 'wolf',
            attacker: { unitId: 'hero', portraitId: 'portrait_a', allegiance: 'self' },
            target: { unitId: 'wolf', characterId: 'dark_wolf', allegiance: 'enemy' },
            source: { kind: 'ability', abilityId: '0109' },
        });
    });

    it('keeps the snapshot after the unit is gone, and marks allies', () => {
        const engine = fakeEngine();
        const store = new CombatLogStore();
        store.attach(engine);
        engine.eventBus.emit('damage_taken', hit({ unitId: 'friend', sourceUnitId: 'wolf' }));
        engine.units.delete('friend');
        expect(store.getSnapshot()[0]!.target).toMatchObject({ unitId: 'friend', allegiance: 'ally' });
    });

    it('logs loss of life as a row of its own kind', () => {
        const engine = fakeEngine();
        const store = new CombatLogStore();
        store.attach(engine);
        engine.eventBus.emit('life_lost', { unitId: 'hero', amount: 3, hpBefore: 50, sourceUnitId: 'wolf' });
        expect(store.getSnapshot()).toMatchObject([{ kind: 'lifeLoss', amount: 3, targetUnitId: 'hero', sourceUnitId: 'wolf' }]);
    });

    it('logs environment hits with no attacker and no source', () => {
        const engine = fakeEngine();
        const store = new CombatLogStore();
        store.attach(engine);
        engine.eventBus.emit('damage_taken', hit({ sourceUnitId: null }));
        expect(store.getSnapshot()[0]).toMatchObject({ attacker: null, source: null });
    });

    it('logs fully absorbed hits as 0 but ignores hits with no damage at all', () => {
        const engine = fakeEngine();
        const store = new CombatLogStore();
        store.attach(engine);
        engine.eventBus.emit('damage_taken', hit({ amount: 0, incomingDamage: 0 }));
        engine.eventBus.emit('damage_taken', hit({ amount: 0, incomingDamage: 6, armourRemoved: 6 }));
        const entries = store.getSnapshot();
        expect(entries).toHaveLength(1);
        expect(entries[0]).toMatchObject({ amount: 0, incomingDamage: 6, armourRemoved: 6 });
    });

    it('ignores other events and notifies subscribers with a new snapshot', () => {
        const engine = fakeEngine();
        const store = new CombatLogStore();
        store.attach(engine);
        const listener = vi.fn();
        store.subscribe(listener);
        const before = store.getSnapshot();
        engine.eventBus.emit('unit_healed', { unitId: 'hero', amount: 5, sourceUnitId: null });
        expect(listener).not.toHaveBeenCalled();
        engine.eventBus.emit('damage_taken', hit());
        expect(listener).toHaveBeenCalledTimes(1);
        expect(store.getSnapshot()).not.toBe(before);
    });

    it('attach is idempotent per engine', () => {
        const engine = fakeEngine();
        const store = new CombatLogStore();
        store.attach(engine);
        store.attach(engine);
        engine.eventBus.emit('damage_taken', hit());
        expect(store.getSnapshot()).toHaveLength(1);
    });

    it('on an engine swap, drops entries after the new tick and stops listening to the old engine', () => {
        const store = new CombatLogStore();
        const old = fakeEngine();
        store.attach(old);
        for (const tick of [1, 2, 3, 4]) {
            old.gameTick = tick;
            old.eventBus.emit('damage_taken', hit());
        }
        const rewound = fakeEngine(2);
        store.attach(rewound);
        expect(store.getSnapshot().map((e) => e.gameTick)).toEqual([1, 2]);

        old.eventBus.emit('damage_taken', hit());
        expect(store.getSnapshot()).toHaveLength(2);
        rewound.gameTick = 3;
        rewound.eventBus.emit('damage_taken', hit());
        expect(store.getSnapshot().map((e) => e.gameTick)).toEqual([1, 2, 3]);
    });

    it('trims when the same engine records a hit at an earlier tick', () => {
        const engine = fakeEngine(5);
        const store = new CombatLogStore();
        store.attach(engine);
        engine.eventBus.emit('damage_taken', hit());
        engine.gameTick = 3;
        engine.eventBus.emit('damage_taken', hit());
        expect(store.getSnapshot().map((e) => e.gameTick)).toEqual([3]);
    });

    it('caps the number of entries, dropping the oldest', () => {
        const engine = fakeEngine();
        const store = new CombatLogStore({ maxEntries: 3 });
        store.attach(engine);
        for (let i = 1; i <= 5; i++) engine.eventBus.emit('damage_taken', hit({ amount: i, incomingDamage: i }));
        expect(store.getSnapshot().map((e) => e.amount)).toEqual([3, 4, 5]);
    });

    it('dispose detaches from the engine', () => {
        const engine = fakeEngine();
        const store = new CombatLogStore();
        store.attach(engine);
        store.dispose();
        engine.eventBus.emit('damage_taken', hit());
        expect(store.getSnapshot()).toHaveLength(0);
    });
});
