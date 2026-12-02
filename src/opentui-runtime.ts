// Single indirection for the OpenCode TUI host runtime modules. Components ship
// as raw TypeScript and import these virtual ids; keeping them in one module
// makes the components testable (tests can mock this local module instead of
// the unresolvable `opentui:runtime-module:*` specifiers).
export {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  onMount,
  onCleanup,
} from "opentui:runtime-module:solid-js";
export {
  jsx,
  jsxs,
  Fragment,
} from "opentui:runtime-module:%40opentui%2Fsolid%2Fjsx-runtime";
