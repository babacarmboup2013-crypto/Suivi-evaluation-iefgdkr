import { useEffect, useState } from 'react'
import { Modal } from './ui'
import {
  getInstallPrompt,
  isAndroid,
  isIOS,
  isStandalone,
  subscribeInstall,
  promptInstall,
} from '../lib/pwa'

export default function PwaInstall() {
  const [, force] = useState(0)
  const [help, setHelp] = useState(false)
  const [installed, setInstalled] = useState(isStandalone())

  useEffect(() => subscribeInstall(() => force((n) => n + 1)), [])

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined
    const media = window.matchMedia('(display-mode: standalone)')
    const onChange = () => setInstalled(isStandalone())
    media.addEventListener?.('change', onChange)
    return () => media.removeEventListener?.('change', onChange)
  }, [])

  if (installed) return null

  const canPrompt = Boolean(getInstallPrompt())

  const handleClick = async () => {
    if (!canPrompt) { setHelp(true); return }
    const outcome = await promptInstall()
    if (outcome === 'accepted') setInstalled(true)
    else if (outcome === 'unavailable') setHelp(true)
  }

  return (
    <>
      <button className="nav-btn" title="Installer l'application" onClick={handleClick}>
        <span className="nav-icon"><i className="bx bx-download" /></span>Installer l'app
      </button>

      {help && (
        <Modal title="Installer l'application" onClose={() => setHelp(false)} onConfirm={() => setHelp(false)} confirmLabel="Fermer" hideCancel>
          <div className="install-help">
            <p>
              L'application s'installe directement depuis le navigateur, sans passer par un magasin
              d'applications. Une icône sera ajoutée à votre écran d'accueil ou à votre bureau.
            </p>
            {isIOS() ? (
              <ol>
                <li>Ouvrez cette page dans <b>Safari</b>.</li>
                <li>Appuyez sur le bouton <b>Partager</b> (carré avec une flèche).</li>
                <li>Choisissez <b>Sur l'écran d'accueil</b>, puis <b>Ajouter</b>.</li>
              </ol>
            ) : isAndroid() ? (
              <ol>
                <li>Ouvrez cette page dans <b>Chrome</b>.</li>
                <li>Appuyez sur le menu <b>⋮</b> en haut à droite.</li>
                <li>Choisissez <b>Installer l'application</b> ou <b>Ajouter à l'écran d'accueil</b>.</li>
              </ol>
            ) : (
              <ol>
                <li>Ouvrez cette page dans <b>Chrome</b> ou <b>Edge</b>.</li>
                <li>Cliquez sur l'icône d'installation dans la barre d'adresse (écran avec une flèche).</li>
                <li>Ou ouvrez le menu du navigateur et choisissez <b>Installer Suivi-évaluation IGDKR</b>.</li>
              </ol>
            )}
            <p className="install-note">
              Vos données restent synchronisées avec la base : l'installation ne crée pas de compte
              séparé et n'efface rien.
            </p>
          </div>
        </Modal>
      )}
    </>
  )
}
