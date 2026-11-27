"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Folder as FolderIcon, FolderPlus, Upload, FileText, Image as ImageIcon, File, Download, Eye, Pencil, Trash2,
  ChevronRight, Archive, FolderInput,
} from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useApp } from "./app-context";
import { Button, Card, Empty, Field, Input, Modal, Select, Spinner, errMsg, useToast } from "./ui";
import { cx, fmtBytes, fmtDateTime } from "@/lib/format";
import { BUCKET, signedUrl, uploadDocuments } from "@/lib/documents";
import type { Case, Doc, Folder } from "@/lib/types";

function iconFor(mime: string | null) {
  if (mime?.startsWith("image/")) return <ImageIcon className="size-5 text-sky-600" />;
  if (mime === "application/pdf") return <FileText className="size-5 text-red-600" />;
  return <File className="size-5 text-muted" />;
}

export function DocumentsPanel({ clientId, cases, clientName }: { clientId: string; cases: Case[]; clientName: string }) {
  const { byId, can } = useApp();
  const toast = useToast();
  const [folders, setFolders] = useState<Folder[]>([]);
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [current, setCurrent] = useState<string | null>(null); // null = todos
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [uploading, setUploading] = useState(false);
  const [drag, setDrag] = useState(false);
  const [preview, setPreview] = useState<{ doc: Doc; url: string } | null>(null);
  const [editDoc, setEditDoc] = useState<Doc | null>(null);
  const [folderModal, setFolderModal] = useState<{ parent: string | null; folder?: Folder } | null>(null);
  const [folderName, setFolderName] = useState("");
  const [moveTo, setMoveTo] = useState<string>("");

  const load = useCallback(async () => {
    const sb = supabaseBrowser();
    const [f, d] = await Promise.all([
      sb.from("document_folders").select("*").eq("client_id", clientId).order("position").order("name"),
      sb.from("documents").select("*").eq("client_id", clientId).is("deleted_at", null).order("created_at", { ascending: false }),
    ]);
    setFolders(f.data ?? []); setDocs(d.data ?? []);
  }, [clientId]);
  useEffect(() => { load(); }, [load]);

  const childrenOf = (id: string | null) => folders.filter((f) => f.parent_id === id);
  const descendants = useCallback((id: string): string[] => [id, ...folders.filter((f) => f.parent_id === id).flatMap((f) => descendants(f.id))], [folders]);
  const visible = useMemo(() => {
    if (!docs) return [];
    if (current === null) return docs;
    if (current === "_none") return docs.filter((d) => !d.folder_id);
    const ids = new Set(descendants(current));
    return docs.filter((d) => d.folder_id && ids.has(d.folder_id));
  }, [docs, current, descendants]);

  const path = useMemo(() => {
    const out: Folder[] = [];
    let f = folders.find((x) => x.id === current);
    while (f) { out.unshift(f); f = folders.find((x) => x.id === f!.parent_id); }
    return out;
  }, [folders, current]);

  const upload = async (files: File[]) => {
    if (!files.length) return;
    setUploading(true);
    const folderId = current && current !== "_none" ? current : null;
    const r = await uploadDocuments(clientId, files, { folderId });
    setUploading(false);
    if (r.ok) toast(`${r.ok} arquivo(s) enviado(s).`);
    if (r.errors.length) toast(r.errors.join("; "), "erro");
    load();
  };

  const open = async (d: Doc) => {
    try {
      const url = await signedUrl(d.storage_path);
      supabaseBrowser().rpc("log_access", { p_action: "view_document", p_client: clientId, p_details: { document: d.id } });
      if (d.mime_type?.startsWith("image/") || d.mime_type === "application/pdf" || d.mime_type?.startsWith("text/")) setPreview({ doc: d, url });
      else window.open(url, "_blank", "noopener");
    } catch (e) { toast(errMsg(e), "erro"); }
  };

  const download = async (d: Doc) => {
    try {
      const url = await signedUrl(d.storage_path, d.name);
      supabaseBrowser().rpc("log_access", { p_action: "download", p_client: clientId, p_details: { document: d.id } });
      const a = document.createElement("a"); a.href = url; a.click();
    } catch (e) { toast(errMsg(e), "erro"); }
  };

  const downloadZip = async () => {
    const list = (docs ?? []).filter((d) => selected.has(d.id));
    if (!list.length) return;
    setUploading(true);
    try {
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      const sb = supabaseBrowser();
      const used = new Set<string>();
      for (const d of list) {
        const { data, error } = await sb.storage.from(BUCKET).download(d.storage_path);
        if (error) throw error;
        const folder = folders.find((f) => f.id === d.folder_id)?.name ?? "";
        let name = (folder ? folder + "/" : "") + d.name;
        let i = 1; while (used.has(name)) name = name.replace(/(\.[^.]*)?$/, ` (${i++})$1`);
        used.add(name);
        zip.file(name, data);
      }
      const blob = await zip.generateAsync({ type: "blob" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
      a.download = `${clientName.replace(/[^\wÀ-ú ]+/g, "")} - documentos.zip`; a.click();
      sb.rpc("log_access", { p_action: "download_zip", p_client: clientId, p_details: { count: list.length } });
    } catch (e) { toast(errMsg(e), "erro"); }
    setUploading(false);
  };

  const saveDoc = async () => {
    if (!editDoc) return;
    const { error } = await supabaseBrowser().from("documents")
      .update({ name: editDoc.name, folder_id: editDoc.folder_id, case_id: editDoc.case_id }).eq("id", editDoc.id);
    if (error) return toast(errMsg(error), "erro");
    setEditDoc(null); load();
  };

  const removeDoc = async (d: Doc) => {
    if (!confirm(`Excluir “${d.name}”? O arquivo fica retido e o registro permanece na auditoria.`)) return;
    const { error } = await supabaseBrowser().from("documents").update({ deleted_at: new Date().toISOString() }).eq("id", d.id);
    if (error) toast(errMsg(error), "erro"); else { toast("Documento excluído."); load(); }
  };

  const moveSelected = async () => {
    const { error } = await supabaseBrowser().from("documents").update({ folder_id: moveTo || null }).in("id", [...selected]);
    if (error) return toast(errMsg(error), "erro");
    setSelected(new Set()); setMoveTo(""); load();
  };

  const saveFolder = async () => {
    if (!folderModal || !folderName.trim()) return;
    const sb = supabaseBrowser();
    const { error } = folderModal.folder
      ? await sb.from("document_folders").update({ name: folderName.trim() }).eq("id", folderModal.folder.id)
      : await sb.from("document_folders").insert({ client_id: clientId, parent_id: folderModal.parent, name: folderName.trim(), position: 100 });
    if (error) return toast(errMsg(error), "erro");
    setFolderModal(null); setFolderName(""); load();
  };

  const countIn = (id: string) => { const ids = new Set(descendants(id)); return (docs ?? []).filter((d) => d.folder_id && ids.has(d.folder_id)).length; };

  const Tree = ({ parent, depth }: { parent: string | null; depth: number }) => (
    <>
      {childrenOf(parent).map((f) => (
        <div key={f.id}>
          <button onClick={() => setCurrent(f.id)} style={{ paddingLeft: 8 + depth * 14 }}
            className={cx("flex w-full items-center gap-2 rounded-md py-1.5 pr-2 text-left text-sm", current === f.id ? "bg-brand/10 text-brand" : "hover:bg-surface-2")}>
            <FolderIcon className="size-4 shrink-0" /><span className="flex-1 truncate">{f.name}</span>
            <span className="text-xs text-muted">{countIn(f.id) || ""}</span>
          </button>
          <Tree parent={f.id} depth={depth + 1} />
        </div>
      ))}
    </>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
      <Card className="h-fit p-2">
        <button onClick={() => setCurrent(null)} className={cx("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm", current === null ? "bg-brand/10 text-brand" : "hover:bg-surface-2")}>
          <Archive className="size-4" /><span className="flex-1 text-left">Todos os documentos</span><span className="text-xs text-muted">{docs?.length ?? ""}</span>
        </button>
        <button onClick={() => setCurrent("_none")} className={cx("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm", current === "_none" ? "bg-brand/10 text-brand" : "hover:bg-surface-2")}>
          <File className="size-4" /><span className="flex-1 text-left">Sem pasta</span>
        </button>
        <div className="my-1 border-t border-line" />
        <Tree parent={null} depth={0} />
        <button onClick={() => { setFolderName(""); setFolderModal({ parent: current && current !== "_none" ? current : null }); }}
          className="mt-1 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-brand hover:bg-surface-2">
          <FolderPlus className="size-4" /> {current && current !== "_none" ? "Nova subpasta aqui" : "Nova pasta"}
        </button>
      </Card>

      <div>
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">Documentos</span>
          {path.map((f) => <span key={f.id} className="flex items-center gap-2"><ChevronRight className="size-3.5 text-muted" /><button onClick={() => setCurrent(f.id)}>{f.name}</button></span>)}
          {path.length > 0 && (
            <button className="text-xs text-muted hover:text-ink" onClick={() => { const f = path[path.length - 1]; setFolderName(f.name); setFolderModal({ parent: f.parent_id, folder: f }); }}>
              <Pencil className="inline size-3" /> renomear pasta
            </button>
          )}
        </div>

        <label
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); upload(Array.from(e.dataTransfer.files)); }}
          className={cx("mb-4 flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed p-6 text-center text-sm transition",
            drag ? "border-brand bg-brand/5" : "border-line hover:border-brand/50")}>
          {uploading ? <Spinner /> : <Upload className="size-6 text-brand" />}
          <span><span className="font-medium text-brand">Clique para enviar</span> ou arraste arquivos aqui</span>
          <span className="text-xs text-muted">PDF, Word, imagens e outros · até 50 MB cada · {path.length ? `destino: ${path[path.length - 1].name}` : "sem pasta"}</span>
          <input type="file" multiple className="hidden" onChange={(e) => { upload(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
        </label>

        {selected.size > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-surface-2 p-2 text-sm">
            <span className="px-1">{selected.size} selecionado(s)</span>
            <Button size="sm" onClick={downloadZip} loading={uploading}><Download className="size-3.5" /> Baixar em .zip</Button>
            <Select className="w-auto py-1 text-xs" value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
              <option value="">Mover para: sem pasta</option>
              {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </Select>
            <Button size="sm" onClick={moveSelected}><FolderInput className="size-3.5" /> Mover</Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Limpar seleção</Button>
          </div>
        )}

        {!docs ? <Spinner /> : visible.length === 0 ? <Card><Empty icon={<FolderIcon className="size-8" />} title="Nenhum documento nesta pasta" /></Card> : (
          <Card className="divide-y divide-line">
            <label className="flex items-center gap-3 px-4 py-2 text-xs text-muted">
              <input type="checkbox" checked={visible.every((d) => selected.has(d.id))}
                onChange={(e) => setSelected(e.target.checked ? new Set(visible.map((d) => d.id)) : new Set())} /> Selecionar todos
            </label>
            {visible.map((d) => (
              <div key={d.id} className="flex items-center gap-3 px-4 py-3">
                <input type="checkbox" checked={selected.has(d.id)} onChange={(e) => { const s = new Set(selected); if (e.target.checked) s.add(d.id); else s.delete(d.id); setSelected(s); }} />
                {iconFor(d.mime_type)}
                <button onClick={() => open(d)} className="min-w-0 flex-1 text-left">
                  <div className="truncate text-sm font-medium hover:text-brand">{d.name}</div>
                  <div className="text-xs text-muted">
                    {fmtBytes(d.size_bytes)} · {fmtDateTime(d.created_at)} · enviado por {byId.user(d.uploaded_by)?.full_name ?? "—"}
                    {d.folder_id && current === null && ` · ${folders.find((f) => f.id === d.folder_id)?.name}`}
                    {d.case_id && ` · ${cases.find((k) => k.id === d.case_id)?.title ?? ""}`}
                    {d.movement_id && " · anexo de andamento"}
                  </div>
                </button>
                <div className="flex shrink-0">
                  <button title="Visualizar" onClick={() => open(d)} className="rounded p-1.5 text-muted hover:bg-surface-2"><Eye className="size-4" /></button>
                  <button title="Baixar" onClick={() => download(d)} className="rounded p-1.5 text-muted hover:bg-surface-2"><Download className="size-4" /></button>
                  <button title="Renomear / organizar" onClick={() => setEditDoc(d)} className="rounded p-1.5 text-muted hover:bg-surface-2"><Pencil className="size-4" /></button>
                  {can("delete_documents") && <button title="Excluir" onClick={() => removeDoc(d)} className="rounded p-1.5 text-muted hover:bg-surface-2 hover:text-red-600"><Trash2 className="size-4" /></button>}
                </div>
              </div>
            ))}
          </Card>
        )}
      </div>

      <Modal open={!!preview} onClose={() => setPreview(null)} wide title={preview?.doc.name ?? ""}
        footer={preview && <Button onClick={() => download(preview.doc)}><Download className="size-4" /> Baixar</Button>}>
        {preview && (preview.doc.mime_type?.startsWith("image/")
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={preview.url} alt={preview.doc.name} className="mx-auto max-h-[70vh] rounded" />
          : <iframe src={preview.url} title={preview.doc.name} className="h-[70vh] w-full rounded border border-line" />)}
      </Modal>

      <Modal open={!!editDoc} onClose={() => setEditDoc(null)} title="Organizar documento"
        footer={<><Button onClick={() => setEditDoc(null)}>Cancelar</Button><Button variant="primary" onClick={saveDoc}>Salvar</Button></>}>
        {editDoc && (
          <div className="space-y-4">
            <Field label="Nome do arquivo"><Input value={editDoc.name} onChange={(e) => setEditDoc({ ...editDoc, name: e.target.value })} /></Field>
            <Field label="Pasta">
              <Select value={editDoc.folder_id ?? ""} onChange={(e) => setEditDoc({ ...editDoc, folder_id: e.target.value || null })}>
                <option value="">Sem pasta</option>{folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </Select>
            </Field>
            <Field label="Vincular a processo/requerimento">
              <Select value={editDoc.case_id ?? ""} onChange={(e) => setEditDoc({ ...editDoc, case_id: e.target.value || null })}>
                <option value="">Nenhum</option>{cases.map((k) => <option key={k.id} value={k.id}>{k.title}</option>)}
              </Select>
            </Field>
          </div>
        )}
      </Modal>

      <Modal open={!!folderModal} onClose={() => setFolderModal(null)} title={folderModal?.folder ? "Renomear pasta" : "Nova pasta"}
        footer={<><Button onClick={() => setFolderModal(null)}>Cancelar</Button><Button variant="primary" onClick={saveFolder}>Salvar</Button></>}>
        <Field label="Nome da pasta"><Input autoFocus value={folderName} onChange={(e) => setFolderName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && saveFolder()} /></Field>
      </Modal>
    </div>
  );
}
