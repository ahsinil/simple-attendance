/**
 * IndexedDB queue for storing manual attendance requests created while offline.
 * Stores form fields, GPS coordinates, and watermarked photo Blob safely across reloads.
 */

const DB_NAME = 'simple-attendance-offline'
const DB_VERSION = 1
const STORE_NAME = 'manual_requests'

function openDb() {
    return new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
            reject(new Error('IndexedDB is not supported in this browser'))
            return
        }

        const req = indexedDB.open(DB_NAME, DB_VERSION)
        req.onupgradeneeded = (event) => {
            const db = event.target.result
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' })
                store.createIndex('created_at', 'created_at', { unique: false })
            }
        }
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
    })
}

/**
 * Add a manual attendance request to the offline queue.
 */
export async function enqueueOfflineRequest(payload) {
    const db = await openDb()
    const record = {
        id:
            typeof crypto !== 'undefined' && crypto.randomUUID
                ? crypto.randomUUID()
                : `offline-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        location_id: payload.location_id,
        location_name: payload.location_name || '',
        check_type: payload.check_type,
        request_time: payload.request_time,
        reason: payload.reason,
        gps_lat: payload.gps_lat ?? null,
        gps_lng: payload.gps_lng ?? null,
        gps_accuracy: payload.gps_accuracy ?? null,
        device_fingerprint: payload.device_fingerprint ?? null,
        photoBlob: payload.photoBlob || null,
        photoName: payload.photoName || 'attendance-offline.jpg',
        created_at: new Date().toISOString(),
        last_error: null,
    }

    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        tx.objectStore(STORE_NAME).put(record)
        tx.oncomplete = () => resolve(record)
        tx.onerror = () => reject(tx.error)
    })
}

/**
 * List all queued offline requests (newest first).
 */
export async function getOfflineRequests() {
    try {
        const db = await openDb()
        return await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readonly')
            const req = tx.objectStore(STORE_NAME).getAll()
            req.onsuccess = () => {
                const items = (req.result || []).sort(
                    (a, b) => new Date(b.created_at) - new Date(a.created_at)
                )
                resolve(items)
            }
            req.onerror = () => reject(req.error)
        })
    } catch {
        return []
    }
}

/**
 * Remove a queued request after successful sync or user cancellation.
 */
export async function removeOfflineRequest(id) {
    const db = await openDb()
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        tx.objectStore(STORE_NAME).delete(id)
        tx.oncomplete = () => resolve(true)
        tx.onerror = () => reject(tx.error)
    })
}

/**
 * Record the latest sync error on a queued request so user can see why it failed.
 */
export async function updateOfflineRequestError(id, errorMessage) {
    const db = await openDb()
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        const store = tx.objectStore(STORE_NAME)
        const getReq = store.get(id)
        getReq.onsuccess = () => {
            const item = getReq.result
            if (item) {
                item.last_error = errorMessage
                store.put(item)
            }
        }
        tx.oncomplete = () => resolve(true)
        tx.onerror = () => reject(tx.error)
    })
}
