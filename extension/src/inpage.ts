// MERIDIAN Wallet EIP-1193 & EIP-6963 Provider (runs in page MAIN world)
(function initMeridianInpage() {
  if ((window as unknown as Record<string, unknown>).__meridianProvider) return;

  type Listener = (...args: unknown[]) => void;
  const listeners = new Map<string, Set<Listener>>();
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  let nextId = 1;

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg) return;

    if (msg.target === "MERIDIAN_INPAGE_RES") {
      const entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      if (msg.ok) entry.resolve(msg.result);
      else entry.reject(new Error(msg.error || "MERIDIAN Wallet request rejected"));
    }

    if (msg.target === "MERIDIAN_INPAGE_EVENT") {
      const set = listeners.get(msg.event);
      if (set) {
        for (const fn of set) {
          try {
            fn(msg.data);
          } catch {
            // ignore listener error
          }
        }
      }
    }
  });

  const provider = {
    isMeridian: true,
    isMetaMask: false,
    request({ method, params = [] }: { method: string; params?: unknown[] }) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        window.postMessage(
          {
            target: "MERIDIAN_CONTENT_REQ",
            id,
            method,
            params,
          },
          "*"
        );
      });
    },
    on(event: string, fn: Listener) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(fn);
      return provider;
    },
    removeListener(event: string, fn: Listener) {
      listeners.get(event)?.delete(fn);
      return provider;
    },
    off(event: string, fn: Listener) {
      listeners.get(event)?.delete(fn);
      return provider;
    },
  };

  // Official MERIDIAN globe emblem data URI for EIP-6963 wallet modals
  const MERIDIAN_ICON =
    "data:image/svg+xml;base64," +
    btoa(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 68 68"><rect width="68" height="68" rx="18" fill="#0B0D12"/><circle cx="34" cy="34" r="19" fill="none" stroke="#FFFFFF" stroke-width="3.2"/><ellipse cx="34" cy="34" rx="8.5" ry="19" fill="none" stroke="#FFFFFF" stroke-width="2.6"/><line x1="15" y1="34" x2="53" y2="34" stroke="#FFFFFF" stroke-width="2.4"/><circle cx="34" cy="34" r="3.6" fill="#10B981"/></svg>`
    );

  const info = Object.freeze({
    uuid: "f9b2c0d1-4a7b-4f88-9c3d-570730000001",
    name: "MERIDIAN Wallet",
    icon: MERIDIAN_ICON,
    rdns: "fun.meridianx.wallet",
  });

  function announce() {
    window.dispatchEvent(
      new CustomEvent("eip6963:announceProvider", {
        detail: Object.freeze({ info, provider }),
      })
    );
  }

  window.addEventListener("eip6963:requestProvider", announce);
  announce();

  const w = window as unknown as Record<string, unknown>;
  w.__meridianProvider = provider;
  w.meridian = provider;
  if (!w.ethereum) {
    w.ethereum = provider;
  }
})();
