// Regenerates frontend/src/types/supabase.ts from the ISOLATED stack (D236), never the dev or hosted database:
//   node scripts/gen-db-types.mjs
// Post-processing: every RPC argument also accepts null. The functions are not STRICT, so PostgreSQL accepts NULL for
// any argument (the app passes _id: null to create a record); the generator types arguments as non-nullable.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const raw = execFileSync("npx", ["supabase", "gen", "types", "typescript", "--workdir", ".iso", "--schema", "public"], {
  encoding: "utf8",
  shell: true,
  stdio: ["ignore", "pipe", "ignore"],
  maxBuffer: 64 * 1024 * 1024,
});
if (!raw.includes("export type Database")) throw new Error("type generation failed (is the isolated stack running?)");

const OPEN = new Set(["{", "[", "(", "<"]);
const CLOSE = new Set(["}", "]", ")", ">"]);

/** Adds `| null` to every top-level member of each `Args: { ... }` object (balanced braces, one- or multi-line). */
function nullableArgs(src) {
  let out = "";
  let i = 0;
  for (;;) {
    const at = src.indexOf("Args: {", i);
    if (at < 0) return out + src.slice(i);
    const open = at + "Args: ".length;
    let depth = 0;
    let end = open;
    for (; end < src.length; end++) {
      if (src[end] === "{") depth++;
      else if (src[end] === "}" && --depth === 0) break;
    }
    const body = src.slice(open + 1, end);
    const members = [];
    let d = 0;
    let cur = "";
    for (const ch of body) {
      if (OPEN.has(ch)) d++;
      if (CLOSE.has(ch)) d--;
      // The generator separates members with "," (raw output) or ";" / newlines (formatted).
      if ((ch === ";" || ch === "," || ch === "\n") && d === 0) {
        if (cur.trim()) members.push(cur.trim());
        cur = "";
        continue;
      }
      cur += ch;
    }
    if (cur.trim()) members.push(cur.trim());
    const fixed = members.map((m) => (/^[\w"]+\??:/.test(m) && !/\|\s*null\s*$/.test(m) ? `${m} | null` : m));
    out += src.slice(i, open) + (fixed.length ? `{ ${fixed.join("; ")} }` : "never");
    i = end + 1;
  }
}

writeFileSync("frontend/src/types/supabase.ts", nullableArgs(raw));
execFileSync("npx", ["--no-install", "prettier", "--write", "frontend/src/types/supabase.ts"], { shell: true, stdio: "ignore" });
console.log("frontend/src/types/supabase.ts regenerated from the isolated stack");
