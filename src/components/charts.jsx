import { fmt } from '../lib/utils'

export const GENRE_COLORS = { F: '#db2777', M: '#2563eb', other: '#94a3b8' }

const rounded = (v) => Math.round(Number(v) || 0)

function niceStep(max) {
  const raw = Math.max(max, 1) / 4
  const pow = Math.pow(10, Math.floor(Math.log10(raw)))
  const n = raw / pow
  const mult = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10
  return Math.max(1, mult * pow)
}

function axisTicks(max) {
  const step = niceStep(max)
  const top = Math.max(step, Math.ceil(max / step) * step)
  const ticks = []
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v))
  return { top, ticks }
}

function shortLabel(label, size = 16) {
  const main = String(label ?? '').split('/')[0].trim()
  return main.length > size ? `${main.slice(0, size - 1)}…` : main
}

/** Anneau (donut) moderne avec segments arrondis et total au centre. */
export function DonutChart({ segments, total, size = 196, thickness = 22, centerLabel = 'candidats' }) {
  const cx = size / 2
  const r = (size - thickness) / 2 - 2
  const circ = 2 * Math.PI * r
  const safeTotal = Math.max(total || 0, 1)
  const visible = segments.filter((s) => (s.value || 0) > 0)
  let cursor = 0

  return (
    <div className="donut-wrap" style={{ width: size, maxWidth: '100%' }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="donut" role="img" aria-label="Répartition circulaire">
        <circle cx={cx} cy={cx} r={r} fill="none" stroke="#eef1f8" strokeWidth={thickness} />
        {segments.map((s, i) => {
          const value = s.value || 0
          const len = (value / safeTotal) * circ
          const offset = cursor
          cursor += len
          if (!value) return null
          // Rounded caps extend by half the ring thickness; keep a real gap and
          // fall back to butt caps for very short segments (e.g. 1–2 %).
          const gap = visible.length > 1 ? Math.min(thickness + 2, len * 0.16) : 0
          const dash = Math.max(len - gap, 0)
          const roundCap = dash > thickness * 0.9
          return (
            <circle
              key={s.key}
              cx={cx}
              cy={cx}
              r={r}
              fill="none"
              stroke={s.color}
              strokeWidth={thickness}
              strokeLinecap={dash < thickness * 1.4 ? 'butt' : 'round'}
              strokeDasharray={`${dash} ${Math.max(circ - dash, 0)}`}
              strokeDashoffset={-offset}
              transform={`rotate(-90 ${cx} ${cx})`}
              className="donut-seg"
              style={{ animationDelay: `${i * 120}ms` }}
            >
              <title>{`${s.label} : ${fmt(value)} (${Math.round((value / safeTotal) * 100)} %)`}</title>
            </circle>
          )
        })}
      </svg>
      <div className="donut-center">
        <b>{fmt(total || 0)}</b>
        <span>{centerLabel}</span>
      </div>
    </div>
  )
}

/** Histogramme vertical groupé (un groupe par école/district, une barre par série). */
export function BarChart({ items, series, height = 236 }) {
  const W = 620
  const H = height
  const PL = 42
  const PR = 10
  const PT = 18
  const PB = 54
  const iw = W - PL - PR
  const ih = H - PT - PB

  const values = items.flatMap((it) => series.map((s) => Number(it[s.key]) || 0))
  const { top, ticks } = axisTicks(Math.max(1, ...values))
  const groupW = iw / Math.max(items.length, 1)
  const barW = Math.max(8, Math.min(30, (groupW * 0.55) / series.length))
  const gapBars = 4
  const barsW = series.length * barW + (series.length - 1) * gapBars
  const y = (v) => PT + ih - (v / top) * ih

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="barchart" role="img" aria-label="Histogramme des effectifs">
      <defs>
        {series.map((s) => (
          <linearGradient key={s.key} id={`bar-grad-${s.key}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={s.color} stopOpacity="1" />
            <stop offset="100%" stopColor={s.color} stopOpacity=".55" />
          </linearGradient>
        ))}
      </defs>

      {ticks.map((t) => (
        <g key={t}>
          <line x1={PL} y1={y(t)} x2={W - PR} y2={y(t)} stroke="#eef1f8" strokeWidth="1" />
          <text x={PL - 8} y={y(t) + 3.5} textAnchor="end" fontSize="10" fill="#94a3b8">
            {t}
          </text>
        </g>
      ))}

      {items.map((it, i) => {
        const gx = PL + i * groupW + (groupW - barsW) / 2
        return (
          <g key={it.key ?? it.name ?? i}>
            {series.map((s, j) => {
              const v = Number(it[s.key]) || 0
              const h = v > 0 ? Math.max((v / top) * ih, 2.5) : 0
              const x = gx + j * (barW + gapBars)
              return (
                <g key={s.key}>
                  <rect
                    x={x}
                    y={PT + ih - h}
                    width={barW}
                    height={h}
                    rx={Math.min(6, barW / 2)}
                    fill={`url(#bar-grad-${s.key})`}
                  >
                    <title>{`${it.label ?? it.name} · ${s.label} : ${fmt(v)}`}</title>
                  </rect>
                  {v > 0 && (
                    <text
                      x={x + barW / 2}
                      y={PT + ih - h - 5}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="600"
                      fill="#334155"
                    >
                      {rounded(v)}
                    </text>
                  )}
                </g>
              )
            })}
            <g>
              <title>{it.label ?? it.name}</title>
              <text x={PL + i * groupW + groupW / 2} y={H - 26} textAnchor="middle" fontSize="10.5" fill="#64748b">
                {shortLabel(it.label ?? it.name)}
              </text>
            </g>
          </g>
        )
      })}

      <line x1={PL} y1={PT + ih} x2={W - PR} y2={PT + ih} stroke="#dbe3f0" strokeWidth="1" />
    </svg>
  )
}

