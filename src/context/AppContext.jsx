import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { DB_KEY } from '../lib/constants'
import { navForSession } from '../lib/access'
import { defaultDB, loadDB, loadSession, persistDB, persistSession } from '../lib/db'
import { deepClone } from '../lib/utils'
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
    month: 'Octobre',
    test: 'S1',
    supMonth: 'Octobre',
    synMonth: 'Octobre',
    synSchool: null,
    supSchool: null,
  })
  const dbRef = useRef(db)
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
        if (remoteStr === JSON.stringify(dbRef.current)) return
        skipPushRef.current = true
        lastPushedRef.current = remoteStr
        setDB(deepClone(remote))
      }).catch(() => {})
    }
    const id = setInterval(poll, 20000)
    window.addEventListener('focus', poll)
    return () => { clearInterval(id); window.removeEventListener('focus', poll) }
  }, [runInitialSync])

  useEffect(() => { dbRef.current = db }, [db])

  const toast = useCallback((message, type = '') => {
    const id = Math.random().toString(36).slice(2)
    setToasts((list) => [...list, { id, message, type }])
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 3200)
  }, [])

  const updateDB = useCallback((mutator) => {
    setDB((prev) => {
      const next = deepClone(prev)
      mutator(next)
      return next
    })
  }, [])

  const replaceDB = useCallback((next) => setDB(next), [])

  const login = useCallback((nextSession) => {
    persistSession(nextSession)
    setSessionState(nextSession)
    setView(firstView(nextSession))
  }, [])

  const logout = useCallback(() => {
    persistSession(null)
    setSessionState(null)
    setView(null)
  }, [])

  const resetAll = useCallback(() => {
    localStorage.removeItem(DB_KEY)
    persistSession(null)
    const fresh = defaultDB()
    skipPushRef.current = true
    lastPushedRef.current = ''
    setDB(fresh)
    dbRef.current = fresh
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
    db, updateDB, replaceDB, session, login, logout, resetAll,
    view, setView, ui, setUI, toast, toasts, sync, syncNow,
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export const useApp = () => useContext(AppContext)
