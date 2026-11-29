// The app half of the Arabic dictionary (PERF, see ./split.ts). In a Vite build or dev server the `saleem-i18n-split`
// plugin (vite.config.ts) replaces this module with only APP_NAMESPACES of ar.json; anywhere else it is the whole file.
export { default } from "./ar.json";
