import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { Modal } from './ui'
import { BUREAU_LABEL, ROLE_LABEL } from '../lib/constants'
import { navForSession } from '../lib/access'
import { hashPassword, verifyPassword } from '../lib/crypto'
import { schoolById } from '../lib/compute'
import DashboardView from '../views/DashboardView'
import SchoolsView from '../views/SchoolsView'
import UsersView from '../views/UsersView'
import SettingsView from '../views/SettingsView'
import GlobalView from '../views/GlobalView'
import SynthesesView from '../views/SynthesesView'
import SupervisionView from '../views/SupervisionView'
import SynthesisView from '../views/SynthesisView'
import FacturesView from '../views/FacturesView'
import StudentsView from '../views/StudentsView'
import GradesView from '../views/GradesView'
import ExportsView from '../views/ExportsView'
import CellsView from '../views/CellsView'
import JournalView from '../views/JournalView'
import PwaInstall from './PwaInstall'

const VIEWS = {
  dashboard: DashboardView,
  schools: SchoolsView,
  users: UsersView,
  settings: SettingsView,
  global: GlobalView,
  syntheses: SynthesesView,
  supervision: SupervisionView,
  synthesis: SynthesisView,
  factures: FacturesView,
  mysynthesis: SynthesisView,
  students: StudentsView,
  grades: GradesView,
  exports: ExportsView,
  cells: CellsView,
  mypv: CellsView,
  journal: JournalView,
}

// Icônes Boxicons — même bibliothèque que l'interface du SIRH
const ICONS = {
  dashboard: 'bx-grid-alt',
  schools: 'bx-buildings',
  users: 'bx-group',
  global: 'bx-bar-chart-alt-2',
  syntheses: 'bx-bar-chart-alt-2',
  exports: 'bx-transfer-alt',
  settings: 'bx-cog',
  supervision: 'bx-check-shield',
  synthesis: 'bx-school',
  factures: 'bx-file-text',
  mysynthesis: 'bx-line-chart',
  students: 'bx-id-card',
  grades: 'bx-edit-alt',
  cells: 'bx-chalkboard',
  mypv: 'bx-file-blank',
  journal: 'bx-history',
}

