export type ThrottleOptions = {
    intervalMs: number;
    now?: () => number;
} | {
    limit: number;
    windowMs: number;
    now?: () => number;
};
export interface Throttle {
    allow(key?: string): boolean;
    count(key?: string): number;
    reset(key?: string): void;
}
export declare function createThrottle(options: ThrottleOptions): Throttle;
