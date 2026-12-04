/** Heading of the optional (side) objectives section in every objectives list. */
export const OPTIONAL_OBJECTIVES_HEADING = 'Optional';

/** Splits objective rows into the required section and the optional section, keeping their order. */
export function splitOptionalObjectives<T extends { optional?: boolean }>(rows: readonly T[]): { required: T[]; optional: T[] } {
    return {
        required: rows.filter((r) => !r.optional),
        optional: rows.filter((r) => r.optional),
    };
}
