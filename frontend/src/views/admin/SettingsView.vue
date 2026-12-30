<script setup>
import { ref, onMounted } from 'vue'
import { adminApi } from '@/services/api'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'

const toast = useToast()
const loading = ref(false)
const saving = ref(false)
const settings = ref({
  company_name: '',
  contact_email: '',
  timezone: 'UTC',
  attendance_radius: '100',
  require_photo: 'false',
  require_request_photo: 'false',
  work_days: 'Mon,Tue,Wed,Thu,Fri',
  ip_whitelist_enabled: 'false',
  ip_whitelist: '',
  device_registration_enabled: 'false',
  device_registration_mode: 'require_approval',
  max_devices_per_user: '2',
  weekend_overtime_enabled: 'true',
  saturday_multiplier: '1.5',
  sunday_multiplier: '2.0',
  monthly_working_hours: '173',
  attendance_method: 'barcode',
})

const { locale, t: $t } = useI18n({ useScope: 'global' })

function updateLanguage(lang) {
  locale.value = lang
  localStorage.setItem('app-language', lang)
}

onMounted(() => {
  fetchSettings()
})

async function fetchSettings() {
  loading.value = true
  try {
    const response = await adminApi.getSettings()
    if (response.data.success) {
      // Merge with default keys to ensure reactivity
      settings.value = { ...settings.value, ...response.data.data }
    }
  } catch (error) {
    toast.error('Failed to load settings')
  } finally {
    loading.value = false
  }
}

async function saveSettings() {
  saving.value = true
  try {
    const response = await adminApi.updateSettings({ settings: settings.value })
    if (response.data.success) {
      toast.success('Settings updated successfully')

      // Update local auth user to reflect new settings
      const authStore = useAuthStore()
      await authStore.fetchUser()
    }
  } catch (error) {
    toast.error('Failed to save settings')
  } finally {
    saving.value = false
  }
}

function toggleWorkDay(day, checked) {
  const days = settings.value.work_days ? settings.value.work_days.split(',').filter(d => d) : []
  if (checked) {
    if (!days.includes(day)) days.push(day)
  } else {
    const index = days.indexOf(day)
    if (index > -1) days.splice(index, 1)
  }
  const weekOrder = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
  days.sort((a, b) => weekOrder.indexOf(a) - weekOrder.indexOf(b))
  settings.value.work_days = days.join(',')
}
</script>

