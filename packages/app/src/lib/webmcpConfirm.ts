export type ConfirmationRequest = {
  title: string;
  description: string;
};

export type ConfirmationResult = 'confirmed' | 'declined' | 'busy' | 'unavailable';

type Pending = ConfirmationRequest & { resolve: (result: ConfirmationResult) => void };
type Listener = (pending: Pending | null) => void;

let listener: Listener | null = null;
let current: Pending | null = null;

/** Called by the mounted dialog component to receive confirmation requests. */
export function subscribeToConfirmations(next: Listener): () => void {
  listener = next;
  return () => {
    if (listener === next) {
      // Anything still open can no longer be answered, so treat it as declined.
      current?.resolve('declined');
      listener = null;
    }
  };
}

/**
 * Ask the user to confirm an action an agent wants to take.
 * Resolves `unavailable` when no dialog is mounted, so destructive tools fail closed.
 */
export function requestConfirmation(request: ConfirmationRequest): Promise<ConfirmationResult> {
  if (!listener) return Promise.resolve('unavailable');
  if (current) return Promise.resolve('busy');

  return new Promise((resolve) => {
    const pending: Pending = {
      ...request,
      resolve: (result) => {
        if (current !== pending) return;
        current = null;
        listener?.(null);
        resolve(result);
      },
    };
    current = pending;
    listener?.(pending);
  });
}
