import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { Card, FileButton, Modal } from '../components/ui'
import { schoolById, studentsOf, genderCounts, visibleSchools } from '../lib/compute'
import { downloadFile, parseStudents, studentDisplayName, uid } from '../lib/utils'

export default function StudentsView() {
  const { db, session, updateDB, ui, setUI, toast } = useApp()
  const isSuper = session.role === 'super'
  const schools = visibleSchools(db, session)
  const sid = isSuper ? (ui.studentsSchool || schools[0]?.id || '') : session.schoolId
  const school = schoolById(db, sid)
  const students = studentsOf(db, sid)
  const emptyStudent = { prenom: '', nom: '', genre: '', naissance: '' }
  const [form, setForm] = useState(emptyStudent)
  const [q, setQ] = useState('')
  const [bulk, setBulk] = useState(false)
  const [bulkText, setBulkText] = useState('')
  const [toDelete, setToDelete] = useState(null)

  const add = () => {
    if (!sid) { toast('Sélectionnez d’abord une école', 'err'); return }
    if (!form.prenom.trim() && !form.nom.trim()) { toast('Saisissez au moins un prénom ou un nom', 'err'); return }
    updateDB((d) => {
      d.students[sid] = d.students[sid] || []
      d.students[sid].push({ id: uid(), ...form, prenom: form.prenom.trim(), nom: form.nom.trim() })
    }, {
      action: 'student.create',
      detail: `${studentDisplayName({ prenom: form.prenom, nom: form.nom }) || 'Élève'} · ${schoolById(db, sid)?.name || ''}`,
    })
    setForm(emptyStudent)
    toast('Élève ajouté', 'ok')
  }

  const importStudents = (items) => {
    if (!sid) { toast('Sélectionnez d’abord une école', 'err'); return }
    if (!items.length) { toast('Aucun élève détecté', 'err'); return }
    updateDB((d) => {
      d.students[sid] = d.students[sid] || []
      items.forEach((s) => d.students[sid].push({ id: uid(), prenom: s.prenom || '', nom: s.nom || '', genre: s.genre || '', naissance: s.naissance || '' }))
    }, {
      action: 'student.import',
      detail: `${items.length} candidat(s) importé(s) · ${schoolById(db, sid)?.name || ''}`,
    })
    toast(`${items.length} élève(s) ajouté(s)`, 'ok')
  }

  const importCSV = (text) => {
    const items = parseStudents(text)
    if (items[0] && /^(prenom|prénom|nom|name)$/i.test(items[0].prenom || items[0].nom || '')) items.shift()
    importStudents(items)
  }

  const remove = () => {
    if (!sid || !toDelete) return
    updateDB((d) => { d.students[sid] = (d.students[sid] || []).filter((x) => x.id !== toDelete.id) }, {
      action: 'student.delete',
      detail: `${studentDisplayName(toDelete)} · ${schoolById(db, sid)?.name || ''}`,
    })
    toast('Élève retiré', 'ok')
  }

  const qn = q.trim().toLowerCase()
  const filtered = qn ? students.filter((s) => studentDisplayName(s).toLowerCase().includes(qn)) : students
  const g = genderCounts(students)

  return (
    <>
      <h1>{isSuper ? 'Élèves' : 'Mes élèves'} — {school?.name || 'Aucune école sélectionnée'}</h1>
      <p className="sub">
        {isSuper
          ? 'Choisissez une école puis ajoutez, importez ou retirez ses élèves. La liste alimente automatiquement les grilles de saisie et les synthèses.'
          : 'Liste des élèves CM2 de votre classe. Elle alimente automatiquement toutes les grilles de saisie.'}
      </p>

      {isSuper && (
        <Card title="École à gérer">
          <label className="field"><span>École</span>
            <select
              value={sid}
              onChange={(e) => { setUI({ ...ui, studentsSchool: e.target.value }); setQ(''); setForm(emptyStudent) }}
            >
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} — {s.district ?? s.zone ?? 'district non renseigné'}
                </option>
              ))}
            </select>
          </label>
          {!schools.length && <div className="empty">Aucune école disponible. Créez d’abord une école dans la rubrique « Écoles ».</div>}
        </Card>
      )}

      <Card title="Ajouter un élève">
        <div className="grid-4 form-row">
          <label className="field"><span>Prénom</span><input value={form.prenom} onChange={(e) => setForm({ ...form, prenom: e.target.value })} /></label>
          <label className="field"><span>Nom</span><input value={form.nom} onChange={(e) => setForm({ ...form, nom: e.target.value })} /></label>
          <label className="field"><span>Genre</span>
            <select value={form.genre} onChange={(e) => setForm({ ...form, genre: e.target.value })}>
              <option value="">—</option><option value="M">Masculin</option><option value="F">Féminin</option>
            </select>
          </label>
          <label className="field"><span>Date de naissance</span><input type="date" value={form.naissance} onChange={(e) => setForm({ ...form, naissance: e.target.value })} /></label>
        </div>
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn primary" onClick={add}>+ Ajouter</button>
          <button className="btn" onClick={() => setBulk(true)}>📋 Coller une liste</button>
          <button className="btn" onClick={() => downloadFile('modele-import-eleves.csv', 'Prénom;Nom;Genre;Date de naissance\nFatou;Diallo;F;2015-03-10\nMoussa;Seck;M;2014-11-02\n', 'text/csv;charset=utf-8')}>⬇ Modèle CSV</button>
          <FileButton label="⬆ Importer un CSV" accept=".csv,text/csv" onFile={importCSV} />
        </div>
      </Card>

      <Card title={`Liste de la classe (${filtered.length}/${students.length})`} actions={<span className="mini">Un élève par ligne, depuis Excel ou Word.</span>}>
        <div className="row" style={{ marginBottom: 10 }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un élève..." style={{ minWidth: 260 }} />
          <span className="mini" style={{ marginLeft: 'auto' }}>Répartition : Filles {g.F} · Garçons {g.M}{g.other ? ` · Non renseigné ${g.other}` : ''}</span>
        </div>
        {filtered.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>#</th><th>Prénom</th><th>Nom</th><th>Genre</th><th>Date de naissance</th><th /></tr></thead>
              <tbody>
                {filtered.map((st, i) => (
                  <tr key={st.id}>
                    <td className="mini">{i + 1}</td>
                    <td>{st.prenom || (st.name ? '—' : '—')}</td>
                    <td><b>{st.nom || st.name || '—'}</b></td>
                    <td>{st.genre === 'M' ? 'M' : st.genre === 'F' ? 'F' : '—'}</td>
                    <td>{st.naissance || '—'}</td>
                    <td><button className="btn sm danger" onClick={() => setToDelete(st)}>🗑</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="empty"><div className="empty-icon">🧾</div>Aucun élève enregistré.</div>}
      </Card>

      {bulk && (
        <Modal title="Coller une liste d’élèves" onClose={() => setBulk(false)} onConfirm={() => { importStudents(parseStudents(bulkText)); setBulkText('') }}>
          <p className="mini">Un élève par ligne. Format : <code>Prénom;Nom;Genre(M/F);Date naissance</code> ou collez depuis Excel.</p>
          <textarea rows="12" style={{ width: '100%' }} value={bulkText} onChange={(e) => setBulkText(e.target.value)} placeholder={'Fatou;Diallo;F;2015-03-10\nMoussa;Seck;M;2014-11-02'} />
        </Modal>
      )}
      {toDelete && (
        <Modal title="Retirer l’élève" onClose={() => setToDelete(null)} onConfirm={remove} confirmLabel="Retirer">
          <p>Retirer « {studentDisplayName(toDelete)} » de la liste ? Ses notes restent archivées.</p>
        </Modal>
      )}
    </>
  )
}
