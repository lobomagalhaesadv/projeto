export function AuthFrame({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg p-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-xl bg-brand font-serif text-xl font-bold text-white">L&amp;M</div>
          <div className="font-serif text-2xl font-semibold">Lobo &amp; Magalhães</div>
          <div className="text-xs uppercase tracking-[0.3em] text-muted">Advocacia</div>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm">
          <h1 className="text-lg font-semibold">{title}</h1>
          {subtitle && <p className="mb-5 text-sm text-muted">{subtitle}</p>}
          {children}
        </div>
        <p className="mt-6 text-center text-xs text-muted">Informações protegidas por sigilo profissional · LGPD</p>
      </div>
    </div>
  );
}
