"use client";

import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useApp } from "./app-context";
import { Button, Card, Empty, Spinner } from "./ui";
import { fmtDateTime } from "@/lib/format";

const TABLE: Record<string, string> = {
  clients: "Cadastro", cases: "Processo/requerimento", movements: "Andamento", client_notes: "Anotação",
  documents: "Documento", document_folders: "Pasta",
};
const ACTION: Record<string, string> = { insert: "criou", update: "alterou", soft_delete: "excluiu", restore: "restaurou", delete: "removeu" };
const FIELD: Record<string, string> = {
  full_name: "nome", cpf: "CPF", phone: "telefone", whatsapp: "WhatsApp", status_id: "situação", responsible_id: "responsável",
  tags: "etiquetas", body_html: "texto", body_text: "texto", title: "título", category_id: "categoria", occurred_at: "data",
  pinned: "fixação", content_html: "conteúdo", name: "nome", folder_id: "pasta", case_id: "processo", deleted_at: "exclusão",
  deleted_by: "", delete_reason: "motivo", practice_area_id: "área", demand_type_id: "tipo de demanda", email: "e-mail",
};

type Entry = { id: number; at: string; actor_id: string | null; table_name: string; action: string; changed: string[] | null; old_data: Record<string, unknown> | null; new_data: Record<string, unknown> | null };

export function AuditPanel({ clientId }: { clientId: string }) {
  const { byId, can, statuses } = useApp();
  const [items, setItems] = useState<Entry[] | null>(null);
  const [limit, setLimit] = useState(50);
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    if (!can("view_audit")) return;
    supabaseBrowser().from("audit_log").select("*").eq("client_id", clientId).order("at", { ascending: false }).limit(limit)
      .then(({ data }) => setItems(data ?? []));
  }, [clientId, limit, can]);

  if (!can("view_audit")) return <Card><Empty icon={<ShieldCheck className="size-8" />} title="Acesso restrito">Seu perfil não tem permissão para ver o histórico de alterações.</Empty></Card>;
  if (!items) return <Spinner />;

  const show = (k: string, v: unknown) => {
    if (v === null || v === undefined || v === "") return "—";
    if (k === "status_id") return statuses.find((s) => s.id === v)?.name ?? String(v);
    if (k === "responsible_id") return byId.user(String(v))?.full_name ?? String(v);
    if (Array.isArray(v)) return v.join(", ");
    const s = String(v).replace(/<[^>]+>/g, " ");
    return s.length > 300 ? s.slice(0, 300) + "…" : s;
  };

  return (
    <Card className="divide-y divide-line">
      {items.length === 0 && <Empty title="Nenhuma alteração registrada" />}
      {items.map((e) => {
        const fields = (e.changed ?? []).map((c) => FIELD[c] ?? c).filter(Boolean);
        return (
          <div key={e.id} className="px-4 py-3 text-sm">
            <button className="w-full text-left" onClick={() => setOpen(open === e.id ? null : e.id)}>
              <span className="text-xs text-muted">{fmtDateTime(e.at)}</span>{" · "}
              <span className="font-medium">{byId.user(e.actor_id)?.full_name ?? "Sistema"}</span>{" "}
              {ACTION[e.action] ?? e.action} <span className="text-muted">{TABLE[e.table_name] ?? e.table_name}</span>
              {fields.length > 0 && <span className="text-muted"> — {[...new Set(fields)].join(", ")}</span>}
            </button>
            {open === e.id && e.action === "update" && (
              <table className="mt-2 w-full text-xs">
                <tbody>
                  {(e.changed ?? []).filter((c) => FIELD[c] !== "").map((c) => (
                    <tr key={c} className="align-top">
                      <td className="w-32 py-1 pr-2 text-muted">{FIELD[c] ?? c}</td>
                      <td className="py-1 pr-2 text-red-700 line-through dark:text-red-300">{show(c, e.old_data?.[c])}</td>
                      <td className="py-1 text-green-700 dark:text-green-300">{show(c, e.new_data?.[c])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        );
      })}
      {items.length >= limit && <div className="p-3 text-center"><Button size="sm" onClick={() => setLimit(limit + 100)}>Carregar mais</Button></div>}
    </Card>
  );
}
