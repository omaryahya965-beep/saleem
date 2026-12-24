// Uploaded files (Storage) are NOT in a database backup, only their names. This copies them out, and back into a project.
//   node ops/backup/files.mjs download <folder>     every object of every bucket; files already there are skipped
//   node ops/backup/files.mjs upload <folder>       into a restored project (after ops/backup/restore.sh)
//   node ops/backup/files.mjs check <folder>        compares the project's files with the folder, by content
// Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment (never printed). No dependencies. The folder holds
// customers' files: encrypt it before it leaves the machine (see saleem-backup.workflow.yml).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

const [cmd, folder] = process.argv.slice(2);
const url = process.env.SUPABASE_URL?.replace(/\/$/, "");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!["download", "upload", "check"].includes(cmd) || !folder || !url || !key) {
  console.error("usage: SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node ops/backup/files.mjs download|upload|check <folder>");
  process.exit(2);
}
const api = async (p, init = {}) => {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${url}/storage/v1${p}`, { ...init, headers: { apikey: key, authorization: `Bearer ${key}`, ...init.headers } }).catch((e) => e);
    if (res instanceof Response && res.ok) return res;
    const why = res instanceof Response ? `${res.status} ${(await res.text()).slice(0, 200)}` : res.message;
    if (attempt === 4 || (res instanceof Response && res.status < 500 && res.status !== 429)) throw new Error(`${init.method ?? "GET"} ${p}: ${why}`);
    await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
  }
};
const enc = (p) => p.split("/").map(encodeURIComponent).join("/");
const sha = (b) => createHash("sha256").update(b).digest("hex");
async function* objects(bucket, prefix = "") {
  for (let offset = 0; ; offset += 1000) {
    const res = await api(`/object/list/${bucket}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: "name", order: "asc" } }) });
    const rows = await res.json();
    for (const o of rows) {
      const name = prefix ? `${prefix}/${o.name}` : o.name;
      if (o.id === null) yield* objects(bucket, name);
      else yield { bucket, name, version: `${o.updated_at} ${o.metadata?.eTag ?? ""}`, type: o.metadata?.mimetype ?? "application/octet-stream" };
    }
    if (rows.length < 1000) return;
  }
}
async function inProject() {
  const all = [];
  for (const b of await (await api("/bucket")).json()) for await (const o of objects(b.name)) all.push(o);
  return all;
}
const indexFile = path.join(folder, "index.json");
const index = existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, "utf8")) : {};
// Names come from users: each file is stored under a checksum of its name, never under the name itself.
const place = (o) => path.join(folder, "objects", sha(`${o.bucket}/${o.name}`));
async function pool(items, work, size = 4) {
  const left = [...items];
  await Promise.all(Array.from({ length: size }, async () => { for (let x; (x = left.shift()); ) await work(x); }));
}

if (cmd === "download") {
  mkdirSync(path.join(folder, "objects"), { recursive: true });
  const all = await inProject();
  let copied = 0;
  let bytes = 0;
  const next = {};
  await pool(all, async (o) => {
    const id = `${o.bucket}/${o.name}`;
    if (index[id]?.version === o.version && existsSync(place(o))) return void (next[id] = index[id]);
    const body = Buffer.from(await (await api(`/object/${o.bucket}/${enc(o.name)}`)).arrayBuffer());
    writeFileSync(`${place(o)}.part`, body);
    renameSync(`${place(o)}.part`, place(o));
    next[id] = { ...o, size: body.length, sha256: sha(body) };
    copied++;
    bytes += body.length;
  });
  writeFileSync(indexFile, JSON.stringify(next, null, 1));
  console.log(`FILES: ${all.length} in the project, ${copied} copied now (${(bytes / 1e6).toFixed(1)} MB), ${all.length - copied} already here`);
} else {
  const wanted = Object.values(index);
  if (!wanted.length) throw new Error(`no index in ${folder}`);
  let bad = 0;
  await pool(wanted, async (o) => {
    const body = readFileSync(place(o));
    if (sha(body) !== o.sha256) throw new Error("a file in the folder is damaged");
    if (cmd === "upload")
      await api(`/object/${o.bucket}/${enc(o.name)}`, { method: "POST", headers: { "content-type": o.type, "x-upsert": "true" }, body });
    // A missing file counts as different; any other failure stops the run.
    const res = await api(`/object/${o.bucket}/${enc(o.name)}`).catch((e) => {
      if (/not_found|NoSuchKey/.test(e.message)) return null;
      throw e;
    });
    if (!res || sha(Buffer.from(await res.arrayBuffer())) !== o.sha256) bad++;
  });
  console.log(bad ? `FILES DIFFER: ${bad} of ${wanted.length}` : `FILES OK: ${wanted.length} identical`);
  process.exit(bad ? 1 : 0);
}
