import { Badge, Card } from './ui'
import { TESTS } from '../lib/constants'

// Tableau de synthèse des quatre semaines (LC, Maths, ESVS, Grand Test).
export default function WeeklyStats({ rows, title = 'Statistiques par semaine et par domaine', note }) {
  return (
    <Card title={title}>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Semaine</th>
              <th>Domaine</th>
              <th className="num">Moyenne</th>
              <th className="num">Copies complètes</th>
              <th className="num">Partielles</th>
              <th className="num">À noter</th>
              <th className="num">Absents</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const t = TESTS.find((x) => x.k === r.k) || {}
              return (
                <tr key={r.k}>
                  <td><Badge tone="info">{t.label || r.k}</Badge></td>
                  <td><b>{t.desc || r.k}</b></td>
                  <td className="num"><b>{r.scored ? `${r.avg} %` : '—'}</b></td>
                  <td className="num">{r.scored} / {r.total}</td>
                  <td className="num">{r.partial}</td>
                  <td className="num">{r.todo}</td>
                  <td className="num">{r.absent}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="mini" style={{ marginTop: 8 }}>
        {note || 'Moyennes calculées sur les copies complètes, hors élèves absents.'}
      </p>
    </Card>
  )
}
