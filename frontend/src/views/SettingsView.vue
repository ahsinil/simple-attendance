<script setup>
import { ref, onMounted } from 'vue'
import { authApi } from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import { useConfirm } from '@/composables/useConfirm'
import { useI18n } from 'vue-i18n'
import { formatDateTime } from '@/utils/date'
import { getDeviceFingerprint } from '@/utils/deviceFingerprint'

const authStore = useAuthStore()
const toast = useToast()
const { confirmDelete } = useConfirm()
const { locale, t: $t } = useI18n({ useScope: 'global' })

const savingProfile = ref(false)
const savingPassword = ref(false)
const loadingDevices = ref(false)
const devices = ref([])

// Profile Form State
const profileForm = ref({
  firstName: '',
  lastName: '',
  phone: '',
})

// Password Form State
const passwordForm = ref({
  current_password: '',
  password: '',
  password_confirmation: '',
})

// Initialize form data from store
function initForm() {
  if (authStore.user) {
    const names = (authStore.user.name || '').split(' ')
    profileForm.value.firstName = names[0] || ''
    profileForm.value.lastName = names.slice(1).join(' ') || ''
    profileForm.value.phone = authStore.user.phone || ''
  }
}

onMounted(async () => {
  initForm()
  await fetchDevices()
})

async function fetchDevices() {
  loadingDevices.value = true
  try {
    await getDeviceFingerprint().catch(() => {})
    const response = await authApi.myDevices()
    if (response.data.success) {
      devices.value = response.data.data.devices || []
    }
  } catch (err) {
    console.error('Failed to load devices', err)
  } finally {
    loadingDevices.value = false
  }
}

function updateLanguage(lang) {
  locale.value = lang
  localStorage.setItem('app-language', lang)
}

async function updateProfile() {
  savingProfile.value = true
  try {
    const fullName = `${profileForm.value.firstName} ${profileForm.value.lastName}`.trim()

    const response = await authApi.updateProfile({
      name: fullName,
      phone: profileForm.value.phone,
    })

    if (response.data.success) {
      authStore.user = response.data.data
      toast.success('Profile updated successfully')
    }
  } catch (error) {
    toast.error(error.response?.data?.message || 'Failed to update profile')
  } finally {
    savingProfile.value = false
  }
}

async function changePassword() {
  savingPassword.value = true
  try {
    const response = await authApi.changePassword(passwordForm.value)
    if (response.data.success) {
      toast.success('Password changed successfully')
      passwordForm.value = { current_password: '', password: '', password_confirmation: '' }
    }
  } catch (error) {
    const msg = error.response?.data?.message || 'Failed to change password'
    if (error.response?.data?.errors) {
      const firstError = Object.values(error.response.data.errors)[0][0]
      toast.error(firstError)
    } else {
      toast.error(msg)
    }
  } finally {
    savingPassword.value = false
  }
}

async function removeDevice(device) {
  const confirmed = await confirmDelete(device.device_name || $t('app.settingsView.unknownDevice'))
  if (!confirmed) return
  try {
    const response = await authApi.removeDevice(device.id)
    if (response.data.success) {
      toast.success('Device removed successfully')
      await fetchDevices()
    }
  } catch (err) {
    toast.error(err.response?.data?.error || 'Failed to remove device')
  }
}
</script>

