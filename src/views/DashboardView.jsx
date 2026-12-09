import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { Badge, Card, Kpi } from '../components/ui'
import { BarChart, DonutChart, GENRE_COLORS, Pyramid, RankedBars } from '../components/charts'
import { DISTRICTS, MONTHS } from '../lib/constants'
import { aggregateStats, band, genderCounts, studentsOf, visibleSchools } from '../lib/compute'
import { downloadFile, fmt, toCSV } from '../lib/utils'

const share = (n, total) => (total ? Math.round((n / total) * 100) : 0)
const districtOf = (school) => school.district ?? school.zone ?? '—'

const AGE_BANDS = [
  { label: '15 ans et +', min: 15, max: Infinity },
  { label: '14 ans', min: 14, max: 14 },
  { label: '13 ans', min: 13, max: 13 },
  { label: '12 ans', min: 12, max: 12 },
  { label: '11 ans', min: 11, max: 11 },
  { label: '10 ans', min: 10, max: 10 },
  { label: '9 ans et −', min: -Infinity, max: 9 },
]

function parseBirthDate(value) {
  const text = String(value || '').trim()
  if (!text) return null
  const m = text.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/)
  if (m) {
    let year = Number(m[3])
    if (year < 100) year += year > 30 ? 1900 : 2000
    const d = new Date(year, Number(m[2]) - 1, Number(m[1]))
    return Number.isNaN(d.getTime()) ? null : d
  }
  const d = new Date(text)
  return Number.isNaN(d.getTime()) ? null : d
}

function ageAt(value, ref) {
  const d = parseBirthDate(value)
  if (!d) return null
  let age = ref.getFullYear() - d.getFullYear()
  const dm = ref.getMonth() - d.getMonth()
  if (dm < 0 || (dm === 0 && ref.getDate() < d.getDate())) age -= 1
  return age >= 0 && age <= 110 ? age : null
}

