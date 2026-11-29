import { defineConfig } from "vite";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import fs from "node:fs";
import type { Plugin } from "vite";

/** Public pages are prerendered (scripts/prerender.mjs), so app JS no longer gates first paint:
 *  load it at low priority and let the browser prioritise HTML, CSS and fonts. */
function lowPriorityAppScripts(): Plugin {
  return {
    name: "saleem-low-priority-scripts",
    enforce: "post",
    transformIndexHtml(html) {
      return html
        .replace(/<link rel="modulepreload"[^>]*>\s*/g, "")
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
            .slice(0, 40),
        }));
      fs.writeFileSync(out, JSON.stringify(chunks, null, 1));
    },
  };
}

export default defineConfig({
  envDir: "../backend",
  plugins: [
    // TanStack Router plugin must come before any JSX transform
    TanStackRouterVite({
      routesDirectory: "./src/routes",
      autoCodeSplitting: true,
      generatedRouteTree: "./src/routeTree.gen.ts",
    }),
    react(),
    tailwindcss(),
    lowPriorityAppScripts(),
    spaFallback(),
    bundleReport(),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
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
