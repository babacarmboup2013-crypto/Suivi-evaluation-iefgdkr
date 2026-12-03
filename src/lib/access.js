import { BUREAU_RESTRICTED, BUREAUX, DISTRICTS, NAV } from './constants'

// Rôles et périmètres ------------------------------------------------------
export const ROLE_OPTIONS = {
  principal: 'Administrateur principal',
  admin: 'Administrateur',
  director: 'Directeur d’école',
  operator: 'Opérateur de saisie',
  cell: 'Responsable de cellule CAP',
}

export const SCHOOL_ROLES = ['director', 'operator']
export const GLOBAL_ROLES = ['super', 'principal', 'admin']
export const CELL_ROLES = ['cell']

export const isSchoolRole = (role) => SCHOOL_ROLES.includes(role)
export const isGlobalRole = (role) => GLOBAL_ROLES.includes(role)
export const isCellRole = (role) => CELL_ROLES.includes(role)

// Le bureau détermine l'accès : seul le bureau BEXCO est limité aux rubriques
// de pilotage (tableau de bord, synthèses, écoles, supervision), sans gestion.
export const isRestrictedAdmin = (who) => {
  const role = roleOf(who)
  const bureau = typeof who === 'string' ? '' : (who?.bureau || '')
  return bureau === BUREAU_RESTRICTED && (role === 'admin' || role === 'principal')
}

export function normalizeBureau(value) {
  const key = String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const map = {
    ief: 'ief',
    sg: 'sg',
    inspecteur: 'inspecteurs',
    inspecteurs: 'inspecteurs',
    bexco: 'bexco',
    suivi: 'suivi-évaluation',
    'suivi evaluation': 'suivi-évaluation',
    'service suivi evaluation': 'suivi-évaluation',
  }
  return map[key] || ''
}

export const isValidBureau = (value) => BUREAUX.includes(value)

export function navForSession(session) {
  if (!session) return []
  if (isRestrictedAdmin(session)) return NAV.adminRestricted || NAV.admin || []
  return NAV[session.role] || []
}

// Rôles qu'un gestionnaire de comptes peut attribuer.
export function creatableRoles(role) {
  if (role === 'super') return ['principal', 'admin', 'director', 'operator', 'cell']
  if (role === 'principal') return ['admin', 'director', 'operator', 'cell']
  return []
}

const roleOf = (who) => (typeof who === 'string' ? who : who?.role)

export const canManageUsers = (who) => !isRestrictedAdmin(who)
  && (roleOf(who) === 'super' || roleOf(who) === 'principal')
export const canManageSchools = (who) => !isRestrictedAdmin(who)
  && (roleOf(who) === 'super' || roleOf(who) === 'principal')
export const canManageCells = canManageSchools

// Périmètre ----------------------------------------------------------------
export function userDistricts(user) {
  if (!user) return []
  const listed = Array.isArray(user.districts) ? user.districts.filter((d) => DISTRICTS.includes(d)) : []
  if (listed.length) return listed
  const scope = String(user.scope || '')
  if (scope.startsWith('district:')) return [scope.slice(9)].filter((d) => DISTRICTS.includes(d))
  if (scope.startsWith('zone:')) return [scope.slice(5)].filter((d) => DISTRICTS.includes(d))
  return []
}

export function userSchoolId(user) {
  if (!user) return null
  if (user.schoolId) return user.schoolId
  const scope = String(user.scope || '')
  if (scope && scope !== 'all' && !scope.includes(':')) return scope
  return null
}

export function userCellId(user) {
  if (!user) return null
  if (user.cellId) return user.cellId
  const scope = String(user.scope || '')
  if (scope.startsWith('cell:')) return scope.slice(5) || null
  return null
}

// Normalise un compte ancien (scope unique) vers le modèle multi-districts.
export function normalizeUser(user) {
  if (!user) return user
  const role = user.role === 'super' ? 'principal' : user.role
  const scoped = SCHOOL_ROLES.includes(role)
  const isCell = role === 'cell'
  return {
    ...user,
    role,
    phone: user.phone || '',
    genre: user.genre === 'F' ? 'F' : 'M',
    // Ancien compte marqué « restreint » : migrate automatiquement vers BEXCO.
    bureau: role === 'admin' || role === 'principal'
      ? (normalizeBureau(user.bureau) || (user.restricted ? BUREAU_RESTRICTED : ''))
      : '',
    schoolId: scoped ? userSchoolId(user) : null,
    cellId: isCell ? userCellId(user) : null,
    districts: role === 'admin' || role === 'principal' ? userDistricts(user) : [],
  }
}

export function sessionFromUser(user) {
  const u = normalizeUser(user)
  return {
    role: u.role,
    userId: u.id,
    email: u.email || u.username || '',
    name: u.name || '',
    phone: u.phone || '',
    genre: u.genre === 'F' ? 'F' : 'M',
    bureau: u.bureau || '',
    restricted: u.bureau === BUREAU_RESTRICTED,
    schoolId: u.schoolId || null,
    cellId: u.cellId || null,
    districts: u.districts || [],
    scope: u.scope || 'all',
  }
}

// Saisie d'un compte -------------------------------------------------------
export function normalizeRoleLabel(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const ROLE_ALIASES = {
  'super administrateur': 'super',
  'super admin': 'super',
  'administrateur principal': 'principal',
  'admin principal': 'principal',
  principal: 'principal',
  administrateur: 'admin',
  admin: 'admin',
  directeur: 'director',
  directrice: 'director',
  'directeur ecole': 'director',
  'directeur d ecole': 'director',
  'directeur d ecole primaire': 'director',
  'operateur de saisie': 'operator',
  operateur: 'operator',
  'agent de saisie': 'operator',
  saisie: 'operator',
  operator: 'operator',
  'responsable de cellule': 'cell',
  'responsable cellule': 'cell',
  'responsable de cellule cap': 'cell',
  'responsable cellule cap': 'cell',
  'cellule cap': 'cell',
  'cellule d animation pedagogique': 'cell',
  cell: 'cell',
}

export function parseRole(value) {
  return ROLE_ALIASES[normalizeRoleLabel(value)] || null
}

export function phoneDigits(value) {
  return String(value || '').replace(/\D/g, '')
}

export function isPhone(value) {
  const digits = phoneDigits(value)
  return digits.length >= 9 && digits.length <= 15
}

export function parseDistricts(value) {
  const parts = String(value || '')
    .split(/\s*[|;,]\s*/)
    .map((x) => x.trim())
    .filter(Boolean)
  const found = []
  parts.forEach((part) => {
    const exact = DISTRICTS.find((d) => d.toLowerCase() === part.toLowerCase())
    if (exact && !found.includes(exact)) { found.push(exact); return }
    const partial = DISTRICTS.find((d) => d.toLowerCase().includes(part.toLowerCase()))
    if (partial && !found.includes(partial)) found.push(partial)
  })
  return found
}
