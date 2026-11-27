export type Role = "admin" | "advogada" | "assistente";

export type Perm =
  | "view_private_notes" | "delete_movements" | "delete_documents" | "delete_clients"
  | "view_audit" | "manage_settings" | "manage_team" | "view_financial" | "export_data";

export const PERM_LABELS: Record<Perm, string> = {
  view_private_notes: "Ver anotações privadas",
  delete_movements: "Excluir/editar andamentos de terceiros",
  delete_documents: "Excluir documentos",
  delete_clients: "Excluir clientes e processos",
  view_audit: "Ver histórico de alterações",
  manage_settings: "Gerenciar configurações",
  manage_team: "Gerenciar equipe e permissões",
  view_financial: "Acessar financeiro (Etapa 3)",
  export_data: "Exportar dados (LGPD)",
};

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Administradora/sócia",
  advogada: "Advogada",
  assistente: "Assistente",
};

export interface Profile {
  id: string; full_name: string; email: string | null; role: Role; active: boolean;
  permissions: Partial<Record<Perm, boolean>>;
}

export interface Settings {
  office_name: string; logo_url: string | null; primary_color: string;
  idle_timeout_minutes: number; require_mfa: boolean; stale_days: number;
}

export interface Lookup { id: string; name: string; color: string; position: number; active: boolean; is_final?: boolean }
export interface DemandType { id: string; area_id: string; name: string; position: number; active: boolean }

export interface Client {
  id: string; full_name: string; photo_path: string | null; cpf: string | null; rg: string | null;
  birth_date: string | null; nationality: string | null; marital_status: string | null; profession: string | null;
  phone: string | null; whatsapp: string | null; phone_message: string | null; phone_message_contact: string | null;
  email: string | null; cep: string | null; street: string | null; street_number: string | null;
  complement: string | null; neighborhood: string | null; city: string | null; state: string | null;
  legal_rep_name: string | null; legal_rep_cpf: string | null; legal_rep_relationship: string | null;
  legal_rep_phone: string | null; legal_rep_details: string | null;
  entry_date: string; referral_source: string | null; responsible_id: string | null;
  practice_area_id: string | null; demand_type_id: string | null; status_id: string | null;
  tags: string[]; last_movement_at: string | null; created_at: string; updated_at: string;
  created_by: string | null; updated_by: string | null; deleted_at: string | null;
}

export interface Case {
  id: string; client_id: string; kind: "administrativo" | "judicial" | "extrajudicial";
  practice_area_id: string | null; demand_type_id: string | null; title: string;
  process_number: string | null; benefit_number: string | null; admin_protocol: string | null;
  der: string | null; filing_date: string | null; court: string | null; court_division: string | null;
  admin_body: string | null; opposing_party: string | null; responsible_id: string | null;
  phase: string | null; status: string | null; claim_value: number | null;
  last_movement_at: string | null; notes: string | null; created_at: string;
}

export interface Movement {
  id: string; client_id: string; case_id: string | null; category_id: string | null; title: string | null;
  occurred_at: string; body_html: string; body_text: string; pinned: boolean; author_id: string | null;
  created_at: string; updated_at: string; updated_by: string | null; edit_count: number;
  deleted_at: string | null; deleted_by: string | null; delete_reason: string | null;
}

export interface Folder { id: string; client_id: string; parent_id: string | null; name: string; position: number }

export interface Doc {
  id: string; client_id: string; folder_id: string | null; case_id: string | null; movement_id: string | null;
  name: string; storage_path: string; mime_type: string | null; size_bytes: number | null;
  uploaded_by: string | null; created_at: string; deleted_at: string | null;
}
