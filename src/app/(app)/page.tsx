"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Users, UserCheck, UserPlus, Scale, Landmark, FileWarning, Stamp, BadgeCheck, Archive, Clock,
  History, Plus, CheckSquare, CalendarDays, Gavel, Stethoscope,
} from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useApp } from "@/components/app-context";
import { Badge, Button, Card, PageHeader, Spinner } from "@/components/ui";
import { fmtDateTime } from "@/lib/format";
import type { Movement } from "@/lib/types";
import { MovementModal } from "@/components/movements";

type Stats = Record<string, number>;

export default function Dashboard() {
  const { me, byId, statuses } = useApp();
  const [stats, setStats] = useState<Stats | null>(null);
  const [recent, setRecent] = useState<(Movement & { clients: { full_name: string } })[]>([]);
  const [newMov, setNewMov] = useState(false);

  const load = async () => {
    const sb = supabaseBrowser();
    const [s, r] = await Promise.all([
      sb.rpc("dashboard_stats"),
      sb.from("movements").select("*, clients(full_name)").is("deleted_at", null).order("created_at", { ascending: false }).limit(10),
    ]);
    setStats(s.data);
    setRecent(r.data ?? []);
  };
  useEffect(() => { load(); }, []);

  const statusLink = (name: string) => {
    const s = statuses.find((x) => x.name === name);
    return s ? `/clientes?status=${s.id}` : "/clientes";
  };

  const hour = Number(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", hour: "numeric" }).format(new Date()));
  const greet = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";

  const cards: { label: string; key: string; icon: React.ElementType; href: string; tone?: string; etapa?: number }[] = [
    { label: "Clientes cadastrados", key: "total_clients", icon: Users, href: "/clientes" },
    { label: "Clientes ativos", key: "active_clients", icon: UserCheck, href: "/clientes?ativos=1" },
    { label: "Novos no mês", key: "new_this_month", icon: UserPlus, href: "/clientes?novos=1" },
    { label: "Processos administrativos", key: "admin_cases", icon: Landmark, href: "/processos?tipo=administrativo" },
    { label: "Processos judiciais", key: "judicial_cases", icon: Scale, href: "/processos?tipo=judicial" },
    { label: "Aguardando documentação", key: "awaiting_docs", icon: FileWarning, href: statusLink("Aguardando documentação"), tone: "text-amber-600" },
    { label: "Aguardando protocolo", key: "awaiting_protocol", icon: Stamp, href: statusLink("Aguardando protocolo"), tone: "text-orange-600" },
    { label: "Benefícios concedidos", key: "benefit_granted", icon: BadgeCheck, href: statusLink("Benefício concedido"), tone: "text-green-600" },
    { label: "Casos finalizados", key: "finished", icon: Archive, href: "/clientes?finalizados=1" },
    { label: `Sem atualização há ${stats?.stale_days ?? 30}+ dias`, key: "stale_clients", icon: Clock, href: `/clientes?parados=${stats?.stale_days ?? 30}`, tone: "text-red-600" },
    { label: "Prazos próximos", key: "_", icon: CalendarDays, href: "/agenda", etapa: 2 },
    { label: "Tarefas pendentes", key: "_", icon: CheckSquare, href: "/tarefas", etapa: 2 },
    { label: "Audiências agendadas", key: "_", icon: Gavel, href: "/agenda", etapa: 2 },
    { label: "Perícias agendadas", key: "_", icon: Stethoscope, href: "/agenda", etapa: 2 },
  ];

  return (
    <>
      <PageHeader
        title={`${greet}, ${me.full_name.split(" ")[0]}`}
        subtitle={new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", dateStyle: "full" }).format(new Date())}
        actions={<>
          <Link href="/clientes/novo"><Button variant="primary"><Plus className="size-4" /> Novo cliente</Button></Link>
          <Button onClick={() => setNewMov(true)}><History className="size-4" /> Registrar andamento</Button>
          <Link href="/tarefas"><Button><CheckSquare className="size-4" /> Criar tarefa</Button></Link>
        </>}
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {cards.map((c) => (
          <Link key={c.label} href={c.href}>
            <Card className="group h-full p-4 transition hover:border-brand/50 hover:shadow-sm">
              <div className="flex items-start justify-between">
                <c.icon className={`size-5 ${c.tone ?? "text-brand"}`} />
                {c.etapa && <span className="rounded bg-surface-2 px-1.5 text-[10px] text-muted">Etapa {c.etapa}</span>}
              </div>
              <div className="mt-3 text-2xl font-semibold tabular-nums">
                {c.etapa ? "—" : stats ? stats[c.key] ?? 0 : <Spinner className="size-4" />}
              </div>
              <div className="mt-0.5 text-xs text-muted group-hover:text-ink">{c.label}</div>
            </Card>
          </Link>
        ))}
      </div>

      <Card className="mt-6">
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 className="font-semibold">Últimos andamentos da equipe</h2>
          <Link href="/andamentos" className="text-sm text-brand hover:underline">Ver todos</Link>
        </div>
        <ul className="divide-y divide-line">
          {recent.length === 0 && <li className="px-5 py-8 text-center text-sm text-muted">Nenhum andamento registrado ainda.</li>}
          {recent.map((m) => {
            const cat = byId.category(m.category_id);
            return (
              <li key={m.id}>
                <Link href={`/clientes/${m.client_id}?aba=andamentos`} className="flex flex-col gap-1 px-5 py-3 hover:bg-surface-2 sm:flex-row sm:items-center sm:gap-4">
                  <span className="w-36 shrink-0 text-xs text-muted">{fmtDateTime(m.occurred_at)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{m.clients?.full_name}</span>
                    <span className="ml-2 text-sm text-muted line-clamp-1">{m.title || m.body_text.slice(0, 140)}</span>
                  </span>
                  {cat && <Badge color={cat.color}>{cat.name}</Badge>}
                  <span className="text-xs text-muted">{byId.user(m.author_id)?.full_name}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </Card>

      <MovementModal open={newMov} onClose={() => setNewMov(false)} onSaved={load} />
    </>
  );
}
