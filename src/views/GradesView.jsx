import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { Badge, Card } from '../components/ui'
import { MONTHS, STATUS_LABEL, TESTS, rubricsForTest, testMax } from '../lib/constants'
import {
  band, genderCounts, genderPerf, isLocked, recMastery, recScore, recStatus, schoolById,
  schoolTestSolutions, studentRemediation, studentsOf, testData, testStats,
} from '../lib/compute'
import { clamp, downloadFile, num, studentDisplayName } from '../lib/utils'

export default function GradesView() {
  const { db, session, updateDB, ui, setUI, toast } = useApp()
  const [showReport, setShowReport] = useState(false)
  const [confirmValidate, setConfirmValidate] = useState(false)
  const sid = session.schoolId
  const isSchoolUser = session.role === 'director' || session.role === 'operator'
  // La campagne de notes est rattachée à décembre pour les écoles.
  const month = isSchoolUser ? 'Décembre' : ui.month
  const test = ui.test
  const [q, setQ] = useState('')
  const students = studentsOf(db, sid)
  const locked = isLocked(db, sid, month, test)
  const data = testData(db, sid, month, test)
  const stats = testStats(db, sid, month, test)
  const gCount = genderCounts(students)
  const gPerf = genderPerf(db, students, sid, month, test)
  const qn = q.trim().toLowerCase()
  const filtered = qn ? students.filter((s) => studentDisplayName(s).toLowerCase().includes(qn)) : students
  const rubrics = rubricsForTest(test)
  const max = testMax(test)

  const setGrade = (studentId, rubricKey, raw) => {
    if (locked) return
    const rubric = rubrics.find((r) => r.k === rubricKey)
    const value = raw === '' ? null : clamp(Math.round(num(raw)), 0, rubric.max)
    updateDB((d) => {
      d.grades[sid] = d.grades[sid] || {}
      d.grades[sid][month] = d.grades[sid][month] || {}
      d.grades[sid][month][test] = d.grades[sid][month][test] || {}
      const group = d.grades[sid][month][test]
      group[studentId] = group[studentId] || { vals: {}, absent: false }
      group[studentId].vals = group[studentId].vals || {}
      if (value === null) delete group[studentId].vals[rubricKey]
      else group[studentId].vals[rubricKey] = value
    })
  }

  const toggleAbsent = (studentId, checked) => {
    if (locked) return
    updateDB((d) => {
      d.grades[sid] = d.grades[sid] || {}
      d.grades[sid][month] = d.grades[sid][month] || {}
      d.grades[sid][month][test] = d.grades[sid][month][test] || {}
      const group = d.grades[sid][month][test]
      group[studentId] = group[studentId] || { vals: {}, absent: false }
      group[studentId].absent = checked
    })
  }

  const exportJSON = () => {
    const school = schoolById(db, sid)
    downloadFile(`ecole_${school.name.replace(/[^\w-]/g, '_')}.json`, JSON.stringify({
      type: 'cm2-school', exported: new Date().toISOString(),
      schoolId: sid, school, students: db.students[sid] || [],
      grades: db.grades[sid] || {}, locks: db.locks[sid] || {},
    }, null, 2), 'application/json')
    toast('Fichier école exporté', 'ok')
  }

  const doValidate = () => {
    updateDB((d) => {
      d.locks[sid] = d.locks[sid] || {}
      d.locks[sid][month] = d.locks[sid][month] || {}
      d.locks[sid][month][test] = true
    }, {
      action: 'grades.validate',
      detail: `${schoolById(db, sid)?.name || sid} · ${month} · ${TESTS.find((t) => t.k === test)?.label || test} — saisie validée et verrouillée`,
    })
    setConfirmValidate(false)
    setShowReport(true)
    toast('Saisie validée et verrouillée', 'ok')
  }

  const validateTest = () => {
    const c = testStats(db, sid, month, test)
    const missing = c.total - c.done - c.absent
    if (missing > 0) { setConfirmValidate(true); return }
    doValidate()
  }

  if (!students.length) {
    return (
      <>
        <h1>Saisie des notes</h1>
        <div className="card"><div className="empty"><div className="empty-icon">🧾</div>Créez d’abord la liste des élèves dans « Mes élèves ».</div></div>
      </>
    )
  }

  return (
    <>
      <h1>Saisie des notes — {schoolById(db, sid)?.name}</h1>
      <p className="sub">Saisissez les notes sur la liste complète. La sauvegarde est automatique.</p>

      <Card actions={
        <div className="row">
          <label className="field"><span>Mois scolaire</span>
            {isSchoolUser ? (
              <div style={{ paddingTop: 6 }}><Badge tone="info">Décembre</Badge></div>
            ) : (
              <select value={month} onChange={(e) => setUI({ ...ui, month: e.target.value })}>
                {MONTHS.map((m) => <option key={m}>{m}</option>)}
              </select>
            )}
          </label>
          <div className="row no-print" style={{ marginLeft: 'auto' }}>
            <button className="btn" onClick={() => setShowReport(true)}>📋 Synthèse individuelle</button>
            {!locked && <button className="btn primary" onClick={validateTest}>✓ Valider la saisie</button>}
            {session.role === 'super' && <button className="btn" onClick={exportJSON}>⬇ Exporter mon école (.json)</button>}
            <button className="btn" onClick={() => window.print()}>🖨 Imprimer</button>
          </div>
        </div>
      }>
        <div className="tabs">
          {TESTS.map((t) => (
            <button key={t.k} className={`tab ${t.k === test ? 'active' : ''}`} onClick={() => setUI({ ...ui, test: t.k })}>
              {t.label} <span className="mini">{t.desc}</span>
            </button>
          ))}
        </div>

        {locked && <div className="note danger">🔒 La saisie de ce test est verrouillée par l’administrateur. Contactez-le pour la déverrouiller.</div>}

        <div className="note">
          <b>{test === 'S4' ? 'Grand Test — toutes les rubriques' : TESTS.find((t) => t.k === test)?.desc}</b>
          {' · '}
          {rubrics.map((r) => <span key={r.k} className="mini">{r.short} ≥ {db.thresholds[r.k]} · </span>)}
          <span className="mini">Total ≥ {test === 'S4' ? db.totalThreshold : max / 2}/{max}</span>
          <br />
          Statuts : <Badge tone="todo">À noter</Badge> <Badge tone="partial">Partiel</Badge> <Badge tone="done">Noté</Badge> <Badge tone="absent">Absent</Badge>
          {' · '}Seuil de maîtrise : 50 % par rubrique.
        </div>

        <div className="row" style={{ marginBottom: 10 }}>
          <Badge tone="done">Noté : {stats.done}</Badge>
          <Badge tone="warn">Partiel : {stats.partial}</Badge>
          <Badge tone="">À noter : {stats.todo}</Badge>
          <Badge tone="danger">Absent : {stats.absent}</Badge>
          <span className="mini">Moyenne : {stats.avg} %</span>
          <span className="mini">F: {gCount.F} ({gPerf.F.scored ? `${gPerf.F.avg}%` : '—'}) · M: {gCount.M} ({gPerf.M.scored ? `${gPerf.M.avg}%` : '—'})</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un élève..." style={{ marginLeft: 'auto', minWidth: 220 }} />
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Élève</th>
                {rubrics.map((r) => <th key={r.k} className="num" title={r.label}>{r.short}<br /><span className="mini">/{r.max}</span></th>)}
                <th className="num">Total</th><th>Palier</th><th>Maîtrise</th><th>Statut</th><th>Absent</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((st) => {
                const rec = data[st.id]
                const score = recScore(rec, test)
                const mastery = recMastery(db, rec, test)
                const status = recStatus(rec, test)
                const b = band(db, score.pct)
                return (
                  <tr key={st.id}>
                    <td><b>{studentDisplayName(st)}</b></td>
                    {rubrics.map((r) => (
                      <td key={r.k} className="num">
                        <input
                          type="number" min="0" max={r.max} step="1"
                          value={rec?.vals?.[r.k] ?? ''}
                          disabled={locked || Boolean(rec?.absent)}
                          onChange={(e) => setGrade(st.id, r.k, e.target.value)}
                          aria-label={`${studentDisplayName(st)} ${r.short}`}
                        />
                      </td>
                    ))}
                    <td className="num">{score.score} / {max} <span className="mini">({score.pct} %)</span></td>
                    <td><Badge tone={b.cls}>{b.label}</Badge></td>
                    <td className="num">{mastery.rub.filter((x) => x === true).length}/{rubrics.length}{mastery.total ? ' ✔' : ''}</td>
                    <td><Badge tone={status}>{STATUS_LABEL[status]}</Badge></td>
                    <td>
                      <input
                        type="checkbox" className="chk" checked={Boolean(rec?.absent)}
                        disabled={locked} onChange={(e) => toggleAbsent(st.id, e.target.checked)}
                        title="Absent"
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {confirmValidate && (
        <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) setConfirmValidate(false) }}>
          <div className="modal">
            <div className="modal-head">Valider la saisie</div>
            <div className="modal-body"><p>{testStats(db, sid, month, test).total - testStats(db, sid, month, test).done - testStats(db, sid, month, test).absent} élève(s) ne sont pas complètement notés. Verrouiller quand même ?</p></div>
            <div className="modal-foot">
              <button className="btn" onClick={() => setConfirmValidate(false)}>Annuler</button>
              <button className="btn primary" onClick={doValidate}>Valider quand même</button>
            </div>
          </div>
        </div>
      )}
      {showReport && <StudentReportModal db={db} sid={sid} month={month} test={test} onClose={() => setShowReport(false)} />}
    </>
  )
}

