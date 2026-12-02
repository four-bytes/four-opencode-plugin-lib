export interface ProgressBarProps {
    current: number;
    total: number;
    width?: number | "auto" | `${number}%`;
    barWidth?: number;
    showLabel?: boolean;
    rightAlign?: boolean;
    fillFg?: string;
    fillBg?: string;
    unfillFg?: string;
    unfillBg?: string;
}
export declare function centerText(s: string, width: number): string;
/**
 * Black or white, whichever has the higher WCAG contrast on `background`.
 * Used for the label inside the bar so it stays readable on the filled and
 * the unfilled part — never a fixed grey.
 */
export declare function readableTextColor(background: string): string;
export declare function ProgressBar(props: ProgressBarProps): any;
