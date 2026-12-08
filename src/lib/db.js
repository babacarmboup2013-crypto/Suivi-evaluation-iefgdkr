import { CELLS_22, DB_KEY, RUBRICS, SCHOOLS_40, SESSION_KEY, cellSeedId, schoolSeedId } from './constants'
import { normalizeUser, sessionFromUser } from './access'
import { JOURNAL_LIMIT } from './journal'
import { deepClone, isObj, uid } from './utils'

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
    gradesEpoch: '',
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

const DECEMBER = 'Décembre'
// Du plus récent au plus ancien : les valeurs déjà présentes en décembre
// sont conservées, puis complétées par novembre, puis par octobre.
const SOURCE_MONTHS = ['Novembre', 'Octobre']

// Toutes les notes de la campagne doivent être rattachées à décembre.
// Les saisies d'octobre et de novembre sont fusionnées dans « Décembre ».
// Une copie de sécurité des mois sources est conservée dans gradesBackup.
export function migrateGradesToDecember(db) {
  const grades = db?.grades
  if (!grades || typeof grades !== 'object') return db
  let moved = 0
  const backup = {}

  Object.keys(grades).forEach((sid) => {
    const months = grades[sid]
    if (!months || typeof months !== 'object') return
    const hasSource = SOURCE_MONTHS.some((m) => isObj(months[m]))
    if (!hasSource) return

    backup[sid] = {}
    SOURCE_MONTHS.forEach((m) => { if (isObj(months[m])) backup[sid][m] = deepClone(months[m]) })

    const dec = isObj(months[DECEMBER]) ? deepClone(months[DECEMBER]) : {}
    SOURCE_MONTHS.forEach((sourceMonth) => {
      const src = months[sourceMonth]
      if (!isObj(src)) return
      Object.keys(src).forEach((test) => {
        const group = src[test]
        if (!isObj(group)) return
        if (!isObj(dec[test])) dec[test] = {}
        Object.keys(group).forEach((studentId) => {
          const rec = group[studentId]
          if (!rec || typeof rec !== 'object') return
          const target = dec[test][studentId]
          if (!target || typeof target !== 'object') {
            dec[test][studentId] = deepClone(rec)
            moved += 1
            return
          }
          target.vals = isObj(target.vals) ? target.vals : {}
          const srcVals = isObj(rec.vals) ? rec.vals : {}
          Object.keys(srcVals).forEach((k) => {
            if (target.vals[k] === undefined || target.vals[k] === null) {
              target.vals[k] = srcVals[k]
              moved += 1
            }
          })
          if (target.absent === undefined) target.absent = Boolean(rec.absent)
        })
      })
    })

    if (Object.keys(dec).length) months[DECEMBER] = dec
    SOURCE_MONTHS.forEach((m) => { delete months[m] })
  })

  if (moved > 0) {
    if (!db.gradesBackup?.december2026) {
      db.gradesBackup = {
        ...(db.gradesBackup || {}),
        december2026: { at: new Date().toISOString(), grades: backup },
      }
    }
    db.meta = { ...(db.meta || {}), gradesMovedToDecemberAt: new Date().toISOString() }
    db.journal = [{
      id: uid(),
      at: new Date().toISOString(),
      action: 'data.migrate',
      kind: 'data',
      label: 'Notes transférées vers décembre',
      detail: `${moved} valeur(s) de notes d’octobre/novembre regroupée(s) dans décembre`,
      role: '',
      userId: 'system',
      name: 'Système',
      email: '',
    }, ...(Array.isArray(db.journal) ? db.journal : [])].slice(0, JOURNAL_LIMIT)
  }

  // Les verrous d'octobre/novembre ne concernent plus la campagne de décembre.
  const locks = db?.locks
  if (locks && typeof locks === 'object') {
    Object.keys(locks).forEach((sid) => {
      const months = locks[sid]
      if (!months || typeof months !== 'object') return
      SOURCE_MONTHS.forEach((m) => { delete months[m] })
    })
  }

  return db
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
    const db = {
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
    return migrateGradesToDecember(db)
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
