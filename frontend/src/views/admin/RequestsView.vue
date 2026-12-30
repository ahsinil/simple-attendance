<script setup>
import { ref, onMounted, computed } from 'vue'
import { adminApi } from '@/services/api'
import { useToast } from '@/composables/useToast'
import { useAuthStore } from '@/stores/auth'

const toast = useToast()
const authStore = useAuthStore()

// Permission checks
const canApprove = computed(() => authStore.hasPermission('admin.requests.approve'))
const canReject = computed(() => authStore.hasPermission('admin.requests.reject'))

const requests = ref([])
const loading = ref(true)
const statusFilter = ref('PENDING')
const processingId = ref(null)
const adminNote = ref('')
const adjustedTime = ref('')
const showApproveModal = ref(false)
const showRejectModal = ref(false)
const showPhotoModal = ref(false)
const selectedRequest = ref(null)
const selectedPhoto = ref('')

// Base URL for photo storage
const storageUrl = import.meta.env.VITE_API_URL?.replace('/api', '') ?? 'http://localhost:8000'

function getPhotoUrl(path) {
  if (!path) return null
  return `${storageUrl}/storage/${path}`
}

function openPhotoModal(photoPath) {
  selectedPhoto.value = getPhotoUrl(photoPath)
  showPhotoModal.value = true
}

onMounted(() => fetchRequests())

async function fetchRequests() {
  loading.value = true
  try {
    const response = await adminApi.getRequests({ status: statusFilter.value })
    requests.value = response.data.data?.data || []
  } catch (error) {
    console.error('Failed to fetch requests:', error)
    toast.error('Failed to load requests')
  }
  loading.value = false
}

// Format date to local datetime-local input format (YYYY-MM-DDTHH:mm)
function formatToLocalDatetime(date) {
  const d = new Date(date)
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  const hours = String(d.getHours()).padStart(2, '0')
  const minutes = String(d.getMinutes()).padStart(2, '0')
  return `${year}-${month}-${day}T${hours}:${minutes}`
}

function openApproveModal(request) {
  selectedRequest.value = request
  adminNote.value = ''
  adjustedTime.value = formatToLocalDatetime(request.request_time)
  showApproveModal.value = true
}

async function confirmApprove() {
  processingId.value = selectedRequest.value.id
  try {
    await adminApi.approveRequest(selectedRequest.value.id, { 
      admin_note: adminNote.value,
      adjusted_time: adjustedTime.value
    })
    showApproveModal.value = false
    toast.success('Request approved successfully')
    fetchRequests()
  } catch (error) {
    const message = error.response?.data?.message || error.response?.data?.error || 'Failed to approve request'
    toast.error(message)
  }
  processingId.value = null
}

function openRejectModal(request) {
  selectedRequest.value = request
  adminNote.value = ''
  showRejectModal.value = true
}

async function confirmReject() {
  if (!adminNote.value.trim()) {
    toast.warning('Please provide a reason for rejection')
    return
  }

  processingId.value = selectedRequest.value.id
  try {
    await adminApi.rejectRequest(selectedRequest.value.id, { admin_note: adminNote.value })
    showRejectModal.value = false
    toast.success('Request rejected')
    fetchRequests()
  } catch (error) {
    const message = error.response?.data?.message || error.response?.data?.error || 'Failed to reject request'
    toast.error(message)
  }
  processingId.value = null
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString('en-GB', { 
    day: 'numeric',
    month: 'long', 
    year: 'numeric'
  })
}

function formatDateTime(iso) {
  return new Date(iso).toLocaleString('en-GB', { 
    day: 'numeric',
    month: 'long', 
    year: 'numeric',
    hour: '2-digit', 
    minute: '2-digit'
  })
}

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString('en-GB', { 
    hour: '2-digit', 
    minute: '2-digit'
  })
}

function formatDistance(meters) {
  if (meters == null || Number.isNaN(Number(meters))) return ''
  const m = Math.round(Number(meters))
  return m >= 1000 ? `${(m / 1000).toFixed(2)}km` : `${m}m`
}

function getMapsUrl(lat, lng) {
  return `https://www.google.com/maps?q=${lat},${lng}`
}
</script>

