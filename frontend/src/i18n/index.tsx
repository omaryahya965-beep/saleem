import { DirectionProvider } from "@radix-ui/react-direction";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type arBase from "./ar.json";
import arEager from "./ar-eager";
import {
  arEagerModules,
  arModules,
  loadArAppModules,
  loadEnModules,
  type ArModules,
} from "./modules";
import { APP_NAMESPACES, isPublicPath } from "./split";

/**
 * The Arabic dictionary: ar.json plus the feature modules (see ./modules.ts). PERF: it arrives in two parts (./split.ts):
 * the eager part is in the main bundle; the app part (signed-in-only wording) is merged in by `loadAppDictionary`.
 * Types always cover the whole dictionary.
 */
const ar = {
  ...arEager,
  // vitest has no build plugin and must see every module synchronously (dead code in a production build).
  ...(import.meta.env.MODE === "test" ? arModules : arEagerModules),
} as unknown as typeof arBase & ArModules;

let appLoad: Promise<void> | null = null;
// Without the build plugin (vitest, tools) the "eager" import is the whole file: nothing left to load.
let appReady = [...APP_NAMESPACES, "me", "engine", "flow"].every((ns) => ns in ar);
const appListeners = new Set<() => void>();
/** Loads the app part of the Arabic dictionary once (idempotent; retried after a failed chunk load). */
export function loadAppDictionary(): Promise<void> {
  appLoad ??= Promise.all([import("./ar-app"), loadArAppModules()])
    .then(([m, mods]) => {
      Object.assign(ar, m.default, mods);
      appReady = true;
      appListeners.forEach((f) => f());
    })
    .catch((e: unknown) => {
      appLoad = null;
      throw e;
    });
  return appLoad;
}
/**
 * For the router: resolves once a page at `pathname` can render with every word it needs (public pages: at once;
 * anything else: after the app part arrives). Returns undefined when nothing has to be awaited.
 */
export function dictionaryReadyFor(pathname: string): Promise<void> | undefined {
  if (appReady || isPublicPath(pathname)) return undefined;
  return loadAppDictionary();
}

export type Lang = "ar" | "en";
export type Dir = "rtl" | "ltr";

type Leaves<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];

/** Every translatable key, derived from ar.json (the source of truth). */
export type TKey = Leaves<typeof ar>;
export type TParams = Record<string, string | number>;

// Arabic (the default and the fallback) ships in the main bundle; English is a separate chunk loaded only when the
// visitor uses English, so Arabic visitors never download it.
const dictionaries: Record<Lang, unknown> = { ar, en: undefined };
let englishLoad: Promise<void> | null = null;
/** Loads a language's dictionary (no-op for Arabic or when already loaded). */
export function loadDictionary(lang: Lang): Promise<void> {
  if (lang === "ar" || dictionaries.en) return Promise.resolve();
  englishLoad ??= Promise.all([import("./en.json"), loadEnModules()]).then(([m, mods]) => {
    dictionaries.en = { ...m.default, ...mods };
  });
  return englishLoad;
}
const isLoaded = (lang: Lang) => lang === "ar" || Boolean(dictionaries.en);
const STORAGE_KEY = "saleem-lang";

function lookup(dict: unknown, key: string): string | undefined {
  let node: unknown = dict;
  for (const part of key.split(".")) {
    if (node && typeof node === "object" && part in node) {
      node = (node as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return typeof node === "string" ? node : undefined;
}

/** A key missing before the app part arrived: fetch it (the provider re-renders) and note it for perf checks. */
function earlyMiss(key: string): undefined {
  if (!appReady) {
    void loadAppDictionary().catch(() => {});
    const g = globalThis as { __saleemI18nEarly?: string[] };
    (g.__saleemI18nEarly ??= []).push(key);
  }
  return undefined;
}

/** Translate outside React (e.g. in tests or plain utilities). */
export function translate(lang: Lang, key: TKey, params?: TParams): string {
  const raw =
    lookup(dictionaries[lang], key) ?? lookup(dictionaries.ar, key) ?? earlyMiss(key) ?? key;
  if (!params) return raw;
  return raw.replace(/\{(\w+)\}/g, (m, name: string) =>
    name in params ? String(params[name]) : m,
  );
}

function localeOf(lang: Lang): string {
  // Gregorian calendar + Latin digits keep dates, times and hashes consistent across languages.
  return lang === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB";
}

export interface I18n {
  lang: Lang;
  dir: Dir;
  setLang: (l: Lang) => void;
  t: (key: TKey, params?: TParams) => string;
  /**
   * Plural-aware translation: looks up `<base>.<category>` where category comes from
   * Intl.PluralRules (Arabic: zero/one/two/few/many/other; English: one/other). `{n}` is the count.
   */
  tn: (base: string, n: number, params?: TParams) => string;
  formatDate: (value: string | Date | null | undefined, withTime?: boolean) => string;
  formatNumber: (n: number, opts?: Intl.NumberFormatOptions) => string;
  formatBytes: (bytes: number) => string;
}

const I18nContext = createContext<I18n | null>(null);

function readInitialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "ar" || saved === "en") return saved;
  } catch {
    // Storage may be unavailable (private mode); fall back to Arabic.
  }
  return "ar";
}

