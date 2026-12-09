import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { Card, FileButton } from '../components/ui'
import { MONTHS, STATUS_LABEL, TESTS, rubricsForTest } from '../lib/constants'
import { recScore, recStatus, testStats, visibleSchools } from '../lib/compute'
import { downloadFile, mergeInto, toCSV, studentDisplayName } from '../lib/utils'

export default function ExportsView() {
  const { db, session, updateDB, ui, setUI, toast, logActivity } = useApp()
  const isSuper = session.role === 'super'
  const schools = visibleSchools(db, session)
  const [schoolId, setSchoolId] = useState(schools[0]?.id || '')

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
    logActivity('data.export', 'Export de toutes les notes (CSV)')
  }

  const exportSupervisionCSV = () => {
    const month = ui.supMonth
    const rows = [['École', 'District', 'Élèves', ...TESTS.map((t) => `${t.label} (notés/total)`)]]
    schools.forEach((s) => rows.push([
      s.name, s.district ?? s.zone ?? '', (db.students[s.id] || []).length,
      ...TESTS.map((t) => { const c = testStats(db, s.id, month, t.k); return `${c.done}/${c.total}` }),
    ]))
    downloadFile(`supervision_${month}.csv`, toCSV(rows), 'text/csv;charset=utf-8')
    logActivity('data.export', `Export de la supervision · ${month} (CSV)`)
  }

  const exportSchoolsCSV = () => {
    downloadFile('ecoles_cm2.csv', toCSV([
      ['Nom', 'District', 'Directeur', 'ID'],
      ...schools.map((s) => [s.name, s.district ?? s.zone ?? '', s.director, s.id]),
    ]), 'text/csv;charset=utf-8')
    logActivity('data.export', 'Export de la liste des écoles (CSV)')
  }

  const exportFull = () => {
    downloadFile('cm2_backup_complete.json', JSON.stringify({ type: 'cm2-full', exported: new Date().toISOString(), data: db }, null, 2), 'application/json')
    logActivity('data.export', 'Sauvegarde complète de la base (JSON)')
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

  return (
    <>
      <h1>Exports</h1>
      <p className="sub">Produire les états de synthèse et exporter les données des écoles.</p>

      <div className={isSuper ? 'grid-2' : ''}>
        <Card title="Exporter">
          <div className="row" style={{ marginBottom: 12 }}>
            <button className="btn primary" onClick={exportGradesCSV}>⬇ Toutes les notes (.csv)</button>
            <button className="btn" onClick={exportSupervisionCSV}>⬇ Supervision (.csv)</button>
            <button className="btn" onClick={exportSchoolsCSV}>⬇ Écoles (.csv)</button>
            {isSuper && <button className="btn" onClick={exportFull}>⬇ Sauvegarde complète (.json)</button>}
          </div>
          <div className="note">Fichiers CSV compatibles Excel (séparateur « ; », UTF-8 avec BOM).</div>
        </Card>

        {isSuper && (
          <Card title="Importer / fusionner">
            <div className="row" style={{ marginBottom: 12 }}>
              <FileButton label="⬆ Fichier école (.json)" accept=".json,application/json" onFile={mergeFile} />
              <FileButton label="⬆ Sauvegarde complète (.json)" accept=".json,application/json" onFile={mergeFile} />
            </div>
            <div className="note warn">La fusion ajoute les écoles, élèves et notes absents sans écraser les saisies déjà présentes.</div>
          </Card>
        )}
      </div>

      <Card title="Exporter une école">
        <div className="row">
          <select value={schoolId} onChange={(e) => setSchoolId(e.target.value)}>
            {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          {isSuper && (
            <button className="btn" disabled={!schoolId} onClick={() => {
              const school = schools.find((s) => s.id === schoolId)
              downloadFile(`ecole_${school.name.replace(/[^\w-]/g, '_')}.json`, JSON.stringify({
                type: 'cm2-school', exported: new Date().toISOString(), schoolId,
                school, students: db.students[schoolId] || [],
                grades: db.grades[schoolId] || {}, locks: db.locks[schoolId] || {},
              }, null, 2), 'application/json')
            }}>⬇ JSON de l’école</button>
          )}
          <button className="btn" disabled={!schoolId} onClick={() => {
            const school = schools.find((s) => s.id === schoolId)
            const rows = [['Mois', 'Test', 'Élève', 'Genre', ...rubricsForTest('S4').map((r) => `${r.short} /${r.max}`), 'Total /280', '%', 'Statut']]
            MONTHS.forEach((m) => TESTS.forEach((t) => (db.students[schoolId] || []).forEach((st) => {
              const rec = (((db.grades[schoolId] || {})[m] || {})[t.k] || {})[st.id] || {}
              const score = recScore(rec, t.k)
              rows.push([m, t.label, studentDisplayName(st), st.genre === 'M' ? 'M' : st.genre === 'F' ? 'F' : '', ...rubricsForTest('S4').map((r) => (rec.vals?.[r.k] === undefined ? '' : rec.vals[r.k])), score.score, score.pct, STATUS_LABEL[recStatus(rec, t.k)]])
            })))
            downloadFile(`ecole_${school.name.replace(/[^\w-]/g, '_')}_notes.csv`, toCSV(rows), 'text/csv;charset=utf-8')
          }}>⬇ CSV de l’école</button>
        </div>
      </Card>
    </>
  )
}