function ChartEmpty({ icon = 'bx-bar-chart-alt-2', text = 'Aucune donnée pour ces filtres.' }) {
  return (
    <div className="chart-empty">
      <i className={`bx ${icon}`} aria-hidden="true" />
      <span>{text}</span>
    </div>
  )
}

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
  const { db, session, ui, setUI } = useApp()
  const schools = visibleSchools(db, session)
  const [district, setDistrict] = useState('')
  const [q, setQ] = useState('')
  const [sort, setSort] = useState('total')
  const [rankBy, setRankBy] = useState('avg')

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

  const genreSegments = [
    { key: 'F', label: 'Filles', value: totals.F, color: GENRE_COLORS.F },
    { key: 'M', label: 'Garçons', value: totals.M, color: GENRE_COLORS.M },
    { key: 'other', label: 'Non renseigné', value: totals.other, color: GENRE_COLORS.other },
  ]

  const districtBars = districtRows
    .slice()
    .sort((a, b) => b.total - a.total)
    .map((d) => ({ ...d, label: d.name }))

  // Classement des districts sur les résultats du mois affiché.
  const rankMonth = ui.synMonth
  const districtRanks = districtRows
    .map((d) => {
      const list = rows.filter((r) => r.district === d.name)
      const perf = aggregateStats(db, list, rankMonth)
      return {
        ...d,
        avg: perf.avg,
        scored: perf.scored,
        done: perf.done,
        slots: perf.total,
        masteryRate: perf.masteryRate,
      }
    })
    .sort((a, b) => {
      if (rankBy === 'total') return b.total - a.total || a.name.localeCompare(b.name, 'fr')
      if (!a.scored && !b.scored) return b.total - a.total || a.name.localeCompare(b.name, 'fr')
      if (!a.scored) return 1
      if (!b.scored) return -1
      return b.avg - a.avg || b.total - a.total || a.name.localeCompare(b.name, 'fr')
    })

  const topSchools = sortedRows.filter((r) => r.total > 0).slice(0, 8)
  const topSchoolsMax = Math.max(1, ...topSchools.map((s) => s.total))

  const refDate = new Date()
  const pyramidRows = AGE_BANDS.map((b) => ({ label: b.label, F: 0, M: 0 }))
  let ageUnknown = 0
  rows.forEach((r) => {
    studentsOf(db, r.id).forEach((st) => {
      const age = ageAt(st.naissance, refDate)
      if (age === null) { ageUnknown += 1; return }
      const band = AGE_BANDS.find((b) => age >= b.min && age <= b.max)
      if (!band) return
      const line = pyramidRows.find((p) => p.label === band.label)
      const gender = String(st.genre || '').toUpperCase()
      if (gender === 'F') line.F += 1
      else if (gender === 'M') line.M += 1
    })
  })

  const parity = totals.M ? (totals.F / totals.M).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—'
  const refLabel = refDate.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })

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

  const exportDistrictRanking = () => {
    const data = [['Rang', 'District', 'Écoles', 'Élèves', 'Moyenne %', 'Palier', 'Copies complètes', 'Taux de maîtrise %']]
    districtRanks.forEach((d, i) => {
      const level = d.scored ? band(db, d.avg) : null
      data.push([
        i + 1, d.name, d.schools, d.total,
        d.scored ? d.avg : '', level ? level.label : 'Non saisi',
        `${d.done} / ${d.slots}`, d.scored ? d.masteryRate : '',
      ])
    })
    downloadFile(`classement_districts_${rankMonth}.csv`, toCSV(data), 'text/csv;charset=utf-8')
  }

  const reset = () => { setDistrict(''); setQ(''); setSort('total') }

  return (
    <>
      <h1>Tableau de bord des candidats</h1>
      <p className="sub">Effectifs de toutes les écoles, répartition par genre, par district et par âge.</p>

      <div className="dash-kpis dash-kpis-top">
        <Kpi tone="amber" icon="bx-buildings" label="Écoles" value={fmt(rows.length)} hint="Établissements affichés" />
        <Kpi tone="teal" icon="bx-map-alt" label="Districts" value={fmt(districtRows.length)} hint="Zones couvertes" />
      </div>

      <div className="dash-kpis dash-kpis-main">
        <Kpi tone="violet" icon="bx-group" label="Candidats inscrits" value={fmt(totals.total)} hint={`${rows.length} école${rows.length > 1 ? 's' : ''} · ${districtRows.length} district${districtRows.length > 1 ? 's' : ''}`} />
        <Kpi tone="rose" icon="bx-female" label="Effectifs filles" value={fmt(totals.F)} hint={`${share(totals.F, totals.total)} % de l’effectif`} />
        <Kpi tone="blue" icon="bx-male" label="Effectifs garçons" value={fmt(totals.M)} hint={`${share(totals.M, totals.total)} % de l’effectif`} />
        <Kpi tone="slate" icon="bx-user-circle" label="Non renseigné" value={fmt(totals.other)} hint={totals.other ? 'Genre à compléter' : 'Aucune donnée manquante'} />
      </div>

      <Card
        title="Filtres"
        icon="bx-slider-alt"
        tone="slate"
        actions={<button className="btn" onClick={reset}><i className="bx bx-reset" aria-hidden="true" /> Réinitialiser</button>}
      >
        <div className="grid-4 form-row">
          <label className="field">
            <span>District</span>
            <select value={district} onChange={(e) => setDistrict(e.target.value)}>
              <option value="">Tous les districts</option>
              {districtRows.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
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

      <div className="dash-charts">
        <Card title="Répartition par genre" icon="bx-pie-chart-alt-2" tone="rose">
          <div className="donut-layout">
            <DonutChart segments={genreSegments} total={totals.total} centerLabel="candidats" />
            <ul className="chart-legend">
              {genreSegments.map((s) => (
                <li key={s.key}>
                  <i style={{ background: s.color }} />
                  <span>{s.label}</span>
                  <b>{fmt(s.value)}</b>
                  <em>{share(s.value, totals.total)} %</em>
                </li>
              ))}
            </ul>
          </div>
          <div className="parity-line">
            <span><i className="bx bx-analyse" aria-hidden="true" /> Indice de parité filles / garçons</span>
            <b>{parity}</b>
          </div>
        </Card>

        <Card title="Effectifs par district" icon="bx-bar-chart-alt-2" tone="indigo" actions={<GenderLegend />}>
          {districtBars.length
            ? <BarChart items={districtBars} series={[{ key: 'F', label: 'Filles', color: GENRE_COLORS.F }, { key: 'M', label: 'Garçons', color: GENRE_COLORS.M }]} />
            : <ChartEmpty />}
          <p className="mini chart-note">Histogramme des effectifs par district. Survolez une barre pour le détail.</p>
        </Card>
      </div>

      <div className="dash-charts">
        <Card title="Pyramide des âges" icon="bx-pyramid" tone="teal" actions={<span className="mini">au {refLabel}</span>}>
          <Pyramid rows={pyramidRows} unknown={ageUnknown} />
          <p className="mini chart-note">Filles à gauche, garçons à droite — âge calculé à partir de la date de naissance.</p>
        </Card>

        <Card title="Écoles les plus peuplées" icon="bx-buildings" tone="amber">
          {topSchools.length
            ? <RankedBars items={topSchools} max={topSchoolsMax} />
            : <ChartEmpty icon="bx-buildings" text="Aucun candidat enregistré." />}
          <p className="mini chart-note">8 premières écoles sur {sortedRows.length}, selon l’effectif total.</p>
        </Card>
      </div>

      <Card
        title="Candidats par district selon le genre"
        icon="bx-map-alt"
        tone="cyan"
        actions={<button className="btn" onClick={exportDistricts}><i className="bx bx-download" aria-hidden="true" /> Export CSV</button>}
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
        ) : <div className="empty"><i className="bx bx-bar-chart-alt-2 empty-icon" aria-hidden="true" />Aucun candidat pour ces filtres.</div>}
      </Card>

      <Card
        title={`Classement des districts — ${rankMonth}`}
        icon="bx-trophy"
        tone="amber"
        actions={<button className="btn" onClick={exportDistrictRanking}><i className="bx bx-download" aria-hidden="true" /> Export CSV</button>}
      >
        <div className="grid-4 form-row" style={{ marginBottom: 10 }}>
          <label className="field"><span>Mois des résultats</span>
            <select value={rankMonth} onChange={(e) => setUI({ ...ui, synMonth: e.target.value })}>
              {MONTHS.map((m) => <option key={m}>{m}</option>)}
            </select>
          </label>
          <label className="field"><span>Classer par</span>
            <select value={rankBy} onChange={(e) => setRankBy(e.target.value)}>
              <option value="avg">Moyenne générale</option>
              <option value="total">Effectif des élèves</option>
            </select>
          </label>
        </div>
        {districtRanks.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th style={{ width: 56 }}>Rang</th>
                  <th>District</th>
                  <th className="num">Écoles</th>
                  <th className="num">Élèves</th>
                  <th className="num">Moyenne</th>
                  <th>Palier</th>
                  <th className="num">Copies complètes</th>
                  <th className="num">Maîtrise</th>
                </tr>
              </thead>
              <tbody>
                {districtRanks.map((d, i) => {
                  const level = d.scored ? band(db, d.avg) : null
                  return (
                    <tr key={d.name}>
                      <td><Badge tone={i === 0 ? 'ok' : i < 3 ? 'info' : ''}>{i + 1}</Badge></td>
                      <td><b>{d.name}</b></td>
                      <td className="num">{d.schools}</td>
                      <td className="num">{d.total}</td>
                      <td className="num"><b>{d.scored ? `${d.avg} %` : '—'}</b></td>
                      <td>{level ? <Badge tone={level.cls}>{level.label}</Badge> : <Badge>Non saisi</Badge>}</td>
                      <td className="num">{d.done} / {d.slots}</td>
                      <td className="num">{d.scored ? `${d.masteryRate} %` : '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : <div className="empty"><i className="bx bx-bar-chart-alt-2 empty-icon" aria-hidden="true" />Aucun district à classer pour ces filtres.</div>}
        <p className="mini" style={{ marginTop: 8 }}>
          {rankBy === 'avg'
            ? `Classement des districts affichés, de la meilleure moyenne à la plus faible pour ${rankMonth}.`
            : `Classement des districts affichés, du plus grand effectif au plus petit.`}
        </p>
      </Card>

      <Card
        title={`Candidats de toutes les écoles (${sortedRows.length})`}
        icon="bx-table"
        tone="blue"
        actions={<button className="btn" onClick={exportSchools}><i className="bx bx-download" aria-hidden="true" /> Export CSV</button>}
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
        ) : <div className="empty"><i className="bx bx-table empty-icon" aria-hidden="true" />Aucun candidat enregistré pour ces filtres.</div>}
        <p className="mini" style={{ marginTop: 10 }}>
          Les effectifs proviennent des listes d’élèves saisies par les opérateurs de chaque école.
        </p>
      </Card>
    </>
  )
}
