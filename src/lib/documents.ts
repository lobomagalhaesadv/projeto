import { supabaseBrowser } from "@/lib/supabase/client";

export const BUCKET = "documentos";
export const MAX_BYTES = 50 * 1024 * 1024;

function safeName(name: string) {
  return name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.\-]+/g, "_").slice(-120);
}

export async function uploadDocuments(
  clientId: string,
  files: File[],
  opts: { folderId?: string | null; caseId?: string | null; movementId?: string | null } = {},
) {
  const sb = supabaseBrowser();
  const errors: string[] = [];
  let ok = 0;
  for (const f of files) {
    if (f.size > MAX_BYTES) { errors.push(`${f.name}: excede 50 MB`); continue; }
    const path = `clientes/${clientId}/${crypto.randomUUID()}-${safeName(f.name)}`;
    const up = await sb.storage.from(BUCKET).upload(path, f, { contentType: f.type || undefined, upsert: false });
    if (up.error) { errors.push(`${f.name}: ${up.error.message}`); continue; }
    const ins = await sb.from("documents").insert({
      client_id: clientId, name: f.name, storage_path: path, mime_type: f.type || null, size_bytes: f.size,
      folder_id: opts.folderId ?? null, case_id: opts.caseId ?? null, movement_id: opts.movementId ?? null,
    });
    if (ins.error) errors.push(`${f.name}: ${ins.error.message}`); else ok++;
  }
  return { ok, errors };
}

export async function signedUrl(path: string, download?: string) {
  const { data, error } = await supabaseBrowser().storage.from(BUCKET).createSignedUrl(path, 300, download ? { download } : undefined);
  if (error) throw error;
  return data.signedUrl;
}
