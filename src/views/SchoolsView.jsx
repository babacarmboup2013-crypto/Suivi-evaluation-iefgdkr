import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { Card, FileButton, Modal } from '../components/ui'
import { DISTRICTS, SCHOOLS_40, schoolSeedId } from '../lib/constants'
import { uid, toCSV, downloadFile } from '../lib/utils'
import { studentsOf } from '../lib/compute'

const empty = { name: '', district: '', director: '' }

export default function SchoolsView() {
  const { db, updateDB, toast } = useApp()
  const [form, setForm] = useState(empty)
  const [modal, setModal] = useState(null)
  const [q, setQ] = useState('')
  const [district, setDistrict] = useState('')

  const add = () => {
    if (!form.name.trim()) { toast('Le nom de l’école est obligatoire', 'err'); return }
    updateDB((d) => d.schools.push({ id: uid(), name: form.name.trim(), district: form.district.trim(), director: form.director.trim() }))
    setForm(empty)
    toast('École ajoutée', 'ok')
  }

  const openEdit = (school) => {
    setForm({ name: school.name, district: school.district ?? school.zone ?? '', director: school.director || '' })
    setModal({ kind: 'edit', id: school.id })
  }

  const saveEdit = () => {
    if (!form.name.trim()) { toast('Le nom est obligatoire', 'err'); return false }
    updateDB((d) => {
      const s = d.schools.find((x) => x.id === modal.id)
      if (s) { Object.assign(s, { name: form.name.trim(), district: form.district.trim(), director: form.director.trim() }); delete s.zone }
    })
    toast('École mise à jour', 'ok')
  }

  const remove = () => {
    updateDB((d) => {
      const id = modal.id
      d.schools = d.schools.filter((x) => x.id !== id)
      delete d.students[id]
      delete d.grades[id]
      delete d.locks[id]
      d.users = d.users.filter((u) => u.schoolId !== id)
    })
    toast('École supprimée', 'ok')
  }

  const init40 = () => {
    let added = 0
    updateDB((d) => {
      SCHOOLS_40.forEach(([name, district], i) => {
        if (!d.schools.some((s) => s.name.trim().toLowerCase() === name.toLowerCase())) {
          d.schools.push({ id: schoolSeedId(i), name, district, director: '' })
          added += 1
        }
      })
    })
    toast(added ? `${added} école(s) réelle(s) ajoutée(s)` : 'Les 40 écoles sont déjà enregistrées', added ? 'ok' : 'warn')
  }

  const exportCSV = () => {
    downloadFile('ecoles_cm2.csv', toCSV([
      ['Nom', 'District', 'Directeur', 'ID'],
      ...db.schools.map((s) => [s.name, s.district ?? s.zone ?? '', s.director, s.id]),
    ]), 'text/csv;charset=utf-8')
  }

  const importCSV = (text) => {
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
    if (toAdd.length) updateDB((d) => { d.schools.push(...toAdd) })
    toast(`${toAdd.length} école(s) importée(s)`, 'ok')
  }

  const target = modal?.kind === 'edit' ? db.schools.find((s) => s.id === modal.id) : null
  const qn = q.trim().toLowerCase()
  const filtered = db.schools.filter((s) => {
    if (district && (s.district ?? s.zone ?? '') !== district) return false
    if (qn && !s.name.toLowerCase().includes(qn)) return false
    return true
  })

  return (
    <>
      <h1>Écoles</h1>
      <p className="sub">Créez les écoles du dispositif. La base démarre vierge : aucune donnée de démonstration.</p>

      <Card title={`Liste des écoles (${filtered.length}/${db.schools.length})`} actions={
        <>
          <button className="btn" onClick={init40}>⚡ Initialiser les 40 écoles réelles</button>
          <button className="btn" onClick={exportCSV}>⬇ Export CSV</button>
          <FileButton label="⬆ Import CSV" accept=".csv,text/csv" onFile={importCSV} />
        </>
      }>
        <div className="grid-4 form-row" style={{ marginBottom: 10 }}>
          <label className="field"><span>Rechercher une école</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom de l'école..." /></label>
          <label className="field"><span>Filtrer par district</span>
            <select value={district} onChange={(e) => setDistrict(e.target.value)}>
              <option value="">Tous les districts</option>
              {DISTRICTS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </label>
        </div>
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
                      <button className="btn sm" onClick={() => openEdit(s)}>✎</button>{' '}
                      <button className="btn sm danger" onClick={() => setModal({ kind: 'delete', id: s.id })}>🗑</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="empty"><div className="empty-icon">🏫</div>Aucune école enregistrée.</div>}
      </Card>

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
