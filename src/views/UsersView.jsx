import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { Badge, Card, FileButton, Kpi, Modal } from '../components/ui'
import { BUREAUX, BUREAU_LABEL, DISTRICTS, ROLE_LABEL } from '../lib/constants'
import { downloadFile, normalizeName, studentDisplayName, toCSV, uid } from '../lib/utils'
import { hashPassword } from '../lib/crypto'
import { schoolById } from '../lib/compute'
import {
  ROLE_OPTIONS, canManageUsers, creatableRoles, isCellRole, isPhone, normalizeBureau, normalizeUser,
  parseDistricts, parseRole, userCellId, userDistricts,
} from '../lib/access'

const blank = { name: '', email: '', phone: '', genre: 'M', password: '', role: 'operator', schoolId: '', cellId: '', districts: [], bureau: '' }

const roleTone = (role) => {
  if (role === 'principal') return 'ok'
  if (role === 'admin') return 'info'
  if (role === 'director') return 'warn'
  if (role === 'cell') return 'info'
  return ''
}

function DistrictChecks({ value, onChange }) {
  const list = Array.isArray(value) ? value : []
  return (
    <div className="check-field">
      <div className="check-grid">
        {DISTRICTS.map((d) => (
          <label key={d} className="check-line">
            <input
              type="checkbox"
              checked={list.includes(d)}
              onChange={(e) => onChange(e.target.checked ? [...list, d] : list.filter((x) => x !== d))}
            />
            <span>{d}</span>
          </label>
        ))}
      </div>
      <div className="row" style={{ marginTop: 6 }}>
        <button type="button" className="btn sm" onClick={() => onChange(DISTRICTS.slice())}>Tous les districts</button>
        <button type="button" className="btn sm" onClick={() => onChange([])}>Aucun</button>
      </div>
    </div>
  )
}

function SchoolSelect({ schools, value, onChange }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">— Choisir une école —</option>
      {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  )
}

function BureauSelect({ value, onChange }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">— Choisir un bureau —</option>
      {BUREAUX.map((b) => <option key={b} value={b}>{BUREAU_LABEL[b]}</option>)}
    </select>
  )
}

