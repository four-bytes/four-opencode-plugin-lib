// Fresh consumer: only the package export, no `paths` override. This must
// type-check against the shipped declarations in dist/, never the library
// sources under src/.
import {
  ProgressBar,
  Spinner,
  StatusLine,
  StatusPanel,
  TokenMeter,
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

export const components = {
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
};
