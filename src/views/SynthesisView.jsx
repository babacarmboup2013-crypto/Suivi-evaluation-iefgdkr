import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { Badge, Bars, Card, Kpi, LineChart } from '../components/ui'
import WeeklyStats from '../components/WeeklyStats'
import Objectives from '../components/Objectives'
import { MONTHS, STATUS_LABEL, TESTS, rubricsForTest, testMax } from '../lib/constants'
import {
  aggregateStats, band, diagnose, genderCounts, genderPerf, recMastery, recScore, recStatus,
  rubricAverages, schoolById, schoolTestSolutions, studentsOf, testData, testStats, visibleSchools,
} from '../lib/compute'
import { downloadFile, toCSV, studentDisplayName } from '../lib/utils'

const testOptionLabel = (t) => (t.k === 'S4' ? 'Grand Test (S4)' : `${t.label} — ${t.desc.split(' — ')[0]}`)
const testTitle = (k) => (k === 'S4' ? 'Grand Test' : `Test ${k}`)

export default function SynthesisView() {
  const { db, session, ui, setUI } = useApp()
  const schools = visibleSchools(db, session)
  const isSchoolUser = session.role === 'director' || session.role === 'operator'
  const sid = isSchoolUser
    ? session.schoolId
    : (schools.some((s) => s.id === ui.synSchool) ? ui.synSchool : schools[0]?.id)
  const school = schoolById(db, sid)
  const month = isSchoolUser ? 'Décembre' : ui.synMonth
  const [testSel, setTestSel] = useState('all')
  const testObj = TESTS.find((t) => t.k === testSel) || null

  const directorUser = db.users.find((u) => u.role === 'director' && (u.schoolId === sid || u.scope === sid)) || null
  const operatorUser = db.users.find((u) => u.role === 'operator' && (u.schoolId === sid || u.scope === sid)) || null
  const directorLabel = directorUser
    ? `${directorUser.name} · ${directorUser.phone || school?.director || 'téléphone non renseigné'}`
    : (school?.director || 'Non défini')
  const operatorLabel = operatorUser
    ? `${operatorUser.name} · ${operatorUser.phone || 'téléphone non renseigné'}`
    : 'Non défini'

  if (!school) {
    return <div className="card"><div className="empty">Aucune école disponible.</div></div>
  }

  const students = studentsOf(db, sid)
  const diag = diagnose(db, sid, month)
  const reference = testObj ? testObj.k : diag.reference
  const refLabel = testTitle(reference)
  const refStats = testStats(db, sid, month, reference)
  const goals = aggregateStats(db, [school], month, testObj ? testObj.k : null)
  const gt = testStats(db, sid, month, 'S4')
  const hebdo = TESTS.slice(0, 3).map((t) => testStats(db, sid, month, t.k))
  const weekly = TESTS.map((t) => ({ k: t.k, ...testStats(db, sid, month, t.k) }))
  const weeklyRows = testObj ? weekly.filter((r) => r.k === testObj.k) : weekly
  const data = testData(db, sid, month, reference)
  const avg = goals.avg
  const gCount = genderCounts(students)
  const gPerf = genderPerf(db, students, sid, month, reference)
  const ra = testObj ? rubricAverages(db, sid, month, reference) : diag.ra
  const needList = testObj
    ? students.filter((st) => {
      const rec = data[st.id]
      if (!rec || rec.absent) return true
      return !recMastery(db, rec, reference).total
    })
    : diag.need
  const acts = testObj ? schoolTestSolutions(db, sid, month, reference) : diag.acts

  const exportJSON = () => {
    downloadFile(`ecole_${school.name.replace(/[^\w-]/g, '_')}.json`, JSON.stringify({
      type: 'cm2-school', exported: new Date().toISOString(),
      schoolId: sid, school, students: db.students[sid] || [],
      grades: db.grades[sid] || {}, locks: db.locks[sid] || {},
    }, null, 2), 'application/json')
  }

  const exportCSV = () => {
    const rows = [['Mois', 'Test', 'Élève', 'Genre', ...rubricsForTest('S4').map((r) => `${r.short} /${r.max}`), 'Total /280', '%', 'Statut']]
    MONTHS.forEach((m) => TESTS.forEach((t) => studentsOf(db, sid).forEach((st) => {
      const rec = testData(db, sid, m, t.k)[st.id] || {}
      const score = recScore(rec, t.k)
      rows.push([
        m, t.label, studentDisplayName(st), st.genre === 'M' ? 'M' : st.genre === 'F' ? 'F' : '',
        ...rubricsForTest('S4').map((r) => (rec.vals?.[r.k] === undefined ? '' : rec.vals[r.k])),
        score.score, score.pct, STATUS_LABEL[recStatus(rec, t.k)],
      ])
    })))
    downloadFile(`ecole_${school.name.replace(/[^\w-]/g, '_')}_notes.csv`, toCSV(rows), 'text/csv;charset=utf-8')
  }

  return (
    <>
      <h1>{isSchoolUser ? 'Ma synthèse' : 'Synthèse par école'} — {school.name}</h1>
      <p className="sub">
        {(school.district ?? school.zone) ? `District : ${school.district ?? school.zone} · ` : ''}
        Directeur : {directorLabel} · Opérateur : {operatorLabel} · Mois :{' '}
        {isSchoolUser ? (
          <b>Décembre</b>
        ) : (
          <select value={month} onChange={(e) => setUI({ ...ui, synMonth: e.target.value })}>
            {MONTHS.map((m) => <option key={m}>{m}</option>)}
          </select>
        )}
        {!isSchoolUser && schools.length > 1 && (
          <> · École :{' '}
            <select value={sid} onChange={(e) => setUI({ ...ui, synSchool: e.target.value })}>
              {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </>
        )}
        {' · '}Test Hebdomadaire :{' '}
        <select value={testSel} onChange={(e) => setTestSel(e.target.value)}>
          <option value="all">Tous les tests</option>
          {TESTS.map((t) => <option key={t.k} value={t.k}>{testOptionLabel(t)}</option>)}
        </select>
      </p>

      {testObj ? (
        <div className="grid-4" style={{ marginBottom: 16 }}>
          <Kpi label={`Moyenne ${refLabel}`} value={`${refStats.avg} %`} hint={refStats.avg ? band(db, refStats.avg).label : '—'} />
          <Kpi label="Élèves" value={students.length} hint={`F: ${gCount.F} · M: ${gCount.M}${gCount.other ? ` · NR: ${gCount.other}` : ''}`} />
          <Kpi label="Copies complètes" value={`${refStats.done} / ${refStats.total}`} hint={`${refStats.partial} partielle(s) · ${refStats.absent} absent(s)`} />
          <Kpi label="À remédier" value={needList.length} />
        </div>
      ) : (
        <div className="grid-4" style={{ marginBottom: 16 }}>
          <Kpi label="Moyenne du mois" value={`${avg} %`} hint={avg ? band(db, avg).label : '—'} />
          <Kpi label="Élèves" value={students.length} hint={`F: ${gCount.F} · M: ${gCount.M}${gCount.other ? ` · NR: ${gCount.other}` : ''}`} />
          <Kpi label="Grand Test" value={gt.scored ? `${gt.avg} %` : '—'} hint={`${gt.done}/${gt.total} notés`} />
          <Kpi label="À remédier" value={diag.need.length} />
        </div>
      )}

      <Objectives
        stats={goals}
        title={`Objectifs de l’école — ${testObj ? testOptionLabel(testObj) : 'tous les tests'} · ${month}`}
        note={`${school.name} · ${students.length} élève(s). Les barres comparent la réalisation aux cibles de la campagne.`}
      />

      <WeeklyStats
        rows={weeklyRows}
        title={`Statistiques ${testObj ? 'du test sélectionné' : 'par semaine et par domaine'}`}
        note={`École : ${school.name} · Mois : ${month}${testObj ? ` · Test : ${testOptionLabel(testObj)}` : ''}. Moyennes calculées sur les copies complètes, hors élèves absents.`}
      />

      <Card title={`Répartition par genre — ${refLabel}`}>
        <div className="grid-4">
          <Kpi label="Filles" value={gCount.F} hint={`${students.length ? Math.round((gCount.F / students.length) * 100) : 0} %`} />
          <Kpi label="Garçons" value={gCount.M} hint={`${students.length ? Math.round((gCount.M / students.length) * 100) : 0} %`} />
          <Kpi label="Moyenne Filles" value={gPerf.F.scored ? `${gPerf.F.avg} %` : '—'} hint={`${gPerf.F.scored} copies`} />
          <Kpi label="Moyenne Garçons" value={gPerf.M.scored ? `${gPerf.M.avg} %` : '—'} hint={`${gPerf.M.scored} copies`} />
        </div>
      </Card>

      {testObj ? (
        <Card title={`Maîtrise des rubriques — ${refLabel}`}>
          <Bars items={rubricsForTest(reference).map((r) => ({ label: r.short, value: ra[r.k]?.avg || 0, color: r.k.endsWith('C') ? '#3b82f6' : '#1d4ed8' }))} />
        </Card>
      ) : (
        <div className="grid-2">
          <Card title="Évolution hebdomadaire vs Grand Test">
            <LineChart
              labels={TESTS.map((t) => t.label)}
              series={[{ name: 'Moyenne de l’école', color: '#1d4ed8', values: [...hebdo.map((c) => c.avg), gt.avg] }]}
            />
          </Card>
          <Card title={`Maîtrise des rubriques (test : ${reference})`}>
            <Bars items={rubricsForTest(reference).map((r) => ({ label: r.short, value: diag.ra[r.k]?.avg || 0, color: r.k.endsWith('C') ? '#3b82f6' : '#1d4ed8' }))} />
          </Card>
        </div>
      )}

      <Card title={`Détail des élèves — ${refLabel}`}>
        {students.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Élève</th><th>Total</th><th>%</th><th>Palier</th><th>Rubriques maîtrisées</th><th>Statut</th></tr></thead>
              <tbody>
                {students.map((st) => {
                  const rec = data[st.id]
                  const score = recScore(rec, reference)
                  const mastery = recMastery(db, rec, reference)
                  const status = recStatus(rec, reference)
                  const b = band(db, score.pct)
                  return (
                    <tr key={st.id}>
                      <td><b>{studentDisplayName(st)}</b></td>
                      <td className="num">{score.score}/{testMax(reference)}</td>
                      <td className="num">{score.pct} %</td>
                      <td><Badge tone={b.cls}>{b.label}</Badge></td>
                      <td className="num">{mastery.rub.filter((x) => x === true).length}/{rubricsForTest(reference).length}</td>
                      <td><Badge tone={status}>{STATUS_LABEL[status]}</Badge></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : <div className="empty">Aucun élève. Ajoutez la liste dans « Mes élèves ».</div>}
      </Card>

      <Card title={`Groupe de besoin — ${testObj ? refLabel : 'élèves à remédier'}`} actions={
        <div className="row no-print">
          <button className="btn" onClick={exportJSON}>⬇ Exporter mon école (.json)</button>
          <button className="btn" onClick={exportCSV}>⬇ Export CSV</button>
          <button className="btn" onClick={() => window.print()}>🖨 Imprimer / PDF</button>
        </div>
      }>
        {needList.length ? (
          <div className="row">{needList.map((st) => <Badge key={st.id} tone="danger">{studentDisplayName(st)}</Badge>)}</div>
        ) : <p className="mini">Aucun élève identifié comme étant en besoin de remédiation.</p>}
        <h3 style={{ marginTop: 16 }}>Diagnostic automatique</h3>
        <ol>{acts.map((a, i) => <li key={i} style={{ marginBottom: 6 }}>{a}</li>)}</ol>
        {!testObj && diag.strengths.length > 0 && <p className="mini"><b>Points forts :</b> {diag.strengths.join(' · ')}</p>}
      </Card>
    </>
  )
}