/** Pyramide des âges : filles à gauche, garçons à droite. */
export function Pyramid({ rows, unknown = 0 }) {
  const peak = Math.max(1, ...rows.flatMap((r) => [r.F || 0, r.M || 0]))
  return (
    <div className="pyramid">
      <div className="pyramid-axis">
        <span className="axis-f"><i className="bx bx-female" aria-hidden="true" /> Filles</span>
        <span>Âge</span>
        <span className="axis-m">Garçons <i className="bx bx-male" aria-hidden="true" /></span>
      </div>
      {rows.map((row) => (
        <div className="pyramid-row" key={row.label}>
          <div className="pyramid-side left">
            <span className="pyramid-count">{row.F || 0}</span>
            <i
              style={{ width: `${((row.F || 0) / peak) * 100}%` }}
              title={`${row.F || 0} fille(s) · ${row.label}`}
            />
          </div>
          <span className="pyramid-age">{row.label}</span>
          <div className="pyramid-side right">
            <i
              style={{ width: `${((row.M || 0) / peak) * 100}%` }}
              title={`${row.M || 0} garçon(s) · ${row.label}`}
            />
            <span className="pyramid-count">{row.M || 0}</span>
          </div>
        </div>
      ))}
      {unknown > 0 && (
        <p className="pyramid-note">
          <i className="bx bx-info-circle" aria-hidden="true" /> Âge non renseigné : {fmt(unknown)} élève(s)
        </p>
      )}
    </div>
  )
}

/** Barres horizontales classées, avec répartition filles/garçons. */
export function RankedBars({ items, max }) {
  const peak = Math.max(1, max || 0)
  return (
    <div className="ranked">
      {items.map((it, i) => {
        const F = it.F || 0
        const M = it.M || 0
        const other = it.other || 0
        const total = F + M + other
        return (
          <div className="ranked-row" key={it.id || it.name}>
            <span className="ranked-rank">{i + 1}</span>
            <span className="ranked-name" title={it.name}>{it.name}</span>
            <div className="ranked-track">
              <div
                className="ranked-fill"
                style={{ width: `${(total / peak) * 100}%` }}
                title={`${it.name} : ${fmt(total)} candidat(s) — ${F} fille(s), ${M} garçon(s)`}
              >
                {F > 0 && <i className="g-f" style={{ flexGrow: F }} />}
                {M > 0 && <i className="g-m" style={{ flexGrow: M }} />}
                {other > 0 && <i className="g-o" style={{ flexGrow: other }} />}
              </div>
            </div>
            <b className="ranked-total">{fmt(total)}</b>
          </div>
        )
      })}
    </div>
  )
}
