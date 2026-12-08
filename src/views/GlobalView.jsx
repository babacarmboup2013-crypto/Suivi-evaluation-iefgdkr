import { useApp } from '../context/AppContext'
import { Bars, Card, Kpi, LineChart } from '../components/ui'
import WeeklyStats from '../components/WeeklyStats'
import { MONTHS, RUBRICS, STATUS_LABEL, TESTS, rubricsForTest } from '../lib/constants'
import {
  band, globalGenderStats, globalStats, recScore, recStatus, remediation, rubricAverages,
  schoolMonthAvg, testAverageForSchools, testStatsForSchools, visibleSchools,
} from '../lib/compute'
import { downloadFile, toCSV, studentDisplayName } from '../lib/utils'

export default function GlobalView() {
  const { db, session, ui, setUI } = useApp()
  const schools = visibleSchools(db, session)
  const month = ui.synMonth
  const stats = globalStats(db, schools, month)
  const gender = globalGenderStats(db, schools, month)

  const ranked = schools
    .map((s) => ({ school: s, value: schoolMonthAvg(db, s.id, month) }))
    .sort((a, b) => b.value - a.value)

  const rubTotals = {}
  RUBRICS.forEach((r) => { rubTotals[r.k] = { sum: 0, n: 0 } })
  schools.forEach((s) => TESTS.forEach((t) => {
    const ra = rubricAverages(db, s.id, month, t.k)
    RUBRICS.forEach((r) => {
      if (ra[r.k]?.n) { rubTotals[r.k].sum += ra[r.k].avg; rubTotals[r.k].n += 1 }
    })
  }))
  const rubItems = RUBRICS.map((r) => ({
    label: r.short,
    value: rubTotals[r.k].n ? Math.round(rubTotals[r.k].sum / rubTotals[r.k].n) : 0,
    assessed: rubTotals[r.k].n > 0,
    color: r.k.endsWith('C') ? '#3b82f6' : '#1d4ed8',
  }))
  const weakest = rubItems
    .filter((r) => r.assessed)
    .sort((a, b) => a.value - b.value)
    .slice(0, 3)
  const monthSeries = MONTHS.map((m) => globalStats(db, schools, m).avg)
  const testSeries = TESTS.map((t) => testAverageForSchools(db, schools, month, t.k))
  const weekly = TESTS.map((t) => ({ k: t.k, ...testStatsForSchools(db, schools, month, t.k) }))

  const acts = []
  const needCount = schools.reduce((n, s) => n + remediation(db, s.id, month).length, 0)
  if (!schools.length) acts.push('Créer les écoles puis attribuer des opérateurs de saisie.')
  else if (!stats.done) acts.push(`Aucune saisie complète pour ${month} : lancer la campagne de saisie auprès des opérateurs.`)
  else {
    const rate = Math.round((stats.done / (stats.students * TESTS.length || 1)) * 100)
    if (rate < 80) acts.push(`Avancement global à ${rate} % : relancer les écoles en retard (voir Supervision).`)
    weakest.forEach((w) => {
      if (w.value < 60) acts.push(`Rubrique la plus faible : « ${w.label} » (${w.value} %) — prévoir une formation régionale et des séquences de remédiation.`)
    })
    if (stats.avg && stats.avg < 50) acts.push('Moyenne globale sous le seuil de 50 % : généraliser les groupes de besoin et le suivi hebdomadaire.')
    const nonZero = monthSeries.filter(Boolean)
    if (nonZero.length > 1 && nonZero[nonZero.length - 1] < nonZero[0]) {
      acts.push('Tendance mensuelle à la baisse : renforcer la révision spiralaire entre les grands tests.')
    }
  }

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
      </p>

      <div className="grid-4" style={{ marginBottom: 16 }}>
        <Kpi label="Moyenne globale" value={`${stats.avg} %`} hint={stats.avg ? band(db, stats.avg).label : 'Aucune donnée'} />
        <Kpi label="Note sur /20" value={(stats.avg / 5).toFixed(1).replace('.', ',')} hint={`${stats.scored} copies complètes`} />
        <Kpi label="Élèves à remédier" value={needCount} />
        <Kpi label="Écoles / élèves" value={`${schools.length} / ${stats.students}`} />
      </div>

      <Card title="Répartition par genre">
        <div className="grid-4">
          <Kpi label="Filles" value={stats.gender.F} hint={`${stats.students ? Math.round((stats.gender.F / stats.students) * 100) : 0} %`} />
          <Kpi label="Garçons" value={stats.gender.M} hint={`${stats.students ? Math.round((stats.gender.M / stats.students) * 100) : 0} %`} />
          <Kpi label="Moyenne Filles" value={gender.F.scored ? `${gender.F.avg} %` : '—'} hint={`${gender.F.scored} copies`} />
          <Kpi label="Moyenne Garçons" value={gender.M.scored ? `${gender.M.avg} %` : '—'} hint={`${gender.M.scored} copies`} />
        </div>
        {stats.gender.other > 0 && <p className="mini" style={{ marginTop: 8 }}>Non renseigné : {stats.gender.other}</p>}
      </Card>

      <WeeklyStats
        rows={weekly}
        note={`${schools.length} école(s) · Mois : ${month}. Moyennes calculées sur les copies complètes, hors élèves absents.`}
      />

      <div className="grid-2">
        <Card title="Classement des écoles (moyenne du mois)">
          <Bars items={ranked.slice(0, 15).map((r) => ({ label: r.school.name, value: r.value, color: r.value >= 50 ? '#16a34a' : '#dc2626' }))} />
        </Card>
        <Card title="Moyennes des 8 rubriques">
          <Bars items={rubItems} />
        </Card>
      </div>

      <Card title="Évolution globale — hebdomadaires vs Grand Test">
        <LineChart labels={TESTS.map((t) => t.label)} series={[{ name: 'Moyenne toutes écoles', color: '#1d4ed8', values: testSeries }]} />
        <div className="note">Le point S4 correspond au Grand Test (semaine 4, toutes les rubriques). La ligne pointillée matérialise le seuil de 50 %.</div>
      </Card>

      <Card title="Évolution mois par mois (moyenne globale)">
        <LineChart labels={MONTHS.map((m) => m.slice(0, 3))} series={[{ name: 'Moyenne globale', color: '#3b82f6', values: monthSeries }]} />
      </Card>

      <Card title="Diagnostic automatique & suggestions pédagogiques" actions={
        <div className="row no-print">
          <button className="btn" onClick={exportGradesCSV}>⬇ Export CSV des notes</button>
          <button className="btn" onClick={() => downloadFile('cm2_backup_complete.json', JSON.stringify({ type: 'cm2-full', data: db }, null, 2), 'application/json')}>⬇ Sauvegarde JSON</button>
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
