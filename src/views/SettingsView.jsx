import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { Card, FileButton, Modal } from '../components/ui'
import { isRemoteEnabled } from '../lib/supabase'
import { RUBRICS, TOTAL } from '../lib/constants'
import { clamp, downloadFile, fmt, mergeInto, num } from '../lib/utils'

export default function SettingsView() {
  const { db, updateDB, replaceDB, resetAll, toast, sync, syncNow, logActivity } = useApp()
  const [thresholds, setThresholds] = useState({ ...db.thresholds })
  const [totalThreshold, setTotalThreshold] = useState(db.totalThreshold)
  const [bands, setBands] = useState({ ...db.bands })
  const [confirmReset, setConfirmReset] = useState(false)

  const save = () => {
    updateDB((d) => {
      RUBRICS.forEach((r) => { d.thresholds[r.k] = clamp(num(thresholds[r.k]), 0, r.max) })
      d.totalThreshold = clamp(num(totalThreshold), 0, TOTAL)
      d.bands = {
        mini: clamp(num(bands.mini), 0, 100),
        sat: clamp(num(bands.sat), 0, 100),
        max: clamp(num(bands.max), 0, 100),
      }
    }, {
      action: 'settings.update',
      detail: 'Seuils de maîtrise et paliers qualitatifs modifiés',
    })
    toast('Seuils enregistrés', 'ok')
  }

  const exportFull = () => {
    downloadFile('cm2_backup_complete.json', JSON.stringify({
      type: 'cm2-full', exported: new Date().toISOString(), data: db,
    }, null, 2), 'application/json')
    logActivity('data.export', 'Sauvegarde complète de la base (JSON) depuis les paramètres')
  }

  const importFull = (text) => {
    try {
      const parsed = JSON.parse(text)
      const incoming = parsed.data || parsed
      if (!incoming || typeof incoming !== 'object') throw new Error('Format invalide')
      updateDB((d) => mergeInto(d, incoming), {
        action: 'data.import',
        detail: 'Restauration / fusion d’une sauvegarde JSON depuis les paramètres',
      })
      toast('Données importées / fusionnées', 'ok')
    } catch (e) {
      toast(`Import impossible : ${e.message}`, 'err')
    }
  }

  return (
    <>
      <h1>Paramètres</h1>
      <p className="sub">Seuils de maîtrise, sauvegarde et maintenance de la base.</p>

      <div className="grid-2">
        <Card title="Seuils de maîtrise par rubrique">
          <p className="mini">Valeur minimale en points pour considérer la rubrique comme maîtrisée (50 % par défaut).</p>
          <table>
            <thead><tr><th>Rubrique</th><th>Seuil (points)</th><th>%</th></tr></thead>
            <tbody>
              {RUBRICS.map((r) => (
                <tr key={r.k}>
                  <td>{r.short} <span className="mini">/ {r.max}</span></td>
                  <td><input type="number" min="0" max={r.max} step="0.5" value={thresholds[r.k] ?? ''} onChange={(e) => setThresholds({ ...thresholds, [r.k]: e.target.value })} /></td>
                  <td className="mini">{fmt((num(thresholds[r.k]) / r.max) * 100)} %</td>
                </tr>
              ))}
            </tbody>
          </table>
          <label className="field" style={{ marginTop: 12 }}><span>Seuil Total Général / 280</span>
            <input type="number" min="0" max="280" value={totalThreshold} onChange={(e) => setTotalThreshold(e.target.value)} />
          </label>
          <h3 style={{ marginTop: 16 }}>Paliers qualitatifs (%)</h3>
          <div className="row">
            <label className="field"><span>Maîtrise minimale</span><input type="number" min="0" max="100" value={bands.mini} onChange={(e) => setBands({ ...bands, mini: e.target.value })} /></label>
            <label className="field"><span>Satisfaisante</span><input type="number" min="0" max="100" value={bands.sat} onChange={(e) => setBands({ ...bands, sat: e.target.value })} /></label>
            <label className="field"><span>Maximale</span><input type="number" min="0" max="100" value={bands.max} onChange={(e) => setBands({ ...bands, max: e.target.value })} /></label>
          </div>
          <button className="btn primary" style={{ marginTop: 14 }} onClick={save}>Enregistrer les seuils</button>
        </Card>

        <Card title="Sauvegarde & maintenance">
          <div className="row" style={{ marginBottom: 14 }}>
            <button className="btn primary" onClick={exportFull}>⬇ Sauvegarde complète (.json)</button>
            <FileButton label="⬆ Restaurer / fusionner (.json)" accept=".json,application/json" onFile={importFull} />
          </div>
          <div className="note">
            {isRemoteEnabled
              ? 'Les données sont enregistrées dans Supabase et conservées en cache local (mode hors ligne automatique).'
              : 'Supabase n’est pas configuré : les données restent dans ce navigateur (localStorage).'}
          </div>
          {isRemoteEnabled && (
            <div className="row" style={{ alignItems: 'center', marginBottom: 12 }}>
              <span className={`badge ${sync.status === 'error' ? 'danger' : sync.status === 'ok' ? 'ok' : 'info'}`}>
                {sync.status === 'error' ? 'Hors ligne' : sync.status === 'ok' ? 'Synchronisé' : 'Synchronisation…'}
              </span>
              <span className="mini">
                {sync.lastSync ? `Dernière synchro : ${sync.lastSync.toLocaleString('fr-FR')}` : 'Aucune synchro encore'}
              </span>
              <button className="btn sm" onClick={() => { syncNow(); logActivity('sync.manual', 'Synchronisation manuelle avec la base distante') }}>↻ Synchroniser maintenant</button>
            </div>
          )}
          {sync.status === 'error' && sync.error && <div className="note warn">Erreur : {sync.error}</div>}
          <div className="note warn">La réinitialisation efface écoles, comptes, élèves et notes, et restaure le mot de passe superadmin initial.</div>
          <button className="btn danger" onClick={() => setConfirmReset(true)}>♻ Réinitialiser toute la base</button>
          <h3 style={{ marginTop: 18 }}>Barèmes officiels</h3>
          <ul className="mini">
            <li>Langue &amp; Communication : Ressources /40 + Compétences /60 = /100</li>
            <li>Mathématiques : Ressources /40 + Compétences /60 = /100</li>
            <li>Découverte du Monde : Ressources /24 + Compétences /16 = /40</li>
            <li>Développement Durable : Ressources /24 + Compétences /16 = /40</li>
            <li><b>Total Général : /280</b> — mois : Octobre à Juin</li>
          </ul>
        </Card>
      </div>

      {confirmReset && (
        <Modal title="Réinitialisation totale" onClose={() => setConfirmReset(false)} onConfirm={() => { resetAll(); toast('Base réinitialisée', 'ok') }} confirmLabel="Tout effacer">
          <p>Toutes les données vont être effacées. Confirmer ?</p>
        </Modal>
      )}
    </>
  )
}