function StudentReportModal({ db, sid, month, test, onClose }) {
  const [openStudent, setOpenStudent] = useState(null)
  const school = schoolById(db, sid)
  const students = studentsOf(db, sid)
  const data = testData(db, sid, month, test)
  const stats = testStats(db, sid, month, test)
  const testLabel = TESTS.find((t) => t.k === test)?.label || test
  const rubrics = rubricsForTest(test)
  const max = testMax(test)
  const solutions = schoolTestSolutions(db, sid, month, test)
  const gCount = genderCounts(students)
  const gPerf = genderPerf(db, students, sid, month, test)

  return (
    <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal" style={{ maxWidth: 1150, width: '96vw' }}>
        <div className="modal-head">Synthèse individuelle — {school?.name} · {month} · {testLabel}</div>
        <div className="modal-body">
          <div className="row" style={{ marginBottom: 12 }}>
            <Badge tone="done">Noté : {stats.done}/{stats.total}</Badge>
            <Badge tone="warn">Partiel : {stats.partial}</Badge>
            <Badge tone="">À noter : {stats.todo}</Badge>
            <Badge tone="danger">Absent : {stats.absent}</Badge>
            <span className="mini">Moyenne : {stats.avg} %</span>
            <span className="mini">F: {gCount.F} ({gPerf.F.scored ? `${gPerf.F.avg}%` : '—'}) · M: {gCount.M} ({gPerf.M.scored ? `${gPerf.M.avg}%` : '—'})</span>
          </div>

          <div className="card" style={{ marginBottom: 12 }}>
            <div className="card-head"><div><h3>Solutions globales pour l’école</h3><p>Actions recommandées selon les résultats du test</p></div></div>
            <div className="card-body">
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {solutions.map((s, i) => <li key={i} style={{ marginBottom: 6 }}>{s}</li>)}
              </ul>
            </div>
          </div>

          <div className="table-wrap" style={{ maxHeight: '38vh' }}>
            <table>
              <thead>
                <tr>
                  <th>Élève</th>
                  {rubrics.map((r) => <th key={r.k} className="num" title={r.label}>{r.short}<br /><span className="mini">/{r.max}</span></th>)}
                  <th className="num">Total</th><th>%</th><th>/20</th><th>Palier</th><th>Maîtrise</th><th>Statut</th>
                </tr>
              </thead>
              <tbody>
                {students.map((st) => {
                  const rec = data[st.id]
                  const score = recScore(rec, test)
                  const mastery = recMastery(db, rec, test)
                  const status = recStatus(rec, test)
                  const b = band(db, score.pct)
                  return (
                    <tr key={st.id}>
                      <td><b>{studentDisplayName(st)}</b></td>
                      {rubrics.map((r) => {
                        const v = rec?.vals?.[r.k]
                        const ok = v !== undefined && v !== null && v !== '' ? Number(v) >= db.thresholds[r.k] : null
                        return <td key={r.k} className="num" style={{ color: ok === false ? '#dc2626' : ok === true ? '#15803d' : undefined }}>{v ?? '—'}</td>
                      })}
                      <td className="num">{score.score}/{max}</td>
                      <td className="num">{score.pct} %</td>
                      <td className="num">{(score.score / max * 20).toFixed(1).replace('.', ',')}</td>
                      <td><Badge tone={b.cls}>{b.label}</Badge></td>
                      <td className="num">{mastery.rub.filter((x) => x === true).length}/{rubrics.length}{mastery.total ? ' ✔' : ''}</td>
                      <td><Badge tone={status}>{STATUS_LABEL[status]}</Badge></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="card" style={{ marginTop: 12 }}>
            <div className="card-head"><div><h3>Remédiation par élève</h3><p>Cliquez sur un élève pour consulter ses propositions</p></div></div>
            <div className="card-body" style={{ maxHeight: '28vh', overflow: 'auto' }}>
              {students.map((st) => {
                const rec = data[st.id]
                const items = studentRemediation(db, rec, test)
                const hasIssue = items.some((i) => i.type !== 'ok')
                const open = openStudent === st.id
                return (
                  <div key={st.id} style={{ padding: '8px 0', borderBottom: '1px solid #f1f5f9' }}>
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <div className="row">
                        <b>{studentDisplayName(st)}</b>
                        <Badge tone={hasIssue ? 'danger' : 'ok'}>{hasIssue ? 'À remédier' : 'Maîtrise'}</Badge>
                      </div>
                      <button className="btn sm" onClick={() => setOpenStudent(open ? null : st.id)}>
                        {open ? 'Masquer' : 'Consulter'}
                      </button>
                    </div>
                    {open && (
                      <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                        {items.map((it, i) => <li key={i} style={{ marginBottom: 4, color: it.type === 'ok' ? '#15803d' : undefined }}>{it.text}</li>)}
                      </ul>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          <p className="mini" style={{ marginTop: 10 }}>Rouge : sous le seuil de maîtrise. Vert : seuil atteint. — : non saisi.</p>
        </div>
        <div className="modal-foot">
          <button className="btn" onClick={() => window.print()}>🖨 Imprimer</button>
          <button className="btn primary" onClick={onClose}>Fermer</button>
        </div>
      </div>
    </div>
  )
}
