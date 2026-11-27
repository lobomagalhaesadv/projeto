"use client";

import { useEffect, useRef, useState } from "react";
import { Lock, StickyNote, Check, Loader2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useApp } from "./app-context";
import { RichEditor } from "./rich-text";
import { Card, Spinner, errMsg, useToast } from "./ui";
import { fmtDateTime } from "@/lib/format";

type Note = { content_html: string; updated_at: string; updated_by: string | null };

function NoteBlock({ clientId, isPrivate }: { clientId: string; isPrivate: boolean }) {
  const { byId } = useApp();
  const toast = useToast();
  const [note, setNote] = useState<Note | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [html, setHtml] = useState("");
  const [state, setState] = useState<"idle" | "dirty" | "saving" | "saved">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef("");

  useEffect(() => {
    supabaseBrowser().from("client_notes").select("content_html, updated_at, updated_by")
      .eq("client_id", clientId).eq("is_private", isPrivate).maybeSingle()
      .then(({ data }) => { setNote(data); setHtml(data?.content_html ?? ""); latest.current = data?.content_html ?? ""; setLoaded(true); });
  }, [clientId, isPrivate]);

  const persist = async () => {
    setState("saving");
    const { data, error } = await supabaseBrowser().from("client_notes")
      .upsert({ client_id: clientId, is_private: isPrivate, content_html: latest.current }, { onConflict: "client_id,is_private" })
      .select("content_html, updated_at, updated_by").single();
    if (error) { toast(errMsg(error), "erro"); setState("dirty"); return; }
    setNote(data); setState("saved");
  };

  const onChange = (h: string) => {
    setHtml(h); latest.current = h; setState("dirty");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(persist, 1200);
  };

  // Salva ao sair da página com alterações pendentes
  useEffect(() => () => { if (timer.current) { clearTimeout(timer.current); persist(); } },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []);

  if (!loaded) return <Spinner />;
  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold">
          {isPrivate ? <><Lock className="size-4 text-brand" /> Anotações privadas</> : <><StickyNote className="size-4 text-brand" /> Anotações da equipe</>}
        </h3>
        <span className="flex items-center gap-1.5 text-xs text-muted">
          {state === "saving" && <><Loader2 className="size-3 animate-spin" /> Salvando…</>}
          {state === "saved" && <><Check className="size-3 text-green-600" /> Salvo</>}
          {state === "dirty" && "Alterações não salvas…"}
          {note && state !== "saving" && <span>· Atualizado em {fmtDateTime(note.updated_at)} por {byId.user(note.updated_by)?.full_name ?? "—"}</span>}
        </span>
      </div>
      <p className="mb-3 text-xs text-muted">
        {isPrivate
          ? "Visível somente para quem tem a permissão “Ver anotações privadas”. O conteúdo não aparece no histórico geral de alterações."
          : "Estratégia, particularidades do atendimento, informações familiares, orientações internas… Salvamento automático."}
      </p>
      <RichEditor value={html} onChange={onChange} minHeight="14rem"
        placeholder={isPrivate ? "Informações sigilosas para as advogadas…" : "Informações importantes que devem estar sempre à mão…"} />
    </Card>
  );
}

export function NotesPanel({ clientId }: { clientId: string }) {
  const { can } = useApp();
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <NoteBlock clientId={clientId} isPrivate={false} />
      {can("view_private_notes") && <NoteBlock clientId={clientId} isPrivate />}
    </div>
  );
}
