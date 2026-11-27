"use client";

import { use, useEffect, useState } from "react";
import { Printer } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useApp } from "@/components/app-context";
import { RichView } from "@/components/rich-text";
import { Button, Spinner } from "@/components/ui";
import { fmtCPF, fmtDateTime } from "@/lib/format";
import type { Case, Client, Movement } from "@/lib/types";

export default function PrintTimeline({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { byId, settings, me } = useApp();
  const [data, setData] = useState<{ c: Client; m: Movement[]; k: Case[] } | null>(null);

  useEffect(() => {
    const sb = supabaseBrowser();
    Promise.all([
      sb.from("clients").select("*").eq("id", id).single(),
      sb.from("movements").select("*").eq("client_id", id).is("deleted_at", null).order("occurred_at", { ascending: false }),
      sb.from("cases").select("*").eq("client_id", id).is("deleted_at", null),
    ]).then(([c, m, k]) => {
      if (c.data) setData({ c: c.data, m: m.data ?? [], k: k.data ?? [] });
      sb.rpc("log_access", { p_action: "print", p_client: id });
    });
  }, [id]);

  useEffect(() => { if (data) setTimeout(() => window.print(), 600); }, [data]);
  if (!data) return <Spinner />;

  return (
    <div className="mx-auto max-w-3xl bg-white p-8 text-black print:p-0">
      <div className="no-print mb-6 flex justify-end"><Button variant="primary" onClick={() => window.print()}><Printer className="size-4" /> Imprimir / salvar em PDF</Button></div>
      <header className="mb-6 border-b border-neutral-300 pb-4">
        <div className="text-xs uppercase tracking-widest text-neutral-500">{settings.office_name}</div>
        <h1 className="mt-1 font-serif text-2xl font-semibold">Histórico de andamentos — {data.c.full_name}</h1>
        <div className="mt-1 text-xs text-neutral-600">
          CPF {fmtCPF(data.c.cpf)} · {data.m.length} registro(s) · Emitido em {fmtDateTime(new Date().toISOString())} por {me.full_name}
        </div>
        <div className="mt-2 text-[10px] text-neutral-500">Documento interno e confidencial, protegido por sigilo profissional (Lei 8.906/94) e pela LGPD.</div>
      </header>
      <ol className="space-y-5">
        {data.m.map((m) => {
          const k = data.k.find((x) => x.id === m.case_id);
          return (
            <li key={m.id} className="break-inside-avoid border-l-2 border-neutral-300 pl-4">
              <div className="text-xs font-semibold">
                {fmtDateTime(m.occurred_at)} | {byId.category(m.category_id)?.name ?? "Andamento"}{k ? ` | ${k.title}` : ""}{m.pinned ? " | FIXADO" : ""}
              </div>
              {m.title && <div className="font-semibold">{m.title}</div>}
              <RichView html={m.body_html} className="mt-1" />
              <div className="mt-1 text-[11px] text-neutral-500">Registrado por {byId.user(m.author_id)?.full_name ?? "—"}{m.edit_count ? ` · editado ${m.edit_count}×` : ""}</div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
