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
  /** Notified when the slot is released, so denied instances can re-claim. */
  onChange(listener: () => void): () => void;
}

const REGISTRY_KEY = Symbol.for(
  "@four-bytes/opencode-plugin-lib/status-render-guard",
);

const LISTENERS_KEY = Symbol.for(
  "@four-bytes/opencode-plugin-lib/status-render-guard-listeners",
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

type GuardListener = () => void;

function listeners(): Map<string, Set<GuardListener>> {
  const globalStore = globalThis as unknown as GlobalWithRegistry;
  let map = globalStore[LISTENERS_KEY] as
    | Map<string, Set<GuardListener>>
    | undefined;
  if (!map) {
    map = new Map();
    globalStore[LISTENERS_KEY] = map;
  }
  return map;
}

function notifyReleased(name: string): void {
  const set = listeners().get(name);
  if (!set) return;
  for (const listener of [...set]) {
    try {
      listener();
    } catch {
      // Isolate listener failures so other denied instances still re-claim.
    }
  }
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
        notifyReleased(name);
      }
    },
    owner(): string | undefined {
      return registry().get(name);
    },
    onChange(listener: () => void): () => void {
      const set = listeners();
      let registered = set.get(name);
      if (!registered) {
        registered = new Set();
        set.set(name, registered);
      }
      registered.add(listener);
      return () => {
        const current = set.get(name);
        if (!current) return;
        current.delete(listener);
        if (current.size === 0) set.delete(name);
      };
    },
  };
}

export const statusPanelGuard = createRenderGuard("status-panel");
export const statusLineGuard = createRenderGuard("status-line");
