import { clamp, fmt } from '../lib/utils'

export function Badge({ children, tone = '' }) {
  return <span className={`badge ${tone}`}>{children}</span>
}

export function Card({ title, actions, children, className = '', icon, tone = 'blue' }) {
  return (
    <section className={`card tone-${tone} ${className}`}>
      {(title || actions) && (
        <div className="card-head">
          {title && (
            <h2>
              {icon && <span className="card-ico"><i className={`bx ${icon}`} aria-hidden="true" /></span>}
              {title}
            </h2>
          )}
          {actions && <div className="row">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  )
}

export function Kpi({ label, value, hint, icon, tone = 'blue' }) {
  return (
    <div className={`kpi tone-${tone} ${icon ? 'has-icon' : ''}`}>
      {icon && <span className="kpi-icon"><i className={`bx ${icon}`} aria-hidden="true" /></span>}
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {hint && <div className="kpi-hint">{hint}</div>}
    </div>
  )
}

export function Bars({ items, max = 100 }) {
  if (!items.length) return <div className="empty">Aucune donnée.</div>
  return (
    <div className="bars">
      {items.map((item, i) => (
        <div className="bar-row" key={`${item.label}-${i}`}>
          <span className="bar-label" title={item.label}>{item.label}</span>
          <div className="bar-track">
            <div
              className="bar-fill"
              style={{ width: `${clamp((Number(item.value) / max) * 100, 0, 100)}%`, background: item.color || 'var(--acc)' }}
            />
          </div>
          <b>{fmt(item.value)}%</b>
        </div>
      ))}
    </div>
  )
}

export function LineChart({ labels, series }) {
  const W = 760, H = 270, PL = 42, PR = 16, PT = 16, PB = 52
  const iw = W - PL - PR
  const ih = H - PT - PB
  const x = (i) => PL + (labels.length > 1 ? (i * iw) / (labels.length - 1) : iw / 2)
  const y = (v) => PT + (1 - clamp(Number(v) || 0, 0, 100) / 100) * ih

  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Graphique d’évolution">
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line
              x1={PL} y1={y(v)} x2={W - PR} y2={y(v)}
              stroke={v === 50 ? '#b45309' : '#e2e8f0'}
              strokeDasharray={v === 50 ? '5 4' : undefined}
            />
            <text x={PL - 8} y={y(v) + 4} textAnchor="end" fontSize="10" fill="#94a3b8">{v}</text>
          </g>
        ))}
        {labels.map((label, i) => (
          <text key={label + i} x={x(i)} y={H - 16} textAnchor="middle" fontSize="11" fill="#64748b">
            {label.slice(0, 4)}
          </text>
        ))}
        {series.map((s) => (
          <g key={s.name}>
            <polyline
              points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}
              fill="none" stroke={s.color} strokeWidth="2.5" strokeLinejoin="round"
            />
            {s.values.map((v, i) => (
              <circle key={i} cx={x(i)} cy={y(v)} r="3.5" fill={s.color}>
                <title>{`${s.name} · ${labels[i]} : ${v || 0} %`}</title>
              </circle>
            ))}
          </g>
        ))}
      </svg>
      <div className="legend">
        {series.map((s) => (
          <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>
        ))}
        <span><i style={{ background: '#b45309' }} />Seuil 50 %</span>
      </div>
    </div>
  )
}

export function Modal({ title, children, onClose, onConfirm, confirmLabel = 'Enregistrer', hideCancel = false, confirmTone = 'primary', wide = false }) {
  const handleConfirm = () => {
    if (!onConfirm) { onClose(); return }
    Promise.resolve(onConfirm())
      .then((result) => { if (result !== false) onClose() })
      .catch(() => {})
  }
  return (
    <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className={`modal ${wide ? 'wide' : ''}`}>
        <div className="modal-head">{title}</div>
        <div className="modal-body">{children}</div>
        <div className="modal-foot">
          {!hideCancel && <button className="btn" onClick={onClose}>Annuler</button>}
          {onConfirm && <button className={`btn ${confirmTone}`} onClick={handleConfirm}>{confirmLabel}</button>}
        </div>
      </div>
    </div>
  )
}

export function FileButton({ label, accept, onFile, className = 'btn' }) {
  return (
    <label className={className} style={{ cursor: 'pointer' }}>
      {label}
      <input
        type="file"
        accept={accept}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (!file) return
          const reader = new FileReader()
          reader.onload = () => onFile(String(reader.result), file.name)
          reader.readAsText(file)
          e.target.value = ''
        }}
      />
    </label>
  )
}

export function Field({ label, children }) {
  return (
    <label className="field">
      {label && <span>{label}</span>}
      {children}
    </label>
  )
}
