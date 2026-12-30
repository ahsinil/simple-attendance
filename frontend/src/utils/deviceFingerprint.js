/**
 * Device Fingerprint Utility
 * 
 * Generates a device fingerprint matching the backend's DeviceService::generateFingerprint() logic.
 * The fingerprint is a SHA-256 hash of: userAgent | acceptLanguage | screenResolution | timezone | canvasFingerprint
 */

const STORAGE_KEY = 'device_fingerprint'
const CANVAS_STORAGE_KEY = 'device_canvas_fp'

/**
 * Generate a canvas fingerprint for device identification.
 */
function generateCanvasFingerprint() {
  try {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) return ''

    canvas.width = 200
    canvas.height = 50

    ctx.textBaseline = 'top'
    ctx.font = '14px Arial'
    ctx.fillStyle = '#f60'
    ctx.fillRect(125, 1, 62, 20)
    ctx.fillStyle = '#069'
    ctx.fillText('fingerprint', 2, 15)
    ctx.fillStyle = 'rgba(102, 204, 0, 0.7)'
    ctx.fillText('fingerprint', 4, 17)

    return canvas.toDataURL()
  } catch (e) {
    return ''
  }
}

/**
 * Pure-JS SHA-256 fallback for insecure contexts (HTTP non-localhost) where crypto.subtle is unavailable.
 */
function sha256Fallback(ascii) {
  const rightRotate = (value, amount) => (value >>> amount) | (value << (32 - amount))
  const mathPow = Math.pow
  const maxWord = mathPow(2, 32)
  let result = ''
  const words = []
  const asciiBitLength = ascii.length * 8

  const hash = []
  const k = []
  let primeCounter = 0
  const isComposite = {}
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0
    }
  }

  ascii += '\x80'
  while ((ascii.length % 64) - 56) ascii += '\x00'
  for (let i = 0; i < ascii.length; i++) {
    const j = ascii.charCodeAt(i)
    if (j >> 8) return ''
    words[i >> 2] |= j << (((3 - i) % 4) * 8)
  }
  words[words.length] = (asciiBitLength / maxWord) | 0
  words[words.length] = asciiBitLength

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16))
    const oldHash = hash.slice(0)
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15]
      const w2 = w[i - 2]
      const a = hash[0]
      const e = hash[4]
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0)
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]))
      hash.unshift((temp1 + temp2) | 0)
      hash[4] = (hash[4] + temp1) | 0
      hash.pop()
    }
    for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255
      result += (b < 16 ? '0' : '') + b.toString(16)
    }
  }
  return result
}

/**
 * Hash a string using SHA-256 (with pure-JS fallback when crypto.subtle is unavailable).
 */
async function sha256(message) {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const msgBuffer = new TextEncoder().encode(message)
    const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
  }
  const utf8 = unescape(encodeURIComponent(message))
  return sha256Fallback(utf8)
}

/**
 * Get screen resolution string.
 */
function getScreenResolution() {
  return `${window.screen.width}x${window.screen.height}`
}

/**
 * Get timezone string.
 */
function getTimezone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || ''
}

/**
 * Get cached canvas fingerprint or generate a new one.
 */
function getCanvasFingerprint() {
  let canvasFp = localStorage.getItem(CANVAS_STORAGE_KEY)
  if (!canvasFp) {
    canvasFp = generateCanvasFingerprint()
    if (canvasFp) {
      localStorage.setItem(CANVAS_STORAGE_KEY, canvasFp)
    }
  }
  return canvasFp
}

/**
 * Get the device fingerprint data needed for the registration API.
 * Returns the individual fields that the backend needs.
 */
export function getDeviceData() {
  return {
    screen_resolution: getScreenResolution(),
    timezone: getTimezone(),
    canvas_fingerprint: getCanvasFingerprint(),
  }
}

/**
 * Generate the device fingerprint hash.
 * This matches the backend's DeviceService::generateFingerprint() which hashes:
 * userAgent | acceptLanguage | screenResolution | timezone | canvasFingerprint
 * 
 * Note: acceptLanguage is sent server-side from the request header, 
 * so we use navigator.language as a close approximation.
 */
export async function getDeviceFingerprint() {
  // Check cache first
  const cached = localStorage.getItem(STORAGE_KEY)
  if (cached) return cached

  const components = [
    navigator.userAgent || '',
    navigator.language || '',
    getScreenResolution(),
    getTimezone(),
    getCanvasFingerprint(),
  ]

  const data = components.join('|')
  const fingerprint = await sha256(data)

  localStorage.setItem(STORAGE_KEY, fingerprint)
  return fingerprint
}

/**
 * Clear the cached fingerprint (useful for testing or when device changes).
 */
export function clearDeviceFingerprint() {
  localStorage.removeItem(STORAGE_KEY)
  localStorage.removeItem(CANVAS_STORAGE_KEY)
}

/**
 * Get a human-readable device name.
 */
export function getDeviceName() {
  const ua = navigator.userAgent
  let platform = 'Unknown'
  let browser = 'Unknown'

  if (/Windows NT/i.test(ua)) platform = 'Windows'
  else if (/Macintosh/i.test(ua)) platform = 'macOS'
  else if (/iPhone|iPad|iPod/i.test(ua)) platform = 'iOS'
  else if (/Android/i.test(ua)) platform = 'Android'
  else if (/Linux/i.test(ua)) platform = 'Linux'

  if (/Edg\//i.test(ua)) browser = 'Edge'
  else if (/OPR\//i.test(ua)) browser = 'Opera'
  else if (/Chrome\/[\d.]+/i.test(ua)) browser = 'Chrome'
  else if (/Firefox\/[\d.]+/i.test(ua)) browser = 'Firefox'
  else if (/Safari\/[\d.]+/i.test(ua)) browser = 'Safari'

  return `${platform} - ${browser}`
}
