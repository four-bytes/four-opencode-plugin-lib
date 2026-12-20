// Fresh consumer: only the package export, no `paths` override. This must
// type-check against the shipped declarations in dist/, never the library
// sources under src/.
import {
  PercentBar,
  ProgressBar,
  Spinner,
  StatusLine,
  StatusPanel,
  TokenMeter,
  paceFromWindow,
  type PercentBarProps,
  type ProgressBarProps,
  type SpinnerProps,
  type StatusLineProps,
  type StatusPanelProps,
  type TokenMeterProps,
} from "@four-bytes/opencode-plugin-lib/tui-components";

const progressProps: ProgressBarProps = { current: 3, total: 10 };
const spinnerProps: SpinnerProps = { interval: 80 };
const panelProps: StatusPanelProps = { statuses: [], title: "Plugins" };
const lineProps: StatusLineProps = { statuses: [] };
const meterProps: TokenMeterProps = { tokens: 10, softLimit: 100 };
const percentProps: PercentBarProps = { percent: 40, pace: 42, paceChar: "│" };

export const components = {
  PercentBar,
  ProgressBar,
  Spinner,
  StatusLine,
  StatusPanel,
  TokenMeter,
};

export const props = {
  progressProps,
  spinnerProps,
  panelProps,
  lineProps,
  meterProps,
  percentProps,
};

export const pace = paceFromWindow(
  new Date(Date.now() + 60_000),
  120_000,
);
