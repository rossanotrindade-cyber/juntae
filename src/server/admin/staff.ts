/**
 * Equipe e permissões (§11, módulo 10). Mínimo privilégio: cada ação exige uma permissão explícita e o
 * servidor confere o papel a cada requisição. Espelha staff_members/role_permissions no Supabase.
 */
export type StaffRole = "admin" | "supervisor" | "attendant" | "results_operator";

export const ROLE_LABEL: Record<StaffRole, string> = {
  admin: "Administrador", supervisor: "Supervisor", attendant: "Atendente", results_operator: "Operador de resultados",
};

export const PERMISSIONS = {
  "dashboard.view": ["admin", "supervisor"],
  "users.view": ["admin", "supervisor"],
  "users.act": ["admin"],
  "subs.view": ["admin"],
  "subs.reconcile": ["admin"],
  "funnel.view": ["admin", "supervisor"],
  "pools.manage": ["admin", "supervisor"],
  "support.queue": ["admin", "supervisor", "attendant"],
  "support.supervise": ["admin", "supervisor"],
  "results.view": ["admin", "results_operator"],
  "results.reprocess": ["admin", "results_operator"],
  "costs.view": ["admin"],
  "settings.manage": ["admin"],
  "staff.manage": ["admin"],
} as const satisfies Record<string, readonly StaffRole[]>;

export type Permission = keyof typeof PERMISSIONS;

/** Permissão necessária para abrir cada módulo do admin. */
export const MODULE_PERMISSION: Record<string, Permission> = {
  dashboard: "dashboard.view", usuarios: "users.view", assinaturas: "subs.view", funil: "funnel.view",
  bolao: "pools.manage", atendimento: "support.queue", resultados: "results.view", custos: "costs.view",
  configuracoes: "settings.manage", permissoes: "staff.manage",
};

export function can(role: StaffRole | null | undefined, perm: Permission): boolean {
  return !!role && (PERMISSIONS[perm] as readonly StaffRole[]).includes(role);
}

export interface StaffMember { userId: string; role: StaffRole; active: boolean; grantedAt: string; grantedBy: string }

/** Implementações (memória e banco) em staff-store.ts. */
export { MemoryStaffStore as StaffDirectory } from "./staff-store";

export const isStaffRole = (v: unknown): v is StaffRole => typeof v === "string" && v in ROLE_LABEL;
