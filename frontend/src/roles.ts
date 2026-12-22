// Role presets for the SPA — pure bit math over MeshCentral's native rights model.
// Device rights: agents/meshcore.js MESHRIGHT_* ; site rights: webserver.js SITERIGHT_*.
// No new server concepts: a "role" is (siteadmin bits, per-mesh link rights).

export const FULL = 0xFFFFFFFF

export const MR = {
  EDITMESH: 1, MANAGEUSERS: 2, MANAGECOMPUTERS: 4, REMOTECONTROL: 8, CONSOLE: 16,
  SERVERFILES: 32, WAKE: 64, NOTES: 128, VIEWONLY: 256,
}

export type RoleId = 'admin' | 'operator' | 'viewer'

export interface RolePreset { label: string; siteadmin: number; rights: number; blurb: string }

export const ROLES: Record<RoleId, RolePreset> = {
  // View only: can see devices + view-only desktop, can never act on a device.
  viewer:   { label: 'Viewer',   siteadmin: 0,     rights: MR.VIEWONLY,     blurb: 'view devices & desktop only' },
  // Remote access to devices, but no user administration (siteadmin 0 => cannot create/edit users).
  operator: { label: 'Operator', siteadmin: 0,     rights: MR.REMOTECONTROL | MR.WAKE, blurb: 'remote control + wake, no user management' },
  // Everything, including deleting managed devices (FULL rights include uninstall/delete paths).
  admin:    { label: 'Admin',    siteadmin: FULL,  rights: FULL,            blurb: 'full control incl. users & device removal' },
}

export const ROLE_ORDER: RoleId[] = ['viewer', 'operator', 'admin']

// Best-guess role from a user's siteadmin + the union of their per-mesh rights.
export function deriveRole(siteadmin: number | null, rightsUnion: number): RoleId | 'custom' {
  if ((siteadmin ?? 0) === FULL) return 'admin'
  if (rightsUnion === ROLES.operator.rights) return 'operator'
  if (rightsUnion === ROLES.viewer.rights) return 'viewer'
  if ((siteadmin ?? 0) === 0 && rightsUnion === 0) return 'custom'
  return 'custom'
}
