// ---------------------------------------------------------------------------
// Single-render guard. Backed by a globalThis registry so duplicate module
// copies (e.g. multiple plugin bundles) share the same owner per slot.
// ---------------------------------------------------------------------------

export interface RenderGuard {
  /** Claim the slot for an instance. Idempotent for the same id. */
  claim(instanceId: string): boolean;
  /** Release the slot only when the caller currently owns it. */
  release(instanceId: string): void;
  owner(): string | undefined;
}

const REGISTRY_KEY = Symbol.for(
  "@four-bytes/opencode-plugin-lib/status-render-guard",
);

type GlobalWithRegistry = Record<PropertyKey, unknown>;

function registry(): Map<string, string> {
  const globalStore = globalThis as unknown as GlobalWithRegistry;
  let map = globalStore[REGISTRY_KEY] as Map<string, string> | undefined;
  if (!map) {
    map = new Map<string, string>();
    globalStore[REGISTRY_KEY] = map;
  }
  return map;
}

export function createRenderGuard(name: string): RenderGuard {
  return {
    claim(instanceId: string): boolean {
      const owners = registry();
      const current = owners.get(name);
      if (current === undefined) {
        owners.set(name, instanceId);
        return true;
      }
      return current === instanceId;
    },
    release(instanceId: string): void {
      const owners = registry();
      if (owners.get(name) === instanceId) {
        owners.delete(name);
      }
    },
    owner(): string | undefined {
      return registry().get(name);
    },
  };
}

export const statusPanelGuard = createRenderGuard("status-panel");
export const statusLineGuard = createRenderGuard("status-line");
