<script setup>
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import {
  applyPhotoWatermark,
  formatWatermarkTimestamp,
  formatDistance,
} from '@/utils/photoWatermark'

const props = defineProps({
  open: { type: Boolean, default: false },
  locationName: { type: String, default: '' },
  gps: { type: Object, default: null },
  distanceMeters: { type: Number, default: null },
  employeeName: { type: String, default: '' },
  isOffline: { type: Boolean, default: false },
})

const emit = defineEmits(['close', 'captured'])

const dialogRef = ref(null)
const videoRef = ref(null)
const stream = ref(null)
const facingMode = ref('environment')
const cameraError = ref('')
const starting = ref(false)
const capturing = ref(false)
const nowText = ref(formatWatermarkTimestamp(new Date()))
let clockTimer = null

const gpsOverlayText = computed(() => {
  const parts = []
  if (props.locationName) parts.push(props.locationName)
  if (props.gps && props.gps.lat != null && props.gps.lng != null) {
    const acc = props.gps.accuracy != null ? ` (±${props.gps.accuracy}m)` : ''
    const dist = props.distanceMeters != null ? ` • ~${formatDistance(props.distanceMeters)}` : ''
    parts.push(`${props.gps.lat.toFixed(5)}, ${props.gps.lng.toFixed(5)}${acc}${dist}`)
  } else {
    parts.push('GPS unavailable')
  }
  return parts.join(' • ')
})

function stopCamera() {
  if (clockTimer) {
    clearInterval(clockTimer)
    clockTimer = null
  }
  if (stream.value) {
    stream.value.getTracks().forEach((track) => track.stop())
    stream.value = null
  }
  if (videoRef.value) {
    videoRef.value.srcObject = null
  }
}

async function startCamera() {
  stopCamera()
  cameraError.value = ''
  starting.value = true

  nowText.value = formatWatermarkTimestamp(new Date())
  clockTimer = setInterval(() => {
    nowText.value = formatWatermarkTimestamp(new Date())
  }, 1000)

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    cameraError.value = 'Camera API is not supported on this device/browser.'
    starting.value = false
    return
  }

  try {
    const mediaStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: facingMode.value },
        width: { ideal: 1280 },
        height: { ideal: 960 },
      },
      audio: false,
    })
    stream.value = mediaStream
    if (videoRef.value) {
      videoRef.value.srcObject = mediaStream
      await videoRef.value.play().catch(() => {})
    }
  } catch (err) {
    cameraError.value =
      err?.name === 'NotAllowedError'
        ? 'Camera permission was denied. Please allow camera access and try again.'
        : 'Unable to access live camera. Please check camera permissions and try again.'
  } finally {
    starting.value = false
  }
}

async function toggleFacingMode() {
  facingMode.value = facingMode.value === 'environment' ? 'user' : 'environment'
  await startCamera()
}

async function capturePhoto() {
  if (!videoRef.value || !stream.value || capturing.value) return
  capturing.value = true
  try {
    const capturedAt = new Date()
    const result = await applyPhotoWatermark(videoRef.value, {
      timestamp: capturedAt,
      locationName: props.locationName,
      gps: props.gps,
      distanceMeters: props.distanceMeters,
      employeeName: props.employeeName,
      isOffline: props.isOffline,
    })
    emit('captured', {
      ...result,
      capturedAt,
    })
    closeModal()
  } catch (err) {
    cameraError.value = err?.message || 'Failed to capture photo.'
  } finally {
    capturing.value = false
  }
}

function closeModal() {
  stopCamera()
  if (dialogRef.value?.open) {
    dialogRef.value.close()
  }
  emit('close')
}

function handleDialogClose() {
  stopCamera()
  emit('close')
}

watch(
  () => props.open,
  async (isOpen) => {
    if (isOpen) {
      if (dialogRef.value && !dialogRef.value.open) {
        dialogRef.value.showModal()
      }
      await startCamera()
    } else {
      stopCamera()
      if (dialogRef.value?.open) {
        dialogRef.value.close()
      }
    }
  }
)

onBeforeUnmount(() => {
  stopCamera()
})
</script>

