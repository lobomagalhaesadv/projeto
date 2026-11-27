"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FolderOpen, Search } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useApp } from "@/components/app-context";
import { Card, Empty, Input, PageHeader, Spinner } from "@/components/ui";
import { fmtBytes, fmtDateTime } from "@/lib/format";
import type { Doc } from "@/lib/types";

type Row = Doc & { clients: { full_name: string } | null };

export default function DocumentosPage() {
  const { byId } = useApp();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => {
    const t = setTimeout(async () => {
      let query = supabaseBrowser().from("documents").select("*, clients(full_name)").is("deleted_at", null).order("created_at", { ascending: false }).limit(100);
      const s = q.trim().replace(/[%,()]/g, " ");
      if (s) query = query.ilike("name", `%${s}%`);
      const { data } = await query; setRows(data ?? []);
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <>
      <PageHeader title="Documentos" subtitle="Envios mais recentes. Para enviar e organizar, abra a pasta do cliente." />
      <div className="relative mb-4 max-w-md"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <Input className="pl-9" placeholder="Buscar pelo nome do arquivo…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {!rows ? <Spinner /> : rows.length === 0 ? <Card><Empty icon={<FolderOpen className="size-8" />} title="Nenhum documento" /></Card> : (
        <Card className="divide-y divide-line">
          {rows.map((d) => (
            <Link key={d.id} href={`/clientes/${d.client_id}?aba=documentos`} className="flex flex-col px-4 py-3 hover:bg-surface-2 sm:flex-row sm:items-center sm:gap-4">
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{d.name}</span>
              <span className="text-sm text-brand">{d.clients?.full_name}</span>
              <span className="text-xs text-muted">{fmtBytes(d.size_bytes)} · {fmtDateTime(d.created_at)} · {byId.user(d.uploaded_by)?.full_name}</span>
            </Link>
          ))}
        </Card>
      )}
    </>
  );
}
