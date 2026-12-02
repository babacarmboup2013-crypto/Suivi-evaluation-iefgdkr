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

const IconMail = () => (
  <svg className="i-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2" y="4" width="20" height="16" rx="2" />
    <path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7" />
  </svg>
)
const IconKey = () => (
  <svg className="i-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z" />
    <circle cx="16.5" cy="7.5" r=".5" fill="currentColor" />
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
const IconArrow = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14" />
    <path d="m12 5 7 7-7 7" />
  </svg>
)

export default function Login() {
  const { db, login, sync, syncNow } = useApp()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [showPw, setShowPw] = useState(false)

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
      <span className="login-glow login-glow-1" aria-hidden="true" />
      <span className="login-glow login-glow-2" aria-hidden="true" />

      <div className="login-shell">
        <div className="login-card">
          <header className="login-hero">
            <span className="login-hero-lines" aria-hidden="true" />
            <div className="login-logo">IG</div>
            <div className="login-brandtext">
              <span>Suivi-évaluation</span>
              <strong>IGDKR</strong>
            </div>
            <span className="login-hero-tag">Pilotage CM2 · APC</span>
          </header>

          <div className="login-card-inner">
            <h2>Connexion</h2>
            <p className="login-lead">
              Ministère de l'Éducation nationale — accédez à votre espace de pilotage pédagogique.
            </p>

            <form onSubmit={submit}>
              <div className="login-field">
                <label htmlFor="login-email">E-mail professionnel</label>
                <div className="login-input">
                  <IconMail />
                  <input
                    id="login-email"
                    type="email"
                    placeholder="prenom.nom@education.sn"
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); setError('') }}
                    autoComplete="email"
                    required
                  />
                </div>
              </div>

              <div className="login-field">
                <label htmlFor="login-password">Mot de passe</label>
                <div className="login-input">
                  <IconKey />
                  <input
                    id="login-password"
                    type={showPw ? 'text' : 'password'}
                    placeholder="••••••••"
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
                Se connecter <IconArrow />
              </button>
            </form>

            <p className="login-alt">
              Pas encore de compte ? <b>Contactez votre administrateur.</b>
            </p>
            <div className="login-foot">Copyright@Correspondantnumérique2026</div>
          </div>
        </div>

        <p className="login-legal">République du Sénégal · Ministère de l'Éducation nationale</p>
      </div>
    </div>
  )
}
