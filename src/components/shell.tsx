"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  LayoutDashboard, Users, Scale, History, CheckSquare, CalendarDays, FolderOpen, Wallet,
  Handshake, BarChart3, UserCog, Settings, ChevronsLeft, ChevronsRight, Menu, Moon, Sun, Search,
  LogOut, UserCircle, X,
} from "lucide-react";
import { useApp } from "./app-context";
import { supabaseBrowser } from "@/lib/supabase/client";
import { cx, initials } from "@/lib/format";

const NAV = [
  { href: "/", label: "Visão geral", icon: LayoutDashboard },
  { href: "/clientes", label: "Clientes", icon: Users },
  { href: "/processos", label: "Processos", icon: Scale },
  { href: "/andamentos", label: "Andamentos", icon: History },
  { href: "/tarefas", label: "Tarefas", icon: CheckSquare, etapa: 2 },
  { href: "/agenda", label: "Agenda", icon: CalendarDays, etapa: 2 },
  { href: "/documentos", label: "Documentos", icon: FolderOpen },
  { href: "/financeiro", label: "Financeiro", icon: Wallet, etapa: 3 },
  { href: "/indicacoes", label: "Indicações e parcerias", icon: Handshake, etapa: 3 },
  { href: "/relatorios", label: "Relatórios", icon: BarChart3, etapa: 3 },
  { href: "/equipe", label: "Equipe", icon: UserCog },
  { href: "/configuracoes", label: "Configurações", icon: Settings },
];

function useIdleLogout(minutes: number) {
  const router = useRouter();
  useEffect(() => {
    const KEY = "ultima-atividade";
    const mark = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch {} };
    mark();
    const events = ["mousemove", "keydown", "click", "scroll", "touchstart"];
    let last = 0;
    const onAct = () => { const n = Date.now(); if (n - last > 15000) { last = n; mark(); } };
    events.forEach((e) => window.addEventListener(e, onAct, { passive: true }));
    const iv = setInterval(async () => {
      let t = Date.now();
      try { t = Number(localStorage.getItem(KEY)) || t; } catch {}
      if (Date.now() - t > minutes * 60_000) {
        clearInterval(iv);
        await supabaseBrowser().auth.signOut();
        router.replace("/login?motivo=inatividade");
      }
    }, 30_000);
    return () => { clearInterval(iv); events.forEach((e) => window.removeEventListener(e, onAct)); };
  }, [minutes, router]);
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { me, settings } = useApp();
  const path = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const [menu, setMenu] = useState(false);
  const [q, setQ] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  useIdleLogout(settings.idle_timeout_minutes);

  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
    try { setCollapsed(localStorage.getItem("menu-recolhido") === "1"); } catch {}
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  useEffect(() => { setMobileOpen(false); setMenu(false); }, [path]);

  const toggleCollapsed = () => {
    setCollapsed((c) => { try { localStorage.setItem("menu-recolhido", c ? "0" : "1"); } catch {} return !c; });
  };
  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try { localStorage.setItem("tema", next ? "escuro" : "claro"); } catch {}
  };
  const logout = async () => { await supabaseBrowser().auth.signOut(); router.replace("/login"); };

  const isActive = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  const sidebar = (mobile: boolean) => (
    <nav className="flex h-full flex-col">
      <div className={cx("flex h-16 items-center gap-3 border-b border-line px-4", collapsed && !mobile && "justify-center px-2")}>
        {settings.logo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={settings.logo_url} alt="" className="size-9 shrink-0 rounded-md object-contain" />
        ) : (
          <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-brand font-serif text-sm font-bold text-white">L&amp;M</div>
        )}
        {(!collapsed || mobile) && (
          <div className="min-w-0 leading-tight">
            <div className="truncate font-serif text-lg font-semibold">{settings.office_name.split(" Advocacia")[0]}</div>
            <div className="text-[11px] uppercase tracking-widest text-muted">Advocacia</div>
          </div>
        )}
        {mobile && <button onClick={() => setMobileOpen(false)} className="ml-auto p-1 text-muted" aria-label="Fechar menu"><X className="size-5" /></button>}
      </div>
      <div className="flex-1 space-y-0.5 overflow-y-auto p-2">
        {NAV.map(({ href, label, icon: Icon, etapa }) => (
          <Link
            key={href} href={href} title={collapsed && !mobile ? label : undefined}
            className={cx(
              "group flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition",
              isActive(href) ? "bg-brand/12 font-medium text-brand" : "text-muted hover:bg-surface-2 hover:text-ink",
              collapsed && !mobile && "justify-center px-0",
            )}
          >
            <Icon className="size-[18px] shrink-0" />
            {(!collapsed || mobile) && <span className="flex-1 truncate">{label}</span>}
            {(!collapsed || mobile) && etapa && <span className="rounded bg-surface-2 px-1.5 text-[10px] text-muted">Etapa {etapa}</span>}
          </Link>
        ))}
      </div>
      {!mobile && (
        <button onClick={toggleCollapsed} className="m-2 flex items-center justify-center gap-2 rounded-lg p-2 text-xs text-muted hover:bg-surface-2">
          {collapsed ? <ChevronsRight className="size-4" /> : <><ChevronsLeft className="size-4" /> Recolher menu</>}
        </button>
      )}
    </nav>
  );

  return (
    <div className="flex min-h-dvh">
      <aside className={cx("no-print sticky top-0 hidden h-dvh shrink-0 border-r border-line bg-surface transition-[width] lg:block", collapsed ? "w-[68px]" : "w-64")}>
        {sidebar(false)}
      </aside>
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-40 lg:hidden" onClick={() => setMobileOpen(false)}>
          <div className="absolute inset-0 bg-black/40" />
          <aside className="absolute inset-y-0 left-0 w-72 bg-surface shadow-xl" onClick={(e) => e.stopPropagation()}>{sidebar(true)}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur">
          <button className="rounded-lg p-2 hover:bg-surface-2 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Abrir menu"><Menu className="size-5" /></button>
          <form
            className="relative max-w-md flex-1"
            onSubmit={(e) => { e.preventDefault(); router.push(`/clientes?q=${encodeURIComponent(q)}`); }}
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input
              ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar cliente: nome, CPF, telefone, nº do processo…"
              className="w-full rounded-lg border border-line bg-bg py-2 pl-9 pr-12 text-sm focus:outline-none focus:ring-2 focus:ring-brand/40"
            />
            <kbd className="absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border border-line px-1.5 text-[10px] text-muted sm:block">Ctrl K</kbd>
          </form>
          <div className="ml-auto flex items-center gap-1">
            <button onClick={toggleTheme} className="rounded-lg p-2 text-muted hover:bg-surface-2" aria-label="Alternar tema" title={dark ? "Modo claro" : "Modo escuro"}>
              {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
            </button>
            <div className="relative">
              <button onClick={() => setMenu((m) => !m)} className="flex items-center gap-2 rounded-lg p-1.5 hover:bg-surface-2">
                <span className="flex size-8 items-center justify-center rounded-full bg-brand/15 text-xs font-semibold text-brand">{initials(me.full_name)}</span>
                <span className="hidden text-sm sm:block">{me.full_name.split(" ")[0]}</span>
              </button>
              {menu && (
                <div className="absolute right-0 mt-2 w-56 rounded-xl border border-line bg-surface p-1 shadow-lg">
                  <div className="px-3 py-2 text-xs text-muted">{me.email}</div>
                  <Link href="/conta" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-surface-2"><UserCircle className="size-4" /> Minha conta e 2FA</Link>
                  <button onClick={logout} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-surface-2"><LogOut className="size-4" /> Sair</button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
