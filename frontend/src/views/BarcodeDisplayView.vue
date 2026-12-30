<script setup>
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { barcodeApi } from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import QRCode from 'qrcode'

const authStore = useAuthStore()

const locations = ref([])
const selectedLocation = ref(null)
const barcode = ref(null)
const loading = ref(true)
const countdown = ref(0)
const qrCodeUrl = ref('')
const currentTime = ref(new Date().toLocaleTimeString())
const currentDate = ref(formatDate(new Date()))

function formatDate(date) {
  return date.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

let refreshInterval = null
let countdownInterval = null
let clockInterval = null

onMounted(async () => {
  await fetchLocations()
  startAutoRefresh()
  // Update clock every second
  clockInterval = setInterval(() => {
    const now = new Date()
    currentTime.value = now.toLocaleTimeString()
    currentDate.value = formatDate(now)
  }, 1000)
})

onUnmounted(() => {
  stopAutoRefresh()
  if (clockInterval) clearInterval(clockInterval)
})

async function fetchLocations() {
  try {
    const response = await barcodeApi.locations()
    locations.value = response.data.data
    if (locations.value.length > 0 && !selectedLocation.value) {
      selectedLocation.value = locations.value[0]
      await fetchBarcode()
    }
  } catch (error) {
    console.error('Failed to fetch locations:', error)
  }
  loading.value = false
}

async function fetchBarcode() {
  if (!selectedLocation.value) return

  try {
    const response = await barcodeApi.location(selectedLocation.value.id)
    barcode.value = response.data.data
    countdown.value = barcode.value.expires_in_seconds

    // Generate QR code
    if (barcode.value.barcode_data) {
      qrCodeUrl.value = await QRCode.toDataURL(barcode.value.barcode_data, {
        width: 400,
        margin: 2,
        color: {
          dark: '#1a2632',
          light: '#ffffff',
        },
      })
    }
  } catch (error) {
    console.error('Failed to fetch barcode:', error)
  }
}

function startAutoRefresh() {
  // Countdown every second
  countdownInterval = setInterval(() => {
    if (countdown.value > 0) {
      countdown.value--
    }
    if (countdown.value <= 0) {
      fetchBarcode()
    }
  }, 1000)
}

function stopAutoRefresh() {
  if (refreshInterval) clearInterval(refreshInterval)
  if (countdownInterval) clearInterval(countdownInterval)
}

async function selectLocation(location) {
  selectedLocation.value = location
  await fetchBarcode()
}

const dashboardRoute = computed(() => (authStore.isAdmin ? '/admin' : '/'))

const countdownFormatted = computed(() => {
  const min = Math.floor(countdown.value / 60)
  const sec = countdown.value % 60
  return `${min}:${sec.toString().padStart(2, '0')}`
})
</script>

<template>
  <div class="min-h-screen bg-dark-bg text-white p-6">
    <!-- Header -->
    <div class="max-w-2xl mx-auto">
      <div class="flex items-center justify-between mb-8">
        <div class="flex items-center gap-3">
          <div class="flex items-center justify-center w-11 h-11 bg-primary/10 rounded-xl">
            <span class="material-symbols-outlined text-primary text-2xl">qr_code_2</span>
          </div>
          <div>
            <h1 class="text-lg font-bold leading-tight">Attendance System</h1>
            <p class="text-sm text-gray-400">{{ currentDate }}</p>
          </div>
        </div>
        <div class="flex items-center gap-4">
          <div class="text-right">
            <p class="text-sm text-gray-400">Current Time</p>
            <p class="text-xl font-mono">{{ currentTime }}</p>
          </div>
          <router-link
            v-if="authStore.isAuthenticated"
            :to="dashboardRoute"
            title="Kembali ke Dashboard"
            class="flex items-center gap-1.5 text-gray-400 hover:text-primary transition-colors pl-4 border-l border-dark-border"
          >
            <span class="material-symbols-outlined">dashboard</span>
            <span class="hidden sm:inline text-sm">Dashboard</span>
          </router-link>
        </div>
      </div>


      <!-- Location Selector -->
      <div class="mb-8">
        <p class="text-sm text-gray-400 mb-2">Select Location:</p>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="loc in locations"
            :key="loc.id"
            @click="selectLocation(loc)"
            class="px-4 py-2 rounded-lg transition-colors"
            :class="selectedLocation?.id === loc.id 
              ? 'bg-primary text-white' 
              : 'bg-dark-surface text-gray-400 hover:bg-dark-border'"
          >
            {{ loc.name }}
          </button>
        </div>
      </div>

      <!-- QR Code Display -->
      <div v-if="loading" class="text-center py-20">
        <span class="material-symbols-outlined text-6xl text-gray-600 animate-pulse">qr_code</span>
        <p class="mt-4 text-gray-400">Loading barcode...</p>
      </div>

      <div v-else-if="barcode" class="text-center">
        <div class="bg-white rounded-2xl p-8 inline-block shadow-2xl">
          <img 
            v-if="qrCodeUrl" 
            :src="qrCodeUrl" 
            alt="QR Code" 
            class="w-64 h-64 md:w-80 md:h-80"
          />
          <div v-else class="w-64 h-64 md:w-80 md:h-80 flex items-center justify-center bg-gray-100">
            <span class="material-symbols-outlined text-6xl text-gray-400">qr_code</span>
          </div>
        </div>

        <!-- Location Info -->
        <div class="mt-6">
          <h2 class="text-2xl font-bold">{{ barcode.location_name }}</h2>
          <p class="text-gray-400">{{ barcode.location_code }}</p>
        </div>

        <!-- Countdown -->
        <div class="mt-6 bg-dark-surface rounded-xl p-4 inline-block">
          <p class="text-sm text-gray-400">Refreshes in</p>
          <p class="text-3xl font-mono font-bold text-primary">{{ countdownFormatted }}</p>
        </div>

        <!-- Instructions -->
        <div class="mt-8 text-gray-400 text-sm">
          <p>Scan this QR code with your phone to check in/out</p>
        </div>
      </div>
    </div>
  </div>
</template>
