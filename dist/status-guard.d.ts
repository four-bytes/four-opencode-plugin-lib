export interface RenderGuard {
    /** Claim the slot for an instance. Idempotent for the same id. */
    claim(instanceId: string): boolean;
    /** Release the slot only when the caller currently owns it. */
    release(instanceId: string): void;
    owner(): string | undefined;
    /** Notified when the slot is released, so denied instances can re-claim. */
    onChange(listener: () => void): () => void;
}
export declare function createRenderGuard(name: string): RenderGuard;
export declare const statusPanelGuard: RenderGuard;
export declare const statusLineGuard: RenderGuard;
