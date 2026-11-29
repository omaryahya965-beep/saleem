// Account erasure (C5, D236): the database part is one transaction (public.delete_account_data), storage is removed
// last from the folders it returns, so a failure can never leave media deleted while the account and its rows stay.
import type { serviceClient } from "./clients.ts";

type SupabaseClient = ReturnType<typeof serviceClient>;

/** Every object under `<folder>/` in the media bucket (one level of sub-folders: frames/, pages/), paged. */
async function listFolder(db: SupabaseClient, folder: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (prefix: string, depth: number) => {
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await db.storage.from("media").list(prefix, { limit: 1000, offset });
      if (error || !data?.length) return;
      for (const item of data) {
        const path = `${prefix}/${item.name}`;
        // Folders have no id in the storage listing.
        if (item.id === null && depth < 2) await walk(path, depth + 1);
        else if (item.id !== null) out.push(path);
      }
      if (data.length < 1000) return;
    }
  };
  await walk(folder, 0);
  return out;
}

/** Removes the media folders returned by delete_account_data. Returns the number of objects removed. */
export async function removeFolders(db: SupabaseClient, folders: string[]): Promise<number> {
  let removed = 0;
  for (const folder of folders) {
    if (!/^[0-9a-f-]{36}\/[0-9a-f-]{36}$|^_\/[0-9a-f-]{36}$/i.test(folder)) continue; // only "<user>/<version>"
    const paths = await listFolder(db, folder);
    for (let i = 0; i < paths.length; i += 100) {
      const { data } = await db.storage.from("media").remove(paths.slice(i, i + 100));
      removed += data?.length ?? 0;
    }
  }
  return removed;
}

/** Erases an account: database first (transactional), then its media. Throws the RPC's code on refusal. */
export async function eraseAccount(db: SupabaseClient, user: string): Promise<{ removed: number; orgsErased: number }> {
  const { data, error } = await db.rpc("delete_account_data", { _user: user });
  if (error) throw new Error(error.message);
  const out = (data ?? {}) as { folders?: string[]; orgs_erased?: number };
  const removed = await removeFolders(db, out.folders ?? []);
  return { removed, orgsErased: out.orgs_erased ?? 0 };
}
