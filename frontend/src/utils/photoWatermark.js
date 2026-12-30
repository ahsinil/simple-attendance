/**
 * Utilities for capturing GPS position, computing Haversine distance,
 * and burning a permanent timestamp + location watermark onto attendance photos
 * via HTML5 Canvas (works 100% offline).
 */

/**
 * Calculate distance in meters between two lat/lng coordinates (Haversine).
 */
export function calculateDistanceMeters(lat1, lng1, lat2, lng2) {
    if (
        lat1 == null || lng1 == null ||
        lat2 == null || lng2 == null ||
        Number.isNaN(Number(lat1)) || Number.isNaN(Number(lng1)) ||
        Number.isNaN(Number(lat2)) || Number.isNaN(Number(lng2))
    ) {
        return null
    }

    const R = 6371000
    const toRad = (deg) => (deg * Math.PI) / 180
    const dLat = toRad(Number(lat2) - Number(lat1))
    const dLng = toRad(Number(lng2) - Number(lng1))
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(Number(lat1))) *
            Math.cos(toRad(Number(lat2))) *
            Math.sin(dLng / 2) *
            Math.sin(dLng / 2)
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
    return Math.round(R * c)
}

/**
 * Format distance nicely (e.g. "45m" or "1.2km").
 */
export function formatDistance(meters) {
    if (meters == null || Number.isNaN(Number(meters))) return ''
    const m = Math.round(Number(meters))
    if (m >= 1000) {
        return `${(m / 1000).toFixed(2)}km`
    }
    return `${m}m`
}

/**
 * Request current GPS position from device (works offline via satellite GPS).
 * Never rejects—returns `{ ok: true, lat, lng, accuracy }` or `{ ok: false, error }`.
 */
export function getCurrentGpsPosition(options = {}) {
    const {
        enableHighAccuracy = true,
        timeout = 12000,
        maximumAge = 30000,
    } = options

    return new Promise((resolve) => {
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
            resolve({ ok: false, error: 'Geolocation is not supported by this browser' })
            return
        }

        navigator.geolocation.getCurrentPosition(
            (position) => {
                resolve({
                    ok: true,
                    lat: Number(position.coords.latitude.toFixed(6)),
                    lng: Number(position.coords.longitude.toFixed(6)),
                    accuracy: position.coords.accuracy ? Math.round(position.coords.accuracy) : null,
                })
            },
            (err) => {
                let message = 'Unable to get GPS location'
                if (err.code === 1) message = 'Location permission denied'
                else if (err.code === 2) message = 'Location unavailable'
                else if (err.code === 3) message = 'Location request timed out'
                resolve({ ok: false, code: err.code, error: message })
            },
            { enableHighAccuracy, timeout, maximumAge }
        )
    })
}

/**
 * Format a Date object into a crisp, readable timestamp string with local timezone.
 */
export function formatWatermarkTimestamp(date = new Date()) {
    try {
        const datePart = date.toLocaleDateString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
        })
        const timePart = date.toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
        })
        const tzPart =
            Intl.DateTimeFormat('en-US', { timeZoneName: 'short' })
                .formatToParts(date)
                .find((p) => p.type === 'timeZoneName')?.value || ''
        return `${datePart} • ${timePart}${tzPart ? ' ' + tzPart : ''}`
    } catch {
        return date.toISOString()
    }
}

/**
 * Load a File or Blob into an HTMLImageElement.
 */
function loadImageFromBlob(blob) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(blob)
        const img = new Image()
        img.onload = () => {
            URL.revokeObjectURL(url)
            resolve(img)
        }
        img.onerror = (err) => {
            URL.revokeObjectURL(url)
            reject(err)
        }
        img.src = url
    })
}

/**
 * Apply permanent timestamp & location watermark onto a photo source
 * (HTMLVideoElement, HTMLImageElement, File, or Blob).
 *
 * Returns `{ file: File, blob: Blob, previewUrl: string }`.
 */
