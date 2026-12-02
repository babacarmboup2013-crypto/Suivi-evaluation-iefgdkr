import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { Card, Modal } from '../components/ui'
import { DISTRICTS, ROLE_LABEL } from '../lib/constants'
import { uid } from '../lib/utils'
import { hashPassword } from '../lib/crypto'
import { schoolById } from '../lib/compute'

export default function UsersView() {
  const { db, updateDB, toast } = useApp()
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'operator', scope: '' })
  const [modal, setModal] = useState(null)
  const [q, setQ] = useState('')
  const [roleFilter, setRoleFilter] = useState('')

  const scopeSelect = (role, value, onChange) => (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {role === 'operator' ? (
        <>
          <option value="">— Choisir une école —</option>
          {db.schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </>
      ) : (
        <>
          <option value="">— Choisir un district —</option>
          {DISTRICTS.map((d) => <option key={d} value={`district:${d}`}>District : {d}</option>)}
        </>
      )}
    </select>
  )

  const add = async () => {
    const { name, email, password, role, scope } = form
    const mail = email.trim().toLowerCase()
    if (!mail || !password) { toast('Email et mot de passe obligatoires', 'err'); return }
    if (db.users.some((u) => (u.email || u.username || '').toLowerCase() === mail)) { toast('Email déjà utilisé', 'err'); return }
    if (role === 'operator' && !db.schools.some((s) => s.id === scope)) { toast('Sélectionnez une école', 'err'); return }
    if (role === 'admin' && !scope) { toast('Sélectionnez un district', 'err'); return }
    const hashed = await hashPassword(password)
    updateDB((d) => d.users.push({
      id: uid(),
      name: name.trim() || mail,
      email: mail,
      password: hashed,
      role,
      schoolId: role === 'operator' ? scope : null,
      scope: role === 'operator' ? scope : scope,
    }))
    setForm({ name: '', email: '', password: '', role: 'operator', scope: '' })
    toast('Accès créé', 'ok')
  }

  const openEdit = (user) => {
    setForm({
      name: user.name,
      email: user.email || user.username || '',
      password: '',
      role: user.role,
      scope: user.role === 'operator' ? (user.schoolId || '') : (user.scope || ''),
    })
    setModal({ kind: 'edit', id: user.id })
  }

  const saveEdit = async () => {
    const { name, email, password, role, scope } = form
    const mail = email.trim().toLowerCase()
    if (!mail) { toast('Email obligatoire', 'err'); return false }
    if (role === 'operator' && !db.schools.some((s) => s.id === scope)) { toast('Sélectionnez une école', 'err'); return false }
    if (role === 'admin' && !scope) { toast('Sélectionnez un district', 'err'); return false }
    const hashed = password ? await hashPassword(password) : null
    updateDB((d) => {
      const u = d.users.find((x) => x.id === modal.id)
      if (!u) return
      Object.assign(u, {
        name: name.trim() || mail,
        email: mail,
        role,
        schoolId: role === 'operator' ? scope : null,
        scope: role === 'operator' ? scope : scope,
      })
      if (hashed) u.password = hashed
      delete u.username
    })
    toast('Accès mis à jour', 'ok')
  }

  const remove = () => {
    updateDB((d) => { d.users = d.users.filter((x) => x.id !== modal.id) })
    toast('Compte supprimé', 'ok')
  }

  const scopeLabel = (u) => {
    if (u.role === 'operator') return schoolById(db, u.schoolId)?.name || 'École introuvable'
    if (!u.scope || u.scope === 'all') return 'Toutes les écoles'
    if (u.scope.startsWith('district:')) return `District : ${u.scope.slice(9)}`; if (u.scope.startsWith('zone:')) return `District : ${u.scope.slice(5)}`
    return schoolById(db, u.scope)?.name || u.scope
  }

  const qn = q.trim().toLowerCase()
  const filtered = db.users.filter((u) => {
    if (roleFilter && u.role !== roleFilter) return false
    if (qn) {
      const hay = `${u.name || ''} ${u.email || u.username || ''} ${scopeLabel(u)}`.toLowerCase()
      if (!hay.includes(qn)) return false
    }
    return true
  })

  return (
    <>
      <h1>Utilisateurs</h1>
      <p className="sub">Accès par rôles : administrateurs (supervision) et opérateurs (une école chacun).</p>

      <Card title="Créer un accès">
        <div className="grid-4 form-row">
          <label className="field"><span>Nom complet</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className="field"><span>Email</span><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
          <label className="field"><span>Mot de passe</span><input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
          <label className="field">
            <span>Rôle</span>
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value, scope: '' })}>
              <option value="operator">Opérateur de saisie</option>
              <option value="admin">Administrateur</option>
            </select>
          </label>
          <label className="field"><span>{form.role === 'operator' ? 'École rattachée' : 'District géré'}</span>{scopeSelect(form.role, form.scope, (v) => setForm({ ...form, scope: v }))}</label>
          <label className="field"><span>&nbsp;</span><button className="btn primary" onClick={add}>+ Créer l’accès</button></label>
        </div>
      </Card>

      <Card title={`Comptes existants (${filtered.length}/${db.users.length})`}>
        <div className="grid-4 form-row" style={{ marginBottom: 10 }}>
          <label className="field"><span>Recherche</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, email, école, district..." /></label>
          <label className="field"><span>Rôle</span>
            <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
              <option value="">Tous</option>
              <option value="admin">Administrateur</option>
              <option value="operator">Opérateur</option>
            </select>
          </label>
        </div>
        {filtered.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Utilisateur</th><th>Rôle</th><th>Périmètre</th><th /></tr></thead>
              <tbody>
                {filtered.map((u) => (
                  <tr key={u.id}>
                    <td><b>{u.name || '—'}</b><br /><span className="mini">{u.email || u.username}</span></td>
                    <td><span className={`badge ${u.role === 'admin' ? 'info' : 'warn'}`}>{ROLE_LABEL[u.role]}</span></td>
                    <td>{scopeLabel(u)}</td>
                    <td className="nowrap">
                      <button className="btn sm" onClick={() => openEdit(u)}>✎</button>{' '}
                      <button className="btn sm danger" onClick={() => setModal({ kind: 'delete', id: u.id })}>🗑</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="empty">Aucun compte créé.</div>}
      </Card>

      {modal?.kind === 'edit' && (
        <Modal title="Modifier l’accès" onClose={() => setModal(null)} onConfirm={saveEdit}>
          <label className="field"><span>Nom</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className="field"><span>Email</span><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
          <label className="field"><span>Mot de passe (laisser vide pour conserver)</span><input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Inchangé si vide" /></label>
          <label className="field"><span>Rôle</span><select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value, scope: e.target.value === 'operator' ? '' : 'all' })}>
            <option value="operator">Opérateur</option><option value="admin">Administrateur</option>
          </select></label>
          <label className="field"><span>{form.role === 'operator' ? 'École' : 'District géré'}</span>{scopeSelect(form.role, form.scope, (v) => setForm({ ...form, scope: v }))}</label>
        </Modal>
      )}
      {modal?.kind === 'delete' && (
        <Modal title="Supprimer l’accès" onClose={() => setModal(null)} onConfirm={remove} confirmLabel="Supprimer">
          <p>Supprimer ce compte ? L’utilisateur ne pourra plus se connecter.</p>
        </Modal>
      )}
    </>
  )
}
