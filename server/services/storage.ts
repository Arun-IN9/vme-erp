/**
 * Stored file links point at Supabase storage. The new server must never send a browser there,
 * so on the way out they become links to our own copy, and on the way in they are turned back:
 * the database keeps the original value.
 */
export function legacyFileUrls(base: string) {
  const local = `${base}/files/legacy/`;
  return {
    toLocal: (json: string) => json.replace(/https:\/\/([a-z0-9-]+\.supabase\.(?:co|in))\/storage\/v1\/object\/public\//g, `${local}$1/`),
    toStored: (json: string) =>
      json.replace(new RegExp(`${local.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([a-z0-9-]+\\.supabase\\.(?:co|in))/`, "g"), "https://$1/storage/v1/object/public/"),
  };
}
