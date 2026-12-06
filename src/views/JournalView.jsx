import { useMemo, useState } from 'react'
import { useApp } from '../context/AppContext'
import { Badge, Card, Kpi, Modal } from '../components/ui'
import { ROLE_LABEL } from '../lib/constants'
import { downloadFile, toCSV } from '../lib/utils'
import { JOURNAL_KINDS, JOURNAL_LIMIT, journalAction, sortJournal } from '../lib/journal'

const PAGE_SIZE = 25
const DAY = 86400000

const parseAt = (value) => {
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

const startOfToday = () => {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
}

const fmtDate = (value) => {
  const d = parseAt(value)
  return d ? d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—'
}

const fmtTime = (value) => {
  const d = parseAt(value)
  return d ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : ''
}

const fmtFull = (value) => {
  const d = parseAt(value)
  return d ? d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—'
}

const inPeriod = (entry, period) => {
  if (period === 'all') return true
  const d = parseAt(entry.at)
  if (!d) return false
  if (period === 'today') return d.getTime() >= startOfToday()
  return d.getTime() >= Date.now() - Number(period) * DAY
}

export default function JournalView() {
  const { db, session, updateDB, toast } = useApp()
  const [q, setQ] = useState('')
  const [kind, setKind] = useState('')
  const [actor, setActor] = useState('')
  const [period, setPeriod] = useState('all')
  const [page, setPage] = useState(1)
  const [confirmPurge, setConfirmPurge] = useState(null) // 'old' | 'all'
  const isSuper = session?.role === 'super'

  const entries = useMemo(
    () => sortJournal(Array.isArray(db.journal) ? db.journal : []),
    [db.journal],
  )

  const actors = useMemo(() => {
    const map = new Map()
    entries.forEach((entry) => {
      const key = entry.email || entry.name || entry.userId || ''
      if (!key) return
      if (!map.has(key)) {
        map.set(key, { key, name: entry.name || entry.email || 'Compte', role: entry.role || '', count: 0 })
      }
      map.get(key).count += 1
    })
    return Array.from(map.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  }, [entries])

  const stats = useMemo(() => {
    const today = startOfToday()
    const week = Date.now() - 7 * DAY
    let countToday = 0
    let countWeek = 0
    const people = new Set()
    entries.forEach((entry) => {
      const d = parseAt(entry.at)
      if (d && d.getTime() >= today) countToday += 1
      if (d && d.getTime() >= week) countWeek += 1
      const key = entry.email || entry.name
      if (key) people.add(key)
    })
    return { total: entries.length, today: countToday, week: countWeek, people: people.size }
  }, [entries])

  const qn = q.trim().toLowerCase()
  const filtered = useMemo(() => entries.filter((entry) => {
    const meta = journalAction(entry.action)
    if (kind && (entry.kind || meta.kind) !== kind) return false
    if (actor && (entry.email || entry.name || entry.userId || '') !== actor) return false
    if (!inPeriod(entry, period)) return false
    if (qn) {
      const hay = `${entry.name || ''} ${entry.email || ''} ${ROLE_LABEL[entry.role] || entry.role || ''} ${meta.label} ${entry.detail || ''}`.toLowerCase()
      if (!hay.includes(qn)) return false
    }
    return true
  }), [entries, kind, actor, period, qn])

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, pageCount)
  const rows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  const resetFilters = () => {
    setQ('')
    setKind('')
    setActor('')
    setPeriod('all')
    setPage(1)
  }

  const change = (setter) => (e) => {
    setter(e.target.value)
    setPage(1)
  }

  const exportCSV = () => {
    downloadFile('journal_activite.csv', toCSV([
      ['Date', 'Heure', 'Utilisateur', 'Rôle', 'Email', 'Catégorie', 'Action', 'Détail'],
      ...filtered.map((entry) => {
        const meta = journalAction(entry.action)
        return [
          fmtDate(entry.at),
          fmtTime(entry.at),
          entry.name || '',
          ROLE_LABEL[entry.role] || entry.role || '',
          entry.email || '',
          JOURNAL_KINDS[entry.kind || meta.kind] || '',
          meta.label,
          entry.detail || '',
        ]
      }),
    ]), 'text/csv;charset=utf-8')
    toast(`${filtered.length} entrée(s) exportée(s)`, 'ok')
  }

  const purge = (mode) => {
    updateDB((d) => {
      if (mode === 'all') {
        d.journal = []
        return
      }
      const cutoff = Date.now() - 90 * DAY
      d.journal = (Array.isArray(d.journal) ? d.journal : []).filter((entry) => {
        const d2 = parseAt(entry.at)
        return d2 ? d2.getTime() >= cutoff : false
      })
    }, mode === 'all'
      ? { action: 'journal.clear', detail: 'Toutes les entrées du journal ont été supprimées' }
      : { action: 'journal.purge', detail: 'Entrées de plus de 90 jours supprimées' })
    setConfirmPurge(null)
    setPage(1)
    toast(mode === 'all' ? 'Journal vidé' : 'Anciennes entrées supprimées', 'ok')
  }

  if (!isSuper) {
    return <div className="card"><div className="empty">Cette rubrique est réservée au Super Administrateur.</div></div>
  }

  return (
    <>
      <h1>Journal d’activité</h1>
      <p className="sub">
        Historique des actions sensibles réalisées dans l’application : connexions, comptes, écoles,
        candidats, notes, cellules CAP, paramètres et données. Cette rubrique est visible uniquement
        par le Super Administrateur.
      </p>

      <div className="grid-4" style={{ marginBottom: 14 }}>
        <Kpi label="Entrées conservées" value={stats.total} hint={`Maximum ${JOURNAL_LIMIT}`} icon="bx-history" tone="indigo" />
        <Kpi label="Aujourd’hui" value={stats.today} hint="Actions du jour" icon="bx-calendar-check" tone="blue" />
        <Kpi label="7 derniers jours" value={stats.week} hint="Activité récente" icon="bx-time-five" tone="teal" />
        <Kpi label="Utilisateurs actifs" value={stats.people} hint="Auteurs distincts" icon="bx-group" tone="amber" />
      </div>

      <Card
        title="Historique des actions"
        icon="bx-history"
        tone="indigo"
        actions={
          <>
            <button className="btn" onClick={exportCSV} disabled={!filtered.length}>⬇ Export CSV</button>
            <button className="btn" onClick={() => setConfirmPurge('old')} disabled={!entries.length}>🧹 Purger &gt; 90 jours</button>
            <button className="btn danger" onClick={() => setConfirmPurge('all')} disabled={!entries.length}>🗑 Vider</button>
          </>
        }
      >
        <div className="grid-4 form-row" style={{ marginBottom: 12 }}>
          <label className="field">
            <span>Recherche</span>
            <input value={q} onChange={change(setQ)} placeholder="Nom, email, action, détail..." />
          </label>
          <label className="field">
            <span>Catégorie</span>
            <select value={kind} onChange={change(setKind)}>
              <option value="">Toutes</option>
              {Object.entries(JOURNAL_KINDS).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Utilisateur</span>
            <select value={actor} onChange={change(setActor)}>
              <option value="">Tous</option>
              {actors.map((a) => (
                <option key={a.key} value={a.key}>{a.name} ({a.count})</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Période</span>
            <select value={period} onChange={change(setPeriod)}>
              <option value="all">Tout l’historique</option>
              <option value="today">Aujourd’hui</option>
              <option value="7">7 derniers jours</option>
              <option value="30">30 derniers jours</option>
              <option value="90">90 derniers jours</option>
            </select>
          </label>
        </div>

        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <span className="mini">
            {entries.length
              ? <>Dernière activité : <b>{fmtFull(entries[0]?.at)}</b> · {filtered.length} entrée(s) affichée(s)</>
              : 'Aucune activité enregistrée pour le moment.'}
          </span>
          <button className="btn sm" onClick={resetFilters}>↺ Réinitialiser les filtres</button>
        </div>

        {rows.length ? (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Date &amp; heure</th>
                    <th>Utilisateur</th>
                    <th>Catégorie</th>
                    <th>Action</th>
                    <th>Détail</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((entry) => {
                    const meta = journalAction(entry.action)
                    return (
                      <tr key={entry.id}>
                        <td className="nowrap">
                          <b>{fmtDate(entry.at)}</b>
                          <div className="mini">{fmtTime(entry.at)}</div>
                        </td>
                        <td>
                          <div className="journal-author">
                            <b>{entry.name || 'Compte'}</b>
                            <Badge tone={meta.tone}>{ROLE_LABEL[entry.role] || entry.role || '—'}</Badge>
                          </div>
                          {entry.email && <div className="mini">{entry.email}</div>}
                        </td>
                        <td><Badge tone="info">{JOURNAL_KINDS[entry.kind || meta.kind] || 'Autre'}</Badge></td>
                        <td className="nowrap">
                          <span className="journal-action">
                            <i className={`bx ${meta.icon}`} aria-hidden="true" />
                            {meta.label}
                          </span>
                        </td>
                        <td className="journal-detail">{entry.detail || <span className="mini">—</span>}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div className="row" style={{ justifyContent: 'space-between', marginTop: 12 }}>
              <span className="mini">
                {filtered.length} entrée(s) · page {safePage} sur {pageCount}
              </span>
              <div className="row">
                <button className="btn sm" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                  ← Précédent
                </button>
                <button className="btn sm" disabled={safePage >= pageCount} onClick={() => setPage((p) => Math.min(pageCount, p + 1))}>
                  Suivant →
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="note">
            {entries.length
              ? 'Aucune entrée ne correspond aux filtres sélectionnés.'
              : 'Le journal se remplira automatiquement à la prochaine connexion ou action enregistrée.'}
          </div>
        )}
      </Card>

      {confirmPurge && (
        <Modal
          title={confirmPurge === 'all' ? 'Vider le journal' : 'Purger les anciennes entrées'}
          onClose={() => setConfirmPurge(null)}
          onConfirm={() => purge(confirmPurge)}
          confirmLabel={confirmPurge === 'all' ? 'Tout supprimer' : 'Purger'}
        >
          {confirmPurge === 'all' ? (
            <p>
              Toutes les entrées du journal vont être supprimées. Un enregistrement de cette
              suppression restera dans le journal.
            </p>
          ) : (
            <p>Toutes les entrées de plus de 90 jours vont être supprimées. Les plus récentes sont conservées.</p>
          )}
        </Modal>
      )}
    </>
  )
}
