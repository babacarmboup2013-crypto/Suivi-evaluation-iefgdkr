// SHA-256 password hashing with legacy plaintext compatibility.
// Web Crypto is used when available; a pure-JS SHA-256 fallback keeps hashing
// consistent on insecure contexts (plain HTTP / LAN) where crypto.subtle is absent.
const HASH_RE = /^sha256\$([a-f0-9]{64})$/

const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]

const rotr = (x, n) => ((x >>> n) | (x << (32 - n))) >>> 0
const sig0 = (x) => (rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3)) >>> 0
const sig1 = (x) => (rotr(x, 17) ^ rotr(x, 19) ^ (x >>> 10)) >>> 0
const w0 = (x) => (rotr(x, 2) ^ rotr(x, 13) ^ rotr(x, 22)) >>> 0
const w1 = (x) => (rotr(x, 6) ^ rotr(x, 11) ^ rotr(x, 25)) >>> 0
const ch = (x, y, z) => ((x & y) ^ (~x & z)) >>> 0
const maj = (x, y, z) => ((x & y) ^ (x & z) ^ (y & z)) >>> 0

// Pure-JS SHA-256, identical to Web Crypto's output for any UTF-8 input.
function sha256Fallback(bytes) {
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]
  const len = bytes.length
  const padLen = (64 - ((len + 9) % 64)) % 64
  const total = len + 1 + padLen + 8
  const msg = new Uint8Array(total)
  msg.set(bytes)
  msg[len] = 0x80
  const bitLen = len * 8
  for (let i = 0; i < 8; i++) msg[total - 1 - i] = Math.floor(bitLen / Math.pow(2, i * 8)) & 0xff

  const w = new Uint32Array(64)
  for (let offset = 0; offset < total; offset += 64) {
    for (let i = 0; i < 16; i++) {
      const j = offset + i * 4
      w[i] = ((msg[j] << 24) | (msg[j + 1] << 16) | (msg[j + 2] << 8) | msg[j + 3]) >>> 0
    }
    for (let i = 16; i < 64; i++) {
      w[i] = (sig1(w[i - 2]) + w[i - 7] + sig0(w[i - 15]) + w[i - 16]) >>> 0
    }
    let [a, b, c, d, e, f, g, h] = H
    for (let i = 0; i < 64; i++) {
      const t1 = (h + w1(e) + ch(e, f, g) + K[i] + w[i]) >>> 0
      const t2 = (w0(a) + maj(a, b, c)) >>> 0
      h = g; g = f; f = e; e = (d + t1) >>> 0
      d = c; c = b; b = a; a = (t1 + t2) >>> 0
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0
    H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0
    H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0
  }
  return H.map((x) => x.toString(16).padStart(8, '0')).join('')
}

function toBytes(value) {
  if (typeof TextEncoder === 'function') return new TextEncoder().encode(String(value || ''))
  const str = String(value || '')
  const out = []
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i)
    if (c < 0x80) out.push(c)
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f))
    else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f))
  }
  return new Uint8Array(out)
}

export function isHashed(value) {
  return HASH_RE.test(String(value || ''))
}

export async function hashPassword(password) {
  const bytes = toBytes(password)
  if (globalThis.crypto?.subtle) {
    try {
      const digest = await crypto.subtle.digest('SHA-256', bytes)
      const hex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('')
      return `sha256$${hex}`
    } catch {
      // Fall through to the pure-JS implementation.
    }
  }
  return `sha256$${sha256Fallback(bytes)}`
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