<template>
  <div class="space-y-6">
    <!-- Profile Summary Card (matches DashboardView welcome card) -->
    <div class="card p-6 bg-gradient-to-r from-primary to-primary-600 text-white">
      <div class="flex flex-col sm:flex-row items-center gap-5">
        <div class="w-20 h-20 rounded-full bg-white/20 border-2 border-white/30 overflow-hidden flex-shrink-0">
          <img
            v-if="authStore.user?.avatar"
            :src="authStore.user.avatar"
            class="w-full h-full object-cover"
            alt="Avatar"
          />
          <div v-else class="w-full h-full flex items-center justify-center text-2xl font-bold text-white">
            {{ authStore.user?.name?.charAt(0) }}
          </div>
        </div>

        <div class="text-center sm:text-left flex-1 min-w-0">
          <h2 class="text-2xl font-bold truncate">{{ authStore.user?.name }}</h2>
          <p class="text-sm text-primary-100 mt-0.5">
            {{ authStore.user?.position || $t('app.dashboardView.employee') }}
            <span v-if="authStore.user?.employee_id"> • ID: {{ authStore.user.employee_id }}</span>
          </p>

          <div class="flex flex-wrap items-center justify-center sm:justify-start gap-2 mt-3">
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 text-white text-xs font-medium">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-300"></span>
              {{ $t('app.settingsView.onShift') }}
            </span>
            <span
              v-if="authStore.user?.default_location?.name"
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/15 text-white text-xs font-medium"
            >
              <span class="material-symbols-outlined text-[14px]">location_on</span>
              {{ authStore.user.default_location.name }}
            </span>
          </div>
        </div>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <!-- Personal Information -->
      <form
        @submit.prevent="updateProfile"
        aria-labelledby="personal-info-heading"
        class="card p-6 space-y-4 flex flex-col"
      >
        <h3 id="personal-info-heading" class="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
          <span class="material-symbols-outlined text-primary">person</span>
          {{ $t('app.settingsView.personalInfo') }}
        </h3>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label for="settings-first-name" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              {{ $t('app.settingsView.firstName') }}
            </label>
            <input
              id="settings-first-name"
              v-model="profileForm.firstName"
              name="first_name"
              type="text"
              autocomplete="given-name"
              class="input"
              :placeholder="$t('app.settingsView.firstName')"
            />
          </div>
          <div>
            <label for="settings-last-name" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              {{ $t('app.settingsView.lastName') }}
            </label>
            <input
              id="settings-last-name"
              v-model="profileForm.lastName"
              name="last_name"
              type="text"
              autocomplete="family-name"
              class="input"
              :placeholder="$t('app.settingsView.lastName')"
            />
          </div>
        </div>

        <div>
          <label for="settings-email" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            {{ $t('app.settingsView.email') }}
          </label>
          <input
            id="settings-email"
            :value="authStore.user?.email"
            name="email"
            type="email"
            autocomplete="email"
            readonly
            class="input bg-gray-100 dark:bg-dark-bg text-gray-500 dark:text-gray-400 cursor-not-allowed"
          />
        </div>

        <div>
          <label for="settings-phone" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            {{ $t('app.settingsView.phone') }}
          </label>
          <input
            id="settings-phone"
            v-model="profileForm.phone"
            name="phone"
            type="tel"
            autocomplete="tel"
            class="input"
            :placeholder="$t('app.settingsView.phonePlaceholder')"
          />
        </div>

        <div class="flex justify-end pt-2 mt-auto">
          <button
            type="submit"
            :disabled="savingProfile"
            class="btn btn-primary inline-flex items-center gap-2 disabled:opacity-50"
          >
            <span v-if="savingProfile" class="material-symbols-outlined animate-spin text-sm">progress_activity</span>
            <span v-else class="material-symbols-outlined text-sm">save</span>
            {{ savingProfile ? $t('app.settingsView.saving') : $t('app.settingsView.saveChanges') }}
          </button>
        </div>
      </form>

      <!-- Security (Change Password) -->
      <form
        @submit.prevent="changePassword"
        aria-labelledby="security-heading"
        class="card p-6 space-y-4 flex flex-col"
      >
        <h3 id="security-heading" class="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
          <span class="material-symbols-outlined text-primary">lock</span>
          {{ $t('app.settingsView.security') }}
        </h3>

        <div>
          <label for="settings-current-password" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            {{ $t('app.settingsView.currentPassword') }}
          </label>
          <input
            id="settings-current-password"
            v-model="passwordForm.current_password"
            name="current_password"
            type="password"
            autocomplete="current-password"
            required
            class="input"
            placeholder="••••••••"
          />
        </div>

        <div>
          <label for="settings-new-password" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            {{ $t('app.settingsView.newPassword') }}
          </label>
          <input
            id="settings-new-password"
            v-model="passwordForm.password"
            name="password"
            type="password"
            autocomplete="new-password"
            required
            class="input"
            placeholder="••••••••"
          />
        </div>

        <div>
          <label for="settings-confirm-password" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            {{ $t('app.settingsView.confirmPassword') }}
          </label>
          <input
            id="settings-confirm-password"
            v-model="passwordForm.password_confirmation"
            name="password_confirmation"
            type="password"
            autocomplete="new-password"
            required
            class="input"
            placeholder="••••••••"
          />
        </div>

        <div class="flex justify-end pt-2 mt-auto">
          <button
            type="submit"
            :disabled="savingPassword"
            class="btn btn-primary inline-flex items-center gap-2 disabled:opacity-50"
          >
            <span v-if="savingPassword" class="material-symbols-outlined animate-spin text-sm">progress_activity</span>
            <span v-else class="material-symbols-outlined text-sm">key</span>
            {{ $t('app.settingsView.updatePassword') }}
          </button>
        </div>
      </form>
    </div>

    <!-- Preferences -->
    <div class="card p-6 space-y-4">
      <h3 class="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
        <span class="material-symbols-outlined text-primary">tune</span>
        {{ $t('app.settingsView.preferences') }}
      </h3>

      <div class="max-w-md">
        <label for="settings-language" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
          {{ $t('app.settingsView.language') }}
        </label>
        <select
          id="settings-language"
          :value="locale"
          @change="e => updateLanguage(e.target.value)"
          class="input"
        >
          <option value="id">Bahasa Indonesia</option>
          <option value="en">English</option>
        </select>
      </div>
    </div>

    <!-- Registered Devices -->
    <div class="card overflow-hidden">
      <div class="p-4 sm:px-6 border-b border-gray-200 dark:border-dark-border">
        <h3 class="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
          <span class="material-symbols-outlined text-primary">devices</span>
          {{ $t('app.settingsView.registeredDevices') }}
        </h3>
        <p class="text-sm text-gray-500 mt-0.5">{{ $t('app.settingsView.manageDevices') }}</p>
      </div>

      <div v-if="loadingDevices" class="p-8 text-center text-gray-500">
        {{ $t('app.historyView.loading') }}
      </div>

      <div v-else-if="devices.length" class="divide-y divide-gray-200 dark:divide-dark-border">
        <div
          v-for="device in devices"
          :key="device.id"
          class="p-4 sm:px-6 hover:bg-gray-50 dark:hover:bg-dark-border/50 transition-colors"
        >
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="flex items-center gap-4 min-w-0">
              <div class="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                <span class="material-symbols-outlined text-primary">
                  {{ (device.platform || '').toLowerCase().includes('android') || (device.platform || '').toLowerCase().includes('ios') ? 'smartphone' : 'laptop' }}
                </span>
              </div>
              <div class="min-w-0">
                <h4 class="font-medium text-gray-900 dark:text-white truncate">
                  {{ device.device_name || $t('app.settingsView.unknownDevice') }}
                </h4>
                <p class="text-sm text-gray-500 truncate">
                  {{ device.platform || $t('app.settingsView.unknown') }} • {{ device.browser || $t('app.settingsView.unknown') }} • {{ device.is_current ? $t('app.settingsView.thisDevice') : $t('app.settingsView.lastUsed', { date: formatDateTime(device.last_used_at, locale) || '-' }) }}
                </p>
              </div>
            </div>

            <div class="flex items-center gap-2 flex-shrink-0">
              <span
                v-if="device.is_current"
                class="text-xs px-2.5 py-0.5 rounded-full font-medium bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400"
              >
                {{ $t('app.settingsView.currentDevice') }}
              </span>
              <span
                v-if="!device.is_approved"
                class="text-xs px-2.5 py-0.5 rounded-full font-medium bg-amber-100 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400"
              >
                {{ $t('app.settingsView.pendingApproval') }}
              </span>
              <span
                v-else-if="device.is_approved && !device.is_current"
                class="text-xs px-2.5 py-0.5 rounded-full font-medium bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400"
              >
                {{ $t('app.settingsView.approved') }}
              </span>
              <button
                v-if="!device.is_current"
                type="button"
                @click="removeDevice(device)"
                class="p-1.5 hover:bg-red-100 dark:hover:bg-red-900/20 rounded-lg text-red-500 transition-colors"
                :aria-label="`Remove ${device.device_name || $t('app.settingsView.unknownDevice')}`"
              >
                <span class="material-symbols-outlined text-sm">delete</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div v-else class="p-8 text-center text-gray-500">
        {{ $t('app.settingsView.noDevices') }}
      </div>
    </div>
  </div>
</template>
