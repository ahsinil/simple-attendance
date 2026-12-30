import { defineStore } from 'pinia'
import { attendanceApi } from '@/services/api'
import { getDeviceFingerprint, getDeviceData } from '@/utils/deviceFingerprint'
import {
    enqueueOfflineRequest,
    getOfflineRequests,
    removeOfflineRequest,
    updateOfflineRequestError,
} from '@/utils/offlineRequestQueue'

const LOCATIONS_CACHE_KEY = 'cached_attendance_locations'
const MY_REQUESTS_CACHE_KEY = 'cached_my_requests'

function loadJsonCache(key, fallback) {
    try {
        const raw = localStorage.getItem(key)
        return raw ? JSON.parse(raw) : fallback
    } catch {
        return fallback
    }
}

function isNetworkError(error) {
    return (
        !error.response ||
        error.code === 'ERR_NETWORK' ||
        error.message === 'Network Error' ||
        (typeof navigator !== 'undefined' && !navigator.onLine)
    )
}

function buildManualRequestFormData(data) {
    const formData = new FormData()
    formData.append('location_id', data.location_id)
    formData.append('check_type', data.check_type)
    formData.append('request_time', data.request_time)
    formData.append('reason', data.reason)

    if (data.gps_lat != null && data.gps_lat !== '') {
        formData.append('gps_lat', String(data.gps_lat))
    }
    if (data.gps_lng != null && data.gps_lng !== '') {
        formData.append('gps_lng', String(data.gps_lng))
    }
    if (data.gps_accuracy != null && data.gps_accuracy !== '') {
        formData.append('gps_accuracy', String(data.gps_accuracy))
    }
    if (data.failure_reason) {
        formData.append('failure_reason', data.failure_reason)
    }
    if (data.device_fingerprint) {
        formData.append('device_fingerprint', data.device_fingerprint)
    }
    if (data.screen_resolution) {
        formData.append('screen_resolution', data.screen_resolution)
    }
    if (data.timezone) {
        formData.append('timezone', data.timezone)
    }
    if (data.canvas_fingerprint) {
        formData.append('canvas_fingerprint', data.canvas_fingerprint)
    }
    if (data.photo) {
        formData.append('photo', data.photo, data.photo.name || 'attendance-photo.jpg')
    }

    return formData
}

