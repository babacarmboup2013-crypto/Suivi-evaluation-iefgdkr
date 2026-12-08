import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { Badge, Card, FileButton, Kpi, Modal } from '../components/ui'
import { MONTHS, STATUS_LABEL, TESTS, rubricsForTest, testMax } from '../lib/constants'
import { isRestrictedAdmin } from '../lib/access'
import {
  band, genderCounts, genderPerf, globalGenderStats, globalStats, isLocked, recMastery, recScore, recStatus,
  schoolTestSolutions, studentRemediation, studentsOf, testData, testStats, visibleSchools,
} from '../lib/compute'
import { deepClone, downloadFile, mergeInto, toCSV, studentDisplayName } from '../lib/utils'

export default function SupervisionView() {
  const { db, session, updateDB, ui, setUI, toast } = useApp()
  const [report, setReport] = useState(null) // { sid, month, test }
  const [confirmAll, setConfirmAll] = useState(false)
  const [includeEmpty, setIncludeEmpty] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetTest, setResetTest] = useState('all')
  const [keepLocks, setKeepLocks] = useState(false)
  const [q, setQ] = useState('')
  const [district, setDistrict] = useState('')
  const allSchools = visibleSchools(db, session)
  const isSchoolUser = session.role === 'director' || session.role === 'operator'
  const focused = allSchools.find((s) => s.id === ui.supSchool) || null
  const schools = focused ? [focused] : allSchools
  const month = isSchoolUser ? 'Décembre' : ui.supMonth
  const stats = globalStats(db, schools, month)
  const gender = globalGenderStats(db, schools, month)
  const districtOptions = Array.from(new Set(
    schools.map((s) => s.district ?? s.zone).filter(Boolean),
  ))

  const toggleLock = (sid, test) => {
    const locked = isLocked(db, sid, month, test)
    const school = (db.schools || []).find((s) => s.id === sid)
    const testLabel = TESTS.find((t) => t.k === test)?.label || test
    updateDB((d) => {
      d.locks[sid] = d.locks[sid] || {}
      d.locks[sid][month] = d.locks[sid][month] || {}
      d.locks[sid][month][test] = !locked
    }, {
      action: locked ? 'grades.unlock' : 'grades.lock',
      detail: `${school?.name || sid} · ${month} · ${testLabel}`,
    })
    toast(locked ? 'Saisie déverrouillée' : 'Saisie verrouillée', 'ok')
  }

  const validateTest = (sid, test) => {
    const c = testStats(db, sid, month, test)
    const school = (db.schools || []).find((s) => s.id === sid)
    const testLabel = TESTS.find((t) => t.k === test)?.label || test
    updateDB((d) => {
      d.locks[sid] = d.locks[sid] || {}
      d.locks[sid][month] = d.locks[sid][month] || {}
      d.locks[sid][month][test] = true
    }, {
      action: 'grades.validate',
      detail: `${school?.name || sid} · ${month} · ${testLabel} — ${c.done}/${c.total} élève(s) noté(s)`,
    })
    if (c.done === 0) toast('Test verrouillé, mais aucune copie complète n’est encore notée', 'warn')
    else toast(`Saisie validée : ${c.done}/${c.total} élève(s) noté(s)`, 'ok')
    setReport({ sid, month, test })
  }

  const exportCSV = () => {
    const rows = [['École', 'District', 'Élèves', ...TESTS.map((t) => `${t.label} (notés/total)`)]]
    schools.forEach((s) => rows.push([
      s.name, s.district ?? s.zone ?? '', studentsOf(db, s.id).length,
      ...TESTS.map((t) => { const c = testStats(db, s.id, month, t.k); return `${c.done}/${c.total}` }),
    ]))
    downloadFile(`supervision_${month}.csv`, toCSV(rows), 'text/csv;charset=utf-8')
  }

  const mergeFile = (text, name) => {
    try {
      const parsed = JSON.parse(text)
      if (parsed.type === 'cm2-full') updateDB((d) => mergeInto(d, parsed.data || parsed), {
        action: 'data.import',
        detail: `Fusion complète depuis ${name || 'un fichier JSON'}`,
      })
      else if (parsed.type === 'cm2-school') {
        updateDB((d) => {
          const sid = parsed.schoolId
          if (!d.schools.some((s) => s.id === sid) && parsed.school) d.schools.push(parsed.school)
          mergeInto(d.students, { [sid]: parsed.students || [] })
          mergeInto(d.grades, { [sid]: parsed.grades || {} })
          mergeInto(d.locks, { [sid]: parsed.locks || {} })
        }, {
          action: 'data.import',
          detail: `Fusion école ${parsed.school?.name || parsed.schoolId} depuis ${name || 'un fichier JSON'}`,
        })
      } else throw new Error('fichier non reconnu')
      toast(`Fusion effectuée : ${name}`, 'ok')
    } catch (e) {
      toast(`Fusion impossible : ${e.message}`, 'err')
    }
  }

  const totalSlots = stats.students * TESTS.length
  const qn = q.trim().toLowerCase()
  const filtered = schools.filter((s) => {
    if (district && (s.district ?? s.zone ?? '') !== district) return false
    if (qn && !s.name.toLowerCase().includes(qn)) return false
    return true
  })

  // Préparation de la validation globale : tous les tests encore ouverts
  // des écoles affichées. Les tests sans saisie ne sont inclus que sur demande.
  const bulkOpen = []
  let alreadyLockedTests = 0
  filtered.forEach((s) => {
    TESTS.forEach((t) => {
      if (isLocked(db, s.id, month, t.k)) { alreadyLockedTests += 1; return }
      const c = testStats(db, s.id, month, t.k)
      const hasData = c.done + c.partial + c.absent > 0
      bulkOpen.push({ sid: s.id, test: t.k, hasData, done: c.done, total: c.total })
    })
  })
  const bulkWithData = bulkOpen.filter((e) => e.hasData)
  const bulkPlan = includeEmpty ? bulkOpen : bulkWithData
  const bulkSchools = new Set(bulkPlan.map((e) => e.sid)).size

  const validateAll = () => {
    if (!bulkPlan.length) {
      toast('Aucune saisie à valider pour ce périmètre', 'warn')
      setConfirmAll(false)
      return
    }
    const schoolCount = new Set(bulkPlan.map((e) => e.sid)).size
    const perTest = TESTS.map((t) => `${t.label}: ${bulkPlan.filter((e) => e.test === t.k).length}`).join(' · ')
    updateDB((d) => {
      bulkPlan.forEach(({ sid, test }) => {
        d.locks[sid] = d.locks[sid] || {}
        d.locks[sid][month] = d.locks[sid][month] || {}
        d.locks[sid][month][test] = true
      })
    }, {
      action: 'grades.validate_all',
      detail: `${month} · ${bulkPlan.length} test(s) validé(s) sur ${schoolCount} école(s) — ${perTest}`,
    })
    toast(`Validation globale effectuée : ${bulkPlan.length} test(s) sur ${schoolCount} école(s)`, 'ok')
    setIncludeEmpty(false)
    setConfirmAll(false)
  }

  // Réinitialisation des saisies : un seul bouton pour effacer les notes,
  // les absences et (au choix) les verrous du périmètre affiché.
  const canReset = !isSchoolUser && !isRestrictedAdmin(session)
  const resetTests = resetTest === 'all' ? TESTS.map((t) => t.k) : [resetTest]
  let resetValues = 0
  let resetAbsents = 0
  let resetLocks = 0
  const resetSchools = new Set()
  filtered.forEach((s) => {
    resetTests.forEach((tk) => {
      const entries = Object.values(testData(db, s.id, month, tk) || {})
      const values = entries.reduce((n, r) => n + Object.keys(r?.vals || {}).length, 0)
      const absents = entries.filter((r) => r?.absent).length
      if (values || absents) resetSchools.add(s.id)
      resetValues += values
      resetAbsents += absents
      if (isLocked(db, s.id, month, tk)) resetLocks += 1
    })
  })

  const openReset = () => {
    setResetTest('all')
    setKeepLocks(false)
    setConfirmReset(true)
  }

  const doReset = () => {
    const schoolIds = filtered.map((s) => s.id)
    if (!resetValues && !resetAbsents && (keepLocks || !resetLocks)) {
      toast('Aucune saisie à réinitialiser pour ce périmètre', 'warn')
      setConfirmReset(false)
      return
    }
    const at = new Date().toISOString()
    const testLabels = resetTests.map((k) => TESTS.find((t) => t.k === k)?.label || k).join(', ')
    updateDB((d) => {
      // Copie de sécurité interne, remplacée à chaque réinitialisation.
      const backupGrades = {}
      const backupLocks = {}
      schoolIds.forEach((sid) => {
        resetTests.forEach((tk) => {
          const group = (((d.grades[sid] || {})[month] || {})[tk])
          if (group && Object.keys(group).length) {
            backupGrades[sid] = backupGrades[sid] || {}
            backupGrades[sid][tk] = deepClone(group)
          }
          if ((((d.locks[sid] || {})[month] || {})[tk])) {
            backupLocks[sid] = backupLocks[sid] || {}
            backupLocks[sid][tk] = true
          }
        })
      })
      d.gradesBackup = {
        ...(d.gradesBackup || {}),
        beforeReset: { at, month, tests: resetTests, schoolIds, grades: backupGrades, locks: backupLocks },
      }
      d.gradesEpoch = at
      schoolIds.forEach((sid) => {
        const months = d.grades[sid]
        if (months && months[month]) {
          resetTests.forEach((tk) => { delete months[month][tk] })
          if (!Object.keys(months[month]).length) delete months[month]
        }
        if (d.grades[sid] && !Object.keys(d.grades[sid]).length) delete d.grades[sid]
        if (!keepLocks) {
          const lockMonths = d.locks[sid]
          if (lockMonths && lockMonths[month]) {
            resetTests.forEach((tk) => { delete lockMonths[month][tk] })
            if (!Object.keys(lockMonths[month]).length) delete lockMonths[month]
          }
          if (d.locks[sid] && !Object.keys(d.locks[sid]).length) delete d.locks[sid]
        }
      })
    }, {
      action: 'grades.clear',
      detail: `${month} · ${testLabels} · ${schoolIds.length} école(s) — ${resetValues} note(s) et ${resetAbsents} absence(s) effacée(s)${keepLocks ? ' · verrous conservés' : ` · ${resetLocks} verrou(s) retiré(s)`}`,
    })
    toast(`Saisies réinitialisées sur ${schoolIds.length} école(s)`, 'ok')
    setConfirmReset(false)
  }

  return (
    <>
      <h1>{isSchoolUser ? 'Suivi de mon école' : 'Supervision des saisies'}</h1>
      <p className="sub">
        Suivi de l’avancement par école et par test — mois de{' '}
        {isSchoolUser ? (
          <b>Décembre</b>
        ) : (
          <select value={month} onChange={(e) => setUI({ ...ui, supMonth: e.target.value })}>
            {MONTHS.map((m) => <option key={m}>{m}</option>)}
          </select>
        )}
      </p>
      {focused && !isSchoolUser && (
        <p className="mini">
          Vue de l’école <b>{focused.name}</b>
          {' · '}
          <button className="btn sm" onClick={() => setUI({ ...ui, supSchool: null })}>Voir toutes les écoles</button>
        </p>
      )}

      <div className="grid-4" style={{ marginBottom: 16 }}>
        <Kpi label="Écoles" value={stats.schools} />
        <Kpi label="Élèves suivis" value={stats.students} hint={`F: ${stats.gender.F} · M: ${stats.gender.M}`} />
        <Kpi label="Tests complètement notés" value={stats.done} hint={`sur ${totalSlots} prévus`} />
        <Kpi label="Saisies partielles" value={stats.partial} hint={`${stats.absent} absence(s) déclarée(s)`} />
      </div>

      <Card title="Répartition par genre">
        <div className="grid-4">
          <Kpi label="Filles" value={stats.gender.F} hint={`${stats.students ? Math.round((stats.gender.F / stats.students) * 100) : 0} %`} />
          <Kpi label="Garçons" value={stats.gender.M} hint={`${stats.students ? Math.round((stats.gender.M / stats.students) * 100) : 0} %`} />
          <Kpi label="Moyenne Filles" value={gender.F.scored ? `${gender.F.avg} %` : '—'} hint={`${gender.F.scored} copies`} />
          <Kpi label="Moyenne Garçons" value={gender.M.scored ? `${gender.M.avg} %` : '—'} hint={`${gender.M.scored} copies`} />
        </div>
      </Card>

      <Card title={`État d’avancement — ${month}`} actions={
        <>
          {!isSchoolUser && <FileButton label="⬆ Fusionner un fichier école (.json)" accept=".json,application/json" onFile={mergeFile} />}
          <button className="btn primary" onClick={() => { setIncludeEmpty(false); setConfirmAll(true) }}>✓ Valider toutes les saisies</button>
          {canReset && <button className="btn danger" onClick={openReset}>♻ Réinitialiser les saisies</button>}
          <button className="btn" onClick={exportCSV}>⬇ Export CSV</button>
        </>
      }>
        <div className="grid-4 form-row" style={{ marginBottom: 10 }}>
          <label className="field"><span>Rechercher une école</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom de l'école..." /></label>
          {districtOptions.length > 1 && (
            <label className="field"><span>District</span>
              <select value={district} onChange={(e) => setDistrict(e.target.value)}>
                <option value="">Tous les districts</option>
                {districtOptions.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
          )}
        </div>
        {filtered.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>École</th><th>Élèves</th><th>F/M</th>
                  {TESTS.map((t) => <th key={t.k} className="num">{t.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {filtered.map((s) => (
                  <tr key={s.id}>
                    <td><b>{s.name}</b><br /><span className="mini">{s.district ?? s.zone ?? '—'}</span></td>
                    <td className="num">{studentsOf(db, s.id).length}</td>
                    <td className="num">{(() => { const gc = genderCounts(studentsOf(db, s.id)); return `${gc.F}/${gc.M}` })()}</td>
                    {TESTS.map((t) => {
                      const c = testStats(db, s.id, month, t.k)
                      const locked = isLocked(db, s.id, month, t.k)
                      const tone = locked ? 'ok' : (c.total > 0 && c.done === c.total ? 'info' : (c.done > 0 ? 'warn' : ''))
                      return (
                        <td key={t.k} className="num">
                          <span className={`badge ${tone}`}>{c.done}/{c.total}</span>
                          <div className="prog"><i style={{ width: `${c.total ? Math.round((c.done / c.total) * 100) : 0}%` }} /></div>
                          <div className="row" style={{ marginTop: 4, justifyContent: 'flex-end', gap: 4 }}>
                            <button className="btn sm" title="Voir synthèse individuelle" onClick={() => setReport({ sid: s.id, month, test: t.k })}>📋</button>
                            <button className={`btn sm ${locked ? 'warn' : 'primary'}`} title={locked ? 'Déverrouiller' : 'Valider la saisie'} onClick={() => locked ? toggleLock(s.id, t.k) : validateTest(s.id, t.k)}>
                              {locked ? '🔓' : '✓'}
                            </button>
                          </div>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="empty">Aucune école visible.</div>}
        <p className="mini" style={{ marginTop: 10 }}>✓ valide (verrouille) la saisie du test ; 🔓 déverrouille ; 📋 affiche la synthèse individuelle de tous les élèves de l’école pour le test sélectionné.</p>
      </Card>

      {report && <TestReportModal db={db} report={report} onClose={() => setReport(null)} />}

      {confirmAll && (
        <Modal
          title={`Valider toutes les saisies — ${month}`}
          onClose={() => { setIncludeEmpty(false); setConfirmAll(false) }}
          onConfirm={validateAll}
          confirmLabel={bulkPlan.length ? `Valider ${bulkPlan.length} test(s)` : 'Fermer'}
        >
          <p>
            Périmètre : <b>{filtered.length} école(s)</b> affichée(s) · <b>{bulkPlan.length} test(s)</b> à valider
            {bulkSchools ? ` sur ${bulkSchools} école(s)` : ''}.
          </p>
          <ul className="mini" style={{ margin: '8px 0 12px', paddingLeft: 18 }}>
            <li><b>{bulkWithData.length}</b> test(s) avec des notes ou des absences ;</li>
            <li><b>{bulkOpen.length - bulkWithData.length}</b> test(s) sans aucune saisie {includeEmpty ? '(inclus dans la validation)' : '(laissés ouverts)'} ;</li>
            <li><b>{alreadyLockedTests}</b> test(s) déjà verrouillé(s), non modifiés.</li>
          </ul>
          <label className="row" style={{ gap: 8, marginBottom: 10 }}>
            <input
              type="checkbox"
              checked={includeEmpty}
              onChange={(e) => setIncludeEmpty(e.target.checked)}
            />
            <span>Verrouiller aussi les tests sans aucune saisie</span>
          </label>
          <div className="note warn">
            Après validation, les directeurs et opérateurs ne pourront plus modifier ces tests.
            Un test peut être déverrouillé individuellement avec le bouton 🔓.
          </div>
        </Modal>
      )}

      {confirmReset && canReset && (
        <Modal
          title={`Réinitialiser les saisies — ${month}`}
          onClose={() => setConfirmReset(false)}
          onConfirm={doReset}
          confirmLabel="Effacer les saisies"
          confirmTone="danger"
        >
          <p>
            Périmètre : <b>{filtered.length} école(s)</b> affichée(s) · mois de <b>{month}</b>.
          </p>
          <label className="field" style={{ marginBottom: 12 }}>
            <span>Tests concernés</span>
            <select value={resetTest} onChange={(e) => setResetTest(e.target.value)}>
              <option value="all">Tous les tests (S1, S2, S3, Grand Test)</option>
              {TESTS.map((t) => (
                <option key={t.k} value={t.k}>{t.label} — {t.desc}</option>
              ))}
            </select>
          </label>
          <ul className="mini" style={{ margin: '0 0 12px', paddingLeft: 18 }}>
            <li><b>{resetValues}</b> note(s) et <b>{resetAbsents}</b> absence(s) seront effacées ;</li>
            <li><b>{resetSchools.size}</b> école(s) concernée(s) ;</li>
            <li>
              <b>{resetLocks}</b> test(s) validé(s) {keepLocks ? 'seront conservés' : 'seront déverrouillés'}.
            </li>
          </ul>
          <label className="row" style={{ gap: 8, marginBottom: 10 }}>
            <input
              type="checkbox"
              checked={keepLocks}
              onChange={(e) => setKeepLocks(e.target.checked)}
            />
            <span>Conserver les validations (verrous)</span>
          </label>
          <div className="note danger">
            Cette action efface définitivement les notes et absences du périmètre affiché.
            Les élèves, les comptes et les écoles ne sont pas modifiés.
            Une copie de sécurité interne est conservée avant l’effacement.
          </div>
        </Modal>
      )}
    </>
  )
}

function TestReportModal({ db, report, onClose }) {
  const [openStudent, setOpenStudent] = useState(null)
  const school = db.schools.find((s) => s.id === report.sid)
  const students = studentsOf(db, report.sid)
  const data = testData(db, report.sid, report.month, report.test)
  const stats = testStats(db, report.sid, report.month, report.test)
  const testLabel = TESTS.find((t) => t.k === report.test)?.label || report.test
  const solutions = schoolTestSolutions(db, report.sid, report.month, report.test)
  const gCount = genderCounts(students)
  const gPerf = genderPerf(db, students, report.sid, report.month, report.test)
  const rubrics = rubricsForTest(report.test)
  const max = testMax(report.test)

  return (
    <Modal title={`Synthèse individuelle — ${school?.name || ''} · ${report.month} · ${testLabel}`} onClose={onClose}>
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

      <div className="table-wrap" style={{ maxHeight: '34vh' }}>
        <table>
          <thead>
            <tr>
              <th>Élève</th>
              {rubrics.map((r) => <th key={r.k} className="num" title={r.label}>{r.short}<br /><span className="mini">/{r.max}</span></th>)}
              <th className="num">Total</th><th>%</th><th>Palier</th><th>Statut</th>
            </tr>
          </thead>
          <tbody>
            {students.map((st) => {
              const rec = data[st.id]
              const score = recScore(rec, report.test)
              const mastery = recMastery(db, rec, report.test)
              const status = recStatus(rec, report.test)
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
                  <td><Badge tone={b.cls}>{b.label}</Badge></td>
                  <td><Badge tone={status}>{STATUS_LABEL[status]}</Badge></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <div className="card-head"><div><h3>Remédiation par élève</h3><p>Cliquez sur un élève pour consulter ses propositions</p></div></div>
        <div className="card-body" style={{ maxHeight: '24vh', overflow: 'auto' }}>
          {students.map((st) => {
            const rec = data[st.id]
            const items = studentRemediation(db, rec, report.test)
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

      <p className="mini" style={{ marginTop: 10 }}>Les valeurs en rouge sont sous le seuil de maîtrise de la rubrique.</p>
    </Modal>
  )
}
