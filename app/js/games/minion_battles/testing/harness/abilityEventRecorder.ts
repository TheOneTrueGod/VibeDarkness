import { AbilityEventType, type AbilityStatic } from '../../abilities/Ability';
import type { AbilityEventRule } from '../../abilities/events/AbilityEventRule';
import type { AbilityEventRuntimeContext } from '../../abilities/events/AbilityEventRuntime';

const RECORD_EFFECT_ID = 'test_record_ability_event';

/** One ability event as an ability's own rules saw it. */
export interface RecordedAbilityEvent {
    abilityId: string;
    eventType: AbilityEventType;
    prevTime: number;
    currentTime: number;
}

export interface AbilityEventRecorder {
    /** Spread into a hand-built test ability: a rule on every event type that records the event. */
    readonly abilityFields: Pick<AbilityStatic, 'abilityEvents' | 'customEffectHandlers'>;
    /** Every event recorded since the last `clear`, in firing order. */
    readonly events: readonly RecordedAbilityEvent[];
    /** Recorded events of one type, optionally for one ability. */
    ofType(eventType: AbilityEventType, abilityId?: string): RecordedAbilityEvent[];
    clear(): void;
}

/**
 * Records the ability events that reach a hand-built test ability, through the real event runtime.
 *
 * Use this instead of `vi.mock('../abilities/events', …importOriginal…)`. The events module imports the ability
 * registry, which imports most of the engine back, so engine modules first loaded by the mock factory's
 * `importOriginal()` are bound to the real `triggerAbilityEvent` and never call the mock. Which modules those are
 * depends on import order anywhere in the engine, so such a mock can stop counting after an unrelated change.
 */
export function createAbilityEventRecorder(): AbilityEventRecorder {
    const events: RecordedAbilityEvent[] = [];
    const rule: AbilityEventRule = {
        id: RECORD_EFFECT_ID,
        conditions: [],
        effects: [{ type: 'custom', effectId: RECORD_EFFECT_ID, comment: 'Test only: records the event.' }],
    };
    return {
        abilityFields: {
            abilityEvents: Object.fromEntries(Object.values(AbilityEventType).map((type) => [type, [rule]])),
            customEffectHandlers: {
                [RECORD_EFFECT_ID]: (_params, context) => {
                    const { ability, eventType, prevTime, currentTime } = context as AbilityEventRuntimeContext;
                    events.push({ abilityId: ability.id, eventType, prevTime, currentTime });
                },
            },
        },
        events,
        ofType: (eventType, abilityId) =>
            events.filter((e) => e.eventType === eventType && (abilityId === undefined || e.abilityId === abilityId)),
        clear: () => {
            events.length = 0;
        },
    };
}