<template>
  <dialog
    ref="dialogRef"
    closedby="closerequest"
    aria-labelledby="camera-modal-title"
    @close="handleDialogClose"
    class="bg-transparent p-0 m-auto max-w-xl w-[calc(100%-1.5rem)] rounded-2xl overflow-hidden backdrop:bg-black/80"
  >
    <div class="bg-gray-950 text-white flex flex-col">
      <!-- Header -->
      <div class="flex items-center justify-between px-4 py-3 border-b border-white/10">
        <h1 id="camera-modal-title" class="text-sm font-semibold flex items-center gap-2">
          <span class="material-symbols-outlined text-primary text-base">photo_camera</span>
          {{ $t('app.myRequestsView.liveCameraTitle') }}
        </h1>
        <div class="flex items-center gap-2">
          <button
            v-if="stream"
            type="button"
            @click="toggleFacingMode"
            class="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 transition-colors"
            :title="$t('app.myRequestsView.switchCamera')"
            :aria-label="$t('app.myRequestsView.switchCamera')"
          >
            <span class="material-symbols-outlined text-lg">cameraswitch</span>
          </button>
          <button
            type="button"
            @click="closeModal"
            class="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 transition-colors"
            :aria-label="$t('app.myRequestsView.cancel')"
          >
            <span class="material-symbols-outlined text-lg">close</span>
          </button>
        </div>
      </div>

      <!-- Camera Viewport -->
      <div class="relative bg-black aspect-[4/3] w-full flex items-center justify-center overflow-hidden">
        <video
          v-show="!cameraError"
          ref="videoRef"
          autoplay
          playsinline
          muted
          class="w-full h-full object-cover"
        />

        <!-- Loading state -->
        <div v-if="starting" class="absolute inset-0 flex flex-col items-center justify-center bg-black/70 gap-2">
          <span class="material-symbols-outlined animate-spin text-3xl text-primary">progress_activity</span>
          <span class="text-xs text-gray-300">{{ $t('app.myRequestsView.startingCamera') }}</span>
        </div>

        <!-- Error state -->
        <div v-if="cameraError" class="p-6 text-center space-y-3">
          <span class="material-symbols-outlined text-4xl text-amber-400">no_photography</span>
          <p class="text-sm text-gray-300">{{ cameraError }}</p>
          <button
            type="button"
            @click="startCamera"
            class="btn btn-primary text-sm inline-flex items-center gap-2"
          >
            <span class="material-symbols-outlined text-base">refresh</span>
            {{ $t('app.myRequestsView.retryCamera') }}
          </button>
        </div>

        <!-- Live Watermark Preview Overlay -->
        <div
          v-if="!cameraError && !starting"
          class="absolute inset-x-0 bottom-0 px-3 py-2.5 bg-gradient-to-t from-black/85 via-black/60 to-transparent pointer-events-none"
        >
          <div class="border-l-2 pl-2.5" :class="isOffline ? 'border-amber-400' : 'border-primary'">
            <p class="text-xs font-bold text-white leading-snug">
              {{ nowText }}
              <span v-if="isOffline" class="ml-1 text-amber-300">[OFFLINE]</span>
            </p>
            <p class="text-[11px] text-gray-200 leading-snug truncate">
              {{ gpsOverlayText }}
            </p>
            <p v-if="employeeName" class="text-[11px] text-gray-300 leading-snug truncate">
              {{ employeeName }}
            </p>
          </div>
        </div>
      </div>

      <!-- Footer Controls -->
      <div class="px-4 py-3 flex items-center justify-end gap-3 bg-gray-950 border-t border-white/10">
        <button
          type="button"
          @click="closeModal"
          class="btn btn-secondary text-sm"
        >
          {{ $t('app.myRequestsView.cancel') }}
        </button>

        <button
          type="button"
          autofocus
          @click="capturePhoto"
          :disabled="!stream || starting || capturing"
          class="btn btn-primary inline-flex items-center gap-2 disabled:opacity-50"
        >
          <span class="material-symbols-outlined text-base">camera</span>
          {{ capturing ? $t('app.myRequestsView.processingPhoto') : $t('app.myRequestsView.capturePhoto') }}
        </button>
      </div>
    </div>
  </dialog>
</template>
