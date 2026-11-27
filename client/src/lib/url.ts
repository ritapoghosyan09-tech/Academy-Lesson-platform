import { useSearchParams } from "react-router-dom";

/** Filters live in the URL so they survive reloads and can be shared. */
export function useUrlFilters<K extends string>(keys: readonly K[]) {
  const [params, setParams] = useSearchParams();
  const values = Object.fromEntries(keys.map((k) => [k, params.get(k) ?? ""])) as Record<K, string>;
  const set = (patch: Partial<Record<K | "page", string | number | null>>, opts: { keepPage?: boolean } = {}) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === undefined || v === "") next.delete(k);
      else next.set(k, String(v));
    }
    if (!opts.keepPage && !("page" in patch)) next.delete("page");
    setParams(next, { replace: true });
  };
  const page = Number(params.get("page") ?? "1") || 1;
  const active = keys.some((k) => params.get(k));
  const clear = (keep: K[] = []) => {
    const next = new URLSearchParams();
    for (const k of keep) if (params.get(k)) next.set(k, params.get(k)!);
    setParams(next, { replace: true });
  };
  return { values, set, page, active, clear };
}
