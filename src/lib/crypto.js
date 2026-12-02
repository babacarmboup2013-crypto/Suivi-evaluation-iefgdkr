// SHA-256 password hashing (Web Crypto) with legacy plaintext compatibility.
const HASH_RE = /^sha256\$([a-f0-9]{64})$/

export function isHashed(value) {
  return HASH_RE.test(String(value || ''))
}

export async function hashPassword(password) {
  // Web Crypto is only available in secure contexts (HTTPS / localhost).
  // Outside those (e.g. plain HTTP on a LAN IP), keep the value unchanged.
  if (!globalThis.crypto?.subtle) return String(password || '')
  const bytes = new TextEncoder().encode(String(password || ''))
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const hex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('')
  return `sha256$${hex}`
}

export async function verifyPassword(input, stored) {
  if (isHashed(stored)) return (await hashPassword(input)) === stored
  return String(input || '') === String(stored || '')
}

// Hash any plaintext passwords during migration, keeping already-hashed ones.
export async function hashDBPasswords(db) {
  const out = { ...db }
  const superPw = db.super?.password
  if (superPw && !isHashed(superPw)) {
    out.super = { ...db.super, password: await hashPassword(superPw) }
  }
  const users = db.users || []
  let nextUsers = users
  for (let i = 0; i < users.length; i++) {
    if (users[i].password && !isHashed(users[i].password)) {
      if (nextUsers === users) nextUsers = users.slice()
      nextUsers[i] = { ...users[i], password: await hashPassword(users[i].password) }
    }
  }
  out.users = nextUsers
  return out
}
