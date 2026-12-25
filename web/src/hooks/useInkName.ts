import { useEffect, useMemo, useState } from "react";
import { createInsClient, type Address } from "@inknameservice/sdk";

export interface InkIdentity {
  name: string | null;
  avatar: string | null;
}

const ins = createInsClient();
const CACHE_TTL_MS = 10 * 60 * 1000;
const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

const cache = new Map<string, InkIdentity & { ts: number }>();
const listeners = new Map<string, Set<() => void>>();
const pending = new Set<string>();
const inflight = new Set<string>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

export function formatShortAddress(address?: string | null, prefixLen = 6, suffixLen = 4): string {
  if (!address) return "";
  if (address.length <= prefixLen + suffixLen + 2) return address;
  return `${address.slice(0, prefixLen)}…${address.slice(-suffixLen)}`;
}

function normalizeAddress(address?: string | null): Address | null {
  if (!address) return null;
  const trimmed = address.trim();
  if (!ADDRESS_RE.test(trimmed)) return null;
  return trimmed.toLowerCase() as Address;
}

function getCached(addr: string): InkIdentity | null {
  const entry = cache.get(addr);
  if (!entry) return null;
  if (Date.now() - entry.ts > CACHE_TTL_MS) {
    cache.delete(addr);
    return null;
  }
  return { name: entry.name, avatar: entry.avatar };
}

function notify(addr: string) {
  const subs = listeners.get(addr);
  if (!subs) return;
  subs.forEach((cb) => cb());
}

async function flushPending() {
  flushTimer = null;
  if (pending.size === 0) return;

  const batch = Array.from(pending).slice(0, 100) as Address[];
  batch.forEach((a) => {
    pending.delete(a);
    inflight.add(a);
  });

  if (pending.size > 0) {
    flushTimer = setTimeout(flushPending, 25);
  }

  try {
    const results = await ins.identityBatch(batch);
    const now = Date.now();
    const seen = new Set<string>();
    for (const item of results) {
      const key = item.address.toLowerCase();
      seen.add(key);
      cache.set(key, {
        name: item.name ?? null,
        avatar: item.avatar ?? null,
        ts: now,
      });
      inflight.delete(key);
      notify(key);
    }
    for (const addr of batch) {
      if (!seen.has(addr)) {
        cache.set(addr, { name: null, avatar: null, ts: now });
        inflight.delete(addr);
        notify(addr);
      }
    }
  } catch {
    for (const addr of batch) {
      inflight.delete(addr);
    }
  }
}

function scheduleLookup(addr: Address) {
  if (getCached(addr) || inflight.has(addr) || pending.has(addr)) return;
  pending.add(addr);
  if (!flushTimer) {
    flushTimer = setTimeout(flushPending, 35);
  }
}

export function useInkName(
  address?: string | null,
  prefixLen = 6,
  suffixLen = 4,
): InkIdentity & { label: string } {
  const key = normalizeAddress(address);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!key) return;
    let subs = listeners.get(key);
    if (!subs) {
      subs = new Set();
      listeners.set(key, subs);
    }
    const onUpdate = () => setTick((t) => t + 1);
    subs.add(onUpdate);
    scheduleLookup(key);
    return () => {
      subs?.delete(onUpdate);
      if (subs && subs.size === 0) {
        listeners.delete(key);
      }
    };
  }, [key]);

  const identity = key ? getCached(key) : null;
  const fallback = formatShortAddress(address, prefixLen, suffixLen);
  return {
    name: identity?.name ?? null,
    avatar: identity?.avatar ?? null,
    label: identity?.name ?? fallback,
  };
}

export function useInkNames(addresses: readonly (string | null | undefined)[]): Record<string, InkIdentity> {
  const keys = useMemo(() => {
    const out: Address[] = [];
    const seen = new Set<string>();
    for (const a of addresses) {
      const k = normalizeAddress(a);
      if (k && !seen.has(k)) {
        seen.add(k);
        out.push(k);
      }
    }
    return out;
  }, [addresses.join(",")]);

  const [, setTick] = useState(0);

  useEffect(() => {
    if (keys.length === 0) return;
    const onUpdate = () => setTick((t) => t + 1);
    for (const key of keys) {
      let subs = listeners.get(key);
      if (!subs) {
        subs = new Set();
        listeners.set(key, subs);
      }
      subs.add(onUpdate);
      scheduleLookup(key);
    }
    return () => {
      for (const key of keys) {
        const subs = listeners.get(key);
        subs?.delete(onUpdate);
        if (subs && subs.size === 0) {
          listeners.delete(key);
        }
      }
    };
  }, [keys.join(",")]);

  const map: Record<string, InkIdentity> = {};
  for (const key of keys) {
    const c = getCached(key);
    if (c) map[key] = c;
  }
  return map;
}
