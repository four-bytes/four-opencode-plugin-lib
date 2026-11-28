export type ThrottleRule = {
    intervalMs: number;
} | {
    limit: number;
    windowMs: number;
};
export interface Throttle {
    allow(key: string, rule: ThrottleRule): boolean;
    count(key: string, windowMs: number): number;
    reset(key?: string): void;
}
export declare function createThrottle(options?: {
    now?: () => number;
}): Throttle;
