// The eager half of the Arabic dictionary (PERF, see ./split.ts). In a Vite build or dev server the
// `saleem-i18n-split` plugin (vite.config.ts) replaces this module with ar.json minus APP_NAMESPACES; anywhere else
// (vitest, tools) it is the whole dictionary, so nothing is ever missing.
export { default } from "./ar.json";