export const useAttendanceStore = defineStore('attendance', {
    state: () => ({
        todaySummary: null,
        history: [],
        monthlySummary: null,
        myRequests: loadJsonCache(MY_REQUESTS_CACHE_KEY, []),
        locations: loadJsonCache(LOCATIONS_CACHE_KEY, []),
        offlineRequests: [],
        syncingOffline: false,
        loading: false,
        error: null,
    }),

    actions: {
        async fetchTodaySummary() {
            this.loading = true
            try {
                const response = await attendanceApi.today()
                this.todaySummary = response.data.data
            } catch (error) {
                this.error = error.response?.data?.error || 'Failed to fetch today summary'
            } finally {
                this.loading = false
            }
        },

        async fetchHistory(params = {}) {
            this.loading = true
            try {
                const response = await attendanceApi.history(params)
                this.history = response.data.data
            } catch (error) {
                this.error = error.response?.data?.error || 'Failed to fetch history'
            } finally {
                this.loading = false
            }
        },

        async fetchMonthlySummary(month, year) {
            this.loading = true
            try {
                const response = await attendanceApi.monthlySummary({ month, year })
                this.monthlySummary = response.data.data
            } catch (error) {
                this.error = error.response?.data?.error || 'Failed to fetch monthly summary'
            } finally {
                this.loading = false
            }
        },

        async fetchLocations() {
            try {
                const response = await attendanceApi.locations()
                this.locations = response.data.data
                try {
                    localStorage.setItem(LOCATIONS_CACHE_KEY, JSON.stringify(this.locations))
                } catch {
                    // Ignore storage quota errors
                }
            } catch (error) {
                // Keep cached locations when offline
                const cached = loadJsonCache(LOCATIONS_CACHE_KEY, [])
                if (cached.length) {
                    this.locations = cached
                } else {
                    this.error = error.response?.data?.error || 'Failed to fetch locations'
                }
            }
        },

        async scan(data) {
            this.loading = true
            this.error = null
            try {
                const response = await attendanceApi.scan(data)
                await this.fetchTodaySummary()
                return { success: true, data: response.data }
            } catch (error) {
                this.error = error.response?.data?.error || 'Scan failed'
                return { success: false, error: this.error }
            } finally {
                this.loading = false
            }
        },

        async loadOfflineRequests() {
            this.offlineRequests = await getOfflineRequests()
            return this.offlineRequests
        },

        async queueOfflineRequest(data) {
            const locationObj = this.locations.find(
                (l) => String(l.id) === String(data.location_id)
            )
            let deviceFingerprint = data.device_fingerprint || null
            if (!deviceFingerprint) {
                try {
                    deviceFingerprint = await getDeviceFingerprint()
                } catch {
                    // Best-effort
                }
            }
            const record = await enqueueOfflineRequest({
                location_id: data.location_id,
                location_name: locationObj?.name || '',
                check_type: data.check_type,
                request_time: data.request_time,
                reason: data.reason,
                gps_lat: data.gps_lat ?? null,
                gps_lng: data.gps_lng ?? null,
                gps_accuracy: data.gps_accuracy ?? null,
                device_fingerprint: deviceFingerprint,
                photoBlob: data.photo || null,
                photoName: data.photo?.name || 'attendance-offline.jpg',
            })
            await this.loadOfflineRequests()
            return { success: true, queued: true, data: record }
        },

        async deleteOfflineRequest(id) {
            await removeOfflineRequest(id)
            await this.loadOfflineRequests()
        },

        async submitManualRequest(data) {
            this.loading = true
            this.error = null

            // If browser is currently offline, queue immediately in IndexedDB
            if (typeof navigator !== 'undefined' && !navigator.onLine) {
                try {
                    const queued = await this.queueOfflineRequest(data)
                    return queued
                } catch (queueError) {
                    this.error = queueError.message || 'Failed to save offline request'
                    return { success: false, error: this.error }
                } finally {
                    this.loading = false
                }
            }

            try {
                let devicePayload = {}
                try {
                    devicePayload = {
                        device_fingerprint: data.device_fingerprint || (await getDeviceFingerprint()),
                        ...getDeviceData(),
                    }
                } catch {
                    // Best-effort
                }
                const formData = buildManualRequestFormData({ ...data, ...devicePayload })
                const response = await attendanceApi.manualRequest(formData)
                return { success: true, queued: false, data: response.data }
            } catch (error) {
                // If submission failed due to network loss, queue offline automatically
                if (isNetworkError(error)) {
                    try {
                        const queued = await this.queueOfflineRequest(data)
                        return queued
                    } catch (queueError) {
                        this.error = queueError.message || 'Failed to save offline request'
                        return { success: false, error: this.error }
                    }
                }

                // Handle Laravel validation errors (422) or other server errors
                const errorData = error.response?.data
                if (errorData?.errors) {
                    const firstError = Object.values(errorData.errors)[0]
                    this.error = Array.isArray(firstError) ? firstError[0] : firstError
                } else if (errorData?.message) {
                    this.error = errorData.message
                } else {
                    this.error = errorData?.error || 'Request failed'
                }
                return { success: false, error: this.error }
            } finally {
                this.loading = false
            }
        },

        async syncOfflineRequests() {
            if (this.syncingOffline) return { synced: 0, failed: 0 }
            if (typeof navigator !== 'undefined' && !navigator.onLine) {
                return { synced: 0, failed: 0 }
            }

            this.syncingOffline = true
            let synced = 0
            let failed = 0

            try {
                const queuedItems = await getOfflineRequests()
                // Sync oldest first
                const ordered = [...queuedItems].reverse()

                for (const item of ordered) {
                    try {
                        const photoFile = item.photoBlob
                            ? new File([item.photoBlob], item.photoName || 'attendance-offline.jpg', {
                                  type: item.photoBlob.type || 'image/jpeg',
                              })
                            : null

                        let syncDevicePayload = {}
                        try {
                            syncDevicePayload = {
                                device_fingerprint: item.device_fingerprint || (await getDeviceFingerprint()),
                                ...getDeviceData(),
                            }
                        } catch {
                            // Best-effort
                        }

                        const formData = buildManualRequestFormData({
                            location_id: item.location_id,
                            check_type: item.check_type,
                            request_time: item.request_time,
                            reason: item.reason,
                            gps_lat: item.gps_lat,
                            gps_lng: item.gps_lng,
                            gps_accuracy: item.gps_accuracy,
                            photo: photoFile,
                            failure_reason: 'OFFLINE_SUBMISSION',
                            ...syncDevicePayload,
                        })

                        await attendanceApi.manualRequest(formData)
                        await removeOfflineRequest(item.id)
                        synced++
                    } catch (error) {
                        failed++
                        if (isNetworkError(error)) {
                            // Stop trying further items if connection dropped again
                            break
                        }
                        const errorData = error.response?.data
                        let errMsg = errorData?.error || errorData?.message || 'Sync failed'
                        if (errorData?.errors) {
                            const firstError = Object.values(errorData.errors)[0]
                            errMsg = Array.isArray(firstError) ? firstError[0] : firstError
                        }
                        await updateOfflineRequestError(item.id, errMsg)
                    }
                }

                await this.loadOfflineRequests()
                if (synced > 0) {
                    await this.fetchMyRequests()
                }
            } finally {
                this.syncingOffline = false
            }

            return { synced, failed }
        },

        async fetchMyRequests(params = {}) {
            this.loading = true
            try {
                const response = await attendanceApi.myRequests(params)
                this.myRequests = response.data.data
                try {
                    localStorage.setItem(MY_REQUESTS_CACHE_KEY, JSON.stringify(this.myRequests))
                } catch {
                    // Ignore storage quota errors
                }
            } catch (error) {
                const cached = loadJsonCache(MY_REQUESTS_CACHE_KEY, null)
                if (cached) {
                    this.myRequests = cached
                } else {
                    this.error = error.response?.data?.error || 'Failed to fetch requests'
                }
            } finally {
                this.loading = false
            }
        },

        async submitOvertimeReason(id, reason) {
            this.loading = true
            this.error = null
            try {
                const response = await attendanceApi.submitOvertimeReason(id, reason)
                return { success: true, data: response.data }
            } catch (error) {
                this.error = error.response?.data?.error || 'Failed to submit overtime reason'
                return { success: false, error: this.error }
            } finally {
                this.loading = false
            }
        },
    },
})
