"use client";
import { use, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { ClientForm } from "@/components/client-form";
import { PageHeader, Spinner } from "@/components/ui";
import type { Client } from "@/lib/types";

export default function EditarCliente({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [c, setC] = useState<Client | null>(null);
  useEffect(() => { supabaseBrowser().from("clients").select("*").eq("id", id).single().then(({ data }) => setC(data)); }, [id]);
  if (!c) return <Spinner />;
  return (<><PageHeader title="Editar cadastro" subtitle={c.full_name} /><ClientForm client={c} /></>);
}
