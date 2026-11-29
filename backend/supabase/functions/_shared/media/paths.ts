// C5: the analyze function downloads media with the service role, which bypasses storage RLS. A submission may only
// point at objects inside its own folder `<user_id>/<submission_id>/`; anything else (another user's file, a path
// with "..") is refused before any download. The database enforces the same prefix on insert/update.

export const MEDIA_PATH_ERROR = "code:media_path_invalid";

/** True when every set media path of the submission lies inside `<user_id>/<id>/`. */
export function mediaPathsValid(sub: { id: string; user_id?: string | null; file_path?: string | null; audio_path?: string | null }): boolean {
  if (!sub.user_id) return !sub.file_path && !sub.audio_path;
  const prefix = `${sub.user_id}/${sub.id}/`;
  return [sub.file_path, sub.audio_path].every((p) =>
    p === null || p === undefined || p === "" || (p.startsWith(prefix) && !p.split("/").some((seg) => seg === ".." || seg === ".")));
}
