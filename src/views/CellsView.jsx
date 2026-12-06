import { useMemo, useState } from 'react'
import { useApp } from '../context/AppContext'
import { Card, Modal } from '../components/ui'
import { CELLS_22, DISTRICTS, MONTHS, PV_STATUS, cellSeedId } from '../lib/constants'
import { uid } from '../lib/utils'
import { canManageCells, isGlobalRole, isRestrictedAdmin } from '../lib/access'

const emptyPoint = () => ({ id: uid(), point: '', solution: '' })

function defaultPV(cell, month) {
  return {
    month,
    date: '',
    lieu: '',
    prestataire: '',
    taille: '',
    tailleDont: '',
    presentsTotal: '',
    presentsF: '',
    presentsDirecteurs: '',
    presentsMCM: '',
    absentsTotal: '',
    absentsF: '',
    absentsDirecteurs: '',
    absentsMCM: '',
    activite: '',
    theme: '',
    modalite: '',
    objectif: '',
    points: [emptyPoint(), emptyPoint(), emptyPoint()],
    evaluation: '',
    questions: '',
    prochaineDate: '',
    prochaineLieu: '',
    prochainePrestataire: '',
    heureLevee: '',
    duree: '',
    faitDate: '',
    animateur: '',
    secretaire: '',
    responsableNom: cell?.responsable || '',
    status: 'draft',
    updatedAt: null,
    submittedAt: null,
    validatedAt: null,
    validatedBy: '',
  }
}

function getPV(db, cellId, month) {
  return db.cellPVs?.[cellId]?.[month] || null
}

function pvStatus(pv) {
  return PV_STATUS[pv?.status] || PV_STATUS.draft
}

