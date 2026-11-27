"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, Table2, Columns3, Search, ChevronLeft, ChevronRight, Users, FilterX, Clock } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useApp } from "@/components/app-context";
import { Badge, Button, Card, Empty, Input, PageHeader, Select, Spinner, errMsg, useToast } from "@/components/ui";
import { cx, daysSince, fmtDate, fmtPhone, maskCPF, todayLocal } from "@/lib/format";

type Row = {
  id: string; full_name: string; cpf: string | null; phone: string | null; whatsapp: string | null;
  legal_rep_name: string | null; status_id: string | null; responsible_id: string | null;
  practice_area_id: string | null; demand_type_id: string | null; tags: string[]; referral_source: string | null;
  last_movement_at: string | null; created_at: string; total_count: number;
};

const PAGE = 25;

function ClientsInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const toast = useToast();
  const { statuses, areas, demandTypes, team, byId } = useApp();
  const [view, setView] = useState<"tabela" | "kanban">("tabela");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [q, setQ] = useState(sp.get("q") ?? "");

  const filters = useMemo(() => ({
    status: sp.get("status") ?? "", resp: sp.get("resp") ?? "", area: sp.get("area") ?? "", demand: sp.get("demanda") ?? "",
    origem: sp.get("origem") ?? "", tag: sp.get("etiqueta") ?? "", parados: sp.get("parados") ?? "",
    de: sp.get("de") ?? "", ate: sp.get("ate") ?? "", ativos: sp.get("ativos") === "1", finalizados: sp.get("finalizados") === "1",
    novos: sp.get("novos") === "1", ordem: sp.get("ordem") ?? "name", page: Number(sp.get("p") ?? 0),
  }), [sp]);

  const setParam = (patch: Record<string, string | null>) => {
    const n = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) { if (v) n.set(k, v); else n.delete(k); }
    if (!("p" in patch)) n.delete("p");
    router.replace(`/clientes?${n.toString()}`);
  };

  useEffect(() => { setQ(sp.get("q") ?? ""); }, [sp]);
  useEffect(() => { try { const v = localStorage.getItem("clientes-visao"); if (v === "kanban") setView("kanban"); } catch {} }, []);

  const load = useCallback(async () => {
    setRows(null);
    const monthStart = todayLocal().slice(0, 8) + "01";
    const { data, error } = await supabaseBrowser().rpc("search_clients", {
      p_q: sp.get("q") || null,
      p_status: filters.status || null, p_responsible: filters.resp || null, p_area: filters.area || null,
      p_demand: filters.demand || null, p_referral: filters.origem || null, p_tag: filters.tag || null,
      p_stale_days: filters.parados ? Number(filters.parados) : null,
      p_created_from: filters.novos ? monthStart : filters.de || null, p_created_to: filters.ate || null,
      p_final: filters.ativos ? false : filters.finalizados ? true : null,
      p_sort: filters.parados ? "stale" : filters.ordem,
      p_limit: view === "kanban" ? 200 : PAGE, p_offset: view === "kanban" ? 0 : filters.page * PAGE,
    });
    if (error) toast(errMsg(error), "erro");
    setRows(data ?? []);
  }, [sp, filters, view, toast]);
  useEffect(() => { load(); }, [load]);

  const total = rows?.[0]?.total_count ?? 0;
  const hasFilters = [...sp.keys()].some((k) => k !== "p" && k !== "ordem");

  const changeStatus = async (clientId: string, statusId: string) => {
    setRows((r) => r?.map((x) => (x.id === clientId ? { ...x, status_id: statusId } : x)) ?? null);
    const { error } = await supabaseBrowser().from("clients").update({ status_id: statusId }).eq("id", clientId);
    if (error) { toast(errMsg(error), "erro"); load(); } else toast(`Situação alterada para “${byId.status(statusId)?.name}”.`);
  };

  const staleBadge = (r: Row) => {
    const d = daysSince(r.last_movement_at ?? r.created_at);
    if (d === null || d < 30) return null;
    return <span className="inline-flex items-center gap-1 text-xs text-red-600"><Clock className="size-3" />{d}d</span>;
  };

  return (
    <>
      <PageHeader title="Clientes" subtitle={rows ? `${total} cliente(s) encontrado(s)` : "Carregando…"}
        actions={<>
          <div className="flex rounded-lg border border-line bg-surface p-0.5">
            {(["tabela", "kanban"] as const).map((v) => (
              <button key={v} onClick={() => { setView(v); try { localStorage.setItem("clientes-visao", v); } catch {} }}
                className={cx("flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm", view === v ? "bg-surface-2 font-medium" : "text-muted")}>
                {v === "tabela" ? <Table2 className="size-4" /> : <Columns3 className="size-4" />}{v === "tabela" ? "Tabela" : "Kanban"}
              </button>
            ))}
          </div>
          <Link href="/clientes/novo"><Button variant="primary"><Plus className="size-4" /> Novo cliente</Button></Link>
        </>} />

      <Card className="mb-4 p-3">
        <form className="relative mb-3" onSubmit={(e) => { e.preventDefault(); setParam({ q: q || null }); }}>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome, CPF, telefone, nº do processo/NB/protocolo ou representante legal — Enter para buscar" />
        </form>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-8">
          <Select value={filters.area} onChange={(e) => setParam({ area: e.target.value || null, demanda: null })} aria-label="Área">
            <option value="">Todas as áreas</option>{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
          <Select value={filters.demand} onChange={(e) => setParam({ demanda: e.target.value || null })} aria-label="Tipo de demanda">
            <option value="">Tipo de demanda/benefício</option>
            {demandTypes.filter((d) => !filters.area || d.area_id === filters.area).map((d) => <option key={d.id} value={d.id}>{byId.area(d.area_id)?.name?.slice(0, 4)}. · {d.name}</option>)}
          </Select>
          <Select value={filters.resp} onChange={(e) => setParam({ resp: e.target.value || null })} aria-label="Responsável">
            <option value="">Todas as responsáveis</option>{team.filter((u) => u.role !== "assistente").map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
          </Select>
          <Select value={filters.status} onChange={(e) => setParam({ status: e.target.value || null })} aria-label="Situação">
            <option value="">Todas as situações</option>{statuses.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
          <Select value={filters.parados} onChange={(e) => setParam({ parados: e.target.value || null })} aria-label="Sem atualização">
            <option value="">Último andamento: qualquer</option>
            {[7, 15, 30, 60, 90].map((d) => <option key={d} value={d}>Sem atualização há {d}+ dias</option>)}
          </Select>
          <Input placeholder="Origem/indicação" defaultValue={filters.origem} onBlur={(e) => setParam({ origem: e.target.value || null })} />
          <Input type="date" title="Cadastro a partir de" value={filters.de} onChange={(e) => setParam({ de: e.target.value || null, novos: null })} />
          <Input type="date" title="Cadastro até" value={filters.ate} onChange={(e) => setParam({ ate: e.target.value || null, novos: null })} />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          {[["ativos", "Somente ativos"], ["finalizados", "Finalizados/arquivados"], ["novos", "Novos no mês"]].map(([k, l]) => (
            <button key={k} onClick={() => setParam({ [k]: filters[k as "ativos"] ? null : "1", ...(k === "ativos" ? { finalizados: null } : k === "finalizados" ? { ativos: null } : {}) })}
              className={cx("rounded-full border px-3 py-1 text-xs", filters[k as "ativos"] ? "border-brand bg-brand/10 text-brand" : "border-line text-muted")}>{l}</button>
          ))}
          {filters.tag && <Badge className="bg-brand/10 text-brand">Etiqueta: {filters.tag}</Badge>}
          <Select className="ml-auto w-auto py-1 text-xs" value={filters.ordem} onChange={(e) => setParam({ ordem: e.target.value })} aria-label="Ordenar">
            <option value="name">Ordem alfabética</option><option value="recent">Cadastro mais recente</option>
            <option value="movement">Andamento mais recente</option><option value="stale">Mais tempo sem andamento</option>
          </Select>
          {hasFilters && <Button size="sm" variant="ghost" onClick={() => router.replace("/clientes")}><FilterX className="size-3.5" /> Limpar filtros</Button>}
        </div>
        <p className="mt-2 text-xs text-muted">Pendências por cliente estarão disponíveis como filtro com o módulo de Tarefas (Etapa 2).</p>
      </Card>

      {!rows ? <Spinner /> : rows.length === 0 ? (
        <Card><Empty icon={<Users className="size-8" />} title="Nenhum cliente encontrado">
          {hasFilters ? "Tente outros filtros." : <Link className="text-brand" href="/clientes/novo">Cadastre o primeiro cliente</Link>}
        </Empty></Card>
      ) : view === "tabela" ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Cliente</th>
                  <th className="hidden px-4 py-2.5 font-medium md:table-cell">Contato</th>
                  <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Área / demanda</th>
                  <th className="px-4 py-2.5 font-medium">Situação</th>
                  <th className="hidden px-4 py-2.5 font-medium md:table-cell">Responsável</th>
                  <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Último andamento</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => {
                  const st = byId.status(r.status_id);
                  return (
                    <tr key={r.id} className="cursor-pointer hover:bg-surface-2" onClick={() => router.push(`/clientes/${r.id}`)}>
                      <td className="px-4 py-3">
                        <Link href={`/clientes/${r.id}`} className="font-medium hover:text-brand" onClick={(e) => e.stopPropagation()}>{r.full_name}</Link>
                        <div className="text-xs text-muted">{maskCPF(r.cpf)}{r.legal_rep_name && ` · Rep.: ${r.legal_rep_name}`}</div>
                        {r.tags.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{r.tags.map((t) => <span key={t} className="rounded bg-surface-2 px-1.5 text-[11px] text-muted">{t}</span>)}</div>}
                      </td>
                      <td className="hidden px-4 py-3 text-muted md:table-cell">{fmtPhone(r.whatsapp || r.phone)}</td>
                      <td className="hidden px-4 py-3 lg:table-cell">
                        <div>{byId.area(r.practice_area_id)?.name ?? "—"}</div>
                        <div className="text-xs text-muted">{byId.demand(r.demand_type_id)?.name}</div>
                      </td>
                      <td className="px-4 py-3">{st ? <Badge color={st.color}>{st.name}</Badge> : <span className="text-muted">—</span>}</td>
                      <td className="hidden px-4 py-3 md:table-cell">{byId.user(r.responsible_id)?.full_name ?? "—"}</td>
                      <td className="hidden px-4 py-3 sm:table-cell">
                        <div>{r.last_movement_at ? fmtDate(r.last_movement_at) : <span className="text-muted">nenhum</span>}</div>
                        {staleBadge(r)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {total > PAGE && (
            <div className="flex items-center justify-between border-t border-line px-4 py-2 text-sm">
              <span className="text-muted">Página {filters.page + 1} de {Math.ceil(total / PAGE)}</span>
              <div className="flex gap-1">
                <Button size="sm" disabled={filters.page === 0} onClick={() => setParam({ p: String(filters.page - 1) })}><ChevronLeft className="size-4" /></Button>
                <Button size="sm" disabled={(filters.page + 1) * PAGE >= total} onClick={() => setParam({ p: String(filters.page + 1) })}><ChevronRight className="size-4" /></Button>
              </div>
            </div>
          )}
        </Card>
      ) : (
        <Kanban rows={rows} onMove={changeStatus} />
      )}
    </>
  );
}

function Kanban({ rows, onMove }: { rows: Row[]; onMove: (id: string, status: string) => void }) {
  const { statuses, byId } = useApp();
  const [over, setOver] = useState<string | null>(null);
  const cols = statuses.filter((s) => s.active);
  const noStatus = rows.filter((r) => !r.status_id);
  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:mx-0 sm:px-0">
      <p className="mb-2 text-xs text-muted">Arraste os cartões para alterar a situação. {rows.length >= 200 && "Exibindo os 200 primeiros — use filtros para refinar."}</p>
      <div className="flex gap-3">
        {noStatus.length > 0 && <Col title="Sem situação" color="#94a3b8" items={noStatus} />}
        {cols.map((s) => (
          <div key={s.id}
            onDragOver={(e) => { e.preventDefault(); setOver(s.id); }} onDragLeave={() => setOver(null)}
            onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/plain"); if (id) onMove(id, s.id); }}
            className={cx("rounded-xl transition", over === s.id && "ring-2 ring-brand")}>
            <Col title={s.name} color={s.color} items={rows.filter((r) => r.status_id === s.id)} />
          </div>
        ))}
      </div>
    </div>
  );

  function Col({ title, color, items }: { title: string; color: string; items: Row[] }) {
    return (
      <div className="flex w-72 shrink-0 flex-col rounded-xl bg-surface-2 p-2">
        <div className="mb-2 flex items-center justify-between px-1 text-sm font-medium">
          <span className="flex items-center gap-2"><span className="size-2 rounded-full" style={{ background: color }} />{title}</span>
          <span className="text-xs text-muted">{items.length}</span>
        </div>
        <div className="flex min-h-16 flex-col gap-2">
          {items.map((r) => (
            <Link key={r.id} href={`/clientes/${r.id}`} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", r.id)}
              className="rounded-lg border border-line bg-surface p-3 text-sm shadow-sm hover:border-brand/50">
              <div className="font-medium">{r.full_name}</div>
              <div className="mt-1 text-xs text-muted">{byId.demand(r.demand_type_id)?.name ?? byId.area(r.practice_area_id)?.name ?? "—"}</div>
              <div className="mt-2 flex items-center justify-between text-xs text-muted">
                <span>{byId.user(r.responsible_id)?.full_name?.split(" ")[0] ?? ""}</span>
                <span>{r.last_movement_at ? fmtDate(r.last_movement_at) : "sem andamento"}</span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    );
  }
}

export default function ClientsPage() {
  return <Suspense fallback={<Spinner />}><ClientsInner /></Suspense>;
}
