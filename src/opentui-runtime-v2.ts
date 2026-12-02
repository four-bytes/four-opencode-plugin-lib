// V2 counterpart of `opentui-runtime.ts`. A V2 host exposes plain `solid-js`
// and `@opentui/solid` to the plugin, so the components can import them
// directly instead of the V1 virtual ids. The V1 bundle must never import this
// file: re-exporting `solid-js` there would reintroduce a second Solid runtime.
export {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  onMount,
  onCleanup,
} from "solid-js";
export {
  jsx,
  jsxs,
  Fragment,
} from "@opentui/solid/jsx-runtime";