<template>
  <div class="space-y-6">
    <!-- Filters -->
    <div class="flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
      <button 
        v-for="status in ['PENDING', 'APPROVED', 'REJECTED']"
        :key="status"
        @click="statusFilter = status; fetchRequests()"
        class="px-4 py-2 rounded-lg transition-colors flex-shrink-0"
        :class="statusFilter === status 
          ? 'bg-primary text-white' 
          : 'bg-white dark:bg-dark-surface text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-dark-border'"
      >
        {{ status }}
      </button>
    </div>

    <!-- Requests List -->
    <div class="card overflow-hidden">
      <div v-if="loading" class="p-8 text-center text-gray-500">{{ $t('app.historyView.loading') }}</div>

      <div v-else-if="requests.length" class="divide-y divide-gray-200 dark:divide-dark-border">
        <div v-for="request in requests" :key="request.id" class="p-4">
          <div class="flex flex-col md:flex-row md:items-center gap-4">
            <!-- Photo and Text Wrapper -->
            <div class="flex items-start md:items-center gap-4 flex-1 min-w-0">
              <!-- Photo thumbnail (left column) -->
              <div v-if="request.photo_path" class="flex-shrink-0">
                <img 
                  :src="getPhotoUrl(request.photo_path)" 
                  alt="Attached photo" 
                  class="w-16 h-16 object-cover rounded-lg border border-gray-200 dark:border-dark-border cursor-pointer hover:opacity-80 transition-opacity"
                  @click="openPhotoModal(request.photo_path)"
                />
              </div>
              <div v-else class="flex-shrink-0 w-16 h-16 rounded-lg bg-gray-100 dark:bg-dark-border flex items-center justify-center">
                <span class="material-symbols-outlined text-gray-400">image</span>
              </div>

              <!-- Text content (middle column) -->
              <div class="flex-1 min-w-0">
                <div class="flex flex-wrap items-center gap-2 mb-1">
                  <span class="font-medium text-gray-900 dark:text-white">{{ request.user?.name }}</span>
                  <span class="text-xs px-2 py-0.5 rounded-full bg-gray-100 dark:bg-dark-border text-gray-600 dark:text-gray-400">
                    {{ request.check_type === 'IN' ? $t('app.historyView.checkIn') : $t('app.historyView.checkOut') }}
                  </span>
                  <span
                    v-if="request.failure_reason === 'OFFLINE_SUBMISSION'"
                    class="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
                  >
                    {{ $t('admin.requestsView.submittedOffline') }}
                  </span>
                </div>
                <p class="text-sm text-gray-500">
                  {{ $t('admin.requestsView.requestedFor', { time: formatDateTime(request.request_time), location: request.location?.name }) }}
                </p>
                <p class="text-xs text-gray-400 mt-0.5">
                  {{ $t('admin.requestsView.submitted', { time: formatDateTime(request.created_at) }) }}
                </p>
                <p v-if="request.gps_lat != null && request.gps_lng != null" class="text-xs text-gray-500 dark:text-gray-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                  <span class="material-symbols-outlined text-xs text-primary">location_on</span>
                  <a
                    :href="getMapsUrl(request.gps_lat, request.gps_lng)"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="text-primary hover:underline"
                  >
                    {{ Number(request.gps_lat).toFixed(5) }}, {{ Number(request.gps_lng).toFixed(5) }}
                  </a>
                  <span v-if="request.distance_m != null">• {{ formatDistance(request.distance_m) }}</span>
                  <span v-if="request.gps_accuracy_m != null">(±{{ Math.round(request.gps_accuracy_m) }}m)</span>
                </p>
                <p class="text-sm text-gray-600 dark:text-gray-400 mt-1 break-words">{{ request.reason }}</p>
              </div>
            </div>

            <!-- Actions (right column) -->
            <div v-if="statusFilter === 'PENDING' && (canApprove || canReject)" class="flex gap-2 flex-shrink-0">
              <button 
                v-if="canApprove"
                @click="openApproveModal(request)"
                :disabled="processingId === request.id"
                class="btn btn-primary flex-1 md:flex-none justify-center"
              >
                <span class="material-symbols-outlined text-sm">check</span>
                {{ $t('admin.dashboardView.approve') }}
              </button>
              <button 
                v-if="canReject"
                @click="openRejectModal(request)"
                :disabled="processingId === request.id"
                class="btn btn-danger flex-1 md:flex-none justify-center"
              >
                <span class="material-symbols-outlined text-sm">close</span>
                {{ $t('admin.dashboardView.reject') }}
              </button>
            </div>
            <div v-else class="text-left md:text-right flex-shrink-0">
              <p class="text-sm text-gray-500">{{ $t('admin.requestsView.reviewedBy', { name: request.reviewer?.name }) }}</p>
              <p v-if="request.admin_note" class="text-sm text-primary">{{ request.admin_note }}</p>
            </div>
          </div>
        </div>
      </div>

      <div v-else class="p-8 text-center text-gray-500">{{ $t('admin.requestsView.noRequests', { status: statusFilter.toLowerCase() }) }}</div>
    </div>

    <!-- Approve Modal -->
    <div v-if="showApproveModal" class="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div class="card p-6 w-full max-w-md">
        <h3 class="text-lg font-semibold text-gray-900 dark:text-white mb-4">{{ $t('admin.requestsView.approveRequest') }}</h3>
        
        <div class="space-y-4">
          <div>
            <p class="text-sm text-gray-500 mb-2">
              {{ $t('admin.requestsView.isRequesting', { name: selectedRequest?.user?.name, type: selectedRequest?.check_type === 'IN' ? $t('app.historyView.checkIn') : $t('app.historyView.checkOut') }) }}
            </p>
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              {{ $t('admin.requestsView.adjustTime') }}
            </label>
            <input 
              v-model="adjustedTime" 
              type="datetime-local" 
              class="input"
            />
            <p class="text-xs text-gray-400 mt-1">
              {{ $t('admin.requestsView.originalTime', { time: formatDateTime(selectedRequest?.request_time) }) }}
            </p>
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              {{ $t('admin.requestsView.noteOptional') }}
            </label>
            <textarea 
              v-model="adminNote"
              class="input min-h-[80px]"
              :placeholder="$t('admin.requestsView.addNote')"
            />
          </div>
        </div>

        <div class="flex gap-3 mt-4">
          <button @click="confirmApprove" class="btn btn-primary flex-1" :disabled="processingId">
            {{ processingId ? $t('admin.requestsView.approving') : $t('admin.dashboardView.approve') }}
          </button>
          <button @click="showApproveModal = false" class="btn btn-secondary flex-1">{{ $t('app.myLeavesView.cancel') }}</button>
        </div>
      </div>
    </div>

    <!-- Reject Modal -->
    <div v-if="showRejectModal" class="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div class="card p-6 w-full max-w-md">
        <h3 class="text-lg font-semibold text-gray-900 dark:text-white mb-4">{{ $t('admin.requestsView.rejectRequest') }}</h3>
        <textarea 
          v-model="adminNote"
          class="input min-h-[100px]"
          :placeholder="$t('admin.requestsView.rejectReason')"
        />
        <div class="flex gap-3 mt-4">
          <button @click="confirmReject" class="btn btn-danger flex-1" :disabled="processingId">
            {{ processingId ? $t('admin.requestsView.rejecting') : $t('admin.dashboardView.reject') }}
          </button>
          <button @click="showRejectModal = false" class="btn btn-secondary flex-1">{{ $t('app.myLeavesView.cancel') }}</button>
        </div>
      </div>
    </div>

    <!-- Photo Modal -->
    <div v-if="showPhotoModal" class="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4" @click="showPhotoModal = false">
      <div class="relative max-w-4xl max-h-[90vh]" @click.stop>
        <button 
          @click="showPhotoModal = false" 
          class="absolute -top-10 right-0 text-white hover:text-gray-300"
        >
          <span class="material-symbols-outlined text-3xl">close</span>
        </button>
        <img 
          :src="selectedPhoto" 
          alt="Full size photo" 
          class="max-w-full max-h-[85vh] rounded-lg shadow-2xl"
        />
      </div>
    </div>
  </div>
</template>
