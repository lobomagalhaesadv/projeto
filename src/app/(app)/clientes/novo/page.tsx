"use client";
import { ClientForm } from "@/components/client-form";
import { PageHeader } from "@/components/ui";

export default function NovoCliente() {
  return (<><PageHeader title="Novo cliente" subtitle="Os campos podem ser completados depois." /><ClientForm /></>);
}
