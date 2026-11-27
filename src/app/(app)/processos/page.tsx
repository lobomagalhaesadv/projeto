"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search, Scale } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useApp } from "@/components/app-context";
import { Badge, Card, Empty, Input, PageHeader, Select, Spinner } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import type { Case } from "@/lib/types";

type Row = Case & { clients: { full_name: string } | null };

function Inner() {
  const sp = useSearchParams();
  const { byId, team, areas } = useApp();
  const [kind, setKind] = useState(sp.get("tipo") ?? "");
  const [resp, setResp] = useState(""); const [area, setArea] = useState(""); const [q, setQ] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    const t = setTimeout(async () => {
      let query = supabaseBrowser().from("cases").select("*, clients!inner(full_name)").is("deleted_at", null).order("last_movement_at", { ascending: false, nullsFirst: false }).limit(200);
      if (kind) query = query.eq("kind", kind);
      if (resp) query = query.eq("responsible_id", resp);
      if (area) query = query.eq("practice_area_id", area);
      const s = q.trim().replace(/[%,()]/g, " ");
      if (s) query = query.or(`title.ilike.%${s}%,process_number.ilike.%${s}%,benefit_number.ilike.%${s}%,admin_protocol.ilike.%${s}%`);
      const { data } = await query;
      setRows(data ?? []);
    }, 250);
    return () => clearTimeout(t);
  }, [kind, resp, area, q]);

  return (
    <>
      <PageHeader title="Processos e requerimentos" subtitle="Cadastre novas demandas a partir da pasta do cliente. Controle de fases e prazos avançados: Etapa 2." />
      <Card className="mb-4 grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input className="pl-9" placeholder="Tipo, nº do processo, NB, protocolo…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Select value={kind} onChange={(e) => setKind(e.target.value)}><option value="">Todas as naturezas</option><option value="administrativo">Administrativo</option><option value="judicial">Judicial</option><option value="extrajudicial">Extrajudicial</option></Select>
        <Select value={area} onChange={(e) => setArea(e.target.value)}><option value="">Todas as áreas</option>{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
        <Select value={resp} onChange={(e) => setResp(e.target.value)}><option value="">Todas as responsáveis</option>{team.filter((u) => u.role !== "assistente").map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}</Select>
      </Card>
      {!rows ? <Spinner /> : rows.length === 0 ? <Card><Empty icon={<Scale className="size-8" />} title="Nenhuma demanda encontrada" /></Card> : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-left text-xs uppercase tracking-wide text-muted">
              <tr><th className="px-4 py-2.5">Demanda</th><th className="px-4 py-2.5">Cliente</th><th className="hidden px-4 py-2.5 md:table-cell">Números</th><th className="hidden px-4 py-2.5 lg:table-cell">Fase</th><th className="hidden px-4 py-2.5 sm:table-cell">Última mov.</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((k) => (
                <tr key={k.id} className="hover:bg-surface-2">
                  <td className="px-4 py-3"><div className="font-medium">{k.title}</div><Badge className="mt-1 bg-surface-2">{k.kind}</Badge></td>
                  <td className="px-4 py-3"><Link href={`/clientes/${k.client_id}?aba=processos`} className="text-brand hover:underline">{k.clients?.full_name}</Link><div className="text-xs text-muted">{byId.user(k.responsible_id)?.full_name}</div></td>
                  <td className="hidden px-4 py-3 text-xs md:table-cell">{k.process_number && <div>Proc. {k.process_number}</div>}{k.benefit_number && <div>NB {k.benefit_number}</div>}{k.admin_protocol && <div>Prot. {k.admin_protocol}</div>}</td>
                  <td className="hidden px-4 py-3 lg:table-cell">{k.phase ?? "—"}<div className="text-xs text-muted">{k.status}</div></td>
                  <td className="hidden px-4 py-3 sm:table-cell">{fmtDate(k.last_movement_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
export default function Page() { return <Suspense fallback={<Spinner />}><Inner /></Suspense>; }
