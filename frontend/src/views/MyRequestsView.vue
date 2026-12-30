<script setup>
import { ref, onMounted, onBeforeUnmount, computed, watch } from 'vue'
import { useAttendanceStore } from '@/stores/attendance'
import { useAuthStore } from '@/stores/auth'
import { useI18n } from 'vue-i18n'
import CameraCaptureModal from '@/components/CameraCaptureModal.vue'
import {
  getCurrentGpsPosition,
  calculateDistanceMeters,
  formatDistance,
} from '@/utils/photoWatermark'

const attendanceStore = useAttendanceStore()
const authStore = useAuthStore()
const { t: $t } = useI18n()

const showForm = ref(false)
const form = ref({
  location_id: '',
  check_type: 'IN',
  request_time: '',
  reason: '',
  photo: null,
  gps_lat: null,
  gps_lng: null,
  gps_accuracy: null,
})

const photoPreview = ref(null)
const submitting = ref(false)
const submitError = ref('')
const submitSuccessMessage = ref('')

// Camera & Photo Lightbox Dialogs
const showCameraModal = ref(false)
const photoDialogRef = ref(null)
const selectedPhoto = ref('')

// Network & GPS state
const isOnline = ref(typeof navigator !== 'undefined' ? navigator.onLine : true)
const gpsStatus = ref('idle') // idle | loading | ready | error
const gpsError = ref('')
const gpsCoords = ref(null) // { lat, lng, accuracy }

// Track object URLs created for offline queue photo previews so we can revoke them cleanly
const offlinePreviewUrls = ref({})

const requireRequestPhoto = computed(() => {
  const val = authStore.user?.settings?.require_request_photo
  return val === true || val === 'true' || val === 1 || val === '1'
})

const selectedLocation = computed(() =>
  attendanceStore.locations.find((loc) => String(loc.id) === String(form.value.location_id)) || null
)

const distanceToLocation = computed(() => {
  if (!gpsCoords.value || !selectedLocation.value) return null
  return calculateDistanceMeters(
    gpsCoords.value.lat,
    gpsCoords.value.lng,
    selectedLocation.value.latitude,
    selectedLocation.value.longitude
  )
})

// Base URL for photo storage
const storageUrl = import.meta.env.VITE_API_URL?.replace('/api', '') ?? 'http://localhost:8000'

function getPhotoUrl(path) {
  if (!path) return null
  return `${storageUrl}/storage/${path}`
}

function openPhotoModal(photoSrc, isAbsoluteUrl = false) {
  selectedPhoto.value = isAbsoluteUrl ? photoSrc : getPhotoUrl(photoSrc)
  if (photoDialogRef.value && !photoDialogRef.value.open) {
    photoDialogRef.value.showModal()
  }
}

function closePhotoModal() {
  if (photoDialogRef.value?.open) {
    photoDialogRef.value.close()
  }
}

// Light-dismiss fallback for browsers without native <dialog closedby="any"> (e.g. Safari)
let pressedOutsidePhotoDialog = false
function isPointerOutsideDialog(e, dialog) {
  const r = dialog.getBoundingClientRect()
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
}
function handlePhotoDialogPointerDown(e) {
  if ('closedBy' in HTMLDialogElement.prototype) return
  if (photoDialogRef.value) {
    pressedOutsidePhotoDialog = isPointerOutsideDialog(e, photoDialogRef.value)
  }
}
function handlePhotoDialogPointerUp(e) {
  if ('closedBy' in HTMLDialogElement.prototype) return
  if (photoDialogRef.value && pressedOutsidePhotoDialog && isPointerOutsideDialog(e, photoDialogRef.value)) {
    closePhotoModal()
  }
  pressedOutsidePhotoDialog = false
}