export async function applyPhotoWatermark(source, meta = {}) {
    const {
        timestamp = new Date(),
        locationName = '',
        gps = null, // { lat, lng, accuracy }
        distanceMeters = null,
        employeeName = '',
        isOffline = false,
        maxDimension = 1280,
        quality = 0.82,
    } = meta

    let drawable = source
    let srcWidth = 0
    let srcHeight = 0

    if (source instanceof Blob) {
        drawable = await loadImageFromBlob(source)
        srcWidth = drawable.naturalWidth || drawable.width
        srcHeight = drawable.naturalHeight || drawable.height
    } else if (source && source.tagName === 'VIDEO') {
        srcWidth = source.videoWidth
        srcHeight = source.videoHeight
    } else if (source) {
        srcWidth = source.naturalWidth || source.width
        srcHeight = source.naturalHeight || source.height
    }

    if (!srcWidth || !srcHeight) {
        throw new Error('Invalid image or video source for watermarking')
    }

    // Scale down proportionally to keep offline storage and uploads fast
    let width = srcWidth
    let height = srcHeight
    if (width > maxDimension || height > maxDimension) {
        const ratio = Math.min(maxDimension / width, maxDimension / height)
        width = Math.round(width * ratio)
        height = Math.round(height * ratio)
    }

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')

    // Draw original image/frame
    ctx.drawImage(drawable, 0, 0, width, height)

    // Build watermark text lines
    const lines = []
    const tsText = formatWatermarkTimestamp(timestamp)
    lines.push(isOffline ? `${tsText}  [OFFLINE]` : tsText)

    const locParts = []
    if (locationName) locParts.push(locationName)
    if (gps && gps.lat != null && gps.lng != null) {
        const acc = gps.accuracy != null ? ` (±${gps.accuracy}m)` : ''
        const dist = distanceMeters != null ? ` • ~${formatDistance(distanceMeters)}` : ''
        locParts.push(`${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)}${acc}${dist}`)
    } else {
        locParts.push('GPS unavailable')
    }
    lines.push(locParts.join(' • '))

    if (employeeName) {
        lines.push(employeeName)
    }

    // Responsive font size based on image width
    const baseFontSize = Math.max(14, Math.min(28, Math.round(width * 0.024)))
    const subFontSize = Math.max(12, Math.round(baseFontSize * 0.82))
    const paddingX = Math.max(14, Math.round(width * 0.022))
    const paddingY = Math.max(12, Math.round(baseFontSize * 0.65))
    const lineGap = Math.round(baseFontSize * 0.35)

    // Compute overlay bar height
    const totalTextHeight =
        baseFontSize +
        (lines.length > 1 ? lineGap + subFontSize : 0) +
        (lines.length > 2 ? lineGap + subFontSize : 0)
    const barHeight = totalTextHeight + paddingY * 2

    // Draw bottom dark gradient backdrop for readability on any photo
    const gradient = ctx.createLinearGradient(0, height - barHeight - 24, 0, height)
    gradient.addColorStop(0, 'rgba(0, 0, 0, 0)')
    gradient.addColorStop(0.25, 'rgba(0, 0, 0, 0.58)')
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0.82)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, height - barHeight - 24, width, barHeight + 24)

    // Draw left accent bar
    ctx.fillStyle = isOffline ? '#f59e0b' : '#3b82f6'
    ctx.fillRect(paddingX, height - barHeight + paddingY, 4, totalTextHeight)

    const textX = paddingX + 12
    let currentY = height - barHeight + paddingY

    ctx.textBaseline = 'top'
    ctx.shadowColor = 'rgba(0, 0, 0, 0.7)'
    ctx.shadowBlur = 3

    // Line 1: Timestamp (bold)
    ctx.font = `700 ${baseFontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
    ctx.fillStyle = '#ffffff'
    ctx.fillText(lines[0], textX, currentY, width - textX - paddingX)
    currentY += baseFontSize + lineGap

    // Line 2: Location & GPS
    if (lines[1]) {
        ctx.font = `500 ${subFontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
        ctx.fillStyle = '#e5e7eb'
        ctx.fillText(lines[1], textX, currentY, width - textX - paddingX)
        currentY += subFontSize + lineGap
    }

    // Line 3: Employee name
    if (lines[2]) {
        ctx.font = `500 ${subFontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
        ctx.fillStyle = '#cbd5e1'
        ctx.fillText(lines[2], textX, currentY, width - textX - paddingX)
    }

    // Export as compressed JPEG Blob + File
    const blob = await new Promise((resolve, reject) => {
        canvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error('Failed to encode watermarked photo'))),
            'image/jpeg',
            quality
        )
    })

    const safeStamp = timestamp.toISOString().replace(/[:.]/g, '-')
    const file = new File([blob], `attendance-${safeStamp}.jpg`, {
        type: 'image/jpeg',
        lastModified: timestamp.getTime(),
    })

    const previewUrl = URL.createObjectURL(blob)

    return { file, blob, previewUrl }
}
