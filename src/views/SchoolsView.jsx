import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { Badge, Card, FileButton, Kpi, Modal } from '../components/ui'
import { DISTRICTS, MONTHS, SCHOOLS_40, TESTS, schoolSeedId } from '../lib/constants'
import { uid, toCSV, downloadFile, studentDisplayName } from '../lib/utils'
import { band, genderCounts, recScore, schoolMonthAvg, studentsOf, testData, testStats, visibleSchools } from '../lib/compute'
import { canManageSchools, isGlobalRole } from '../lib/access'
import StudentsView from './StudentsView'

const empty = { name: '', district: '', director: '' }

const directorOf = (db, schoolId) => {
  const user = db.users.find((u) => u.role === 'director' && (u.schoolId === schoolId || u.scope === schoolId))
  return user || null
}

const operatorOf = (db, schoolId) => {
  const user = db.users.find((u) => u.role === 'operator' && (u.schoolId === schoolId || u.scope === schoolId))
  return user || null
}

function SchoolPeek({ db, school, month, onClose, onOpenSynthesis, onOpenSupervision, onOpenStudents }) {
  const students = studentsOf(db, school.id)
  const genders = genderCounts(students)
  const monthAvg = schoolMonthAvg(db, school.id, month)
  const gt = testStats(db, school.id, month, 'S4')
  const director = directorOf(db, school.id)
  const operator = operatorOf(db, school.id)

  const studentAverage = (student) => {
    let sum = 0
    let n = 0
    MONTHS.forEach((m) => TESTS.forEach((t) => {
      const score = recScore(testData(db, school.id, m, t.k)[student.id], t.k)
      if (score.complete) { sum += score.pct; n += 1 }
    }))
    return n ? Math.round(sum / n) : null
  }

  return (
    <Modal title={`École — ${school.name}`} onClose={onClose} onConfirm={() => onOpenSynthesis(school.id)} confirmLabel="Ouvrir la synthèse">
      <p className="mini" style={{ marginTop: 0 }}>
        {school.district ?? school.zone ?? 'District non renseigné'}
        {school.director ? ` · Directeur : ${school.director}` : ''}
      </p>

      <div className="grid-4" style={{ marginBottom: 14 }}>
        <Kpi label="Élèves" value={students.length} hint={`F: ${genders.F} · M: ${genders.M}`} />
        <Kpi label={`Moyenne ${month}`} value={`${monthAvg} %`} hint={monthAvg ? band(db, monthAvg).label : '—'} />
        <Kpi label="Grand Test" value={gt.scored ? `${gt.avg} %` : '—'} hint={`${gt.done}/${gt.total} notés`} />
        <Kpi label="Comptes de l’école" value={(director ? 1 : 0) + (operator ? 1 : 0)} hint="Directeur + opérateur" />
      </div>

      <div className="note">
        <b>Directeur :</b> {director ? `${director.name} · ${director.phone || 'téléphone non renseigné'}` : school.director || 'non défini'}
        <br />
        <b>Opérateur de saisie :</b> {operator ? `${operator.name} · ${operator.phone || 'téléphone non renseigné'}` : 'non défini'}
      </div>

      {students.length ? (
        <div className="table-wrap" style={{ maxHeight: '34vh' }}>
          <table>
            <thead><tr><th>Élève</th><th>Genre</th><th className="num">Moyenne cumulée</th><th>Palier</th></tr></thead>
            <tbody>
              {students.map((student) => {
                const avg = studentAverage(student)
                const level = avg === null ? null : band(db, avg)
                return (
                  <tr key={student.id}>
                    <td><b>{studentDisplayName(student)}</b></td>
                    <td>{student.genre === 'M' ? 'M' : student.genre === 'F' ? 'F' : '—'}</td>
                    <td className="num">{avg === null ? '—' : `${avg} %`}</td>
                    <td>{level ? <span className={`badge ${level.cls}`}>{level.label}</span> : <span className="mini">Aucune note</span>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : <div className="empty">Aucun élève enregistré dans cette école.</div>}

      <div className="row" style={{ marginTop: 12 }}>
        {onOpenStudents && <button className="btn primary" onClick={() => onOpenStudents(school.id)}>👥 Gérer les élèves</button>}
        <button className="btn" onClick={() => onOpenSupervision(school.id)}>✅ Voir la supervision de l’école</button>
      </div>
    </Modal>
  )
}

export default function SchoolsView() {
  const { db, session, updateDB, toast, ui, setUI, setView } = useApp()
  const [form, setForm] = useState(empty)
  const [modal, setModal] = useState(null)
  const [peek, setPeek] = useState(null)
  const [studentsFor, setStudentsFor] = useState(null)
  const [q, setQ] = useState('')
  const [district, setDistrict] = useState('')
  const [dragOver, setDragOver] = useState(null)
  const [staffFilter, setStaffFilter] = useState('both')

  if (!isGlobalRole(session.role)) {
    return <div className="card"><div className="empty">Cette section est réservée aux administrateurs.</div></div>
  }

  const canManage = canManageSchools(session)
  const schools = visibleSchools(db, session)
  const districtOptions = Array.from(new Set(schools.map((s) => s.district ?? s.zone).filter(Boolean)))

  const add = () => {
    if (!canManage) return
    if (!form.name.trim()) { toast('Le nom de l’école est obligatoire', 'err'); return }
    updateDB((d) => d.schools.push({ id: uid(), name: form.name.trim(), district: form.district.trim(), director: form.director.trim() }), {
      action: 'school.create',
      detail: `${form.name.trim()} · ${form.district.trim() || 'district non défini'}`,
    })
    setForm(empty)
    toast('École ajoutée', 'ok')
  }

  const openEdit = (school) => {
    if (!canManage) return
    setForm({ name: school.name, district: school.district ?? school.zone ?? '', director: school.director || '' })
    setModal({ kind: 'edit', id: school.id })
  }

  const saveEdit = () => {
    if (!form.name.trim()) { toast('Le nom est obligatoire', 'err'); return false }
    updateDB((d) => {
      const s = d.schools.find((x) => x.id === modal.id)
      if (s) { Object.assign(s, { name: form.name.trim(), district: form.district.trim(), director: form.director.trim() }); delete s.zone }
    }, {
      action: 'school.update',
      detail: `${form.name.trim()} · ${form.district.trim() || 'district non défini'}`,
    })
    toast('École mise à jour', 'ok')
  }

  const remove = () => {
    const removed = db.schools.find((x) => x.id === modal.id)
    updateDB((d) => {
      const id = modal.id
      d.schools = d.schools.filter((x) => x.id !== id)
      delete d.students[id]
      delete d.grades[id]
      delete d.locks[id]
      d.users = d.users.filter((u) => u.schoolId !== id)
    }, {
      action: 'school.delete',
      detail: `${removed?.name || modal.id} · élèves, notes et comptes rattachés supprimés`,
    })
    toast('École supprimée', 'ok')
  }

  const init40 = () => {
    if (!canManage) return
    let added = 0
    updateDB((d) => {
      SCHOOLS_40.forEach(([name, districtName], i) => {
        if (!d.schools.some((s) => s.name.trim().toLowerCase() === name.toLowerCase())) {
          d.schools.push({ id: schoolSeedId(i), name, district: districtName, director: '' })
          added += 1
        }
      })
    }, {
      action: 'school.init',
      detail: `${added} école(s) réelle(s) ajoutée(s)`,
    })
    toast(added ? `${added} école(s) réelle(s) ajoutée(s)` : 'Les 40 écoles sont déjà enregistrées', added ? 'ok' : 'warn')
  }

  const exportCSV = () => {
    downloadFile('ecoles_cm2.csv', toCSV([
      ['Nom', 'District', 'Directeur', 'ID'],
      ...schools.map((s) => [s.name, s.district ?? s.zone ?? '', s.director, s.id]),
    ]), 'text/csv;charset=utf-8')
  }

  const importCSV = (text) => {
    if (!canManage) return
    const lines = String(text).replace(/^\ufeff/, '').split(/\r?\n/).filter((l) => l.trim())
    const start = /^(nom|name)$/i.test(lines[0]?.split(';')[0].trim() || '') ? 1 : 0
    const existing = new Set(db.schools.map((s) => s.name.toLowerCase()))
    const toAdd = []
    lines.slice(start).forEach((line) => {
      const p = line.split(';').map((x) => x.trim())
      if (!p[0] || existing.has(p[0].toLowerCase())) return
      existing.add(p[0].toLowerCase())
      toAdd.push({ id: uid(), name: p[0], district: p[1] || '', director: p[2] || '' })
    })
    if (toAdd.length) updateDB((d) => { d.schools.push(...toAdd) }, {
      action: 'school.import',
      detail: `${toAdd.length} école(s) importée(s) par fichier CSV`,
    })
    toast(`${toAdd.length} école(s) importée(s)`, 'ok')
  }

  const openSynthesis = (schoolId) => {
    setUI({ ...ui, synSchool: schoolId, synTab: 'school' })
    setPeek(null)
    setView('syntheses')
  }

  const openSupervision = (schoolId) => {
    setUI({ ...ui, supSchool: schoolId || null })
    setPeek(null)
    setView('supervision')
  }

  const moveSchoolToDistrict = (schoolId, targetDistrict) => {
    if (!canManage) return
    const school = db.schools.find((s) => s.id === schoolId)
    if (!school) return
    const current = school.district ?? school.zone ?? ''
    if (current === targetDistrict) return
    updateDB((d) => {
      const s = d.schools.find((x) => x.id === schoolId)
      if (s) { s.district = targetDistrict; delete s.zone }
    }, {
      action: 'school.move',
      detail: `${school.name} → ${targetDistrict || 'Non affecté'}`,
    })
    toast(`${school.name} → ${targetDistrict || 'Non affecté'}`, 'ok')
  }

  const onDragStartSchool = (e, schoolId) => {
    if (!canManage) return
    e.dataTransfer.setData('text/plain', schoolId)
    e.dataTransfer.effectAllowed = 'move'
  }
  const onDropDistrict = (e, targetDistrict) => {
    e.preventDefault()
    setDragOver(null)
    if (!canManage) return
    const schoolId = e.dataTransfer.getData('text/plain')
    if (schoolId) moveSchoolToDistrict(schoolId, targetDistrict)
  }

  const target = modal?.kind === 'edit' ? db.schools.find((s) => s.id === modal.id) : null
  const peeked = peek ? db.schools.find((s) => s.id === peek) : null
  const qn = q.trim().toLowerCase()
  const filtered = schools.filter((s) => {
    if (district && (s.district ?? s.zone ?? '') !== district) return false
    if (qn && !s.name.toLowerCase().includes(qn)) return false
    return true
  })

  // Répertoire du superadmin : couverture des écoles en comptes directeur et
  // opérateur de saisie. Les comptes sont les utilisateurs rattachés à l'école.
  const isSuper = session.role === 'super'
  const staffed = schools.map((s) => ({
    school: s,
    director: directorOf(db, s.id),
    operator: operatorOf(db, s.id),
  }))
  const missingBoth = staffed.filter((r) => !r.director && !r.operator)
  const missingDirector = staffed.filter((r) => !r.director)
  const missingOperator = staffed.filter((r) => !r.operator)
  const missingAny = staffed.filter((r) => !r.director || !r.operator)
  const missingSource = staffFilter === 'director'
    ? missingDirector
    : staffFilter === 'operator'
      ? missingOperator
      : staffFilter === 'any'
        ? missingAny
        : missingBoth
  const missingList = missingSource.slice().sort((a, b) => {
    const da = a.school.district ?? a.school.zone ?? ''
    const dbDist = b.school.district ?? b.school.zone ?? ''
    return da.localeCompare(dbDist, 'fr') || a.school.name.localeCompare(b.school.name, 'fr')
  })
  const directorAccounts = db.users.filter((u) => u.role === 'director')
  const operatorAccounts = db.users.filter((u) => u.role === 'operator')
  const linkedDirectors = staffed.filter((r) => r.director).length
  const linkedOperators = staffed.filter((r) => r.operator).length

  const exportMissing = () => {
    downloadFile('ecoles_sans_encadrement.csv', toCSV([
      ['Nom', 'District', 'Directeur', 'Operateur de saisie', 'Manque'],
      ...missingList.map(({ school, director, operator }) => [
        school.name,
        school.district ?? school.zone ?? '',
        director ? director.name : '',
        operator ? operator.name : '',
        !director && !operator ? 'Directeur + operateur' : !director ? 'Directeur' : 'Operateur',
      ]),
    ]), 'text/csv;charset=utf-8')
  }

  return (
    <>
      <h1>Écoles</h1>
      <p className="sub">
        {canManage
          ? 'Créez et administrez les écoles du dispositif. Vous pouvez entrer dans chaque école pour consulter sa vie pédagogique.'
          : 'Les écoles de vos districts. Ouvrez une école pour consulter ses élèves, ses notes et sa synthèse.'}
      </p>

      <Card title="Répartition par district — glisser-déposer" icon="bx-move" tone="indigo">
        <p className="mini" style={{ marginTop: 0 }}>
          {canManage ? 'Glissez une école et déposez-la dans le district souhaité.' : 'Répartition des écoles par district.'}
        </p>
        <div className="district-board">
          {[...DISTRICTS, '__none__'].map((d) => {
            const label = d === '__none__' ? 'Non affecté' : d
            const items = schools.filter((s) => (d === '__none__' ? !(s.district ?? s.zone) : (s.district ?? s.zone) === d))
            if (d === '__none__' && !items.length) return null
            const over = dragOver === d
            return (
              <div
                key={d}
                className={`district-col ${over ? 'drag-over' : ''}`}
                onDragOver={(e) => { if (!canManage) return; e.preventDefault(); setDragOver(d) }}
                onDragLeave={() => setDragOver(null)}
                onDrop={(e) => onDropDistrict(e, d === '__none__' ? '' : d)}
              >
                <div className="district-col-head">
                  <b>{label}</b>
                  <span className="mini">{items.length}</span>
                </div>
                <div className="district-col-body">
                  {items.map((s) => (
                    <div
                      key={s.id}
                      className={`school-chip ${canManage ? 'draggable' : ''}`}
                      draggable={canManage}
                      onDragStart={(e) => onDragStartSchool(e, s.id)}
                      onDragEnd={() => setDragOver(null)}
                      title={s.name}
                    >
                      <i className="bx bx-buildings" aria-hidden="true" />
                      <span>{s.name}</span>
                    </div>
                  ))}
                  {!items.length && <div className="mini district-empty">Déposez une école ici</div>}
                </div>
              </div>
            )
          })}
        </div>
      </Card>

      {isSuper && (
        <Card
          title={`Répertoire du superadmin — écoles sans encadrement (${missingList.length})`}
          icon="bx-list-check"
          tone="amber"
          actions={<button className="btn" onClick={exportMissing}>⬇ Export CSV</button>}
        >
          <p className="mini" style={{ marginTop: 0 }}>
            Écoles qui n’ont pas de compte directeur et/ou de compte opérateur de saisie.
            Un directeur et un opérateur sont nécessaires pour la saisie et le suivi pédagogique.
          </p>
          <div className="grid-4" style={{ marginBottom: 12 }}>
            <Kpi label="Écoles suivies" value={schools.length} hint="Périmètre du dispositif" icon="bx-buildings" />
            <Kpi
              label="Directeurs inscrits"
              value={directorAccounts.length}
              hint={`${linkedDirectors} école(s) couverte(s)`}
              tone="teal"
              icon="bx-user"
            />
            <Kpi
              label="Opérateurs inscrits"
              value={operatorAccounts.length}
              hint={`${linkedOperators} école(s) couverte(s)`}
              tone="indigo"
              icon="bx-user-check"
            />
            <Kpi
              label="Écoles sans les deux"
              value={missingBoth.length}
              hint={missingBoth.length ? 'À doter en priorité' : 'Toutes les écoles sont dotées'}
              tone={missingBoth.length ? 'rose' : 'teal'}
              icon="bx-error-circle"
            />
          </div>
          <div className="row" style={{ marginBottom: 10, flexWrap: 'wrap' }}>
            <button className={`btn sm ${staffFilter === 'both' ? 'primary' : ''}`} onClick={() => setStaffFilter('both')}>
              Sans les deux ({missingBoth.length})
            </button>
            <button className={`btn sm ${staffFilter === 'director' ? 'primary' : ''}`} onClick={() => setStaffFilter('director')}>
              Sans directeur ({missingDirector.length})
            </button>
            <button className={`btn sm ${staffFilter === 'operator' ? 'primary' : ''}`} onClick={() => setStaffFilter('operator')}>
              Sans opérateur ({missingOperator.length})
            </button>
            <button className={`btn sm ${staffFilter === 'any' ? 'primary' : ''}`} onClick={() => setStaffFilter('any')}>
              Au moins un manquant ({missingAny.length})
            </button>
          </div>
          {missingList.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>École</th>
                    <th>District</th>
                    <th>Directeur</th>
                    <th>Opérateur de saisie</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {missingList.map(({ school, director, operator }, i) => (
                    <tr key={school.id}>
                      <td className="mini">{i + 1}</td>
                      <td>
                        <b>{school.name}</b>
                        {school.director && !director && <div className="mini">Nom saisi : {school.director}</div>}
                      </td>
                      <td>{school.district ?? school.zone ?? '—'}</td>
                      <td>
                        {director
                          ? <Badge tone="ok">{director.name}</Badge>
                          : <Badge tone="danger">Compte manquant</Badge>}
                      </td>
                      <td>
                        {operator
                          ? <Badge tone="ok">{operator.name}</Badge>
                          : <Badge tone="danger">Compte manquant</Badge>}
                      </td>
                      <td className="nowrap">
                        <button className="btn sm" onClick={() => setView('users')}>Gérer les comptes</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty">
              {staffFilter === 'both'
                ? 'Toutes les écoles ont au moins un directeur ou un opérateur de saisie.'
                : 'Aucune école ne correspond à ce filtre.'}
            </div>
          )}
        </Card>
      )}

      <Card title={`Liste des écoles (${filtered.length}/${schools.length})`} actions={
        <>
          {canManage && <button className="btn" onClick={init40}>⚡ Initialiser les 40 écoles réelles</button>}
          <button className="btn" onClick={exportCSV}>⬇ Export CSV</button>
          {canManage && <FileButton label="⬆ Import CSV" accept=".csv,text/csv" onFile={importCSV} />}
        </>
      }>
        <div className="grid-4 form-row" style={{ marginBottom: 10 }}>
          <label className="field"><span>Rechercher une école</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom de l'école..." /></label>
          {districtOptions.length > 1 && (
            <label className="field"><span>Filtrer par district</span>
              <select value={district} onChange={(e) => setDistrict(e.target.value)}>
                <option value="">Tous les districts</option>
                {districtOptions.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
          )}
        </div>
        {canManage && (
          <div className="grid-4 form-row">
            <label className="field"><span>Nom</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="École élémentaire …" /></label>
            <label className="field"><span>District</span>
              <select value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })}>
                <option value="">— Choisir —</option>
                {DISTRICTS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
            <label className="field"><span>Directeur / directrice</span><input value={form.director} onChange={(e) => setForm({ ...form, director: e.target.value })} /></label>
            <label className="field"><span>&nbsp;</span><button className="btn primary" onClick={add}>+ Ajouter l’école</button></label>
          </div>
        )}
        {filtered.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>#</th><th>École</th><th>District</th><th>Directeur</th><th>Élèves</th><th /></tr></thead>
              <tbody>
                {filtered.map((s, i) => (
                  <tr key={s.id}>
                    <td className="mini">{i + 1}</td>
                    <td><b>{s.name}</b></td>
                    <td>{s.district ?? s.zone ?? '—'}</td>
                    <td>{s.director || '—'}</td>
                    <td className="num">{studentsOf(db, s.id).length}</td>
                    <td className="nowrap">
                      <button className="btn sm primary" title="Entrer dans l’école" onClick={() => setPeek(s.id)}>👁 Consulter</button>{' '}
                      {canManage && <button className="btn sm" title="Modifier" onClick={() => openEdit(s)}>✎</button>}{' '}
                      {canManage && <button className="btn sm danger" title="Supprimer" onClick={() => setModal({ kind: 'delete', id: s.id })}>🗑</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="empty"><div className="empty-icon">🏫</div>Aucune école visible.</div>}
      </Card>

      {peeked && (
        <SchoolPeek
          db={db}
          school={peeked}
          month={ui.synMonth}
          onClose={() => setPeek(null)}
          onOpenSynthesis={openSynthesis}
          onOpenSupervision={openSupervision}
          onOpenStudents={session.role === 'super' ? (schoolId) => { setPeek(null); setStudentsFor(schoolId) } : undefined}
        />
      )}

      {studentsFor && (
        <Modal
          title={`Élèves — ${db.schools.find((s) => s.id === studentsFor)?.name || ''}`}
          onClose={() => setStudentsFor(null)}
          onConfirm={() => setStudentsFor(null)}
          confirmLabel="Fermer"
          hideCancel
          wide
        >
          <StudentsView schoolId={studentsFor} embedded />
        </Modal>
      )}

      {modal?.kind === 'edit' && target && (
        <Modal title="Modifier l’école" onClose={() => setModal(null)} onConfirm={saveEdit}>
          <label className="field"><span>Nom</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className="field"><span>District</span>
            <select value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })}>
              <option value="">— Choisir —</option>
              {DISTRICTS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </label>
          <label className="field"><span>Directeur</span><input value={form.director} onChange={(e) => setForm({ ...form, director: e.target.value })} /></label>
        </Modal>
      )}
      {modal?.kind === 'delete' && (
        <Modal title="Supprimer l’école" onClose={() => setModal(null)} onConfirm={remove} confirmLabel="Supprimer">
          <p>Supprimer cette école et toutes ses données (élèves, notes) ? Cette action est irréversible.</p>
        </Modal>
      )}
    </>
  )
}
