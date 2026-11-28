import type { RGBA } from "@opentui/core";
export interface SpinnerProps {
    interval?: number;
    fg?: string | RGBA;
}
export declare function Spinner(props: SpinnerProps): any;
