// Serves one version of the analyze function locally for the benchmark:
//   deno run -A --config <functions>/analyze/deno.json serve-analyze.ts <functions dir> <port>
// Background work behaves as on the hosted runtime (202 at once, the pipeline continues in waitUntil).
const [dir, port] = Deno.args;
(globalThis as unknown as { EdgeRuntime: unknown }).EdgeRuntime = { waitUntil: (p: Promise<unknown>) => void p.catch(() => {}) };
const serve = Deno.serve;
(Deno as unknown as { serve: unknown }).serve = (h: Deno.ServeHandler) => serve({ port: Number(port), hostname: "127.0.0.1" }, h);
await import(new URL(`file:///${dir!.replace(/\\/g, "/")}/analyze/index.ts`).href);