export default function UsersView() {
  const { db, session, updateDB, toast } = useApp()
  const [form, setForm] = useState(blank)
  const [modal, setModal] = useState(null)
  const [q, setQ] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [duplicateToRemove, setDuplicateToRemove] = useState(null)

  const allowed = creatableRoles(session.role)

  if (!canManageUsers(session)) {
    return <div className="card"><div className="empty">Cette section est réservée aux administrateurs principaux.</div></div>
  }

  const wantsSchool = form.role === 'director' || form.role === 'operator'
  const wantsCell = form.role === 'cell'
  const wantsBureau = form.role === 'principal'

  const payloadFor = (f) => {
    const schoolId = (f.role === 'director' || f.role === 'operator') ? f.schoolId : null
    const cellId = f.role === 'cell' ? f.cellId : null
    const districts = f.role === 'admin' ? DISTRICTS.filter((d) => f.districts.includes(d)) : []
    const scope = f.role === 'admin'
      ? (districts.length === DISTRICTS.length ? 'all' : districts.map((d) => `district:${d}`).join('|'))
      : f.role === 'cell' ? (cellId ? `cell:${cellId}` : '')
      : (schoolId || 'all')
    return {
      name: f.name.trim() || f.email.trim().toLowerCase(),
      email: f.email.trim().toLowerCase(),
      phone: f.phone.trim(),
      genre: f.genre === 'F' ? 'F' : 'M',
      role: f.role,
      schoolId,
      cellId,
      districts,
      scope,
      bureau: f.role === 'principal' ? normalizeBureau(f.bureau) : '',
    }
  }

  const validate = (f, editingId, currentRole) => {
    const mail = f.email.trim().toLowerCase()
    if (!mail) { toast('Email obligatoire', 'err'); return false }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) { toast('Adresse email invalide', 'err'); return false }
    if (!isPhone(f.phone)) { toast('Numéro de téléphone invalide (9 à 15 chiffres)', 'err'); return false }
    if (!editingId && !f.password) { toast('Mot de passe obligatoire', 'err'); return false }
    if (!allowed.includes(f.role) && !(editingId && f.role === currentRole)) {
      toast('Rôle non autorisé', 'err'); return false
    }
    if (db.users.some((u) => u.id !== editingId && (u.email || u.username || '').toLowerCase() === mail)) {
      toast('Email déjà utilisé', 'err'); return false
    }
    const school = f.role === 'director' || f.role === 'operator'
    if (school && !db.schools.some((s) => s.id === f.schoolId)) {
      toast('Sélectionnez l’école rattachée', 'err'); return false
    }
    if (f.role === 'cell' && !db.cells?.some((c) => c.id === f.cellId)) {
      toast('Sélectionnez la cellule CAP rattachée', 'err'); return false
    }
    if (f.role === 'admin' && !f.districts.length) {
      toast('Sélectionnez au moins un district', 'err'); return false
    }
    if (f.role === 'principal' && !normalizeBureau(f.bureau)) {
      toast('Sélectionnez le bureau de l’administrateur principal', 'err'); return false
    }
    return true
  }

  const add = async () => {
    if (!validate(form, null)) return
    const payload = payloadFor(form)
    const hashed = await hashPassword(form.password)
    updateDB((d) => d.users.push({ id: uid(), password: hashed, ...payload }), {
      action: 'account.create',
      detail: `${payload.name || payload.email} · ${ROLE_LABEL[payload.role] || payload.role}`,
    })
    setForm(blank)
    toast('Accès créé', 'ok')
  }

  const openEdit = (user) => {
    const u = normalizeUser(user)
    setForm({
      name: u.name || '',
      email: u.email || u.username || '',
      phone: u.phone || '',
      genre: u.genre || 'M',
      password: '',
      role: u.role,
      schoolId: u.schoolId || '',
      cellId: u.cellId || userCellId(u) || '',
      districts: u.districts || [],
      bureau: u.bureau || '',
    })
    setModal({ kind: 'edit', id: user.id })
  }

  const saveEdit = async () => {
    const editingId = modal.id
    const current = db.users.find((x) => x.id === editingId)
    if (!current) return false
    if (!validate(form, editingId, normalizeUser(current).role)) return false
    if (editingId === session.userId && form.role !== current.role) {
      toast('Vous ne pouvez pas modifier votre propre rôle', 'err'); return false
    }
    if (editingId === session.userId && normalizeBureau(form.bureau) !== (session.bureau || '')) {
      toast('Vous ne pouvez pas modifier votre propre bureau', 'err'); return false
    }
    const hashed = form.password ? await hashPassword(form.password) : null
    const payload = payloadFor(form)
    updateDB((d) => {
      const u = d.users.find((x) => x.id === editingId)
      if (!u) return
      Object.assign(u, payload)
      if (hashed) u.password = hashed
      delete u.username
    }, {
      action: 'account.update',
      detail: `${payload.name || payload.email} · ${ROLE_LABEL[payload.role] || payload.role}`,
    })
    toast('Accès mis à jour', 'ok')
  }

  const remove = () => {
    if (modal.id === session.userId) { toast('Vous ne pouvez pas supprimer votre propre compte', 'err'); return false }
    const removed = db.users.find((x) => x.id === modal.id)
    updateDB((d) => { d.users = d.users.filter((x) => x.id !== modal.id) }, {
      action: 'account.delete',
      detail: removed
        ? `${removed.name || removed.email || removed.id} · ${ROLE_LABEL[normalizeUser(removed).role] || normalizeUser(removed).role}`
        : 'Compte supprimé',
    })
    toast('Compte supprimé', 'ok')
  }

  const scopeLabel = (user) => {
    const u = normalizeUser(user)
    const suffix = u.bureau === 'bexco' ? ' · accès limité' : ''
    if (u.role === 'principal') {
      const bureau = u.bureau ? BUREAU_LABEL[u.bureau] || u.bureau : 'non défini'
      return `Bureau ${bureau} · Tous les districts${suffix}`
    }
    if (u.role === 'admin') {
      const districts = userDistricts(u)
      if (!districts.length || districts.length === DISTRICTS.length) return `Tous les districts${suffix}`
      return districts.join(' · ') + suffix
    }
    if (u.role === 'director' || u.role === 'operator') {
      return schoolById(db, u.schoolId)?.name || 'École non définie'
    }
    if (u.role === 'cell') {
      const cell = (db.cells || []).find((c) => c.id === (u.cellId || userCellId(u)))
      return cell ? cell.name : 'Cellule non définie'
    }
    return '—'
  }

  const roleOf = (user) => normalizeUser(user).role

  const qn = q.trim().toLowerCase()
  const filtered = db.users.filter((u) => {
    if (roleFilter && roleOf(u) !== roleFilter) return false
    if (qn) {
      const hay = `${u.name || ''} ${u.email || u.username || ''} ${u.phone || ''} ${scopeLabel(u)}`.toLowerCase()
      if (!hay.includes(qn)) return false
    }
    return true
  })

  // Séparation comptes / candidats : on repère uniquement les noms de
  // candidats identiques à un compte (souvent ajoutés par erreur à l'import).
  const isSuper = session.role === 'super'
  const accountIndex = new Map()
  db.users.forEach((user) => {
    const key = normalizeName(user.name)
    if (key && !accountIndex.has(key)) accountIndex.set(key, normalizeUser(user))
  })
  const candidateDuplicates = []
  Object.entries(db.students || {}).forEach(([sid, list]) => {
    (list || []).forEach((student) => {
      const key = normalizeName(studentDisplayName(student))
      const match = key ? accountIndex.get(key) : null
      if (match) candidateDuplicates.push({ sid, student, match })
    })
  })
  const roleCounts = { principal: 0, admin: 0, director: 0, operator: 0 }
  db.users.forEach((user) => {
    const role = normalizeUser(user).role
    if (roleCounts[role] !== undefined) roleCounts[role] += 1
  })
  const totalCandidates = Object.values(db.students || {})
    .reduce((n, list) => n + (Array.isArray(list) ? list.length : 0), 0)

  const exportDuplicates = () => {
    downloadFile('comptes_presents_dans_candidats.csv', toCSV([
      ['Candidat', 'Ecole', 'Date de naissance', 'Compte', 'Role'],
      ...candidateDuplicates.map(({ sid, student, match }) => [
        studentDisplayName(student),
        schoolById(db, sid)?.name || sid,
        student.naissance || '',
        match.name || '',
        ROLE_LABEL[match.role] || match.role,
      ]),
    ]), 'text/csv;charset=utf-8')
  }

  const removeDuplicate = () => {
    if (!duplicateToRemove) return
    const { sid, student, match } = duplicateToRemove
    updateDB((d) => {
      d.students[sid] = (d.students[sid] || []).filter((x) => x.id !== student.id)
    }, {
      action: 'account.cleanup',
      detail: `Candidat ${studentDisplayName(student)} retiré de ${schoolById(db, sid)?.name || sid} — nom identique au compte ${match?.name || ''}`,
    })
    toast('Retiré de la liste des candidats — le compte reste actif', 'ok')
    setDuplicateToRemove(null)
  }

  const exportCSV = () => {
    downloadFile('utilisateurs.csv', toCSV([
      ['Nom', 'Email', 'Telephone', 'Genre', 'Role', 'Ecole', 'Districts', 'Bureau', 'Identifiant'],
      ...db.users.map((user) => {
        const u = normalizeUser(user)
        const cell = u.cellId ? (db.cells || []).find((c) => c.id === u.cellId) : null
        return [
          u.name || '', u.email || '', u.phone || '', u.genre === 'F' ? 'F' : 'M', ROLE_LABEL[u.role] || u.role,
          u.schoolId ? schoolById(db, u.schoolId)?.name || '' : (cell ? cell.name : ''),
          userDistricts(u).join('|'), u.bureau ? (BUREAU_LABEL[u.bureau] || u.bureau) : '', u.id,
        ]
      }),
    ]), 'text/csv;charset=utf-8')
  }

  const templateCSV = () => {
    downloadFile('modele_import_utilisateurs.csv', toCSV([
      ['Nom', 'Email', 'Telephone', 'Genre', 'Role', 'Ecole', 'Districts', 'MotDePasse', 'Bureau'],
      ['Awa FALL', 'awa.fall@education.sn', '77 123 45 67', 'F', 'Directeur d’école', 'EE LIBERTE 1', '', 'admin2026', ''],
      ['Moussa BA', 'moussa.ba@education.sn', '76 234 56 78', 'M', 'Administrateur', '', 'HLM|HANN BEL AIR', 'admin2026', ''],
      ['Ndiaye SOW', 'ndiaye.sow@education.sn', '70 345 67 89', 'F', 'Opérateur de saisie', 'EE LIBERTE 6A', '', 'admin2026', ''],
      ['Fatou DIALLO', 'fatou.diallo@education.sn', '78 111 22 33', 'F', 'Administrateur principal', '', '', 'admin2026', 'bexco'],
    ]), 'text/csv;charset=utf-8')
  }

  const splitLine = (line) => {
    const delimiter = line.includes(';') ? ';' : (line.includes('\t') ? '\t' : ',')
    const out = []
    let current = ''
    let quoted = false
    for (let i = 0; i < line.length; i += 1) {
      const c = line[i]
      if (c === '"') {
        if (quoted && line[i + 1] === '"') { current += '"'; i += 1 }
        else quoted = !quoted
      } else if (c === delimiter && !quoted) {
        out.push(current.trim()); current = ''
      } else current += c
    }
    out.push(current.trim())
    return out
  }

  const importCSV = async (text) => {
    const lines = String(text).replace(/^\ufeff/, '').split(/\r?\n/).filter((l) => l.trim())
    if (!lines.length) { toast('Fichier vide', 'err'); return }
    const first = splitLine(lines[0])
    const hasHeader = /^(nom|name)$/i.test(first[0] || '') || /email/i.test(first[1] || '')
    const header = hasHeader ? first.map((h) => String(h || '').trim().toLowerCase()) : []
    const hasGenre = header.includes('genre') || header.includes('sexe')
    const hasLegacyRestricted = !header.includes('bureau')
      && header.some((h) => ['acces restreint', 'accesrestreint', 'restricted'].includes(h))
    const rows = lines.slice(hasHeader ? 1 : 0)
    const known = new Set(db.users.map((u) => (u.email || u.username || '').toLowerCase()))
    const created = []
    const errors = []

    for (let i = 0; i < rows.length; i += 1) {
      const lineNo = i + (hasHeader ? 2 : 1)
      const p = splitLine(rows[i])
      if (!p.some(Boolean)) continue
      const [name, email, phone, genreRaw, roleRaw, schoolRaw, districtsRaw, password, bureauRaw] = hasGenre
        ? p
        : [p[0], p[1], p[2], 'M', p[3], p[4], p[5], p[6], p[7]]
      const mail = String(email || '').trim().toLowerCase()
      const role = parseRole(roleRaw)
      const genre = String(genreRaw || '').trim().toUpperCase() === 'F' ? 'F' : 'M'
      if (!String(name || '').trim()) { errors.push(`ligne ${lineNo} : nom manquant`); continue }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) { errors.push(`ligne ${lineNo} : email invalide`); continue }
      if (known.has(mail)) { errors.push(`ligne ${lineNo} : email déjà utilisé`); continue }
      if (!isPhone(phone)) { errors.push(`ligne ${lineNo} : téléphone invalide`); continue }
      if (!role || !allowed.includes(role)) { errors.push(`ligne ${lineNo} : rôle inconnu ou non autorisé`); continue }

      let schoolId = null
      if (role === 'director' || role === 'operator') {
        const wanted = String(schoolRaw || '').trim().toLowerCase()
        const found = db.schools.find((s) => s.id === String(schoolRaw || '').trim() || s.name.trim().toLowerCase() === wanted)
        if (!found) { errors.push(`ligne ${lineNo} : école introuvable`); continue }
        schoolId = found.id
      }

      let districts = []
      if (role === 'admin') {
        districts = parseDistricts(districtsRaw)
        if (!districts.length) { errors.push(`ligne ${lineNo} : districts manquants`); continue }
      }

      const scope = role === 'admin'
        ? (districts.length === DISTRICTS.length ? 'all' : districts.map((d) => `district:${d}`).join('|'))
        : (schoolId || 'all')
      const pass = String(password || '').trim() || 'admin2026'
      const restrictedFlag = ['1', 'oui', 'yes', 'true', 'vrai']
        .includes(String(bureauRaw || '').trim().toLowerCase())
      const bureau = hasLegacyRestricted
        ? (restrictedFlag ? 'bexco' : '')
        : normalizeBureau(bureauRaw)
      if (role === 'principal' && !bureau) {
        errors.push(`ligne ${lineNo} : bureau manquant (ief, sg, inspecteurs, bexco, suivi-évaluation)`); continue
      }
      created.push({
        id: uid(),
        name: String(name).trim(),
        email: mail,
        phone: String(phone).trim(),
        genre,
        role,
        schoolId,
        districts,
        scope,
        bureau: role === 'principal' ? bureau : '',
        password: await hashPassword(pass),
      })
      known.add(mail)
    }

    if (created.length) updateDB((d) => d.users.push(...created), {
      action: 'account.import',
      detail: `${created.length} compte(s) importé(s) par fichier CSV`,
    })
    if (created.length) toast(`${created.length} compte(s) importé(s) — mot de passe « admin2026 » si la colonne est vide`, 'ok')
    if (errors.length) toast(`${errors.length} ligne(s) ignorée(s) : ${errors.slice(0, 2).join(' • ')}`, 'err')
    if (!created.length && !errors.length) toast('Aucun compte à importer', 'warn')
  }

  const target = modal?.kind === 'edit' ? db.users.find((u) => u.id === modal.id) : null
  const editRoles = target
    ? Array.from(new Set([...allowed, normalizeUser(target).role])).filter((r) => r !== 'super' && ROLE_OPTIONS[r])
    : allowed

  return (
    <>
      <h1>Utilisateurs</h1>
      <p className="sub">
        Un directeur et son opérateur gèrent une seule école. Un administrateur pilote les districts
        cochés. L’administrateur principal voit tous les districts et son accès dépend de son bureau :
        le bureau <b>BEXCO</b> ne voit que le tableau de bord, les synthèses, les écoles et la supervision,
        en lecture seule ; les autres bureaux gardent l’accès complet.
      </p>

      <Card
        title="Créer un accès"
        actions={
          <>
            <button className="btn" onClick={templateCSV}>⬇ Modèle CSV</button>
            <FileButton label="⬆ Importer des comptes" accept=".csv,text/csv" onFile={importCSV} />
          </>
        }
      >
        <div className="grid-4 form-row">
          <label className="field"><span>Nom complet</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Prénom et nom" /></label>
          <label className="field"><span>Email professionnel</span><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="prenom.nom@education.sn" /></label>
          <label className="field"><span>Téléphone</span><input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="77 123 45 67" /></label>
          <label className="field">
            <span>Genre</span>
            <select value={form.genre} onChange={(e) => setForm({ ...form, genre: e.target.value })}>
              <option value="M">Homme</option>
              <option value="F">Femme</option>
            </select>
          </label>
          <label className="field"><span>Mot de passe</span><input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Mot de passe initial" /></label>
          <label className="field">
            <span>Rôle</span>
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value, schoolId: '', cellId: '', districts: [], bureau: '' })}>
              {allowed.map((role) => <option key={role} value={role}>{ROLE_OPTIONS[role]}</option>)}
            </select>
          </label>
          {wantsBureau && (
            <label className="field"><span>Bureau</span>
              <BureauSelect value={form.bureau} onChange={(v) => setForm({ ...form, bureau: v })} />
            </label>
          )}
          {wantsSchool ? (
            <label className="field"><span>École rattachée</span>
              <SchoolSelect schools={db.schools} value={form.schoolId} onChange={(v) => setForm({ ...form, schoolId: v })} />
            </label>
          ) : wantsCell ? (
            <label className="field"><span>Cellule CAP rattachée</span>
              <select value={form.cellId} onChange={(e) => setForm({ ...form, cellId: e.target.value })}>
                <option value="">— Choisir une cellule —</option>
                {(db.cells || []).map((c) => <option key={c.id} value={c.id}>{c.name}{c.district ? ` — ${c.district}` : ''}</option>)}
              </select>
            </label>
          ) : form.role === 'admin' ? (
            <div className="field" style={{ gridColumn: 'span 2' }}>
              <span>Districts pilotés</span>
              <DistrictChecks value={form.districts} onChange={(v) => setForm({ ...form, districts: v })} />
            </div>
          ) : null}
          <label className="field"><span>&nbsp;</span><button className="btn primary" onClick={add}>+ Créer l’accès</button></label>
        </div>
        <p className="mini">
          Le numéro de téléphone est obligatoire : il sert à joindre le directeur, l’opérateur ou
          l’administrateur. Le bureau est obligatoire pour un administrateur principal. Pour un import,
          séparez plusieurs districts par <code>|</code>.
        </p>
      </Card>

      {isSuper && (
        <Card
          title="Séparation comptes / candidats"
          icon="bx-shield-quarter"
          tone="teal"
          actions={<button className="btn" onClick={exportDuplicates}>⬇ Export CSV</button>}
        >
          <p className="mini" style={{ marginTop: 0 }}>
            Les comptes utilisateurs et les candidats sont deux listes distinctes : un compte ne doit
            jamais figurer dans la liste des candidats. Cette vérification repère les noms identiques.
          </p>
          <div className="grid-4" style={{ marginBottom: 10 }}>
            <Kpi label="Administrateurs principaux" value={roleCounts.principal} tone="indigo" icon="bx-user" />
            <Kpi label="Administrateurs" value={roleCounts.admin} tone="blue" icon="bx-user-circle" />
            <Kpi label="Directeurs d’école" value={roleCounts.director} tone="amber" icon="bx-buildings" />
            <Kpi label="Opérateurs de saisie" value={roleCounts.operator} tone="teal" icon="bx-user-check" />
          </div>
          <p className="mini" style={{ marginBottom: 10 }}>
            <b>{db.users.length}</b> compte(s) au total · <b>{totalCandidates}</b> candidat(s) inscrit(s).
          </p>
          {candidateDuplicates.length ? (
            <>
              <p className="note warn">
                {candidateDuplicates.length} candidat(s) portent le même nom qu’un compte. S’il s’agit
                du personnel, retirez-le de la liste des candidats ci-dessous.
              </p>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Candidat</th>
                      <th>École</th>
                      <th>Naissance</th>
                      <th>Compte correspondant</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {candidateDuplicates.map(({ sid, student, match }, i) => (
                      <tr key={`${sid}-${student.id}`}>
                        <td className="mini">{i + 1}</td>
                        <td><b>{studentDisplayName(student)}</b></td>
                        <td>{schoolById(db, sid)?.name || sid}</td>
                        <td>{student.naissance || '—'}</td>
                        <td>
                          {match.name || '—'}{' '}
                          <Badge tone={roleTone(match.role)}>{ROLE_LABEL[match.role] || match.role}</Badge>
                        </td>
                        <td className="nowrap">
                          <button className="btn sm danger" onClick={() => setDuplicateToRemove({ sid, student, match })}>
                            Retirer des candidats
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="note ok">Aucun nom de compte ne figure dans la liste des candidats.</div>
          )}
        </Card>
      )}

      <Card
        title={`Comptes existants (${filtered.length}/${db.users.length})`}
        actions={<button className="btn" onClick={exportCSV}>⬇ Export CSV</button>}
      >
        <div className="grid-4 form-row" style={{ marginBottom: 10 }}>
          <label className="field"><span>Recherche</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, email, téléphone, école, district..." /></label>
          <label className="field"><span>Rôle</span>
            <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
              <option value="">Tous</option>
              {Object.keys(ROLE_LABEL).filter((r) => r !== 'super').map((r) => (
                <option key={r} value={r}>{ROLE_LABEL[r]}</option>
              ))}
            </select>
          </label>
        </div>
        {filtered.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Utilisateur</th><th>Rôle</th><th>Périmètre</th><th /></tr></thead>
              <tbody>
                {filtered.map((user) => {
                  const role = roleOf(user)
                  return (
                    <tr key={user.id}>
                      <td>
                        <b>{user.name || '—'}</b>
                        <br /><span className="mini">{user.email || user.username}</span>
                        <br /><span className="mini">{user.phone || 'Téléphone non renseigné'}</span>
                      </td>
                      <td><span className={`badge ${roleTone(role)}`}>{ROLE_LABEL[role] || role}</span></td>
                      <td>{scopeLabel(user)}</td>
                      <td className="nowrap">
                        <button className="btn sm" title="Modifier" onClick={() => openEdit(user)}>✎</button>{' '}
                        <button className="btn sm danger" title="Supprimer" onClick={() => setModal({ kind: 'delete', id: user.id })}>🗑</button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : <div className="empty">Aucun compte créé.</div>}
      </Card>

      {modal?.kind === 'edit' && target && (
        <Modal title="Modifier l’accès" onClose={() => setModal(null)} onConfirm={saveEdit}>
          <div className="grid-2">
            <label className="field"><span>Nom</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label className="field"><span>Téléphone</span><input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
          </div>
          <div className="grid-2">
            <label className="field"><span>Email</span><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
            <label className="field"><span>Genre</span>
              <select value={form.genre || 'M'} onChange={(e) => setForm({ ...form, genre: e.target.value })}>
                <option value="M">Homme</option>
                <option value="F">Femme</option>
              </select>
            </label>
          </div>
          <label className="field"><span>Mot de passe (laisser vide pour conserver)</span><input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Inchangé si vide" /></label>
          <label className="field"><span>Rôle</span>
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value, schoolId: '', cellId: '', districts: [], bureau: '' })}>
              {editRoles.map((role) => <option key={role} value={role}>{ROLE_OPTIONS[role]}</option>)}
            </select>
          </label>
          {wantsBureau && (
            <label className="field"><span>Bureau</span>
              <BureauSelect value={form.bureau} onChange={(v) => setForm({ ...form, bureau: v })} />
            </label>
          )}
          {wantsSchool ? (
            <label className="field"><span>École rattachée</span>
              <SchoolSelect schools={db.schools} value={form.schoolId} onChange={(v) => setForm({ ...form, schoolId: v })} />
            </label>
          ) : wantsCell ? (
            <label className="field"><span>Cellule CAP rattachée</span>
              <select value={form.cellId} onChange={(e) => setForm({ ...form, cellId: e.target.value })}>
                <option value="">— Choisir une cellule —</option>
                {(db.cells || []).map((c) => <option key={c.id} value={c.id}>{c.name}{c.district ? ` — ${c.district}` : ''}</option>)}
              </select>
            </label>
          ) : form.role === 'admin' ? (
            <div className="field">
              <span>Districts pilotés</span>
              <DistrictChecks value={form.districts} onChange={(v) => setForm({ ...form, districts: v })} />
            </div>
          ) : null}
        </Modal>
      )}
      {modal?.kind === 'delete' && (
        <Modal title="Supprimer l’accès" onClose={() => setModal(null)} onConfirm={remove} confirmLabel="Supprimer">
          <p>Supprimer ce compte ? L’utilisateur ne pourra plus se connecter.</p>
        </Modal>
      )}
      {duplicateToRemove && (
        <Modal
          title="Retirer de la liste des candidats"
          onClose={() => setDuplicateToRemove(null)}
          onConfirm={removeDuplicate}
          confirmLabel="Retirer"
        >
          <p>
            <b>{studentDisplayName(duplicateToRemove.student)}</b> figure à la fois comme candidat et
            comme compte utilisateur ({ROLE_LABEL[duplicateToRemove.match.role] || duplicateToRemove.match.role}).
          </p>
          <p className="mini">
            Le retrait ne supprime pas le compte. Les notes éventuellement saisies restent archivées.
          </p>
        </Modal>
      )}
    </>
  )
}
