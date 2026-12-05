type Listener = () => void;

const serverListeners = new Set<Listener>();

export function onServerSetsChanged(l: Listener): () => void {
  serverListeners.add(l);
  return () => serverListeners.delete(l);
}

export function notifyServerSetsChanged(): void {
  for (const l of [...serverListeners]) {
    try {
      l();
    } catch {
      // never break the sync loop
    }
  }
}
