/**
 * Keep renderer and background callers type-safe while the implementation is
 * shared with the plain Node runtime.
 */
export declare function dedupeDevices<T>(devices?: readonly T[]): T[];