<template>
  <div class="space-y-6">
    <!-- Action Bar (matches other Admin views) -->
    <div class="flex justify-end">
      <button
        type="submit"
        form="admin-settings-form"
        :disabled="saving || loading"
        class="btn btn-primary inline-flex items-center gap-2 disabled:opacity-50"
      >
        <span v-if="saving" class="material-symbols-outlined animate-spin text-sm">progress_activity</span>
        <span v-else class="material-symbols-outlined text-sm">save</span>
        {{ saving ? $t('admin.settingsPageView.saving') : $t('admin.settingsPageView.saveChanges') }}
      </button>
    </div>

    <div v-if="loading" class="card p-12 text-center text-gray-500">
      <span class="material-symbols-outlined animate-spin text-3xl text-primary">progress_activity</span>
    </div>

    <form
      v-else
      id="admin-settings-form"
      @submit.prevent="saveSettings"
      class="grid grid-cols-1 lg:grid-cols-2 gap-6"
    >
      <!-- General Settings -->
      <div class="card p-6 space-y-4">
        <h3 class="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
          <span class="material-symbols-outlined text-primary">domain</span>
          {{ $t('admin.settingsPageView.generalInfo') }}
        </h3>

        <div>
          <label for="admin-company-name" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            {{ $t('admin.settingsPageView.companyName') }}
          </label>
          <input id="admin-company-name" v-model="settings.company_name" type="text" class="input" />
        </div>

        <div>
          <label for="admin-language" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            {{ $t('admin.settingsPageView.language') }}
          </label>
          <select id="admin-language" :value="locale" @change="e => updateLanguage(e.target.value)" class="input">
            <option value="id">Bahasa Indonesia</option>
            <option value="en">English</option>
          </select>
        </div>

        <div>
          <label for="admin-contact-email" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            {{ $t('admin.settingsPageView.contactEmail') }}
          </label>
          <input id="admin-contact-email" v-model="settings.contact_email" type="email" autocomplete="email" class="input" />
        </div>

        <div>
          <label for="admin-timezone" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            {{ $t('admin.settingsPageView.timezone') }}
          </label>
          <select id="admin-timezone" v-model="settings.timezone" class="input">
            <option value="UTC">UTC</option>
            <option value="Asia/Jakarta">Asia/Jakarta</option>
            <option value="America/New_York">America/New_York</option>
            <option value="Europe/London">Europe/London</option>
          </select>
        </div>
      </div>

      <!-- Attendance Rules -->
      <div class="card p-6 space-y-4">
        <h3 class="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
          <span class="material-symbols-outlined text-primary">rule</span>
          {{ $t('admin.settingsPageView.attendanceRules') }}
        </h3>

        <div>
          <label for="admin-attendance-method" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Attendance Method
          </label>
          <select id="admin-attendance-method" v-model="settings.attendance_method" class="input">
            <option value="barcode">Barcode Scan</option>
            <option value="click">Click Mode</option>
          </select>
          <p class="text-xs text-gray-500 mt-1">Choose how employees check in and out.</p>
        </div>

        <div>
          <label for="admin-attendance-radius" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            {{ $t('admin.settingsPageView.allowedRadius') }}
          </label>
          <input id="admin-attendance-radius" v-model="settings.attendance_radius" type="number" class="input" />
          <p class="text-xs text-gray-500 mt-1">{{ $t('admin.settingsPageView.radiusDesc') }}</p>
        </div>

        <div>
          <label for="admin-require-photo" class="flex items-center gap-2 cursor-pointer">
            <input
              id="admin-require-photo"
              type="checkbox"
              v-model="settings.require_photo"
              class="rounded border-gray-300 dark:border-dark-border text-primary accent-primary focus:ring-primary h-4 w-4"
              true-value="true"
              false-value="false"
            />
            <span class="text-sm font-medium text-gray-700 dark:text-gray-300">{{ $t('admin.settingsPageView.requirePhoto') }}</span>
          </label>
          <p class="text-xs text-gray-500 mt-1 ml-6">{{ $t('admin.settingsPageView.photoDesc') }}</p>
        </div>

        <div>
          <label for="admin-require-request-photo" class="flex items-center gap-2 cursor-pointer">
            <input
              id="admin-require-request-photo"
              type="checkbox"
              v-model="settings.require_request_photo"
              class="rounded border-gray-300 dark:border-dark-border text-primary accent-primary focus:ring-primary h-4 w-4"
              true-value="true"
              false-value="false"
            />
            <span class="text-sm font-medium text-gray-700 dark:text-gray-300">{{ $t('admin.settingsPageView.requireRequestPhoto') }}</span>
          </label>
          <p class="text-xs text-gray-500 mt-1 ml-6">{{ $t('admin.settingsPageView.requestPhotoDesc') }}</p>
        </div>

        <fieldset>
          <legend class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
            {{ $t('admin.settingsPageView.workDays') }}
          </legend>
          <div class="flex flex-wrap gap-2">
            <label
              v-for="day in ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']"
              :key="day"
              class="flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-colors"
              :class="settings.work_days.includes(day)
                ? 'bg-primary/10 border-primary text-primary'
                : 'bg-white dark:bg-dark-surface border-gray-200 dark:border-dark-border text-gray-700 dark:text-gray-300 hover:border-gray-300 dark:hover:border-gray-500'"
            >
              <input
                type="checkbox"
                :value="day"
                :checked="settings.work_days.includes(day)"
                @change="e => toggleWorkDay(day, e.target.checked)"
                class="rounded border-gray-300 dark:border-dark-border text-primary accent-primary focus:ring-primary h-4 w-4"
              />
              <span class="text-sm font-medium">{{ day }}</span>
            </label>
          </div>
        </fieldset>
      </div>

      <!-- Device Security -->
      <div class="card p-6 space-y-4">
        <h3 class="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
          <span class="material-symbols-outlined text-primary">devices</span>
          {{ $t('admin.settingsPageView.deviceSecurity') }}
        </h3>

        <div>
          <label for="admin-device-reg" class="flex items-center gap-2 cursor-pointer">
            <input
              id="admin-device-reg"
              type="checkbox"
              v-model="settings.device_registration_enabled"
              class="rounded border-gray-300 dark:border-dark-border text-primary accent-primary focus:ring-primary h-4 w-4"
              true-value="true"
              false-value="false"
            />
            <span class="text-sm font-medium text-gray-700 dark:text-gray-300">{{ $t('admin.settingsPageView.enableDeviceReg') }}</span>
          </label>
          <p class="text-xs text-gray-500 mt-1 ml-6">{{ $t('admin.settingsPageView.deviceRegDesc') }}</p>
        </div>

        <div v-if="settings.device_registration_enabled === 'true'" class="space-y-4 pl-4 border-l-2 border-primary/30">
          <div>
            <label for="admin-device-mode" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              {{ $t('admin.settingsPageView.regMode') }}
            </label>
            <select id="admin-device-mode" v-model="settings.device_registration_mode" class="input">
              <option value="require_approval">{{ $t('admin.settingsPageView.requireAdminApprov') }}</option>
              <option value="auto_approve">{{ $t('admin.settingsPageView.autoApprove') }}</option>
            </select>
            <p class="text-xs text-gray-500 mt-1">
              {{ settings.device_registration_mode === 'require_approval'
                ? $t('admin.settingsPageView.newDeviceReqDesc')
                : $t('admin.settingsPageView.newDeviceAutoDesc') }}
            </p>
          </div>

          <div>
            <label for="admin-max-devices" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              {{ $t('admin.settingsPageView.maxDevices') }}
            </label>
            <input
              id="admin-max-devices"
              v-model="settings.max_devices_per_user"
              type="number"
              min="1"
              max="10"
              class="input"
            />
            <p class="text-xs text-gray-500 mt-1">{{ $t('admin.settingsPageView.maxDevicesDesc') }}</p>
          </div>
        </div>
      </div>

      <!-- Overtime Settings -->
      <div class="card p-6 space-y-4">
        <h3 class="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
          <span class="material-symbols-outlined text-primary">schedule</span>
          {{ $t('admin.settingsPageView.overtimeSettings') }}
        </h3>

        <div>
          <label for="admin-weekend-ot" class="flex items-center gap-2 cursor-pointer">
            <input
              id="admin-weekend-ot"
              type="checkbox"
              v-model="settings.weekend_overtime_enabled"
              class="rounded border-gray-300 dark:border-dark-border text-primary accent-primary focus:ring-primary h-4 w-4"
              true-value="true"
              false-value="false"
            />
            <span class="text-sm font-medium text-gray-700 dark:text-gray-300">{{ $t('admin.settingsPageView.enableWeekendOt') }}</span>
          </label>
          <p class="text-xs text-gray-500 mt-1 ml-6">{{ $t('admin.settingsPageView.weekendOtDesc') }}</p>
        </div>

        <div v-if="settings.weekend_overtime_enabled === 'true'" class="space-y-4 pl-4 border-l-2 border-primary/30">
          <div class="grid grid-cols-2 gap-4">
            <div>
              <label for="admin-sat-multiplier" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                {{ $t('admin.settingsPageView.satMultiplier') }}
              </label>
              <input
                id="admin-sat-multiplier"
                v-model="settings.saturday_multiplier"
                type="number"
                step="0.1"
                min="1"
                class="input"
              />
              <p class="text-xs text-gray-500 mt-1">{{ $t('admin.settingsPageView.multiplierDesc') }}</p>
            </div>
            <div>
              <label for="admin-sun-multiplier" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                {{ $t('admin.settingsPageView.sunMultiplier') }}
              </label>
              <input
                id="admin-sun-multiplier"
                v-model="settings.sunday_multiplier"
                type="number"
                step="0.1"
                min="1"
                class="input"
              />
              <p class="text-xs text-gray-500 mt-1">{{ $t('admin.settingsPageView.multiplierDesc') }}</p>
            </div>
          </div>
        </div>

        <div>
          <label for="admin-monthly-hours" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            {{ $t('admin.settingsPageView.monthlyWorkingHours') }}
          </label>
          <input
            id="admin-monthly-hours"
            v-model="settings.monthly_working_hours"
            type="number"
            min="1"
            class="input"
          />
          <p class="text-xs text-gray-500 mt-1">{{ $t('admin.settingsPageView.workingHoursDesc') }}</p>
        </div>
      </div>

      <!-- IP Security -->
      <div class="card p-6 space-y-4 lg:col-span-2">
        <h3 class="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
          <span class="material-symbols-outlined text-primary">security</span>
          {{ $t('admin.settingsPageView.ipSecurity') }}
        </h3>

        <div>
          <label for="admin-ip-whitelist" class="flex items-center gap-2 cursor-pointer">
            <input
              id="admin-ip-whitelist"
              type="checkbox"
              v-model="settings.ip_whitelist_enabled"
              class="rounded border-gray-300 dark:border-dark-border text-primary accent-primary focus:ring-primary h-4 w-4"
              true-value="true"
              false-value="false"
            />
            <span class="text-sm font-medium text-gray-700 dark:text-gray-300">{{ $t('admin.settingsPageView.enableIpWhitelist') }}</span>
          </label>
          <p class="text-xs text-gray-500 mt-1 ml-6">{{ $t('admin.settingsPageView.ipWhitelistDesc') }}</p>
        </div>

        <div v-if="settings.ip_whitelist_enabled === 'true'">
          <label for="admin-allowed-ips" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            {{ $t('admin.settingsPageView.allowedIps') }}
          </label>
          <textarea
            id="admin-allowed-ips"
            v-model="settings.ip_whitelist"
            rows="4"
            placeholder="Enter one IP per line, e.g.&#10;192.168.1.1&#10;10.0.0.0/24"
            class="input text-sm font-mono"
          ></textarea>
          <p class="text-xs text-gray-500 mt-1">{{ $t('admin.settingsPageView.allowedIpsDesc') }}</p>
        </div>
      </div>
    </form>
  </div>
</template>
