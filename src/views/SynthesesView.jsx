import { useApp } from '../context/AppContext'
import GlobalView from './GlobalView'
import SynthesisView from './SynthesisView'

export default function SynthesesView() {
  const { ui, setUI } = useApp()
  const tab = ui.synTab === 'school' ? 'school' : 'global'

  return (
    <>
      <div className="tabs no-print">
        <button
          className={`tab ${tab === 'global' ? 'active' : ''}`}
          onClick={() => setUI({ ...ui, synTab: 'global' })}
        >
          📊 Synthèse globale
        </button>
        <button
          className={`tab ${tab === 'school' ? 'active' : ''}`}
          onClick={() => setUI({ ...ui, synTab: 'school' })}
        >
          🏫 Synthèse par école
        </button>
      </div>

      {tab === 'global' ? <GlobalView /> : <SynthesisView />}
    </>
  )
}
