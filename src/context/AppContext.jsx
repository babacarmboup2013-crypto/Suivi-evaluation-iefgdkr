import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { DB_KEY } from '../lib/constants'
import { navForSession } from '../lib/access'
import { defaultDB, loadDB, loadSession, migrateGradesToDecember, persistDB, persistSession } from '../lib/db'
import { deepClone } from '../lib/utils'
import { JOURNAL_LIMIT, makeJournalEntry } from '../lib/journal'
import { isRemoteEnabled } from '../lib/supabase'
import { hashDBPasswords } from '../lib/crypto'
import { deleteRemoteState, fetchRemoteState, initialSync, mergeStates, pushRemoteState } from '../lib/remote'

const AppContext = createContext(null)

const firstView = (session) => navForSession(session)[0]?.[0] ?? null

export function AppProvider({ children }) {
  const [db, setDB] = useState(loadDB)
  const [session, setSessionState] = useState(() => loadSession(db))
  const [view, setView] = useState(() => firstView(loadSession(db)))
  const [toasts, setToasts] = useState([])
  const [sync, setSync] = useState({
    enabled: isRemoteEnabled,
    status: isRemoteEnabled ? 'loading' : 'local',
    lastSync: null,
    error: '',
  })
  const [ui, setUI] = useState({
    month: 'Décembre',
    test: 'S1',
    supMonth: 'Décembre',
    synMonth: 'Décembre',
    synSchool: null,
    supSchool: null,
    studentsSchool: null,
  })
  const dbRef = useRef(db)
  const sessionRef = useRef(session)
  const timerRef = useRef(null)
  const mountedRef = useRef(true)
  const skipPushRef = useRef(false)
  const lastPushedRef = useRef('')
  const readyRef = useRef(!isRemoteEnabled)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  // Local cache - always updated, even when Supabase is unavailable.
  useEffect(() => { persistDB(db) }, [db])

  // One-time local password migration (plaintext -> SHA-256).
  // Skipped when Supabase is configured: initialSync handles hashing.
  useEffect(() => {
    if (isRemoteEnabled) return
    let active = true
    hashDBPasswords(dbRef.current).then((safe) => {
      if (!active || !mountedRef.current) return
      if (JSON.stringify(safe) !== JSON.stringify(dbRef.current)) setDB(safe)
    }).catch(() => {})
    return () => { active = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const runInitialSync = useCallback(() => {
    return initialSync(dbRef.current).then((result) => {
      if (!mountedRef.current) return
      skipPushRef.current = true
      lastPushedRef.current = JSON.stringify(result.db)
      readyRef.current = true
      setDB(result.db)
      dbRef.current = result.db
      setSync({ enabled: true, status: 'ok', lastSync: new Date(), error: '' })
    }).catch((e) => {
      if (!mountedRef.current) return
      // Keep working offline; pushes/pulls retry later.
      readyRef.current = true
      setSync((s) => ({ ...s, status: 'error', error: e?.message || 'Erreur de synchronisation' }))
    })
  }, [])

  // Remote sync: debounced push on change, periodic pull so other devices are seen.
  useEffect(() => {
    if (!isRemoteEnabled) return
    runInitialSync()
  }, [runInitialSync])

  useEffect(() => {
    if (!isRemoteEnabled || !readyRef.current) return
    if (skipPushRef.current) { skipPushRef.current = false; return }
    const serialized = JSON.stringify(db)
    if (serialized === lastPushedRef.current) return
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      const snapshot = dbRef.current
      const snapStr = JSON.stringify(snapshot)
      pushRemoteState(snapshot)
        .then((safe) => {
          if (safe) {
            const safeStr = JSON.stringify(safe)
            lastPushedRef.current = safeStr
            if (safeStr !== snapStr) { skipPushRef.current = true; setDB(safe) }
          } else {
            lastPushedRef.current = snapStr
          }
          setSync({ enabled: true, status: 'ok', lastSync: new Date(), error: '' })
        })
        .catch((e) => setSync((s) => ({ ...s, status: 'error', error: e?.message || 'Erreur de synchronisation' })))
    }, 1100)
    return () => { if (timerRef.current) clearTimeout(timerRef.current) }
  }, [db])

  useEffect(() => {
    if (!isRemoteEnabled) return
    const poll = () => {
      if (document.visibilityState === 'hidden') return
      // First sync failed earlier: retry it.
      if (!lastPushedRef.current) { runInitialSync(); return }
      const localStr = JSON.stringify(dbRef.current)
      // Pending local changes: retry the push instead of pulling.
      if (lastPushedRef.current && localStr !== lastPushedRef.current) {
        pushRemoteState(dbRef.current).then((safe) => {
          if (!mountedRef.current) return
          if (safe) {
            skipPushRef.current = true
            lastPushedRef.current = JSON.stringify(safe)
            setDB(safe)
          }
          setSync({ enabled: true, status: 'ok', lastSync: new Date(), error: '' })
        }).catch(() => {})
        return
      }
      fetchRemoteState().then((remote) => {
        if (!remote || !mountedRef.current) return
        const remoteStr = JSON.stringify(remote)
        const migrated = migrateGradesToDecember(deepClone(remote))
        if (JSON.stringify(migrated) === JSON.stringify(dbRef.current)) return
        skipPushRef.current = false
        lastPushedRef.current = remoteStr
        setDB(migrated)
      }).catch(() => {})
    }
    const id = setInterval(poll, 20000)
    window.addEventListener('focus', poll)
    return () => { clearInterval(id); window.removeEventListener('focus', poll) }
  }, [runInitialSync])

  useEffect(() => { dbRef.current = db }, [db])
  useEffect(() => { sessionRef.current = session }, [session])

  const toast = useCallback((message, type = '') => {
    const id = Math.random().toString(36).slice(2)
    setToasts((list) => [...list, { id, message, type }])
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 3200)
  }, [])

  // Chaque écriture peut être journalisée en passant un méta { action, detail }.
  // L'auteur est figé depuis la session courante au moment de l'action.
  const updateDB = useCallback((mutator, meta) => {
    setDB((prev) => {
      const next = deepClone(prev)
      if (typeof mutator === 'function') mutator(next)
      if (meta?.action) {
        const entry = makeJournalEntry(
          meta.who || sessionRef.current,
          meta.action,
          meta.detail,
          meta,
        )
        next.journal = [entry, ...(Array.isArray(next.journal) ? next.journal : [])].slice(0, JOURNAL_LIMIT)
      }
      return next
    })
  }, [])

  const logActivity = useCallback((action, detail = '', meta = {}) => {
    updateDB(null, { ...meta, action, detail })
  }, [updateDB])

  const replaceDB = useCallback((next) => setDB(next), [])

  const login = useCallback((nextSession) => {
    persistSession(nextSession)
    setSessionState(nextSession)
    sessionRef.current = nextSession
    setView(firstView(nextSession))
    updateDB(null, {
      action: 'auth.login',
      detail: `Connexion réussie · ${nextSession.name || nextSession.email || 'Compte'}`,
      who: nextSession,
    })
  }, [updateDB])

  const logout = useCallback(() => {
    const who = sessionRef.current
    if (who) updateDB(null, { action: 'auth.logout', detail: 'Déconnexion du compte', who })
    sessionRef.current = null
    persistSession(null)
    setSessionState(null)
    setView(null)
  }, [updateDB])

  const resetAll = useCallback(() => {
    const who = sessionRef.current
    localStorage.removeItem(DB_KEY)
    persistSession(null)
    const fresh = defaultDB()
    if (who) {
      fresh.journal = [makeJournalEntry(
        who,
        'data.reset',
        'Réinitialisation totale de la base : écoles, comptes, candidats et notes effacés',
      )]
    }
    skipPushRef.current = true
    lastPushedRef.current = ''
    setDB(fresh)
    dbRef.current = fresh
    sessionRef.current = null
    setSessionState(null)
    setView(null)
    if (isRemoteEnabled) {
      deleteRemoteState()
        .then(() => pushRemoteState(fresh))
        .then((safe) => { if (safe) { lastPushedRef.current = JSON.stringify(safe); setDB(safe) } })
        .catch((e) => setSync((s) => ({ ...s, status: 'error', error: e?.message || 'Erreur de synchronisation' })))
    } else {
      hashDBPasswords(fresh).then((safe) => { if (mountedRef.current) setDB(safe) })
    }
  }, [])

  const syncNow = useCallback(() => {
    if (!isRemoteEnabled) return Promise.resolve()
    setSync((s) => ({ ...s, status: 'loading' }))
    return fetchRemoteState()
      .then((remote) => {
        const merged = remote ? mergeStates(dbRef.current, remote) : dbRef.current
        return pushRemoteState(merged)
      })
      .then((safe) => {
        if (!safe) return
        skipPushRef.current = true
        lastPushedRef.current = JSON.stringify(safe)
        setDB(safe)
        setSync({ enabled: true, status: 'ok', lastSync: new Date(), error: '' })
      })
      .catch((e) => setSync((s) => ({ ...s, status: 'error', error: e?.message || 'Erreur de synchronisation' })))
  }, [])

  const value = {
    db, updateDB, replaceDB, session, login, logout, resetAll, logActivity,
    view, setView, ui, setUI, toast, toasts, sync, syncNow,
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export const useApp = () => useContext(AppContext)
