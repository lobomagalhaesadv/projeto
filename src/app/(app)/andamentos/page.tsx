"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Plus, Search, History } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useApp } from "@/components/app-context";
import { MovementModal } from "@/components/movements";
import { RichView } from "@/components/rich-text";
import { Badge, Button, Card, Empty, Input, PageHeader, Select, Spinner } from "@/components/ui";
import { fmtDateTime, fromLocalInputs } from "@/lib/format";
import type { Movement } from "@/lib/types";

type Row = Movement & { clients: { full_name: string } | null };
const PAGE = 30;

export default function AndamentosPage() {
  const { categories, team, byId } = useApp();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [more, setMore] = useState(false);
  const [q, setQ] = useState(""); const [cat, setCat] = useState(""); const [author, setAuthor] = useState("");
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    let query = supabaseBrowser().from("movements").select("*, clients(full_name)").is("deleted_at", null)
      .order("occurred_at", { ascending: false }).limit(limit + 1);
    if (cat) query = query.eq("category_id", cat);
    if (author) query = query.eq("author_id", author);
    if (from) query = query.gte("occurred_at", fromLocalInputs(from, "00:00"));
    if (to) query = query.lte("occurred_at", fromLocalInputs(to, "23:59"));
    const t = q.trim().replace(/[%,()]/g, " ");
    if (t) query = query.or(`body_text.ilike.%${t}%,title.ilike.%${t}%`);
    const { data } = await query;
    setMore((data?.length ?? 0) > limit);
    setRows((data ?? []).slice(0, limit));
  }, [q, cat, author, from, to, limit]);
  useEffect(() => { const t = setTimeout(load, 300); return () => clearTimeout(t); }, [load]);

  return (
    <>
      <PageHeader title="Andamentos" subtitle="Todos os registros da equipe, do mais recente ao mais antigo"
        actions={<Button variant="primary" onClick={() => setOpen(true)}><Plus className="size-4" /> Registrar andamento</Button>} />
      <Card className="mb-4 grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input className="pl-9" placeholder="Pesquisar no texto dos andamentos…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Select value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Todas as categorias</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Select value={author} onChange={(e) => setAuthor(e.target.value)}><option value="">Toda a equipe</option>{team.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}</Select>
        <div className="flex gap-2"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} title="De" /><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} title="Até" /></div>
      </Card>
      {!rows ? <Spinner /> : rows.length === 0 ? <Card><Empty icon={<History className="size-8" />} title="Nenhum andamento encontrado" /></Card> : (
        <div className="space-y-3">
          {rows.map((m) => {
            const c = byId.category(m.category_id);
            return (
              <Card key={m.id} className="p-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span className="font-medium text-ink">{fmtDateTime(m.occurred_at)}</span>
                  <Link className="font-semibold text-brand hover:underline" href={`/clientes/${m.client_id}?aba=andamentos`}>{m.clients?.full_name}</Link>
                  {c && <Badge color={c.color}>{c.name}</Badge>}
                  <span className="ml-auto">por {byId.user(m.author_id)?.full_name ?? "—"}</span>
                </div>
                {m.title && <div className="mt-1 font-semibold">{m.title}</div>}
                <RichView html={m.body_html} className="mt-1 line-clamp-6" />
              </Card>
            );
          })}
          {more && <div className="text-center"><Button onClick={() => setLimit(limit + PAGE)}>Carregar mais</Button></div>}
        </div>
      )}
      <MovementModal open={open} onClose={() => setOpen(false)} onSaved={load} />
    </>
  );
}