export function I18nProvider({
  children,
  initialLang,
}: {
  children: ReactNode;
  initialLang?: Lang;
}) {
  const [lang, setLangState] = useState<Lang>(() => initialLang ?? readInitialLang());
  const dir: Dir = lang === "ar" ? "rtl" : "ltr";
  // Re-render once the selected language's dictionary has arrived (English only).
  const [, setLoaded] = useState(() => isLoaded(lang));
  useEffect(() => {
    if (isLoaded(lang)) return;
    let live = true;
    void loadDictionary(lang).then(() => live && setLoaded(true));
    return () => {
      live = false;
    };
  }, [lang]);
  const ready = isLoaded(lang);

  // PERF: the app part of the Arabic dictionary is fetched when the browser is idle after the first paint, so the
  // next click into the app finds it; the tree re-renders when it lands (covers a key needed earlier than expected).
  const [appVersion, setAppVersion] = useState(() => (appReady ? 1 : 0));
  useEffect(() => {
    if (appReady) return;
    const on = () => setAppVersion(1);
    appListeners.add(on);
    const start = () => void loadAppDictionary().catch(() => {});
    const idle = typeof requestIdleCallback === "function" ? requestIdleCallback : null;
    const handle = idle ? idle(start, { timeout: 2000 }) : window.setTimeout(start, 1200);
    return () => {
      appListeners.delete(on);
      if (idle) cancelIdleCallback(handle);
      else window.clearTimeout(handle);
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [lang, dir]);

  const setLang = useCallback((l: Lang) => {
    try {
      localStorage.setItem(STORAGE_KEY, l);
    } catch {
      // ignore
    }
    // Switch once the dictionary is there, so the page never blanks while English loads.
    void loadDictionary(l).then(() => setLangState(l));
  }, []);

  const value = useMemo<I18n>(() => {
    const locale = localeOf(lang);
    return {
      lang,
      dir,
      setLang,
      t: (key, params) => translate(lang, key, params),
      tn: (base, n, params) => {
        const cat = new Intl.PluralRules(lang).select(n);
        const dict = dictionaries[lang];
        const key =
          lookup(dict, `${base}.${cat}`) !== undefined ? `${base}.${cat}` : `${base}.other`;
        return translate(lang, key as TKey, { n, ...params });
      },
      formatDate: (value, withTime = false) => {
        if (!value) return "—";
        const d = typeof value === "string" ? new Date(value) : value;
        if (Number.isNaN(d.getTime())) return "—";
        return new Intl.DateTimeFormat(locale, {
          day: "numeric",
          month: "long",
          year: "numeric",
          ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
        }).format(d);
      },
      formatNumber: (n, opts) => new Intl.NumberFormat(locale, opts).format(n),
      formatBytes: (bytes) => {
        const mb = bytes / (1024 * 1024);
        const unit = translate(lang, mb >= 1 ? "units.mb" : "units.kb");
        const n = mb >= 1 ? mb : bytes / 1024;
        return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(n)} ${unit}`;
      },
    };
    // `ready` / `appVersion` are dependencies so the functions are rebuilt (and consumers re-render) once English or
    // the app part of the Arabic dictionary arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, dir, setLang, ready, appVersion]);

  // While English loads (a fraction of a second, first use only) nothing is rendered rather than a mixed language.
  if (!ready) return null;
  return (
    <I18nContext.Provider value={value}>
      <DirectionProvider dir={dir}>{children}</DirectionProvider>
    </I18nContext.Provider>
  );
}

export function useI18n(): I18n {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside <I18nProvider>");
  return ctx;
}

/** Media time as mm:ss with zero padding, e.g. 12 → "00:12", 75 → "01:15". */
export function formatClock(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds)) return "—";
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}