// Format date to local datetime-local input format (YYYY-MM-DDTHH:mm)
function formatToLocalDatetime(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${year}-${month}-${day}T${hours}:${minutes}`
}

async function fetchGps() {
  gpsStatus.value = 'loading'
  gpsError.value = ''
  const res = await getCurrentGpsPosition()
  if (res.ok) {
    gpsCoords.value = { lat: res.lat, lng: res.lng, accuracy: res.accuracy }
    form.value.gps_lat = res.lat
    form.value.gps_lng = res.lng
    form.value.gps_accuracy = res.accuracy
    gpsStatus.value = 'ready'
  } else {
    gpsCoords.value = null
    form.value.gps_lat = null
    form.value.gps_lng = null
    form.value.gps_accuracy = null
    gpsError.value = res.error
    gpsStatus.value = 'error'
  }
}

function revokePhotoPreview() {
  if (photoPreview.value && photoPreview.value.startsWith('blob:')) {
    URL.revokeObjectURL(photoPreview.value)
  }
}

function rebuildOfflinePreviews(items) {
  // Revoke old URLs
  Object.values(offlinePreviewUrls.value).forEach((url) => URL.revokeObjectURL(url))
  const next = {}
  for (const item of items || []) {
    if (item.photoBlob) {
      next[item.id] = URL.createObjectURL(item.photoBlob)
    }
  }
  offlinePreviewUrls.value = next
}

watch(
  () => attendanceStore.offlineRequests,
  (items) => rebuildOfflinePreviews(items),
  { deep: true }
)

async function handleOnline() {
  isOnline.value = true
  if (attendanceStore.offlineRequests.length > 0) {
    const { synced } = await attendanceStore.syncOfflineRequests()
    if (synced > 0) {
      showSuccessBanner($t('app.myRequestsView.offlineSynced', { count: synced }))
    }
  } else {
    attendanceStore.fetchMyRequests()
    attendanceStore.fetchLocations()
  }
}

function handleOffline() {
  isOnline.value = false
}

function showSuccessBanner(message) {
  submitSuccessMessage.value = message
  setTimeout(() => {
    if (submitSuccessMessage.value === message) {
      submitSuccessMessage.value = ''
    }
  }, 4000)
}

onMounted(async () => {
  window.addEventListener('online', handleOnline)
  window.addEventListener('offline', handleOffline)

  await attendanceStore.loadOfflineRequests()
  rebuildOfflinePreviews(attendanceStore.offlineRequests)

  if (isOnline.value) {
    // Refresh user settings so require_request_photo is always up to date
    authStore.fetchUser()
    attendanceStore.fetchLocations()
    if (attendanceStore.offlineRequests.length > 0) {
      const { synced } = await attendanceStore.syncOfflineRequests()
      if (synced > 0) {
        showSuccessBanner($t('app.myRequestsView.offlineSynced', { count: synced }))
      }
    }
    attendanceStore.fetchMyRequests()
  } else {
    attendanceStore.fetchLocations()
  }

  form.value.request_time = formatToLocalDatetime(new Date())
})

onBeforeUnmount(() => {
  window.removeEventListener('online', handleOnline)
  window.removeEventListener('offline', handleOffline)
  revokePhotoPreview()
  Object.values(offlinePreviewUrls.value).forEach((url) => URL.revokeObjectURL(url))
})

function toggleForm() {
  showForm.value = !showForm.value
  if (showForm.value) {
    form.value.request_time = formatToLocalDatetime(new Date())
    if (!form.value.location_id && authStore.user?.default_location?.id) {
      form.value.location_id = authStore.user.default_location.id
    }
    fetchGps()
  }
}

function openLiveCamera() {
  submitError.value = ''
  if (gpsStatus.value === 'idle') {
    fetchGps()
  }
  showCameraModal.value = true
}

function handleCameraCaptured({ file, previewUrl, capturedAt }) {
  revokePhotoPreview()
  form.value.photo = file
  photoPreview.value = previewUrl
  if (capturedAt) {
    form.value.request_time = formatToLocalDatetime(capturedAt)
  }
  submitError.value = ''
}

function removePhoto() {
  revokePhotoPreview()
  form.value.photo = null
  photoPreview.value = null
}

async function handleSubmit() {
  if (!form.value.location_id || !form.value.reason || !form.value.request_time) {
    submitError.value = $t('app.myRequestsView.fillRequiredFields')
    return
  }

  if (form.value.reason.trim().length < 10) {
    submitError.value = $t('app.myRequestsView.reasonMinLength')
    return
  }

  if (form.value.reason.trim().length > 500) {
    submitError.value = $t('app.myRequestsView.reasonMaxLength')
    return
  }

  if (requireRequestPhoto.value && !form.value.photo) {
    submitError.value = $t('app.myRequestsView.photoRequiredError')
    return
  }

  submitting.value = true
  submitError.value = ''

  const result = await attendanceStore.submitManualRequest(form.value)

  submitting.value = false

  if (result.success) {
    showForm.value = false
    removePhoto()
    form.value.reason = ''

    if (result.queued) {
      showSuccessBanner($t('app.myRequestsView.requestQueuedOffline'))
    } else {
      showSuccessBanner($t('app.myRequestsView.requestSubmitted'))
      attendanceStore.fetchMyRequests()
    }
  } else {
    submitError.value = result.error
  }
}

async function handleManualSync() {
  const { synced, failed } = await attendanceStore.syncOfflineRequests()
  if (synced > 0) {
    showSuccessBanner($t('app.myRequestsView.offlineSynced', { count: synced }))
  } else if (failed > 0) {
    submitError.value = $t('app.myRequestsView.offlineSyncPartialFail')
  }
}

async function handleDeleteOffline(id) {
  await attendanceStore.deleteOfflineRequest(id)
}

function statusBadgeClass(status) {
  const classes = {
    PENDING: 'bg-amber-100 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400',
    APPROVED: 'bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400',
    REJECTED: 'bg-red-100 text-red-700 dark:bg-red-900/20 dark:text-red-400',
  }
  return classes[status] || 'bg-gray-100 text-gray-700'
}

function formatDate(iso) {
  return new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
</script>

<template>
  <div class="space-y-6">
    <!-- Offline Status Banner -->
    <div
      v-if="!isOnline"
      class="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 px-4 py-3 rounded-lg flex items-center gap-3"
    >
      <span class="material-symbols-outlined flex-shrink-0">wifi_off</span>
      <div class="text-sm">
        <p class="font-semibold">{{ $t('app.myRequestsView.offlineModeTitle') }}</p>
        <p class="text-xs opacity-90">{{ $t('app.myRequestsView.offlineModeDesc') }}</p>
      </div>
    </div>

    <!-- Success Alert -->
    <div
      v-if="submitSuccessMessage"
      class="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 text-green-600 dark:text-green-400 px-4 py-3 rounded-lg flex items-center gap-2"
    >
      <span class="material-symbols-outlined">check_circle</span>
      {{ submitSuccessMessage }}
    </div>

    <!-- Header -->
    <div class="flex items-center justify-between gap-2">
      <h2 class="text-xl font-bold text-gray-900 dark:text-white">{{ $t('app.myRequestsView.myRequests') }}</h2>
      <button type="button" @click="toggleForm" class="btn btn-primary inline-flex items-center gap-1.5">
        <span class="material-symbols-outlined text-sm">{{ showForm ? 'close' : 'add' }}</span>
        {{ showForm ? $t('app.myRequestsView.cancel') : $t('app.myRequestsView.newRequest') }}
      </button>
    </div>

    <!-- Request Form -->
    <div v-if="showForm" class="card p-6">
      <h3 class="text-lg font-semibold text-gray-900 dark:text-white mb-4">{{ $t('app.myRequestsView.submitManualRequest') }}</h3>

      <div v-if="submitError" class="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 px-4 py-3 rounded-lg mb-4 text-sm">
        {{ submitError }}
      </div>

      <form @submit.prevent="handleSubmit" class="space-y-4">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label for="req-location" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{{ $t('app.myRequestsView.location') }}</label>
            <select id="req-location" v-model="form.location_id" class="input">
              <option value="">{{ $t('app.myRequestsView.selectLocation') }}</option>
              <option v-for="loc in attendanceStore.locations" :key="loc.id" :value="loc.id">
                {{ loc.name }}
              </option>
            </select>
          </div>
          <div>
            <label for="req-type" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{{ $t('app.myRequestsView.type') }}</label>
            <select id="req-type" v-model="form.check_type" class="input">
              <option value="IN">{{ $t('app.historyView.checkIn') }}</option>
              <option value="OUT">{{ $t('app.historyView.checkOut') }}</option>
            </select>
          </div>
        </div>

        <div>
          <label for="req-time" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{{ $t('app.myRequestsView.dateTime') }}</label>
          <input id="req-time" v-model="form.request_time" type="datetime-local" class="input" />
        </div>

        <!-- GPS Status Indicator -->
        <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-gray-50 dark:bg-dark-bg border border-gray-200 dark:border-dark-border text-xs">
          <div class="flex items-center gap-2 min-w-0">
            <span
              class="material-symbols-outlined text-base flex-shrink-0"
              :class="{
                'text-primary animate-spin': gpsStatus === 'loading',
                'text-green-600 dark:text-green-400': gpsStatus === 'ready',
                'text-amber-500': gpsStatus === 'error' || gpsStatus === 'idle',
              }"
            >
              {{ gpsStatus === 'loading' ? 'progress_activity' : gpsStatus === 'ready' ? 'my_location' : 'location_disabled' }}
            </span>
            <span v-if="gpsStatus === 'loading'" class="text-gray-600 dark:text-gray-300">
              {{ $t('app.myRequestsView.gpsFetching') }}
            </span>
            <span v-else-if="gpsStatus === 'ready' && gpsCoords" class="text-gray-700 dark:text-gray-200 truncate">
              GPS: {{ gpsCoords.lat.toFixed(5) }}, {{ gpsCoords.lng.toFixed(5) }}
              <span v-if="gpsCoords.accuracy != null" class="text-gray-500">(±{{ gpsCoords.accuracy }}m)</span>
              <span v-if="distanceToLocation != null" class="text-primary font-medium ml-1">
                • {{ formatDistance(distanceToLocation) }}
              </span>
            </span>
            <span v-else class="text-amber-600 dark:text-amber-400">
              {{ gpsError || $t('app.myRequestsView.gpsUnavailable') }}
            </span>
          </div>
          <button
            type="button"
            @click="fetchGps"
            :disabled="gpsStatus === 'loading'"
            class="text-primary hover:underline font-medium inline-flex items-center gap-1 flex-shrink-0"
          >
            <span class="material-symbols-outlined text-sm">refresh</span>
            {{ $t('app.myRequestsView.refreshGps') }}
          </button>
        </div>

        <div>
          <label for="req-reason" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{{ $t('app.myRequestsView.reason') }}</label>
          <textarea
            id="req-reason"
            v-model="form.reason"
            class="input min-h-[100px]"
            :placeholder="$t('app.myRequestsView.reasonPlaceholder')"
          />
        </div>

        <!-- Live Camera Photo Capture with Watermark -->
        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            {{ requireRequestPhoto ? $t('app.myRequestsView.photoRequiredLabel') : $t('app.myRequestsView.photo') }}
          </label>

          <div v-if="photoPreview" class="flex items-start gap-3">
            <div class="relative inline-block">
              <img
                :src="photoPreview"
                alt="Watermarked photo preview"
                class="w-44 h-36 object-cover rounded-lg border border-gray-200 dark:border-dark-border cursor-pointer"
                @click="openPhotoModal(photoPreview, true)"
              />
              <button
                type="button"
                @click="removePhoto"
                class="absolute -top-2 -right-2 w-6 h-6 bg-red-500 text-white rounded-full flex items-center justify-center hover:bg-red-600"
                :aria-label="$t('app.myRequestsView.removePhoto')"
              >
                <span class="material-symbols-outlined text-sm">close</span>
              </button>
            </div>
            <button
              type="button"
              @click="openLiveCamera"
              class="btn btn-secondary text-xs inline-flex items-center gap-1.5"
            >
              <span class="material-symbols-outlined text-sm">photo_camera</span>
              {{ $t('app.myRequestsView.retakePhoto') }}
            </button>
          </div>

          <button
            v-else
            type="button"
            @click="openLiveCamera"
            class="flex items-center gap-2 px-4 py-3 border-2 border-dashed border-primary/50 bg-primary/5 text-primary rounded-lg hover:border-primary hover:bg-primary/10 transition-colors"
          >
            <span class="material-symbols-outlined">photo_camera</span>
            <span class="text-sm font-medium">
              {{ $t('app.myRequestsView.takePhotoCamera') }}
            </span>
          </button>
          <p class="text-xs text-gray-500 mt-1.5">{{ $t('app.myRequestsView.photoWatermarkNote') }}</p>
        </div>

        <div class="flex gap-3 pt-2">
          <button type="submit" class="btn btn-primary inline-flex items-center gap-2" :disabled="submitting">
            <span v-if="!isOnline" class="material-symbols-outlined text-sm">cloud_off</span>
            {{
              submitting
                ? $t('app.myRequestsView.submitting')
                : isOnline
                  ? $t('app.myRequestsView.submitRequest')
                  : $t('app.myRequestsView.saveOfflineRequest')
            }}
          </button>
          <button type="button" @click="showForm = false" class="btn btn-secondary">
            {{ $t('app.myRequestsView.cancel') }}
          </button>
        </div>
      </form>
    </div>

    <!-- Pending Offline Queue -->
    <div v-if="attendanceStore.offlineRequests.length" class="card overflow-hidden border-amber-300 dark:border-amber-700">
      <div class="px-4 py-3 bg-amber-50 dark:bg-amber-900/20 border-b border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2 text-amber-800 dark:text-amber-300">
          <span class="material-symbols-outlined text-lg">cloud_upload</span>
          <span class="text-sm font-semibold">
            {{ $t('app.myRequestsView.pendingOfflineQueue', { count: attendanceStore.offlineRequests.length }) }}
          </span>
        </div>
        <button
          v-if="isOnline"
          type="button"
          @click="handleManualSync"
          :disabled="attendanceStore.syncingOffline"
          class="btn btn-primary text-xs py-1.5 px-3 inline-flex items-center gap-1.5"
        >
          <span class="material-symbols-outlined text-sm" :class="{ 'animate-spin': attendanceStore.syncingOffline }">sync</span>
          {{ attendanceStore.syncingOffline ? $t('app.myRequestsView.syncing') : $t('app.myRequestsView.syncNow') }}
        </button>
      </div>

      <div class="divide-y divide-gray-200 dark:divide-dark-border">
        <div v-for="item in attendanceStore.offlineRequests" :key="item.id" class="p-4">
          <div class="flex items-start md:items-center gap-4">
            <div v-if="offlinePreviewUrls[item.id]" class="flex-shrink-0">
              <img
                :src="offlinePreviewUrls[item.id]"
                alt="Queued offline photo"
                class="w-16 h-16 object-cover rounded-lg border border-gray-200 dark:border-dark-border cursor-pointer hover:opacity-80"
                @click="openPhotoModal(offlinePreviewUrls[item.id], true)"
              />
            </div>
            <div v-else class="flex-shrink-0 w-16 h-16 rounded-lg bg-gray-100 dark:bg-dark-border flex items-center justify-center">
              <span class="material-symbols-outlined text-gray-400">image</span>
            </div>

            <div class="flex-1 min-w-0">
              <div class="flex flex-wrap items-center gap-2 mb-1">
                <span class="font-medium text-gray-900 dark:text-white">
                  {{ item.check_type === 'IN' ? $t('app.myRequestsView.checkInRequest') : $t('app.myRequestsView.checkOutRequest') }}
                </span>
                <span class="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                  {{ $t('app.myRequestsView.waitingConnection') }}
                </span>
              </div>
              <p class="text-sm text-gray-500">
                {{ formatDate(item.request_time) }}
                <span v-if="item.location_name"> • {{ item.location_name }}</span>
              </p>
              <p v-if="item.gps_lat != null && item.gps_lng != null" class="text-xs text-gray-400 mt-0.5">
                GPS: {{ Number(item.gps_lat).toFixed(5) }}, {{ Number(item.gps_lng).toFixed(5) }}
              </p>
              <p class="text-sm text-gray-600 dark:text-gray-400 mt-1 break-words">{{ item.reason }}</p>
              <p v-if="item.last_error" class="text-xs text-red-600 dark:text-red-400 mt-1">
                {{ item.last_error }}
              </p>
            </div>

            <button
              type="button"
              @click="handleDeleteOffline(item.id)"
              class="p-2 text-gray-400 hover:text-red-500 transition-colors"
              :title="$t('app.myRequestsView.deleteQueued')"
              :aria-label="$t('app.myRequestsView.deleteQueued')"
            >
              <span class="material-symbols-outlined text-lg">delete</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Synced Requests List -->
    <div class="card overflow-hidden">
      <div v-if="attendanceStore.loading && !attendanceStore.myRequests?.data?.length" class="p-8 text-center text-gray-500">
        {{ $t('app.historyView.loading') }}
      </div>

      <div v-else-if="attendanceStore.myRequests?.data?.length" class="divide-y divide-gray-200 dark:divide-dark-border">
        <div
          v-for="request in attendanceStore.myRequests.data"
          :key="request.id"
          class="p-4"
        >
          <div class="flex items-start md:items-center gap-4">
            <!-- Photo thumbnail -->
            <div v-if="request.photo_path" class="flex-shrink-0">
              <img
                :src="getPhotoUrl(request.photo_path)"
                alt="Attached photo"
                class="w-16 h-16 object-cover rounded-lg border border-gray-200 dark:border-dark-border cursor-pointer hover:opacity-80"
                @click="openPhotoModal(request.photo_path)"
              />
            </div>
            <div v-else class="flex-shrink-0 w-16 h-16 rounded-lg bg-gray-100 dark:bg-dark-border flex items-center justify-center">
              <span class="material-symbols-outlined text-gray-400">image</span>
            </div>

            <!-- Text content -->
            <div class="flex-1 min-w-0">
              <div class="flex flex-wrap items-center gap-2 mb-1">
                <span class="font-medium text-gray-900 dark:text-white">
                  {{ request.check_type === 'IN' ? $t('app.myRequestsView.checkInRequest') : $t('app.myRequestsView.checkOutRequest') }}
                </span>
                <span :class="statusBadgeClass(request.status)" class="text-xs px-2 py-0.5 rounded-full">
                  {{ request.status }}
                </span>
                <span
                  v-if="request.failure_reason === 'OFFLINE_SUBMISSION'"
                  class="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
                >
                  Offline
                </span>
              </div>
              <p class="text-sm text-gray-500">{{ formatDate(request.request_time) }} • {{ request.location?.name }}</p>
              <p v-if="request.gps_lat != null && request.gps_lng != null" class="text-xs text-gray-400 mt-0.5">
                GPS: {{ Number(request.gps_lat).toFixed(5) }}, {{ Number(request.gps_lng).toFixed(5) }}
                <span v-if="request.distance_m != null"> • {{ formatDistance(request.distance_m) }}</span>
              </p>
              <p class="text-sm text-gray-600 dark:text-gray-400 mt-1 break-words">{{ request.reason }}</p>
              <p v-if="request.admin_note" class="text-sm text-primary mt-1 break-words">
                {{ $t('app.myRequestsView.note', { note: request.admin_note }) }}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div v-else class="p-8 text-center text-gray-500">
        {{ $t('app.myRequestsView.noRequests') }}
      </div>
    </div>

    <!-- Live Camera Capture Modal -->
    <CameraCaptureModal
      :open="showCameraModal"
      :location-name="selectedLocation?.name || ''"
      :gps="gpsCoords"
      :distance-meters="distanceToLocation"
      :employee-name="authStore.user?.name || ''"
      :is-offline="!isOnline"
      @close="showCameraModal = false"
      @captured="handleCameraCaptured"
    />

    <!-- Native Photo Lightbox Modal -->
    <dialog
      ref="photoDialogRef"
      closedby="any"
      aria-label="Photo preview"
      @pointerdown="handlePhotoDialogPointerDown"
      @pointerup="handlePhotoDialogPointerUp"
      class="bg-transparent p-0 m-auto max-w-4xl max-h-[90vh] overflow-visible backdrop:bg-black/80"
    >
      <div class="relative flex flex-col items-end">
        <button
          type="button"
          autofocus
          @click="closePhotoModal"
          class="mb-2 p-1.5 rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
          :aria-label="$t('app.myRequestsView.cancel')"
        >
          <span class="material-symbols-outlined text-2xl">close</span>
        </button>
        <img
          v-if="selectedPhoto"
          :src="selectedPhoto"
          alt="Full size photo"
          class="max-w-full max-h-[82vh] rounded-lg shadow-2xl"
        />
      </div>
    </dialog>
  </div>
</template>
