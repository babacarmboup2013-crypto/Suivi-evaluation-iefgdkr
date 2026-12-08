import { deepClone, isObj, mergeInto } from './utils'
import { hashDBPasswords } from './crypto'
import { getSupabase, isRemoteEnabled } from './supabase'
import { JOURNAL_LIMIT, sortJournal } from './journal'
import { migrateGradesToDecember } from './db'

const TABLE = 'app_state'
const ROW_ID = 'main'

export async function fetchRemoteState() {
  if (!isRemoteEnabled) return null
  const supabase = await getSupabase()
  const { data, error } = await supabase.from(TABLE).select('data').eq('id', ROW_ID).maybeSingle()
  if (error) throw error
  return data?.data ?? null
}

export async function pushRemoteState(db) {
  if (!isRemoteEnabled) return
  const supabase = await getSupabase()
  const safe = await hashDBPasswords(db)
  const payload = { id: ROW_ID, data: safe }
  const { error } = await supabase.from(TABLE).upsert(payload, { onConflict: 'id' })
  if (error) throw error
  return safe
}

export async function deleteRemoteState() {
  if (!isRemoteEnabled) return
  const supabase = await getSupabase()
  const { error } = await supabase.from(TABLE).delete().eq('id', ROW_ID)
  if (error) throw error
}

export function hasMeaningfulLocalData(db) {
  return Boolean(
    (db.users || []).length
    || Object.keys(db.students || {}).length
    || Object.keys(db.grades || {}).length
    || Object.keys(db.locks || {}).length
    || (db.journal || []).length
  )
}

function mergeById(localItems = [], remoteItems = []) {
  const map = new Map()
  remoteItems.forEach((item) => { if (item?.id) map.set(item.id, deepClone(item)) })
  localItems.forEach((item) => {
    if (!item?.id) return
    if (!map.has(item.id)) map.set(item.id, deepClone(item))
  })
  return Array.from(map.values())
}

function mergeObjectTrees(localObj = {}, remoteObj = {}) {
  const out = deepClone(remoteObj || {})
  mergeInto(out, localObj || {})
  return out
}

export function mergeStates(local, remote) {
  const fresh = deepClone(remote)
  fresh.schools = mergeById(local.schools || [], remote.schools || [])
  fresh.users = mergeById(local.users || [], remote.users || [])
  fresh.students = mergeObjectTrees(local.students || {}, remote.students || {})
  // Après une réinitialisation des saisies, la version la plus récente de
  // l'époque des notes gagne : un appareil resté sur des notes effacées ne
  // peut plus les réintroduire dans la base distante.
  const localEpoch = String(local?.gradesEpoch || '')
  const remoteEpoch = String(remote?.gradesEpoch || '')
  if (localEpoch > remoteEpoch) {
    fresh.grades = deepClone(local.grades || {})
    fresh.locks = deepClone(local.locks || {})
  } else if (remoteEpoch > localEpoch) {
    fresh.grades = deepClone(remote.grades || {})
    fresh.locks = deepClone(remote.locks || {})
  } else {
    fresh.grades = mergeObjectTrees(local.grades || {}, remote.grades || {})
    fresh.locks = mergeObjectTrees(local.locks || {}, remote.locks || {})
  }
  fresh.gradesEpoch = localEpoch > remoteEpoch ? localEpoch : remoteEpoch
  fresh.gradesBackup = { ...(local.gradesBackup || {}), ...(remote.gradesBackup || {}) }
  fresh.journal = sortJournal(mergeById(local.journal || [], remote.journal || [])).slice(0, JOURNAL_LIMIT)
  fresh.thresholds = { ...(remote.thresholds || {}), ...(local.thresholds || {}) }
  fresh.bands = { ...(remote.bands || {}), ...(local.bands || {}) }
  fresh.totalThreshold = remote.totalThreshold ?? local.totalThreshold
  if (isObj(local.meta) || isObj(remote.meta)) fresh.meta = { ...(remote.meta || {}), ...(local.meta || {}) }
  fresh.version = Math.max(Number(local.version || 0), Number(remote.version || 0), 2)
  return migrateGradesToDecember(fresh)
}

// Initial sync: remote is source of truth when present; if remote is empty,
// migrate local data (with hashed passwords) up. If both have data, merge.
export async function initialSync(localDb) {
  if (!isRemoteEnabled) return { db: localDb, mode: 'local', pushed: false, merged: false }
  const remote = await fetchRemoteState()
  if (!remote) {
    const toPush = await hashDBPasswords(migrateGradesToDecember(deepClone(localDb)))
    await pushRemoteState(toPush)
    return { db: toPush, mode: 'remote', pushed: true, merged: false }
  }
  const localHasData = hasMeaningfulLocalData(localDb)
  const remoteHasData = hasMeaningfulLocalData(remote)
  if (localHasData && !remoteHasData) {
    const toPush = await hashDBPasswords(migrateGradesToDecember(deepClone(localDb)))
    await pushRemoteState(toPush)
    return { db: toPush, mode: 'remote', pushed: true, merged: false }
  }
  if (localHasData && remoteHasData) {
    // Merge to avoid data loss from first device connecting to an existing remote.
    const merged = mergeStates(await hashDBPasswords(localDb), remote)
    const toPush = await hashDBPasswords(merged)
    await pushRemoteState(toPush)
    return { db: toPush, mode: 'remote', pushed: true, merged: true }
  }
  // Remote has data (or both empty) - use remote, but hash any legacy passwords it contains.
  const remoteBefore = JSON.stringify(remote)
  const normalized = await hashDBPasswords(migrateGradesToDecember(deepClone(remote)))
  if (JSON.stringify(normalized) !== remoteBefore) {
    await pushRemoteState(normalized)
  }
  return { db: normalized, mode: 'remote', pushed: false, merged: false }
}
