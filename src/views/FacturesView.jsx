import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { Card, Kpi } from '../components/ui'
import { MONTHS, RUBRICS, STATUS_LABEL, TESTS, TOTAL } from '../lib/constants'
import {
  band, genderCounts, recMastery, recScore, recStatus, schoolTestSolutions, studentRemediation, testStats, studentsOf,
  visibleSchools,
} from '../lib/compute'
import { downloadFile, toCSV, studentDisplayName } from '../lib/utils'

const testOf = (test) => TESTS.find((t) => t.k === test) || TESTS[TESTS.length - 1]

export default function FacturesView() {
  const { db, session, ui, setUI, toast } = useApp()
  const schools = visibleSchools(db, session)
  const isSchoolUser = session.role === 'director' || session.role === 'operator'
  const [month, setMonth] = useState(ui.synMonth)
  const [test, setTest] = useState('ALL')
  const [entity, setEntity] = useState(isSchoolUser ? session.schoolId || '' : 'all')

  const testsToRun = test === 'ALL' ? TESTS.map((t) => t.k) : [test]
  const scoped = !entity || entity === 'all'
    ? schools
    : String(entity).startsWith('district:')
      ? schools.filter((s) => (s.district ?? s.zone) === String(entity).slice(9))
      : schools.filter((s) => s.id === entity)
  const single = scoped.length === 1 ? scoped[0] : null
  const sid = single ? single.id : (isSchoolUser ? session.schoolId : null)
  const entityName = single
    ? single.name
    : entity === 'all'
      ? `Toutes les écoles — ${Array.from(new Set(schools.map((s) => s.district ?? s.zone).filter(Boolean))).length} district(s)`
      : String(entity).startsWith('district:')
        ? String(entity).slice(9)
        : 'Périmètre'
  const entityLabel = single ? single.name : entityName

  const stats = (list, testKey) => {
    const out = { schools: list.length, students: 0, done: 0, absent: 0, scored: 0, scoreSum: 0, avg: 0, F: 0, M: 0, other: 0 }
    list.forEach((s) => {
      const sts = studentsOf(db, s.id)
      out.students += sts.length
      const gc = genderCounts(sts)
      out.F += gc.F; out.M += gc.M; out.other += gc.other
      const c = testStats(db, s.id, month, testKey)
      out.done += c.done; out.absent += c.absent; out.scored += c.scored; out.scoreSum += c.scoreSum
    })
    out.avg = out.scored ? Math.round((out.scoreSum / out.scored / TOTAL) * 100) : 0
    return out
  }

  const director = sid ? db.users.find((u) => u.role === 'director' && (u.schoolId === sid || u.scope === sid)) || null : null
  const operator = sid ? db.users.find((u) => u.role === 'operator' && (u.schoolId === sid || u.scope === sid)) || null : null
  const directorLabel = director
    ? `${director.name} · ${director.phone || db.schools.find((s) => s.id === sid)?.director || 'téléphone non renseigné'}`
    : (db.schools.find((s) => s.id === sid)?.director || 'Non défini')
  const operatorLabel = operator ? `${operator.name} · ${operator.phone || 'téléphone non renseigné'}` : 'Non défini'
  const masteryThreshold = db.bands?.mini ?? 50

  const masteryRateFor = (testKey) => {
    const sts = sid ? studentsOf(db, sid) : []
    if (!sts.length) return 0
    let good = 0
    sts.forEach((st) => {
      const rec = (db.grades[sid] || {})[month]?.[testKey]?.[st.id] || {}
      const score = recScore(rec)
      if (score.complete && !rec?.absent && score.pct >= masteryThreshold) good += 1
    })
    return sts.length ? Math.round((good / sts.length) * 100) : 0
  }

  const exportFicheCSV = () => {
    const rows = [['Mois', 'Test', 'Entité', 'École', 'District', 'ID élève', 'Nom élève', 'Genre', ...RUBRICS.map((r) => `${r.short} /${r.max}`), 'Total /280', '%', 'Statut', 'Absent']]
    scoped.forEach((s) => studentsOf(db, s.id).forEach((st) => {
      const rec = (((db.grades || {})[s.id] || {})[month] || {})[test]?.[st.id] || {}
      const score = recScore(rec)
      rows.push([
        month, testOf(test).label, single ? single.name : entity, s.name, s.district ?? s.zone ?? '',
        st.id, studentDisplayName(st), st.genre === 'M' ? 'M' : st.genre === 'F' ? 'F' : '',
        ...RUBRICS.map((r) => (rec.vals?.[r.k] === undefined ? '' : rec.vals[r.k])),
        score.score, score.pct, STATUS_LABEL[recStatus(rec)], rec.absent ? 'Oui' : 'Non',
      ])
    }))
    downloadFile(`fiche_${month}_${test}.csv`, toCSV(rows), 'text/csv;charset=utf-8')
  }

  const entityOptions = []
  if (!isSchoolUser) entityOptions.push({ value: 'all', label: 'Toutes les écoles (consolidé)' })
  schools.forEach((s) => {
    if (!isSchoolUser) entityOptions.push({ value: `district:${s.district ?? s.zone}`, label: `District : ${s.district ?? s.zone}` })
    entityOptions.push({ value: s.id, label: s.name })
  })

  return (
    <>
      <h1>Fiche de résultats — {entityName}</h1>
      <p className="sub">
        Mois de{' '}
        <select value={month} onChange={(e) => setMonth(e.target.value)}>
          {MONTHS.map((m) => <option key={m}>{m}</option>)}
        </select>
        {' '}· Test :{' '}
        <select value={test} onChange={(e) => setTest(e.target.value)}>
          <option value="ALL">Tous les tests (Hebdo + Mensuel)</option>
          {TESTS.map((t) => <option key={t.k} value={t.k}>{t.label} — {t.desc}</option>)}
        </select>
        {' '}· Périmètre :{' '}
        <select value={entity} onChange={(e) => setEntity(e.target.value)}>
          {entityOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </p>

      <Card title="Identification et indicateurs">
        <p className="sub" style={{ marginTop: 0 }}>
          {entityLabel}
          {single?.district ? ` — District : ${single.district}` : ''}
          {' '}· Mois : <b>{month}</b>
          <br />
          Directeur : {directorLabel} · Opérateur : {operatorLabel}
        </p>
        {single && (
          <p className="mini">
            Moyenne : {stats(scoped, testsToRun[0]).avg} % — Palier : {band(db, stats(scoped, testsToRun[0]).avg).label} — Maîtrise : {masteryRateFor(testsToRun[0])} %
          </p>
        )}
      </Card>

      {testsToRun.map((tk) => {
        const t = testOf(tk)
        const st = stats(scoped, tk)
        const isSingle = scoped.length === 1
        const c = sid ? testStats(db, sid, month, tk) : null
        const mastery = masteryRateFor(tk)
        const solutions = sid ? schoolTestSolutions(db, sid, month, tk) : []
        const ra = sid ? (() => {
          const raMap = {}
          ;['lcR', 'lcC', 'maR', 'maC', 'dmR', 'dmC', 'ddR', 'ddC'].forEach((k) => { raMap[k] = { avg: 0, n: 0 } })
          const students = studentsOf(db, sid)
          const data = (db.grades[sid] || {})[month]?.[tk] || {}
          ;['lcR', 'lcC', 'maR', 'maC', 'dmR', 'dmC', 'ddR', 'ddC'].forEach((k) => {
            let sum = 0
            let n = 0
            students.forEach((stu) => {
              const v = data[stu.id]?.vals?.[k]
              if (v !== undefined && v !== null && v !== '') { sum += Number(v); n += 1 }
            })
            raMap[k] = { avg: n ? Math.round((sum / n / 50) * 100) : 0, n }
          })
          return raMap
        })() : null
        const pointsFaibles = (() => {
          if (!ra) return []
          const list = []
          ;['lcR', 'lcC', 'maR', 'maC', 'dmR', 'dmC', 'ddR', 'ddC'].forEach((k) => {
            const r = RUBRICS.find((x) => x.k === k)
            const v = ra[k]
            if (v && v.n > 0 && v.avg < 60) list.push({ short: r.short, avg: v.avg, n: v.n })
          })
          return list.sort((a, b) => a.avg - b.avg).slice(0, 3)
        })()
        const pointsForts = (() => {
          if (!ra) return []
          const list = []
          ;['lcR', 'lcC', 'maR', 'maC', 'dmR', 'dmC', 'ddR', 'ddC'].forEach((k) => {
            const r = RUBRICS.find((x) => x.k === k)
            const v = ra[k]
            if (v && v.n > 0 && v.avg >= 60) list.push({ short: r.short, avg: v.avg, n: v.n })
          })
          return list.sort((a, b) => b.avg - a.avg).slice(0, 3)
        })()

        return (
          <Card key={tk} title={`Test ${t.label} — ${t.desc}`}>
            <div className="grid-4" style={{ marginBottom: 14 }}>
              <Kpi label="Moyenne du test" value={`${st.avg} %`} hint={st.scored ? `${st.scored} copie(s) complétée(s)` : 'Aucune copie complétée'} />
              <Kpi label="Élèves notés" value={`${st.scored}/${st.students}`} hint={`${st.done} élève(s) à ou au-dessus du seuil`} />
              <Kpi label="Maîtrise (seuil 50 %)" value={`${mastery} %`} hint={isSingle ? `F: ${st.F} · M: ${st.M} · NR: ${st.other}` : `Sur ${st.schools} école(s)`} />
              <Kpi label="Écoles concernées" value={`${st.schools}`} hint={`${st.students} élève(s) au total`} />
            </div>

            {isSingle && c ? (
              <>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Élève</th><th>Genre</th>
                        {RUBRICS.map((r) => <th key={r.k} className="num">{r.short} /{r.max}</th>)}
                        <th className="num">Total /{TOTAL}</th><th className="num">%</th><th>Palier</th><th>Statut</th><th>Absent</th>
                      </tr>
                    </thead>
                    <tbody>
                      {studentsOf(db, sid).map((stu) => {
                        const rec = (((db.grades || {})[sid] || {})[month] || {})[tk]?.[stu.id] || {}
                        const score = recScore(rec)
                        const level = band(db, score.pct)
                        const items = studentRemediation(db, rec)
                        return (
                          <tr key={stu.id}>
                            <td><b>{studentDisplayName(stu)}</b></td>
                            <td>{stu.genre === 'M' ? 'M' : stu.genre === 'F' ? 'F' : '—'}</td>
                            {RUBRICS.map((r) => <td key={r.k} className="num">{rec.vals?.[r.k] === undefined ? '' : rec.vals[r.k]}</td>)}
                            <td className="num">{score.score}</td>
                            <td className="num">{score.pct} %</td>
                            <td><span className={`badge ${level.cls}`}>{level.label}</span></td>
                            <td><span className={`badge ${recStatus(rec)}`}>{STATUS_LABEL[recStatus(rec)]}</span></td>
                            <td>{rec.absent ? 'Oui' : 'Non'}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="grid-2" style={{ marginTop: 14 }}>
                  <div>
                    <h3>Points forts</h3>
                    <ul className="mini" style={{ margin: 0, paddingLeft: 18 }}>
                      {pointsForts.length ? pointsForts.map((p, i) => <li key={i}>{p.short} — moyenne {p.avg} %</li>) : <li>Aucun point fort identifié pour ce test.</li>}
                    </ul>
                  </div>
                  <div>
                    <h3>Points faibles</h3>
                    <ul className="mini" style={{ margin: 0, paddingLeft: 18 }}>
                      {pointsFaibles.length ? pointsFaibles.map((p, i) => <li key={i}>{p.short} — moyenne {p.avg} % (sous seuil 60 %)</li>) : <li>Aucun point faible identifié pour ce test.</li>}
                    </ul>
                  </div>
                </div>
                <h3 style={{ marginTop: 14 }}>Remédiations recommandées</h3>
                <ul className="mini" style={{ margin: 0, paddingLeft: 18 }}>
                  {solutions.map((a, i) => <li key={i} style={{ marginBottom: 6 }}>{a.text}</li>)}
                </ul>
              </>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>École</th><th>District</th><th className="num">Moyenne</th><th className="num">Complétés</th><th className="num">À noter</th><th className="num">Absents</th><th className="num">Élèves</th></tr>
                  </thead>
                  <tbody>
                    {scoped.map((s) => {
                      const cc = testStats(db, s.id, month, tk)
                      const stt = studentsOf(db, s.id)
                      const gtc = genderCounts(stt)
                      const stAvg = cc.scored ? cc.avg : 0
                      return (
                        <tr key={s.id}>
                          <td><b>{s.name}</b></td>
                          <td>{s.district ?? s.zone ?? '—'}</td>
                          <td className="num">{stAvg} %</td>
                          <td className="num">{cc.done}</td>
                          <td className="num">{cc.todo + cc.partial}</td>
                          <td className="num">{cc.absent}</td>
                          <td className="num">{stt.length}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        )
      })}

      <div className="row no-print" style={{ marginTop: 14 }}>
        <button className="btn" onClick={exportFicheCSV}>⬇ Export CSV</button>
        <button className="btn primary" onClick={() => { const s=document.createElement('style'); s.id='print-landscape'; s.textContent='@page{size:landscape;margin:12mm}'; document.head.appendChild(s); window.addEventListener('afterprint',()=>s.remove(),{once:true}); window.print(); }}>🖨 Imprimer / PDF</button>
      </div>
    </>
  )
}
