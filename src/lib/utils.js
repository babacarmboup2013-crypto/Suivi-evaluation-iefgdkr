export const uid = () =>
  Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)

export const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
export const num = (v) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}
export const pct = (v, max) => (max ? Math.round((v / max) * 100) : 0)
export const fmt = (v) => (Math.round(num(v) * 10) / 10).toLocaleString('fr-FR')
export const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o)

export function deepClone(value) {
  if (typeof structuredClone === 'function') return structuredClone(value)
  return JSON.parse(JSON.stringify(value))
}

export function mergeInto(target, incoming) {
  if (Array.isArray(target) && Array.isArray(incoming)) {
    incoming.forEach((item) => {
      if (!item || typeof item !== 'object') return
      const i = target.findIndex((t) => t && t.id === item.id)
      if (i >= 0) target[i] = { ...target[i], ...item }
      else target.push({ ...item })
    })
  } else if (isObj(target) && isObj(incoming)) {
    Object.keys(incoming).forEach((key) => {
      if (target[key] === undefined || target[key] === null) target[key] = incoming[key]
      else mergeInto(target[key], incoming[key])
    })
  }
}

export function csvCell(value) {
  const s = String(value ?? '')
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCSV(rows) {
  return rows.map((row) => row.map(csvCell).join(';')).join('\r\n')
}

export function downloadFile(name, text, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob(['\ufeff' + text], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  setTimeout(() => {
    URL.revokeObjectURL(url)
    a.remove()
  }, 500)
}

export function studentDisplayName(st) {
  if (!st) return ''
  if (st.prenom || st.nom) return `${st.prenom || ''} ${st.nom || ''}`.trim()
  return st.name || ''
}

// Clé de comparaison des noms (accents, casse, ponctuation et espaces ignorés).
export function normalizeName(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function studentInitials(st) {
  const first = (st?.prenom || st?.name || '?').trim()[0] || '?'
  const last = (st?.nom || '').trim()[0] || (st?.name || ' ').trim().split(/\s+/).pop()?.[0] || ''
  return (first + last).toUpperCase()
}

export function parseStudents(text) {
  return String(text || '')
    .replace(/^\ufeff/, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = /[;\t,]/.test(line)
        ? line.split(/[;\t,]/).map((x) => x.trim())
        : [line]
      const clean = parts.filter(Boolean)
      if (!clean.length) return null
      // Heuristics: [prenom, nom, genre, naissance] or [nom, prenom, ...] or single name
      let prenom = '', nom = '', genre = '', naissance = ''
      if (clean.length === 1) {
        nom = clean[0]
      } else if (clean.length === 2) {
        prenom = clean[0]; nom = clean[1]
      } else {
        prenom = clean[0]; nom = clean[1]
        for (let i = 2; i < clean.length; i++) {
          const v = clean[i]
          if (/^(M|F|Masculin|Féminin|Feminin|H|Garçon|Fille)$/i.test(v)) genre = /^M|H|Gar/i.test(v) ? 'M' : 'F'
          else if (/^\d{1,4}[\/\-.]\d{1,2}[\/\-.]\d{1,4}$/.test(v) || /^\d{4}-\d{2}-\d{2}$/.test(v)) naissance = v
        }
      }
      return { prenom, nom, genre, naissance }
    })
    .filter((s) => s && (s.prenom || s.nom))
}

// Backward compat
export function parseNames(text) { return parseStudents(text).map(studentDisplayName) }