export default function CellsView() {
  const { db, session, updateDB, toast } = useApp()
  const isGlobal = isGlobalRole(session.role)
  const isCell = session.role === 'cell'
  const canManage = canManageCells(session)
  const canValidate = isGlobal && !isRestrictedAdmin(session)

  const myCellId = session.cellId || null
  const [month, setMonth] = useState(MONTHS[0])
  const [selectedId, setSelectedId] = useState(isCell ? myCellId : null)
  const [editCell, setEditCell] = useState(null)
  const [deleteCell, setDeleteCell] = useState(null)
  const [cellForm, setCellForm] = useState({ name: '', district: '', responsable: '', schoolIds: [] })
  const [q, setQ] = useState('')
  const [dragOver, setDragOver] = useState(null)
  const [boardDistrict, setBoardDistrict] = useState(DISTRICTS[0])

  const cells = useMemo(() => {
    const all = (db.cells || []).slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'fr'))
    if (isCell) return all.filter((c) => c.id === myCellId)
    if (!isGlobal) return []
    const qn = q.trim().toLowerCase()
    return all.filter((c) => !qn || `${c.name} ${c.district} ${c.responsable}`.toLowerCase().includes(qn))
  }, [db.cells, isCell, isGlobal, myCellId, q])

  const selected = useMemo(() => {
    if (isCell) return (db.cells || []).find((c) => c.id === myCellId) || null
    return (db.cells || []).find((c) => c.id === selectedId) || cells[0] || null
  }, [db.cells, isCell, myCellId, selectedId, cells])

  const currentPV = useMemo(() => {
    if (!selected) return null
    return getPV(db, selected.id, month) || defaultPV(selected, month)
  }, [db, selected, month])

  const [draft, setDraft] = useState(null)
  const pv = draft && draft._cellId === selected?.id && draft.month === month ? draft : currentPV

  const setPV = (patch) => {
    if (!selected) return
    setDraft((prev) => {
      const base = prev && prev._cellId === selected.id && prev.month === month ? prev : { ...currentPV, _cellId: selected.id }
      return { ...base, ...patch, _cellId: selected.id }
    })
  }

  const savePV = (status) => {
    if (!selected || !pv) return
    const nextStatus = status || pv.status || 'draft'
    if (isCell && pv.status !== 'draft') { toast('PV déjà soumis. Contactez un administrateur pour modification.', 'warn'); return }
    if (!isCell && !canValidate && nextStatus === 'validated') { toast('Validation réservée aux administrateurs.', 'err'); return }
    const statusLabel = PV_STATUS[nextStatus]?.label || nextStatus
    updateDB((d) => {
      if (!d.cellPVs) d.cellPVs = {}
      if (!d.cellPVs[selected.id]) d.cellPVs[selected.id] = {}
      const next = {
        ...pv,
        status: nextStatus,
        updatedAt: new Date().toISOString(),
        submittedAt: nextStatus === 'submitted' ? new Date().toISOString() : pv.submittedAt || null,
        validatedAt: nextStatus === 'validated' ? new Date().toISOString() : (nextStatus === 'draft' ? null : pv.validatedAt || null),
        validatedBy: nextStatus === 'validated' ? (session.name || session.email || '') : (nextStatus === 'draft' ? '' : pv.validatedBy || ''),
      }
      delete next._cellId
      d.cellPVs[selected.id][month] = next
    }, {
      action: nextStatus === 'submitted' ? 'cap.pv.submit' : nextStatus === 'validated' ? 'cap.pv.validate' : 'cap.pv.save',
      detail: `${selected.name} · ${month} · ${statusLabel}`,
    })
    setDraft(null)
    toast(nextStatus === 'submitted' ? 'PV soumis' : nextStatus === 'validated' ? 'PV validé' : 'PV enregistré', 'ok')
  }

  const reopenPV = () => {
    if (!selected || !canValidate) return
    updateDB((d) => {
      const p = d.cellPVs?.[selected.id]?.[month]
      if (p) { p.status = 'draft'; p.validatedAt = null; p.validatedBy = ''; p.updatedAt = new Date().toISOString() }
    }, {
      action: 'cap.pv.reopen',
      detail: `${selected.name} · ${month} · PV réouvert en brouillon`,
    })
    setDraft(null)
    toast('PV réouvert en brouillon', 'ok')
  }

  const openEditCell = (cell) => {
    setCellForm({ name: cell.name || '', district: cell.district || '', responsable: cell.responsable || '', schoolIds: Array.isArray(cell.schoolIds) ? cell.schoolIds : [] })
    setEditCell(cell.id)
  }
  const openNewCell = () => {
    setCellForm({ name: '', district: '', responsable: '', schoolIds: [] })
    setEditCell('new')
  }
  const init22 = () => {
    if (!canManage) return
    const missing = CELLS_22.filter(([name]) => !(db.cells || []).some(
      (c) => String(c.name || '').trim().toLowerCase() === name.toLowerCase(),
    )).length
    updateDB((d) => {
      if (!d.cells) d.cells = []
      CELLS_22.forEach(([name, district], i) => {
        if (!d.cells.some((c) => String(c.name || '').trim().toLowerCase() === name.toLowerCase())) {
          d.cells.push({ id: cellSeedId(i), name, district, responsable: '', schoolIds: [] })
        }
      })
    }, {
      action: 'cap.init',
      detail: `${missing} cellule(s) ajoutée(s)`,
    })
    toast(missing ? `${missing} cellule(s) ajoutée(s)` : 'Les 22 cellules sont déjà présentes', missing ? 'ok' : 'warn')
  }
  const saveCell = () => {
    if (!cellForm.name.trim()) { toast('Nom de la cellule obligatoire', 'err'); return false }
    updateDB((d) => {
      if (!d.cells) d.cells = []
      const schoolIds = Array.isArray(cellForm.schoolIds) ? cellForm.schoolIds.filter((id) => (d.schools || []).some((s) => s.id === id)) : []
      if (editCell === 'new') {
        d.cells.push({ id: uid(), name: cellForm.name.trim(), district: cellForm.district, responsable: cellForm.responsable.trim(), schoolIds })
      } else {
        const c = d.cells.find((x) => x.id === editCell)
        if (c) { c.name = cellForm.name.trim(); c.district = cellForm.district; c.responsable = cellForm.responsable.trim(); c.schoolIds = schoolIds }
      }
    }, {
      action: editCell === 'new' ? 'cap.create' : 'cap.update',
      detail: `${cellForm.name.trim()} · ${cellForm.district || 'district non défini'}`,
    })
    toast(editCell === 'new' ? 'Cellule créée' : 'Cellule mise à jour', 'ok')
  }

  const confirmDeleteCell = () => {
    if (!canManage || !deleteCell) return false
    const id = deleteCell.id
    updateDB((d) => {
      d.cells = (d.cells || []).filter((c) => c.id !== id)
      if (d.cellPVs && d.cellPVs[id]) delete d.cellPVs[id]
      ;(d.users || []).forEach((u) => {
        if (u.cellId === id || String(u.scope || '') === `cell:${id}`) {
          u.cellId = null
          u.scope = 'all'
        }
      })
    }, {
      action: 'cap.delete',
      detail: `${deleteCell.name} · PV et rattachements supprimés`,
    })
    if (selectedId === id) setSelectedId(null)
    if (draft && draft._cellId === id) setDraft(null)
    toast(`Cellule « ${deleteCell.name} » supprimée`, 'ok')
    return true
  }

  const moveSchoolToCell = (schoolId, targetCellId) => {
    if (!canManage) return
    const school = (db.schools || []).find((s) => s.id === schoolId)
    const cell = (db.cells || []).find((c) => c.id === targetCellId)
    updateDB((d) => {
      (d.cells || []).forEach((c) => {
        c.schoolIds = Array.isArray(c.schoolIds) ? c.schoolIds.filter((id) => id !== schoolId) : []
      })
      if (targetCellId) {
        const target = (d.cells || []).find((c) => c.id === targetCellId)
        if (target) { if (!Array.isArray(target.schoolIds)) target.schoolIds = []; target.schoolIds.push(schoolId) }
      }
    }, {
      action: 'cap.assign',
      detail: `${school?.name || schoolId} → ${cell?.name || 'Non affectée'}`,
    })
    toast(school ? `${school.name} → ${cell ? cell.name : 'Non affectée'}` : 'École déplacée', 'ok')
  }
  const onDragStartSchool = (e, schoolId) => {
    if (!canManage) return
    e.dataTransfer.setData('text/plain', schoolId)
    e.dataTransfer.effectAllowed = 'move'
  }
  const onDropCell = (e, cellId) => {
    e.preventDefault()
    setDragOver(null)
    if (!canManage) return
    const schoolId = e.dataTransfer.getData('text/plain')
    if (schoolId) moveSchoolToCell(schoolId, cellId)
  }

  const addPoint = () => setPV({ points: [...(pv?.points || []), emptyPoint()] })
  const updatePoint = (id, field, value) => setPV({ points: (pv?.points || []).map((p) => p.id === id ? { ...p, [field]: value } : p) })
  const removePoint = (id) => setPV({ points: (pv?.points || []).filter((p) => p.id !== id) })

  const printPV = () => window.print()

  const readonly = isCell ? pv?.status !== 'draft' : false
  const statusInfo = pvStatus(pv)

  if (!isGlobal && !isCell) return <div className="card"><div className="empty">Accès non autorisé.</div></div>

  return (
    <div className="cells-page">
      <h1>Cellules d’animation pédagogique (CAP)</h1>
      <p className="sub">
        {isCell ? 'Renseignez et soumettez le PV de séance mensuel de votre cellule.' : 'Suivi des 22 cellules CAP et des PV de séance mensuels.'}
      </p>

      {!isCell && (
        <Card title="Répartition des écoles par cellule — glisser-déposer" icon="bx-move" tone="teal">
          <div className="grid-4 form-row" style={{ marginBottom: 10 }}>
            <label className="field"><span>District</span>
              <select value={boardDistrict} onChange={(e) => setBoardDistrict(e.target.value)}>
                {DISTRICTS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
            <div className="field"><span>&nbsp;</span><span className="mini">{canManage ? 'Glissez une école dans la cellule souhaitée.' : 'Répartition des écoles par cellule.'}</span></div>
          </div>
          {(() => {
            const districtCells = (db.cells || []).filter((c) => c.district === boardDistrict)
            const districtSchools = (db.schools || []).filter((s) => (s.district ?? s.zone) === boardDistrict)
            const assigned = new Set(districtCells.flatMap((c) => Array.isArray(c.schoolIds) ? c.schoolIds : []))
            const unassigned = districtSchools.filter((s) => !assigned.has(s.id))
            const cols = [...districtCells, { id: '__none__', name: 'Non affectées', schoolIds: unassigned.map((s) => s.id) }]
            return (
              <div className="district-board">
                {cols.map((c) => {
                  const items = c.id === '__none__' ? unassigned : districtSchools.filter((s) => (Array.isArray(c.schoolIds) ? c.schoolIds : []).includes(s.id))
                  const over = dragOver === c.id
                  return (
                    <div
                      key={c.id}
                      className={`district-col ${over ? 'drag-over' : ''}`}
                      onDragOver={(e) => { if (!canManage) return; e.preventDefault(); setDragOver(c.id) }}
                      onDragLeave={() => setDragOver(null)}
                      onDrop={(e) => onDropCell(e, c.id === '__none__' ? '' : c.id)}
                    >
                      <div className="district-col-head">
                        <b>{c.name}</b>
                        <span className="mini">{items.length}</span>
                      </div>
                      <div className="district-col-body">
                        {items.map((s) => (
                          <div
                            key={s.id}
                            className={`school-chip ${canManage ? 'draggable' : ''}`}
                            draggable={canManage}
                            onDragStart={(e) => onDragStartSchool(e, s.id)}
                            onDragEnd={() => setDragOver(null)}
                            title={s.name}
                          >
                            <i className="bx bx-buildings" aria-hidden="true" />
                            <span>{s.name}</span>
                          </div>
                        ))}
                        {!items.length && <div className="mini district-empty">Déposez une école ici</div>}
                      </div>
                    </div>
                  )
                })}
              </div>
            )
          })()}
        </Card>
      )}

      {!isCell && (
        <Card title={`Cellules (${cells.length})`} icon="bx-group" tone="indigo" actions={canManage ? <><button className="btn" onClick={init22}>⚡ Initialiser les 22 cellules</button><button className="btn primary" onClick={openNewCell}>+ Ajouter une cellule</button></> : null}>
          <div className="grid-4 form-row" style={{ marginBottom: 10 }}>
            <label className="field"><span>Recherche</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cellule, district, responsable..." /></label>
            <label className="field"><span>Mois du PV</span>
              <select value={month} onChange={(e) => { setMonth(e.target.value); setDraft(null) }}>
                {MONTHS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Cellule</th><th>District</th><th>Écoles</th><th>Responsable</th><th>PV {month}</th><th /></tr></thead>
              <tbody>
                {cells.map((c) => {
                  const p = getPV(db, c.id, month)
                  const st = pvStatus(p)
                  const schoolCount = (Array.isArray(c.schoolIds) ? c.schoolIds.length : 0)
                  return (
                    <tr key={c.id} className={selected?.id === c.id ? 'row-active' : ''}>
                      <td><b>{c.name}</b></td>
                      <td>{c.district || '—'}</td>
                      <td className="num">{schoolCount}</td>
                      <td>{c.responsable || '—'}</td>
                      <td><span className={`badge ${st.cls}`}>{st.label}</span></td>
                      <td className="nowrap">
                        <button className="btn sm primary" onClick={() => { setSelectedId(c.id); setDraft(null) }}>Ouvrir PV</button>{' '}
                        {canManage && <button className="btn sm" onClick={() => openEditCell(c)}>✎</button>}{' '}
                        {canManage && <button className="btn sm danger" onClick={() => setDeleteCell(c)}>🗑</button>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {isCell && !selected && <Card title="Ma cellule CAP"><div className="empty">Aucune cellule rattachée à votre compte. Contactez un administrateur.</div></Card>}
      {selected && pv && (
        <Card
          className="pv-card"
          title={`PV de séance — ${selected.name}`}
          icon="bx-file-blank"
          tone="blue"
          actions={
            <div className="row no-print">
              {isCell && (
                <label className="field" style={{ minWidth: 160 }}><span>Mois</span>
                  <select value={month} onChange={(e) => { setMonth(e.target.value); setDraft(null) }}>
                    {MONTHS.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </label>
              )}
              <span className={`badge ${statusInfo.cls}`}>{statusInfo.label}</span>
              <button className="btn" onClick={printPV}>🖨 Imprimer / PDF</button>
              {(!readonly || canValidate) && <button className="btn" onClick={() => savePV('draft')}>Enregistrer brouillon</button>}
              {isCell && pv.status === 'draft' && <button className="btn primary" onClick={() => savePV('submitted')}>Soumettre le PV</button>}
              {canValidate && pv.status !== 'validated' && <button className="btn primary" onClick={() => savePV('validated')}>Valider</button>}
              {canValidate && pv.status !== 'draft' && <button className="btn" onClick={reopenPV}>Rouvrir</button>}
            </div>
          }
        >
          <div className="pv-sheet">
            <div className="pv-head pv-head-center">
              <div className="pv-republic">
                <svg className="pv-flag" viewBox="0 0 900 600" width="54" height="36" aria-label="Drapeau du Sénégal">
                  <rect width="300" height="600" fill="#00853F"/>
                  <rect x="300" width="300" height="600" fill="#FDEF42"/>
                  <rect x="600" width="300" height="600" fill="#E31B23"/>
                  <polygon fill="#00853F" points="450,200 473,270 547,270 487,314 510,384 450,340 390,384 413,314 353,270 427,270"/>
                </svg>
                <div><b>République du Sénégal</b></div>
                <div>Un Peuple – Un But – Une Foi</div>
                <div className="pv-sep" />
                <div>Ministère de l’Éducation Nationale</div>
                <div>Inspection d’Académie de Dakar</div>
                <div>Inspection de l’Éducation et de la Formation de Grand Dakar</div>
                <div className="pv-cell-name" style={{ marginTop: 10 }}>{selected.name}</div>
                <div className="mini">{selected.district || ''}</div>
              </div>
            </div>

            <h2 className="pv-title">COMPTE RENDU DE SEANCE D’ANIMATION PEDAGOGIQUE</h2>

            <div className="grid-4 form-row">
              <label className="field"><span>Date</span><input type="date" value={pv.date} disabled={readonly} onChange={(e) => setPV({ date: e.target.value })} /></label>
              <label className="field"><span>Lieu</span><input value={pv.lieu} disabled={readonly} onChange={(e) => setPV({ lieu: e.target.value })} /></label>
              <label className="field"><span>Prestataire</span><input value={pv.prestataire} disabled={readonly} onChange={(e) => setPV({ prestataire: e.target.value })} /></label>
              <label className="field"><span>Mois</span><input value={month} disabled /></label>
            </div>

            <div className="grid-4 form-row">
              <label className="field"><span>Taille</span><input value={pv.taille} disabled={readonly} onChange={(e) => setPV({ taille: e.target.value })} /></label>
              <label className="field" style={{ gridColumn: 'span 3' }}><span>Dont</span><input value={pv.tailleDont} disabled={readonly} onChange={(e) => setPV({ tailleDont: e.target.value })} /></label>
            </div>

            <div className="grid-4 form-row">
              <label className="field"><span>Présents (total)</span><input value={pv.presentsTotal} disabled={readonly} onChange={(e) => setPV({ presentsTotal: e.target.value })} /></label>
              <label className="field"><span>Dont F</span><input value={pv.presentsF} disabled={readonly} onChange={(e) => setPV({ presentsF: e.target.value })} /></label>
              <label className="field"><span>Directeurs</span><input value={pv.presentsDirecteurs} disabled={readonly} onChange={(e) => setPV({ presentsDirecteurs: e.target.value })} /></label>
              <label className="field"><span>MCM</span><input value={pv.presentsMCM} disabled={readonly} onChange={(e) => setPV({ presentsMCM: e.target.value })} /></label>
            </div>
            <div className="grid-4 form-row">
              <label className="field"><span>Absents (total)</span><input value={pv.absentsTotal} disabled={readonly} onChange={(e) => setPV({ absentsTotal: e.target.value })} /></label>
              <label className="field"><span>Dont F</span><input value={pv.absentsF} disabled={readonly} onChange={(e) => setPV({ absentsF: e.target.value })} /></label>
              <label className="field"><span>Directeurs</span><input value={pv.absentsDirecteurs} disabled={readonly} onChange={(e) => setPV({ absentsDirecteurs: e.target.value })} /></label>
              <label className="field"><span>MCM</span><input value={pv.absentsMCM} disabled={readonly} onChange={(e) => setPV({ absentsMCM: e.target.value })} /></label>
            </div>

            <label className="field"><span>Activité</span><input value={pv.activite} disabled={readonly} onChange={(e) => setPV({ activite: e.target.value })} /></label>
            <label className="field"><span>Thème</span><textarea rows={2} value={pv.theme} disabled={readonly} onChange={(e) => setPV({ theme: e.target.value })} /></label>
            <label className="field"><span>Modalité</span><input value={pv.modalite} disabled={readonly} onChange={(e) => setPV({ modalite: e.target.value })} /></label>
            <label className="field"><span>Objectif</span><textarea rows={2} value={pv.objectif} disabled={readonly} onChange={(e) => setPV({ objectif: e.target.value })} /></label>

            <div className="card-head" style={{ marginTop: 12 }}>
              <h2><span className="card-ico"><i className="bx bx-list-ul" /></span>Points de discussion et solutions préconisées</h2>
              {!readonly && <button className="btn sm no-print" onClick={addPoint}>+ Ajouter une ligne</button>}
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th style={{width:70}}>N°</th><th>Points de discussion</th><th>Solutions préconisées par la CAP</th>{!readonly && <th className="no-print" />}</tr></thead>
                <tbody>
                  {(pv.points || []).map((p, i) => (
                    <tr key={p.id}>
                      <td>{i + 1}</td>
                      <td><textarea rows={2} value={p.point} disabled={readonly} onChange={(e) => updatePoint(p.id, 'point', e.target.value)} /></td>
                      <td><textarea rows={2} value={p.solution} disabled={readonly} onChange={(e) => updatePoint(p.id, 'solution', e.target.value)} /></td>
                      {!readonly && <td className="no-print"><button className="btn sm danger" onClick={() => removePoint(p.id)}>🗑</button></td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <label className="field" style={{ marginTop: 12 }}><span>Évaluation globale de la séance</span><textarea rows={3} value={pv.evaluation} disabled={readonly} onChange={(e) => setPV({ evaluation: e.target.value })} /></label>
            <label className="field"><span>Questions en suspens</span><textarea rows={3} value={pv.questions} disabled={readonly} onChange={(e) => setPV({ questions: e.target.value })} /></label>

            <h3 style={{ marginTop: 14 }}>Prochaine séance</h3>
            <div className="grid-4 form-row">
              <label className="field"><span>Date</span><input type="date" value={pv.prochaineDate} disabled={readonly} onChange={(e) => setPV({ prochaineDate: e.target.value })} /></label>
              <label className="field"><span>Lieu</span><input value={pv.prochaineLieu} disabled={readonly} onChange={(e) => setPV({ prochaineLieu: e.target.value })} /></label>
              <label className="field"><span>Prestataire</span><input value={pv.prochainePrestataire} disabled={readonly} onChange={(e) => setPV({ prochainePrestataire: e.target.value })} /></label>
              <label className="field"><span>Fait à Dakar le</span><input type="date" value={pv.faitDate} disabled={readonly} onChange={(e) => setPV({ faitDate: e.target.value })} /></label>
            </div>
            <div className="grid-4 form-row">
              <label className="field"><span>Heure de levée</span><input value={pv.heureLevee} disabled={readonly} onChange={(e) => setPV({ heureLevee: e.target.value })} placeholder="hh:mm" /></label>
              <label className="field"><span>Durée</span><input value={pv.duree} disabled={readonly} onChange={(e) => setPV({ duree: e.target.value })} placeholder="ex: 2h" /></label>
              <label className="field"><span>Animateur(trice)</span><input value={pv.animateur} disabled={readonly} onChange={(e) => setPV({ animateur: e.target.value })} /></label>
              <label className="field"><span>Secrétaire de séance</span><input value={pv.secretaire} disabled={readonly} onChange={(e) => setPV({ secretaire: e.target.value })} /></label>
            </div>
            <label className="field"><span>Responsable (signature)</span><input value={pv.responsableNom} disabled={readonly} onChange={(e) => setPV({ responsableNom: e.target.value })} /></label>
          </div>
        </Card>
      )}

      {editCell && (
        <Modal title={editCell === 'new' ? 'Ajouter une cellule CAP' : 'Modifier la cellule CAP'} onClose={() => setEditCell(null)} onConfirm={saveCell}>
          <label className="field"><span>Nom de la cellule</span><input value={cellForm.name} onChange={(e) => setCellForm({ ...cellForm, name: e.target.value })} /></label>
          <label className="field"><span>District</span>
            <select value={cellForm.district} onChange={(e) => setCellForm({ ...cellForm, district: e.target.value })}>
              <option value="">— Choisir —</option>
              {DISTRICTS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </label>
          <label className="field"><span>Responsable</span><input value={cellForm.responsable} onChange={(e) => setCellForm({ ...cellForm, responsable: e.target.value })} /></label>
        </Modal>
      )}

      {deleteCell && (
        <Modal
          title="Supprimer la cellule CAP"
          confirmLabel="Supprimer"
          onClose={() => setDeleteCell(null)}
          onConfirm={confirmDeleteCell}
        >
          <p>Confirmez-vous la suppression de la cellule <b>{deleteCell.name}</b> ?</p>
          <p className="mini">Ses PV de séance seront également supprimés et les écoles rattachées deviendront « Non affectées ».</p>
        </Modal>
      )}
    </div>
  )
}
