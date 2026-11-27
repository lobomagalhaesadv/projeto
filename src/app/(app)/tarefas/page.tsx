import { ComingSoon } from "@/components/coming-soon";

export default function Page() {
  return <ComingSoon title="Tarefas" etapa={2} items={["Tarefas vinculadas ou não a clientes", "Lista, calendário e Kanban com arrastar e soltar", "Checklist, comentários, anexos e @menções", "Registrar andamento automaticamente ao concluir"]} />;
}
