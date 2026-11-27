import { Card, Empty, PageHeader } from "./ui";

export function ComingSoon({ title, etapa, items }: { title: string; etapa: number; items: string[] }) {
  return (
    <>
      <PageHeader title={title} subtitle={`Módulo previsto para a Etapa ${etapa}`} />
      <Card>
        <Empty title={`Em construção — Etapa ${etapa}`}>
          Conforme o plano de desenvolvimento, este módulo será liberado depois que a Etapa 1 estiver validada em uso real.
          <ul className="mt-4 list-disc space-y-1 text-left">{items.map((i) => <li key={i}>{i}</li>)}</ul>
        </Empty>
      </Card>
    </>
  );
}
