import { defineConfig } from "vite";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import fs from "node:fs";
import type { Plugin } from "vite";
import { APP_NAMESPACES } from "./src/i18n/split";

/** Windows: from a path with a lower-case drive letter (VS Code terminals: c:\\…) the same file got two module ids (c: and
 *  C:), so React was bundled twice and the production build rendered nothing. Root and alias use one canonical path. */
const ROOT = fs.realpathSync.native(__dirname);

/** PERF: src/i18n/ar-eager.ts / ar-app.ts are the two halves of the Arabic dictionary (src/i18n/split.ts), so public
 *  pages and /login do not carry the signed-in app's wording. The JSON stays one file; only packaging changes (the
 *  two modules re-export the whole file wherever this plugin does not run, e.g. vitest). */
function i18nSplit(): Plugin {
  const app = new Set(APP_NAMESPACES);
  return {
    name: "saleem-i18n-split",
    enforce: "pre",
    load(id) {
      const m = /[\\/]src[\\/]i18n[\\/]ar-(eager|app)\.ts$/.exec(id);
      if (!m) return null;
      const file = path.join(path.dirname(id), "ar.json");
      this.addWatchFile(file);
      const dict = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
      const keep = Object.entries(dict).filter(([k]) => app.has(k) === (m[1] === "app"));
      // JSON.parse of a string literal starts faster than an object literal of this size.
      return `export default JSON.parse(${JSON.stringify(JSON.stringify(Object.fromEntries(keep)))});`;
    },
  };
}

/** Public pages are prerendered (scripts/prerender.mjs), so app JS no longer gates first paint: load it at low priority and
 *  let the browser prioritise HTML, CSS and fonts. The preloads stay (also low): without them each chunk is only found
 *  after the previous one ran. prerender.mjs gives the plain shell, where JS does gate the first paint, normal priority. */
function lowPriorityAppScripts(): Plugin {
  return {
    name: "saleem-low-priority-scripts",
    enforce: "post",
    transformIndexHtml(html) {
      return html
        .replace(
          /<link rel="modulepreload" crossorigin/g,
          '<link rel="modulepreload" fetchpriority="low" crossorigin',
        )
        .replace(
          /<script type="module" crossorigin/g,
          '<script type="module" fetchpriority="low" crossorigin',
        );
    },
  };
}

/** Mirrors production hosting in `vite preview`: real files and prerendered pages are served
 *  as-is; every other path falls back to the clean SPA shell (dist/spa.html). */
function spaFallback(): Plugin {
  return {
    name: "saleem-spa-fallback",
    configurePreviewServer(server) {
      // Honour `--outDir` (perf builds live outside frontend/dist, see scripts/perf-build-iso.mjs).
      const dist = path.resolve(server.config.root, server.config.build.outDir);
      server.middlewares.use((req, _res, next) => {
        const url = (req.url ?? "/").split("?")[0]!;
        const isFile = /\.[a-z0-9]+$/i.test(url);
        const prerendered = url === "/" || fs.existsSync(path.join(dist, url, "index.html"));
        if (!isFile && !prerendered && fs.existsSync(path.join(dist, "spa.html")))
          req.url = "/spa.html";
        next();
      });
    },
  };
}

/** Perf tooling (opt-in): `SALEEM_BUNDLE_REPORT=<file.json> vite build` writes every chunk's size, imports and its
 *  largest modules, so the chunk graph of a page can be audited (scripts/perf-bundle.mjs). Off by default. */
function bundleReport(): Plugin {
  const out = process.env["SALEEM_BUNDLE_REPORT"];
  return {
    name: "saleem-bundle-report",
    apply: "build",
    generateBundle(_opts, bundle) {
      if (!out) return;
      const chunks = Object.values(bundle)
        .filter((c) => c.type === "chunk")
        .map((c) => ({
          file: c.fileName,
          entry: c.isEntry,
          bytes: Buffer.byteLength(c.code),
          imports: c.imports,
          dynamicImports: c.dynamicImports,
          modules: Object.entries(c.modules)
            .map(([id, m]) => ({
              id: path.relative(__dirname, id).replace(/\\/g, "/"),
              bytes: m.renderedLength,
            }))
            .sort((a, b) => b.bytes - a.bytes)
            .slice(0, Number(process.env["SALEEM_BUNDLE_REPORT_MODULES"] ?? 400)),
        }));
      fs.writeFileSync(out, JSON.stringify(chunks, null, 1));
    },
  };
}

/** Two copies of React in one build render a blank page (see ROOT): stop the build instead of shipping it. */
function singleReact(): Plugin {
  return {
    name: "saleem-single-react",
    apply: "build",
    generateBundle(_opts, bundle) {
      const copies = Object.values(bundle)
        .flatMap((c) => (c.type === "chunk" ? Object.keys(c.modules) : []))
        .filter((id) => /[\\/]react[\\/]cjs[\\/]react\.production\.js$/.test(id));
      if (copies.length > 1)
        this.error(`React is bundled ${copies.length} times: ${copies.join(", ")}`);
    },
  };
}

export default defineConfig({
  root: ROOT,
  envDir: "../backend",
  plugins: [
    // TanStack Router plugin must come before any JSX transform
    TanStackRouterVite({
      routesDirectory: "./src/routes",
      autoCodeSplitting: true,
      generatedRouteTree: "./src/routeTree.gen.ts",
    }),
    i18nSplit(),
    react(),
    tailwindcss(),
    lowPriorityAppScripts(),
    spaFallback(),
    bundleReport(),
    singleReact(),
  ],
  resolve: {
    alias: {
      "@": path.resolve(ROOT, "./src"),
    },
  },
  build: {
    // Small font files stay files: inlined, three rarely used ones made every visitor's stylesheet a quarter larger.
    assetsInlineLimit: (file) =>
      file.endsWith(".woff2") || file.endsWith(".woff") ? false : undefined,
    // Fewer, intentional chunks: a long chain of tiny chunks is slow on mobile networks.
    rolldownOptions: {
      output: {
        advancedChunks: {
          groups: [
            { name: "vendor-tslib", test: /node_modules[\\/]tslib[\\/]/, priority: 40 },
            {
              name: "vendor-react",
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 30,
            },
            { name: "vendor-router", test: /node_modules[\\/]@tanstack[\\/]/, priority: 25 },
            { name: "vendor-supabase", test: /node_modules[\\/]@supabase[\\/]/, priority: 25 },
            // PERF: icons shared by several chunks otherwise become one tiny chunk each (67 files, ~35 requests on
            // every public page); one icon chunk (~60 KB raw) is cached once for the whole app.
            { name: "vendor-icons", test: /node_modules[\\/]lucide-react[\\/]/, priority: 20 },
          ],
        },
      },
    },
  },
  server: {
    port: 3000,
    host: true,
  },
});
