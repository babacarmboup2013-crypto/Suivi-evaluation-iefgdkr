import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { Badge, Bars, Card, Kpi, LineChart } from '../components/ui'
import WeeklyStats from '../components/WeeklyStats'
import Objectives from '../components/Objectives'
import { MONTHS, RUBRICS, STATUS_LABEL, TESTS, rubricsForTest } from '../lib/constants'
import {
  aggregateStats, band, globalGenderStats, globalStats, recScore, recStatus, remediation, rubricAverages,
  studentsOf, testAverageForSchools, testStats, testStatsForSchools, visibleSchools,
} from '../lib/compute'
import { downloadFile, toCSV, studentDisplayName } from '../lib/utils'

const testOptionLabel = (t) => (t.k === 'S4' ? 'Grand Test (S4)' : `${t.label} — ${t.desc.split(' — ')[0]}`)

export default function GlobalView() {
  const { db, session, ui, setUI } = useApp()
  const schools = visibleSchools(db, session)
  const month = ui.synMonth
  const [testSel, setTestSel] = useState('all')
  const testObj = TESTS.find((t) => t.k === testSel) || null

  const baseStats = globalStats(db, schools, month)
  // Objectifs consolidés : test sélectionné ou tous les tests du mois.
  const stats = aggregateStats(db, schools, month, testObj ? testObj.k : null)
  const gender = globalGenderStats(db, schools, month, testObj ? testObj.k : null)

  // Classement de toutes les écoles (moyenne pondérée du mois ou du test).
  const ranked = schools
    .map((s) => {
      const c = testObj
        ? testStats(db, s.id, month, testObj.k)
        : aggregateStats(db, [s], month, null)
      return { school: s, value: c.avg, copies: c.done, total: c.total, scored: c.scored }
    })
    .sort((a, b) => b.value - a.value || a.school.name.localeCompare(b.school.name))

  // Toutes les écoles affichées sans aucune note ni absence.
  const noData = schools.filter((s) => {
    if (testObj) {
      const c = testStats(db, s.id, month, testObj.k)
      return c.done + c.partial + c.absent === 0
    }
    return TESTS.every((t) => {
      const c = testStats(db, s.id, month, t.k)
      return c.done + c.partial + c.absent === 0
    })
  })

  // Moyennes des rubriques : uniquement celles du test sélectionné.
  const rubItems = (() => {
    const rubrics = testObj ? rubricsForTest(testObj.k) : RUBRICS
    const totals = {}
    rubrics.forEach((r) => { totals[r.k] = { sum: 0, n: 0 } })
    schools.forEach((s) => TESTS.forEach((t) => {
      if (testObj && t.k !== testObj.k) return
      const ra = rubricAverages(db, s.id, month, t.k)
      rubrics.forEach((r) => {
        if (ra[r.k]?.n) {
          totals[r.k].sum += ra[r.k].avg * ra[r.k].n
          totals[r.k].n += ra[r.k].n
        }
      })
    }))
    return rubrics.map((r) => ({
      label: r.short,
      value: totals[r.k].n ? Math.round(totals[r.k].sum / totals[r.k].n) : 0,
      assessed: totals[r.k].n > 0,
      color: r.k.endsWith('C') ? '#3b82f6' : '#1d4ed8',
    }))
  })()
  const weakest = rubItems
    .filter((r) => r.assessed)
    .sort((a, b) => a.value - b.value)
    .slice(0, 3)

  const monthSeries = MONTHS.map((m) => (
    testObj
      ? testAverageForSchools(db, schools, m, testObj.k)
      : globalStats(db, schools, m).avg
  ))
  const testSeries = TESTS.map((t) => testAverageForSchools(db, schools, month, t.k))
  const weekly = TESTS.map((t) => ({ k: t.k, ...testStatsForSchools(db, schools, month, t.k) }))
  const weeklyRows = testObj ? weekly.filter((r) => r.k === testObj.k) : weekly

  const acts = []
  const needCount = schools.reduce((n, s) => n + remediation(db, s.id, month).length, 0)
  if (!schools.length) acts.push('Créer les écoles puis attribuer des opérateurs de saisie.')
  else if (!stats.done) acts.push(`Aucune saisie complète pour ${month} : lancer la campagne de saisie auprès des opérateurs.`)
  else {
    const rate = stats.total ? Math.round((stats.done / stats.total) * 100) : 0
    if (rate < 80) acts.push(`Avancement ${testObj ? testObj.label + ' ' : 'global '}à ${rate} % : relancer les écoles en retard (voir Supervision).`)
    weakest.forEach((w) => {
      if (w.value < 60) acts.push(`Rubrique la plus faible : « ${w.label} » (${w.value} %) — prévoir une formation régionale et des séquences de remédiation.`)
    })
    if (stats.avg && stats.avg < 50) acts.push('Moyenne globale sous le seuil de 50 % : généraliser les groupes de besoin et le suivi hebdomadaire.')
    if (!testObj) {
      const nonZero = monthSeries.filter(Boolean)
      if (nonZero.length > 1 && nonZero[nonZero.length - 1] < nonZero[0]) {
        acts.push('Tendance mensuelle à la baisse : renforcer la révision spiralaire entre les grands tests.')
      }
    }
  }
  if (noData.length) acts.push(`${noData.length} école(s) n’ont encore rien saisi pour ${testObj ? testObj.label : month} : les relancer en priorité.`)

  const exportGradesCSV = () => {
    const rows = [['École', 'District', 'Mois', 'Test', 'ID élève', 'Nom élève', 'Genre', ...rubricsForTest('S4').map((r) => `${r.short} /${r.max}`), 'Total /280', '%', 'Statut', 'Absent']]
    schools.forEach((s) => MONTHS.forEach((m) => TESTS.forEach((t) => (db.students[s.id] || []).forEach((st) => {
      const rec = (((db.grades[s.id] || {})[m] || {})[t.k] || {})[st.id] || {}
      const score = recScore(rec, t.k)
      rows.push([
        s.name, s.district ?? s.zone ?? '', m, t.label, st.id, studentDisplayName(st), st.genre === 'M' ? 'M' : st.genre === 'F' ? 'F' : '',
        ...rubricsForTest('S4').map((r) => (rec.vals?.[r.k] === undefined ? '' : rec.vals[r.k])),
        score.score, score.pct, STATUS_LABEL[recStatus(rec, t.k)], rec.absent ? 'Oui' : 'Non',
      ])
    }))))
    downloadFile('notes_cm2_complet.csv', toCSV(rows), 'text/csv;charset=utf-8')
  }

  return (
    <>
      <h1>Synthèse globale</h1>
      <p className="sub">
        Vue consolidée des {schools.length} écoles — mois de{' '}
        <select value={month} onChange={(e) => setUI({ ...ui, synMonth: e.target.value })}>
          {MONTHS.map((m) => <option key={m}>{m}</option>)}
        </select>
        {' · '}Test Hebdomadaire :{' '}
        <select value={testSel} onChange={(e) => setTestSel(e.target.value)}>
          <option value="all">Tous les tests</option>
          {TESTS.map((t) => <option key={t.k} value={t.k}>{testOptionLabel(t)}</option>)}
        </select>
      </p>

      {testObj ? (
        <div className="grid-4" style={{ marginBottom: 16 }}>
          <Kpi label={`Moyenne ${testObj.k === 'S4' ? 'Grand Test' : testObj.label}`} value={`${stats.avg} %`} hint={stats.avg ? band(db, stats.avg).label : 'Aucune donnée'} />
          <Kpi label="Copies complètes" value={`${stats.done} / ${stats.total}`} hint={`${stats.partial} partielle(s) · ${stats.absent} absent(s)`} />
          <Kpi label="À noter" value={stats.todo} hint={`${stats.scored} copie(s) exploitée(s)`} />
          <Kpi label="Écoles / élèves" value={`${schools.length} / ${baseStats.students}`} />
        </div>
      ) : (
        <div className="grid-4" style={{ marginBottom: 16 }}>
          <Kpi label="Moyenne globale" value={`${stats.avg} %`} hint={stats.avg ? band(db, stats.avg).label : 'Aucune donnée'} />
          <Kpi label="Note sur /20" value={(stats.avg / 5).toFixed(1).replace('.', ',')} hint={`${stats.scored} copies complètes`} />
          <Kpi label="Élèves à remédier" value={needCount} />
          <Kpi label="Écoles / élèves" value={`${schools.length} / ${baseStats.students}`} />
        </div>
      )}

      <Objectives
        stats={stats}
        title={`Objectifs de progression — ${testObj ? testOptionLabel(testObj) : 'tous les tests'} · ${month}`}
        note={`${schools.length} école(s) affichée(s). Les barres comparent la réalisation aux cibles de la campagne.`}
      />

      <Card title={`Répartition par genre — ${testObj ? testOptionLabel(testObj) : 'tous les tests'}`}>
        <div className="grid-4">
          <Kpi label="Filles" value={baseStats.gender.F} hint={`${baseStats.students ? Math.round((baseStats.gender.F / baseStats.students) * 100) : 0} %`} />
          <Kpi label="Garçons" value={baseStats.gender.M} hint={`${baseStats.students ? Math.round((baseStats.gender.M / baseStats.students) * 100) : 0} %`} />
          <Kpi label="Moyenne Filles" value={gender.F.scored ? `${gender.F.avg} %` : '—'} hint={`${gender.F.scored} copie(s)`} />
          <Kpi label="Moyenne Garçons" value={gender.M.scored ? `${gender.M.avg} %` : '—'} hint={`${gender.M.scored} copie(s)`} />
        </div>
        {baseStats.gender.other > 0 && <p className="mini" style={{ marginTop: 8 }}>Non renseigné : {baseStats.gender.other}</p>}
      </Card>

      <WeeklyStats
        rows={weeklyRows}
        title={`Statistiques ${testObj ? 'du test sélectionné' : 'par semaine et par domaine'}`}
        note={`${schools.length} école(s) · Mois : ${month}${testObj ? ` · Test : ${testOptionLabel(testObj)}` : ''}. Moyennes calculées sur les copies complètes, hors élèves absents.`}
      />

      {testObj && (
        <Card title={`Détail par école — ${testOptionLabel(testObj)}`}>
          {schools.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>École</th><th>District</th>
                    <th className="num">Complètes</th><th className="num">Partielles</th>
                    <th className="num">À noter</th><th className="num">Absents</th>
                    <th className="num">Moyenne</th><th>Palier</th>
                  </tr>
                </thead>
                <tbody>
                  {schools.map((s) => {
                    const c = testStats(db, s.id, month, testObj.k)
                    const b = band(db, c.avg)
                    return (
                      <tr key={s.id}>
                        <td><b>{s.name}</b></td>
                        <td>{s.district ?? s.zone ?? '—'}</td>
                        <td className="num">{c.done} / {c.total}</td>
                        <td className="num">{c.partial}</td>
                        <td className="num">{c.todo}</td>
                        <td className="num">{c.absent}</td>
                        <td className="num"><b>{c.scored ? `${c.avg} %` : '—'}</b></td>
                        <td>{c.scored ? <Badge tone={b.cls}>{b.label}</Badge> : <Badge>Non saisi</Badge>}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : <div className="empty">Aucune école visible.</div>}
        </Card>
      )}

      <div className="grid-2">
        <Card title={`Classement des écoles — ${testObj ? testOptionLabel(testObj) : 'moyenne du mois'}`}>
          <Bars items={ranked.slice(0, 15).map((r) => ({ label: r.school.name, value: r.value, color: r.value >= 50 ? '#16a34a' : '#dc2626' }))} />
        </Card>
        <Card title={`Moyennes des rubriques — ${testObj ? testOptionLabel(testObj) : 'toutes les rubriques'}`}>
          <Bars items={rubItems} />
        </Card>
      </div>

      <Card title={`Meilleures écoles — ${testObj ? testOptionLabel(testObj) : 'classement complet du mois'}`}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th style={{ width: 56 }}>Rang</th><th>École</th><th>District</th>
                <th className="num">Moyenne</th><th>Palier</th><th className="num">Copies</th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((r, i) => {
                const b = band(db, r.value)
                return (
                  <tr key={r.school.id}>
                    <td><Badge tone={i === 0 ? 'ok' : i < 3 ? 'info' : ''}>{i + 1}</Badge></td>
                    <td><b>{r.school.name}</b></td>
                    <td>{r.school.district ?? r.school.zone ?? '—'}</td>
                    <td className="num"><b>{r.scored ? `${r.value} %` : '—'}</b></td>
                    <td>{r.scored ? <Badge tone={b.cls}>{b.label}</Badge> : <Badge>Non saisi</Badge>}</td>
                    <td className="num">{r.copies} / {r.total}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="mini" style={{ marginTop: 8 }}>
          Classement de toutes les écoles affichées, de la meilleure moyenne à la plus faible.
        </p>
      </Card>

      <Card title={`Écoles qui n’ont pas saisi — ${testObj ? testOptionLabel(testObj) : 'tous les tests'} · ${month}`}>
        {noData.length ? (
          <>
            <div className="row" style={{ marginBottom: 10 }}>
              <Badge tone="danger">{noData.length} école(s) sans saisie</Badge>
              <span className="mini">Aucune note ni absence enregistrée pour ce périmètre.</span>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>École</th><th>District</th><th className="num">Élèves</th></tr></thead>
                <tbody>
                  {noData.map((s) => (
                    <tr key={s.id}>
                      <td><b>{s.name}</b></td>
                      <td>{s.district ?? s.zone ?? '—'}</td>
                      <td className="num">{studentsOf(db, s.id).length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : <p className="mini">Toutes les écoles affichées ont au moins une saisie. ✅</p>}
      </Card>

      {!testObj && (
        <Card title="Évolution globale — hebdomadaires vs Grand Test">
          <LineChart labels={TESTS.map((t) => t.label)} series={[{ name: 'Moyenne toutes écoles', color: '#1d4ed8', values: testSeries }]} />
          <div className="note">Le point S4 correspond au Grand Test (semaine 4, toutes les rubriques). La ligne pointillée matérialise le seuil de 50 %.</div>
        </Card>
      )}

      <Card title={`Évolution mois par mois — ${testObj ? testOptionLabel(testObj) : 'moyenne globale'}`}>
        <LineChart labels={MONTHS.map((m) => m.slice(0, 3))} series={[{ name: testObj ? testOptionLabel(testObj) : 'Moyenne globale', color: '#3b82f6', values: monthSeries }]} />
      </Card>

      <Card title="Diagnostic automatique & suggestions pédagogiques" actions={
        <div className="row no-print">
          <button className="btn" onClick={exportGradesCSV}>⬇ Export CSV des notes</button>
          {session.role === 'super' && <button className="btn" onClick={() => downloadFile('cm2_backup_complete.json', JSON.stringify({ type: 'cm2-full', data: db }, null, 2), 'application/json')}>⬇ Sauvegarde JSON</button>}
          <button className="btn" onClick={() => window.print()}>🖨 Imprimer / PDF</button>
        </div>
      }>
        {acts.length ? (
          <ol>{acts.map((a, i) => <li key={i} style={{ marginBottom: 6 }}>{a}</li>)}</ol>
        ) : <p className="mini">Aucune donnée suffisante pour un diagnostic.</p>}
      </Card>
    </>
  )
}
