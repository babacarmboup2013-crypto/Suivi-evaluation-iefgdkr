import { Card } from './ui'
import { clamp } from '../lib/utils'

// Barre de progression d'un objectif : valeur réalisée, cible repère et tone.
function ObjectiveRow({ label, value, max, display, target, hint }) {
  const width = max > 0 ? clamp((Number(value) / max) * 100, 0, 100) : 0
  const targetPos = max > 0 && target !== undefined ? clamp((target / max) * 100, 0, 100) : null
  const reached = target === undefined ? true : Number(value) >= target
  const cls = max > 0 && target !== undefined
    ? (reached ? 'ok' : Number(value) >= target * 0.6 ? 'warn' : 'danger')
    : ''
  return (
    <div className="objective">
      <div className="objective-head">
        <span>{label}</span>
        <b>{display ?? `${Math.round(width)} %`}</b>
      </div>
      <div className="objective-track">
        <div className={`objective-fill ${cls}`} style={{ width: `${width}%` }} />
        {targetPos !== null && <span className="objective-target" style={{ left: `${targetPos}%` }} />}
      </div>
      {hint && <div className="objective-hint mini">{hint}</div>}
    </div>
  )
}

// Panneau « objectifs » : progression de la saisie et de la réussite.
export default function Objectives({ stats, title = 'Objectifs de progression', note }) {
  const total = stats?.total || 0
  const done = stats?.done || 0
  const partial = stats?.partial || 0
  const absent = stats?.absent || 0
  const avg = stats?.avg || 0
  const mastery = stats?.masteryRate || 0
  const covered = done + partial + absent
  const items = [
    {
      label: 'Saisie complète des copies',
      value: done,
      max: total,
      display: total ? `${done} / ${total}` : '—',
      target: total || undefined,
      hint: 'Objectif : 100 % des copies complètes (toutes les rubriques du test).',
    },
    {
      label: 'Couverture des élèves',
      value: covered,
      max: total,
      display: total ? `${covered} / ${total}` : '—',
      target: total || undefined,
      hint: 'Copies complètes, partielles ou absences déclarées.',
    },
    {
      label: 'Moyenne générale',
      value: avg,
      max: 100,
      display: `${avg} %`,
      target: 50,
      hint: 'Objectif minimal : 50 % (seuil « maîtrise minimale »).',
    },
    {
      label: 'Taux de maîtrise',
      value: mastery,
      max: 100,
      display: `${mastery} %`,
      target: 70,
      hint: 'Objectif : 70 % des copies au-dessus du seuil de maîtrise.',
    },
  ]
  return (
    <Card title={title}>
      <div className="objectives">
        {items.map((it) => <ObjectiveRow key={it.label} {...it} />)}
      </div>
      <p className="mini" style={{ marginTop: 10 }}>
        {note || 'Le repère vertical indique la cible. Les barres se remplissent avec la progression réelle.'}
      </p>
    </Card>
  )
}
