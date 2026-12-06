import { CELLS_22, DB_KEY, RUBRICS, SCHOOLS_40, SESSION_KEY, cellSeedId, schoolSeedId } from './constants'
import { normalizeUser, sessionFromUser } from './access'
import { JOURNAL_LIMIT } from './journal'

export function defaultDB() {
  const thresholds = {}
  RUBRICS.forEach((r) => { thresholds[r.k] = r.max / 2 })
  return {
    version: 4,
    super: { email: 'cniefgranddakar@education.sn', password: 'admin2026' },
    thresholds,
    totalThreshold: 140,
    bands: { mini: 50, sat: 70, max: 85 },
    schools: SCHOOLS_40.map(([name, district], i) => ({
      id: schoolSeedId(i), name, district, director: '',
    })),
    cells: CELLS_22.map(([name, district], i) => ({
      id: cellSeedId(i), name, district, responsable: '', schoolIds: [],
    })),
    users: [],
    students: {},
    grades: {},
    locks: {},
    cellPVs: {},
    journal: [],
    meta: { created: new Date().toISOString() },
  }
}

// L'ancien « Grand Test » (GT) est désormais le test de la semaine 4 (S4).
function migrateLegacyTests(store) {
  const out = store || {}
  Object.keys(out).forEach((sid) => {
    const months = out[sid] || {}
    Object.keys(months).forEach((m) => {
      const tests = months[m] || {}
      if (tests.GT && !tests.S4) tests.S4 = tests.GT
      delete tests.GT
    })
  })
  return out
}

function mergeSeedSchools(saved, freshSchools) {
  const list = Array.isArray(saved.schools) ? saved.schools : []
  const isPlaceholder = (s) => /^école\s*\d+$/i.test(String(s.name || '').trim())
  const hasReal = list.some((s) => freshSchools.some((f) => f.name.trim().toLowerCase() === String(s.name || '').trim().toLowerCase()))
  // Remplace les anciens placeholders « École 01 » par les écoles réelles
  let out = hasReal ? list : list.filter((s) => !isPlaceholder(s))
  freshSchools.forEach((f) => {
    if (!out.some((s) => String(s.name || '').trim().toLowerCase() === f.name.trim().toLowerCase())) out.push(f)
  })
  return out
}

export function loadDB() {
  try {
    const raw = localStorage.getItem(DB_KEY)
    if (!raw) return defaultDB()
    const saved = JSON.parse(raw)
    const fresh = defaultDB()
    const superSaved = saved.super || {}
    const meta = saved.meta || fresh.meta
    const seeded = Boolean(meta.schoolsSeeded40)
    const schools = seeded
      ? (saved.schools && saved.schools.length ? saved.schools : fresh.schools)
      : mergeSeedSchools(saved, fresh.schools)
    const cells = ((saved.cells && saved.cells.length) ? saved.cells : fresh.cells).map((c) => ({
      ...c,
      schoolIds: Array.isArray(c.schoolIds) ? c.schoolIds.filter(Boolean) : [],
    }))
    return {
      ...fresh,
      ...saved,
      super: {
        ...fresh.super,
        ...superSaved,
        email: superSaved.email || superSaved.username || fresh.super.email,
      },
      thresholds: { ...fresh.thresholds, ...(saved.thresholds || {}) },
      bands: { ...fresh.bands, ...(saved.bands || {}) },
      students: saved.students || {},
      grades: migrateLegacyTests(saved.grades),
      locks: migrateLegacyTests(saved.locks),
      cellPVs: saved.cellPVs || {},
      journal: Array.isArray(saved.journal) ? saved.journal.filter((e) => e && e.id).slice(0, JOURNAL_LIMIT) : [],
      schools,
      cells,
      users: (saved.users || []).map((u) => normalizeUser({ ...u, email: u.email || u.username || '' })),
      meta: { ...meta, schoolsSeeded40: true },
      version: Math.max(Number(saved.version || 0), 4),
    }
  } catch {
    return defaultDB()
  }
}

export function persistDB(db) {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db))
  } catch {
    // quota exceeded: the UI keeps working in memory
  }
}

export function loadSession(db) {
  try {
    const s = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null')
    if (!s) return null
    if (s.role === 'super') return { ...s, name: s.name === 'Super Administrateur' || !s.name ? 'Babacar MBOUP' : s.name, genre: s.genre === 'F' ? 'F' : 'M' }
    const found = db.users.find((u) => u.id === s.userId)
    if (!found) return null
    return sessionFromUser(found)
  } catch {
    return null
  }
}

export function persistSession(session) {
  if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
  else sessionStorage.removeItem(SESSION_KEY)
}
