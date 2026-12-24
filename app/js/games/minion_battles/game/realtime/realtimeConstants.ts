/** 0.5 s of real time; does not run down while paused. */
export const REALTIME_CAST_BUFFER_TICKS = 30;
/** Cast (local) time after the Combo point. */
export const REALTIME_COMBO_WINDOW_SECONDS = 0.6;
export const REALTIME_STATE_HASH_INTERVAL_TICKS = 30;
/** Ticks per message when there is no input. */
export const REALTIME_BUNDLE_TICKS = 2;
export const REALTIME_JITTER_TARGET_TICKS = 3;
export const REALTIME_MAX_LEAD_TICKS = 60;
export const REALTIME_STATUS_INTERVAL_MS = 250;
export const REALTIME_SNAPSHOT_INTERVAL_TICKS = 300;
/** Per player; the host drops the rest. */
export const REALTIME_MAX_INPUTS_PER_SECOND = 60;
