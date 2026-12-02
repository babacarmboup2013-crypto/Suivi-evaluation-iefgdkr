import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { Card, Kpi } from '../components/ui'
import { DISTRICTS } from '../lib/constants'
import { genderCounts, studentsOf, visibleSchools } from '../lib/compute'
import { downloadFile, toCSV } from '../lib/utils'

const share = (n, total) => (total ? Math.round((n / total) * 100) : 0)
const districtOf = (school) => school.district ?? school.zone ?? '—'

function GenderBar({ F, M, other, total }) {
  return (
    <span className="gender-bar" title={`Filles ${F} · Garçons ${M}${other ? ` · Non renseigné ${other}` : ''}`}>
      <i className="g-f" style={{ width: `${share(F, total)}%` }} />
      <i className="g-m" style={{ width: `${share(M, total)}%` }} />
      <i className="g-o" style={{ width: `${share(other, total)}%` }} />
    </span>
  )
}

function GenderLegend() {
  return (
    <span className="gender-legend">
      <span><i className="gdot f" />Filles</span>
      <span><i className="gdot m" />Garçons</span>
      <span><i className="gdot o" />Non renseigné</span>
    </span>
  )
}

export default function DashboardView() {
  const { db, session } = useApp()
  const schools = visibleSchools(db, session)
  const [district, setDistrict] = useState('')
  const [q, setQ] = useState('')
  const [sort, setSort] = useState('total')

  const qn = q.trim().toLowerCase()
  const rows = schools
    .map((s) => {
      const g = genderCounts(studentsOf(db, s.id))
      return { id: s.id, name: s.name, district: districtOf(s), F: g.F, M: g.M, other: g.other, total: g.total }
    })
    .filter((r) => {
      if (district && r.district !== district) return false
      if (qn && !r.name.toLowerCase().includes(qn)) return false
      return true
    })

  const totals = rows.reduce(
    (acc, r) => ({ F: acc.F + r.F, M: acc.M + r.M, other: acc.other + r.other, total: acc.total + r.total }),
    { F: 0, M: 0, other: 0, total: 0 },
  )

  const sortedRows = rows.slice().sort((a, b) => {
    if (sort === 'name') return a.name.localeCompare(b.name, 'fr')
    if (sort === 'district') return a.district.localeCompare(b.district, 'fr') || b.total - a.total || a.name.localeCompare(b.name, 'fr')
    return b.total - a.total || a.name.localeCompare(b.name, 'fr')
  })

  const districtNames = DISTRICTS.slice()
  rows.forEach((r) => { if (r.district !== '—' && !districtNames.includes(r.district)) districtNames.push(r.district) })
  const districtRows = districtNames
    .map((name) => {
      const list = rows.filter((r) => r.district === name)
      const g = list.reduce(
        (acc, r) => ({ F: acc.F + r.F, M: acc.M + r.M, other: acc.other + r.other, total: acc.total + r.total }),
        { F: 0, M: 0, other: 0, total: 0 },
      )
      return { name, schools: list.length, ...g }
    })
    .filter((d) => d.schools > 0)

  const exportSchools = () => {
    const data = [
      ['École', 'District', 'Filles', 'Garçons', 'Non renseigné', 'Total', '% Filles'],
      ...sortedRows.map((r) => [r.name, r.district, r.F, r.M, r.other, r.total, share(r.F, r.total)]),
      ['TOTAL', '', totals.F, totals.M, totals.other, totals.total, share(totals.F, totals.total)],
    ]
    downloadFile('candidats_par_ecole.csv', toCSV(data), 'text/csv;charset=utf-8')
  }

  const exportDistricts = () => {
    const data = [
      ['District', 'Écoles', 'Filles', 'Garçons', 'Non renseigné', 'Total', '% Filles'],
      ...districtRows.map((d) => [d.name, d.schools, d.F, d.M, d.other, d.total, share(d.F, d.total)]),
      ['TOTAL', rows.length, totals.F, totals.M, totals.other, totals.total, share(totals.F, totals.total)],
    ]
    downloadFile('candidats_par_district.csv', toCSV(data), 'text/csv;charset=utf-8')
  }

  const reset = () => { setDistrict(''); setQ(''); setSort('total') }

  return (
    <>
      <h1>Tableau de bord des candidats</h1>
      <p className="sub">Effectifs de toutes les écoles, répartition par genre et nombre de candidats par district.</p>

      <div className="grid-4" style={{ marginBottom: 16 }}>
        <Kpi label="Candidats inscrits" value={totals.total} hint={`${rows.length} école${rows.length > 1 ? 's' : ''} · ${districtRows.length} district${districtRows.length > 1 ? 's' : ''}`} />
        <Kpi label="Filles" value={totals.F} hint={`${share(totals.F, totals.total)} % de l’effectif`} />
        <Kpi label="Garçons" value={totals.M} hint={`${share(totals.M, totals.total)} % de l’effectif`} />
        <Kpi label="Non renseigné" value={totals.other} hint={totals.other ? 'Genre à compléter' : 'Aucune donnée manquante'} />
      </div>

      <Card
        title="Filtres"
        actions={<button className="btn" onClick={reset}>↺ Réinitialiser</button>}
      >
        <div className="grid-4 form-row">
          <label className="field">
            <span>District</span>
            <select value={district} onChange={(e) => setDistrict(e.target.value)}>
              <option value="">Tous les districts</option>
              {DISTRICTS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Rechercher une école</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom de l’école…" />
          </label>
          <label className="field">
            <span>Trier les écoles</span>
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="total">Effectif décroissant</option>
              <option value="name">Nom de l’école</option>
              <option value="district">District puis effectif</option>
            </select>
          </label>
          <label className="field">
            <span>&nbsp;</span>
            <span className="mini">{rows.length} école(s) affichée(s)</span>
          </label>
        </div>
      </Card>

      <Card title="Répartition globale par genre" actions={<GenderLegend />}>
        <div className="gender-total">
          <div className="gender-total-bar">
            <i className="g-f" style={{ width: `${share(totals.F, totals.total)}%` }} />
            <i className="g-m" style={{ width: `${share(totals.M, totals.total)}%` }} />
            <i className="g-o" style={{ width: `${share(totals.other, totals.total)}%` }} />
          </div>
          <div className="gender-total-legend">
            <span><b>{totals.F}</b> filles · {share(totals.F, totals.total)} %</span>
            <span><b>{totals.M}</b> garçons · {share(totals.M, totals.total)} %</span>
            <span><b>{totals.other}</b> non renseigné · {share(totals.other, totals.total)} %</span>
          </div>
        </div>
      </Card>

      <Card
        title="Candidats par district selon le genre"
        actions={<button className="btn" onClick={exportDistricts}>⬇ Export CSV</button>}
      >
        {districtRows.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>District</th>
                  <th className="num">Écoles</th>
                  <th className="num">Filles</th>
                  <th className="num">Garçons</th>
                  <th className="num">Non renseigné</th>
                  <th className="num">Total</th>
                  <th>Répartition</th>
                  <th className="num">% Filles</th>
                </tr>
              </thead>
              <tbody>
                {districtRows.map((d) => (
                  <tr key={d.name}>
                    <td><b>{d.name}</b></td>
                    <td className="num">{d.schools}</td>
                    <td className="num">{d.F}</td>
                    <td className="num">{d.M}</td>
                    <td className="num">{d.other}</td>
                    <td className="num"><b>{d.total}</b></td>
                    <td><GenderBar F={d.F} M={d.M} other={d.other} total={d.total} /></td>
                    <td className="num">{share(d.F, d.total)} %</td>
                  </tr>
                ))}
                <tr>
                  <td><b>Total</b></td>
                  <td className="num">{rows.length}</td>
                  <td className="num"><b>{totals.F}</b></td>
                  <td className="num"><b>{totals.M}</b></td>
                  <td className="num"><b>{totals.other}</b></td>
                  <td className="num"><b>{totals.total}</b></td>
                  <td><GenderBar F={totals.F} M={totals.M} other={totals.other} total={totals.total} /></td>
                  <td className="num"><b>{share(totals.F, totals.total)} %</b></td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : <div className="empty"><div className="empty-icon">📊</div>Aucun candidat pour ces filtres.</div>}
      </Card>

      <Card
        title={`Candidats de toutes les écoles (${sortedRows.length})`}
        actions={<button className="btn" onClick={exportSchools}>⬇ Export CSV</button>}
      >
        {sortedRows.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>École</th>
                  <th>District</th>
                  <th className="num">Filles</th>
                  <th className="num">Garçons</th>
                  <th className="num">Non renseigné</th>
                  <th className="num">Total</th>
                  <th>Répartition</th>
                  <th className="num">% Filles</th>
                </tr>
              </thead>
              <tbody>
                {sortedRows.map((r, i) => (
                  <tr key={r.id}>
                    <td className="mini">{i + 1}</td>
                    <td><b>{r.name}</b></td>
                    <td className="mini">{r.district}</td>
                    <td className="num">{r.F}</td>
                    <td className="num">{r.M}</td>
                    <td className="num">{r.other}</td>
                    <td className="num"><b>{r.total}</b></td>
                    <td><GenderBar F={r.F} M={r.M} other={r.other} total={r.total} /></td>
                    <td className="num">{share(r.F, r.total)} %</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="empty"><div className="empty-icon">🧾</div>Aucun candidat enregistré pour ces filtres.</div>}
        <p className="mini" style={{ marginTop: 10 }}>
          Les effectifs proviennent des listes d’élèves saisies par les opérateurs de chaque école.
        </p>
      </Card>
    </>
  )
}
