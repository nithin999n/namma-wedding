/** Account roles. A super admin can do everything an admin can, plus manage the team and see full member data. */
export const APP_ROLES = ["USER", "ADMIN", "SUPER_ADMIN"] as const;
export type AppRole = (typeof APP_ROLES)[number];
export const ADMIN_ROLES = ["ADMIN", "SUPER_ADMIN"] as const;
export type TeamRole = (typeof ADMIN_ROLES)[number];

export const TEAM_ROLE_LABELS: Record<TeamRole, string> = { ADMIN: "Admin", SUPER_ADMIN: "Super admin" };

export const isAppRole = (v: unknown): v is AppRole => APP_ROLES.some((r) => r === v);
export const isAdminRole = (role: AppRole | null | undefined): role is TeamRole => role === "ADMIN" || role === "SUPER_ADMIN";
export const isSuperAdmin = (role: AppRole | null | undefined): role is "SUPER_ADMIN" => role === "SUPER_ADMIN";
