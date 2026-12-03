import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { verifyPassword } from '../lib/crypto'

async function findUserByPassword(users, email, password) {
  for (const x of users) {
    if ((x.email || x.username || '').toLowerCase() !== email) continue
    if (await verifyPassword(password, x.password)) return x
  }
  return null
}

const IconUser = () => (
  <svg className="login-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </svg>
)
const IconLock = () => (
  <svg className="login-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4" y="10" width="16" height="11" rx="2.6" />
    <path d="M8 10V7a4 4 0 0 1 8 0v3" />
  </svg>
)
const IconEye = ({ off }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
    <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
    <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" />
    <path d="m2 2 20 20" />
    {off && <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />}
  </svg>
)

export default function Login() {
  const { db, login, sync, syncNow } = useApp()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [help, setHelp] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (sync?.enabled && sync.status === 'loading') {
      setError('Chargement de la base en cours, réessayez dans un instant.')
      return
    }
    const u = email.trim().toLowerCase()
    const superEmail = (db.super.email || db.super.username || '').toLowerCase()
    if (u === superEmail && await verifyPassword(password, db.super.password)) {
      login({ role: 'super', email: db.super.email || db.super.username })
      return
    }
    const user = await findUserByPassword(db.users, u, password)
    if (user) {
      login({
        role: user.role,
        userId: user.id,
        email: user.email || user.username,
        name: user.name,
        schoolId: user.schoolId,
        scope: user.scope,
      })
      return
    }
    setError('Email ou mot de passe incorrect.')
  }

  return (
    <div className="login-page">
      <div className="login-bg" aria-hidden="true" />

      <div className="login-shell">
        <div className="login-card">
          <header className="login-top">
            <div className="login-brand">
              <span className="login-logo">IG</span>
              <span className="login-brandtext">
                <small>Suivi-évaluation</small>
                <strong>IGDKR</strong>
              </span>
            </div>
          </header>

          <div className="login-body">
            <h1 className="login-title">Connexion</h1>
            <p className="login-sub">
              Votre espace de pilotage pédagogique.
            </p>

            <form onSubmit={submit} noValidate>
              <div className="login-field">
                <IconUser />
                <input
                  id="login-email"
                  type="email"
                  inputMode="email"
                  placeholder="prenom.nom@education.sn"
                  aria-label="E-mail professionnel"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setError('') }}
                  autoComplete="email"
                  required
                />
              </div>

              <div className="login-field">
                <IconLock />
                <input
                  id="login-password"
                  type={showPw ? 'text' : 'password'}
                  placeholder="Mot de passe"
                  aria-label="Mot de passe"
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); setError('') }}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  className="login-eye"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                >
                  <IconEye off={!showPw} />
                </button>
              </div>

              {!sync?.enabled && (
                <div className="note warn login-note">
                  Mode local : les comptes ne sont pas partagés entre les appareils. Vérifiez la configuration Supabase du déploiement.
                </div>
              )}
              {sync?.enabled && sync.status === 'error' && (
                <>
                  <div className="note danger login-note">
                    Base distante momentanément indisponible. Réessayez dans un instant.
                  </div>
                  <button
                    type="button"
                    className="login-retry"
                    onClick={() => { setError(''); syncNow() }}
                  >
                    Réessayer maintenant
                  </button>
                </>
              )}
              {error && <div className="note danger login-note">{error}</div>}

              <button className="login-submit" type="submit">
                Se connecter
              </button>
            </form>

            <button
              type="button"
              className="login-forgot"
              onClick={() => setHelp((v) => !v)}
              aria-expanded={help}
            >
              Mot de passe oublié ?
            </button>
            {help && (
              <p className="login-help">
                La réinitialisation est gérée par votre administrateur. Contactez le responsable
                de votre district ou l'équipe IGDKR.
              </p>
            )}

            <p className="login-alt">
              Pas encore de compte ? <b>Contactez votre administrateur</b>
            </p>
          </div>

          <div className="login-foot">Copyright@2026-Suivievaluation-built by BMCNIEF</div>
        </div>

        <p className="login-legal">République du Sénégal · Ministère de l'Éducation nationale</p>
      </div>
    </div>
  )
}