export default function Shell() {
  const { db, session, view, setView, updateDB, logout, toast, toasts, sync, setUI } = useApp()
  const [pwOpen, setPwOpen] = useState(false)
  const [pw, setPw] = useState({ old: '', next: '', confirm: '' })

  const links = navForSession(session)
  // Le journal est rendu dans la section « Compte », juste avant la déconnexion.
  const mainLinks = links.filter(([id]) => id !== 'journal')
  const journalLink = links.find(([id]) => id === 'journal')
  const current = links.find((item) => item[0] === view) || links[0]
  // Une rubrique masquée ne peut pas être ouverte, même si l'état interne
  // contenait encore cette vue (changement de droits ou navigation directe).
  const activeView = links.some(([id]) => id === view) ? view : current?.[0]
  const View = VIEWS[activeView] || (() => null)
  const schoolName = session.schoolId ? schoolById(db, session.schoolId)?.name || '' : ''
  const scopeText = schoolName || (session.role === 'admin'
    ? (session.districts?.length ? session.districts.join(' · ') : 'Tous les districts')
    : (session.role === 'super' || session.role === 'principal' ? 'Tous les districts' : ''))
  const displayName = session.name || session.email || session.username || 'Compte'
  const genre = session.genre === 'F' ? 'F' : 'M'
  const avatarSrc = genre === 'F' ? '/avatars/av-f.jpg' : '/avatars/av-h.png'

  const changePassword = async () => {
    const currentPassword = session.role === 'super'
      ? db.super.password
      : db.users.find((u) => u.id === session.userId)?.password
    if (!await verifyPassword(pw.old, currentPassword)) { toast('Mot de passe actuel incorrect', 'err'); return false }
    if (!pw.next || pw.next !== pw.confirm) { toast('Les nouveaux mots de passe ne correspondent pas', 'err'); return false }
    const hashed = await hashPassword(pw.next)
    updateDB((d) => {
      if (session.role === 'super') d.super.password = hashed
      else {
        const u = d.users.find((x) => x.id === session.userId)
        if (u) u.password = hashed
      }
    }, { action: 'auth.password', detail: 'Mot de passe du compte modifié par l’utilisateur' })
    setPw({ old: '', next: '', confirm: '' })
    toast('Mot de passe modifié', 'ok')
  }

  return (
    <div id="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-logo">IG</div>
          <div>
            <b>Suivi-évaluation IGDKR</b>
            <small>Pilotage pédagogique APC</small>
          </div>
        </div>

        <div className="sidebar-user">
          <span className="avatar" aria-label={genre === 'F' ? 'Femme' : 'Homme'}>
            <img src={avatarSrc} alt={genre === 'F' ? 'Avatar femme' : 'Avatar homme'} />
          </span>
          <div className="sidebar-user-info">
            <b>{displayName}</b>
            <small>{ROLE_LABEL[session.role]}{session.bureau === 'bexco' ? ' · accès limité' : ''}</small>
            {session.role === 'principal' && session.bureau && (
              <small className="sidebar-user-scope">Bureau {BUREAU_LABEL[session.bureau] || session.bureau}</small>
            )}
            {scopeText && <small className="sidebar-user-scope">{scopeText}</small>}
          </div>
        </div>

        <div className="nav-label">Espace de travail</div>
        {mainLinks.map(([id, icon, label]) => (
          <button key={id} title={label} className={`nav-btn ${activeView === id ? 'active' : ''}`} onClick={() => { setUI((u) => ({ ...u, supSchool: null })); setView(id) }}>
            <span className="nav-icon"><i className={`bx ${ICONS[id] || 'bx-circle'}`} /></span>{label}
          </button>
        ))}

        <div className="nav-label">Compte</div>
        <PwaInstall />
        <button className="nav-btn" title="Mot de passe" onClick={() => setPwOpen(true)}>
          <span className="nav-icon"><i className="bx bx-lock-alt" /></span>Mot de passe
        </button>
        {journalLink && (
          <button
            className={`nav-btn ${activeView === 'journal' ? 'active' : ''}`}
            title={journalLink[2]}
            onClick={() => { setUI((u) => ({ ...u, supSchool: null })); setView('journal') }}
          >
            <span className="nav-icon"><i className={`bx ${ICONS.journal}`} /></span>{journalLink[2]}
          </button>
        )}
        <button className="nav-btn" title="Déconnexion" onClick={logout}>
          <span className="nav-icon"><i className="bx bx-log-out" /></span>Déconnexion
        </button>

        <div className="sidebar-foot">
          {sync?.enabled ? (
            <>
              <span className={`sync-dot ${sync.status}`} />
              {sync.status === 'error'
                ? 'Base distante indisponible — cache local actif'
                : sync.status === 'loading'
                  ? 'Synchronisation avec la base…'
                  : `Base synchronisée${sync.lastSync ? ` · ${sync.lastSync.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : ''}`}
            </>
          ) : 'Données locales (Supabase non configuré)'}
        </div>
      </aside>

      <div className="main">
        <main className="content"><View /></main>
        <footer className="app-foot">Copyright@2026-Suivievaluation-built by BMCNIEF</footer>
      </div>

      <div id="toast">
        {toasts.map((t) => <div key={t.id} className={`tst ${t.type}`}>{t.message}</div>)}
      </div>

      {pwOpen && (
        <Modal title="Changer le mot de passe" onClose={() => setPwOpen(false)} onConfirm={changePassword}>
          <label className="field"><span>Mot de passe actuel</span><input type="password" value={pw.old} onChange={(e) => setPw({ ...pw, old: e.target.value })} /></label>
          <label className="field"><span>Nouveau mot de passe</span><input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></label>
          <label className="field"><span>Confirmation</span><input type="password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></label>
        </Modal>
      )}
    </div>
  )
}
