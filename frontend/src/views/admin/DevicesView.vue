<script setup>
import { ref, onMounted } from 'vue'
import { adminApi } from '@/services/api'
import { useToast } from '@/composables/useToast'
import { useConfirm } from '@/composables/useConfirm'
import { useI18n } from 'vue-i18n'
import { formatDateTime } from '@/utils/date'

const toast = useToast()
const { confirm } = useConfirm()
const { locale, t: $t } = useI18n({ useScope: 'global' })

const loading = ref(false)
const devices = ref([])
const stats = ref(null)
const pagination = ref({})
const filters = ref({
  status: 'all',
  user_id: '',
})

const actionLoading = ref(null)

onMounted(() => {
  fetchStats()
  fetchDevices()
})

async function fetchStats() {
  try {
    const response = await adminApi.getDeviceStats()
    if (response.data.success) {
      stats.value = response.data.data
    }
  } catch (error) {
    console.error('Failed to load device stats:', error)
  }
}

async function fetchDevices() {
  loading.value = true
  try {
    const response = await adminApi.getDevices({
      status: filters.value.status,
      user_id: filters.value.user_id || undefined,
    })
    if (response.data.success) {
      devices.value = response.data.data.data || []
      pagination.value = response.data.data
    }
  } catch (error) {
    toast.error('Failed to load devices')
  } finally {
    loading.value = false
  }
}

async function approveDevice(device) {
  actionLoading.value = device.id
  try {
    const response = await adminApi.approveDevice(device.id)
    if (response.data.success) {
      toast.success('Device approved successfully')
      fetchDevices()
      fetchStats()
    }
  } catch (error) {
    toast.error(error.response?.data?.error || 'Failed to approve device')
  } finally {
    actionLoading.value = null
  }
}

async function rejectDevice(device) {
  const confirmed = await confirm({
    title: 'Reject Device',
    message: `Are you sure you want to reject and remove "${device.device_name || $t('admin.devicesView.unknownDevice')}"?`,
    confirmText: 'Reject',
    cancelText: 'Cancel',
    type: 'danger',
  })
  if (!confirmed) return

  actionLoading.value = device.id
  try {
    const response = await adminApi.rejectDevice(device.id)
    if (response.data.success) {
      toast.success('Device rejected and removed')
      fetchDevices()
      fetchStats()
    }
  } catch (error) {
    toast.error(error.response?.data?.error || 'Failed to reject device')
  } finally {
    actionLoading.value = null
  }
}

async function revokeDevice(device) {
  const confirmed = await confirm({
    title: 'Revoke Device Access',
    message: `Are you sure you want to revoke access for "${device.device_name || $t('admin.devicesView.unknownDevice')}"?`,
    confirmText: 'Revoke',
    cancelText: 'Cancel',
    type: 'danger',
  })
  if (!confirmed) return

  actionLoading.value = device.id
  try {
    const response = await adminApi.revokeDevice(device.id)
    if (response.data.success) {
      toast.success('Device access revoked')
      fetchDevices()
      fetchStats()
    }
  } catch (error) {
    toast.error(error.response?.data?.error || 'Failed to revoke device')
  } finally {
    actionLoading.value = null
  }
}

function getStatusBadge(device) {
  return device.is_approved
    ? 'bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400'
    : 'bg-amber-100 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400'
}

function getPlatformIcon(platform) {
  const icons = {
    'Windows': 'desktop_windows',
    'macOS': 'laptop_mac',
    'Linux': 'computer',
    'iOS': 'phone_iphone',
    'Android': 'phone_android',
  }
  return icons[platform] || 'devices'
}
</script>

<template>
  <div class="space-y-6">
    <!-- Stats Cards -->
    <div v-if="stats" class="grid grid-cols-2 md:grid-cols-4 gap-4">
      <div class="card p-4">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
            <span class="material-symbols-outlined text-primary">devices</span>
          </div>
          <div>
            <p class="text-2xl font-bold text-gray-900 dark:text-white">{{ stats.total }}</p>
            <p class="text-sm text-gray-500">{{ $t('admin.devicesView.totalDevices') }}</p>
          </div>
        </div>
      </div>

      <div class="card p-4">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-lg bg-amber-100 dark:bg-amber-900/20 flex items-center justify-center flex-shrink-0">
            <span class="material-symbols-outlined text-amber-600 dark:text-amber-400">pending</span>
          </div>
          <div>
            <p class="text-2xl font-bold text-amber-600">{{ stats.pending }}</p>
            <p class="text-sm text-gray-500">{{ $t('admin.devicesView.pendingApproval') }}</p>
          </div>
        </div>
      </div>

      <div class="card p-4">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-lg bg-green-100 dark:bg-green-900/20 flex items-center justify-center flex-shrink-0">
            <span class="material-symbols-outlined text-green-600 dark:text-green-400">verified</span>
          </div>
          <div>
            <p class="text-2xl font-bold text-green-600">{{ stats.approved }}</p>
            <p class="text-sm text-gray-500">{{ $t('admin.devicesView.approvedDevices') }}</p>
          </div>
        </div>
      </div>

      <div class="card p-4">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-lg bg-purple-100 dark:bg-purple-900/20 flex items-center justify-center flex-shrink-0">
            <span class="material-symbols-outlined text-purple-600 dark:text-purple-400">group</span>
          </div>
          <div>
            <p class="text-2xl font-bold text-gray-900 dark:text-white">{{ stats.users_with_devices }}</p>
            <p class="text-sm text-gray-500">{{ $t('admin.devicesView.usersWithDevices') }}</p>
          </div>
        </div>
      </div>
    </div>

    <!-- Settings Info -->
    <div
      v-if="stats?.settings"
      class="bg-primary/5 dark:bg-primary/10 border border-primary/20 p-4 rounded-xl flex items-start gap-3"
    >
      <span class="material-symbols-outlined text-primary">info</span>
      <div class="text-sm text-gray-700 dark:text-gray-300">
        <p class="font-medium text-gray-900 dark:text-white">
          {{ $t('admin.devicesView.deviceReg', { status: stats.settings.device_registration_enabled ? $t('admin.devicesView.enabled') : $t('admin.devicesView.disabled') }) }}
        </p>
        <p v-if="stats.settings.device_registration_enabled" class="mt-0.5 text-gray-600 dark:text-gray-400">
          Mode: <span class="font-medium text-gray-900 dark:text-white">{{ stats.settings.device_registration_mode === 'require_approval' ? $t('admin.devicesView.requireApprov') : $t('admin.devicesView.autoApprov') }}</span>
          • Max devices: <span class="font-medium text-gray-900 dark:text-white">{{ stats.settings.max_devices_per_user }}</span> per user
        </p>
      </div>
    </div>

    <!-- Filters -->
    <search class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div class="flex items-center gap-2">
        <label for="device-status-filter" class="text-sm font-medium text-gray-700 dark:text-gray-300 whitespace-nowrap">
          {{ $t('admin.devicesView.headers.status') }}:
        </label>
        <select
          id="device-status-filter"
          v-model="filters.status"
          @change="fetchDevices"
          class="input flex-1 sm:w-auto"
        >
          <option value="all">{{ $t('admin.devicesView.allDevices') }}</option>
          <option value="pending">{{ $t('admin.devicesView.pendingApprov') }}</option>
          <option value="approved">{{ $t('admin.devicesView.approved') }}</option>
        </select>
      </div>

      <button
        type="button"
        @click="fetchDevices"
        :disabled="loading"
        class="btn btn-secondary inline-flex items-center justify-center gap-2 disabled:opacity-50"
      >
        <span class="material-symbols-outlined text-sm" :class="{ 'animate-spin': loading }">refresh</span>
        {{ $t('admin.devicesView.refresh') }}
      </button>
    </search>

    <!-- Devices Table -->
    <div class="card overflow-hidden">
      <div v-if="loading" class="p-8 text-center text-gray-500">
        <span class="material-symbols-outlined animate-spin text-3xl text-primary">progress_activity</span>
      </div>

      <div
        v-else-if="devices.length > 0"
        tabindex="0"
        role="region"
        :aria-label="$t('admin.devicesView.title')"
        class="overflow-x-auto"
      >
        <table class="w-full min-w-[700px]">
          <thead class="bg-gray-50 dark:bg-dark-border">
            <tr>
              <th scope="col" class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{{ $t('admin.devicesView.headers.device') }}</th>
              <th scope="col" class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{{ $t('admin.devicesView.headers.user') }}</th>
              <th scope="col" class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{{ $t('admin.devicesView.headers.status') }}</th>
              <th scope="col" class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{{ $t('admin.devicesView.headers.lastUsed') }}</th>
              <th scope="col" class="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">{{ $t('admin.devicesView.headers.actions') }}</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-200 dark:divide-dark-border">
            <tr v-for="device in devices" :key="device.id" class="hover:bg-gray-50 dark:hover:bg-dark-border/50 transition-colors">
              <td class="px-4 py-3">
                <div class="flex items-center gap-3">
                  <div class="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                    <span class="material-symbols-outlined text-primary text-xl">{{ getPlatformIcon(device.device_info?.platform) }}</span>
                  </div>
                  <div class="min-w-0">
                    <p class="font-medium text-gray-900 dark:text-white truncate">{{ device.device_name || $t('admin.devicesView.unknownDevice') }}</p>
                    <p class="text-sm text-gray-500 truncate">{{ device.device_info?.platform || $t('admin.devicesView.unknown') }} • {{ device.device_info?.browser || $t('admin.devicesView.unknown') }}</p>
                  </div>
                </div>
              </td>
              <td class="px-4 py-3">
                <div>
                  <p class="font-medium text-gray-900 dark:text-white">{{ device.user?.name }}</p>
                  <p class="text-sm text-gray-500">{{ device.user?.email }}</p>
                </div>
              </td>
              <td class="px-4 py-3">
                <span :class="`px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusBadge(device)}`">
                  {{ device.is_approved ? $t('admin.devicesView.approvedStatus') : $t('admin.devicesView.pending') }}
                </span>
              </td>
              <td class="px-4 py-3 text-sm text-gray-500 whitespace-nowrap">
                <time v-if="device.last_used_at" :datetime="device.last_used_at">
                  {{ formatDateTime(device.last_used_at, locale) }}
                </time>
                <span v-else>{{ $t('admin.devicesView.never') }}</span>
              </td>
              <td class="px-4 py-3 text-right">
                <div class="flex items-center justify-end gap-1">
                  <template v-if="!device.is_approved">
                    <button
                      type="button"
                      @click="approveDevice(device)"
                      :disabled="actionLoading === device.id"
                      class="p-1.5 text-green-600 hover:bg-green-100 dark:hover:bg-green-900/20 rounded-lg transition-colors disabled:opacity-50"
                      title="Approve Device"
                      :aria-label="`Approve ${device.device_name || $t('admin.devicesView.unknownDevice')}`"
                    >
                      <span class="material-symbols-outlined text-sm">check_circle</span>
                    </button>
                    <button
                      type="button"
                      @click="rejectDevice(device)"
                      :disabled="actionLoading === device.id"
                      class="p-1.5 text-red-500 hover:bg-red-100 dark:hover:bg-red-900/20 rounded-lg transition-colors disabled:opacity-50"
                      title="Reject Device"
                      :aria-label="`Reject ${device.device_name || $t('admin.devicesView.unknownDevice')}`"
                    >
                      <span class="material-symbols-outlined text-sm">cancel</span>
                    </button>
                  </template>
                  <button
                    v-else
                    type="button"
                    @click="revokeDevice(device)"
                    :disabled="actionLoading === device.id"
                    class="p-1.5 text-red-500 hover:bg-red-100 dark:hover:bg-red-900/20 rounded-lg transition-colors disabled:opacity-50"
                    title="Revoke Access"
                    :aria-label="`Revoke ${device.device_name || $t('admin.devicesView.unknownDevice')}`"
                  >
                    <span class="material-symbols-outlined text-sm">block</span>
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Empty State -->
      <div v-else class="p-12 text-center text-gray-500">
        <span class="material-symbols-outlined text-5xl text-gray-300 dark:text-gray-600">devices</span>
        <p class="mt-3 font-medium text-gray-700 dark:text-gray-300">{{ $t('admin.devicesView.noDevices') }}</p>
        <p class="text-sm text-gray-400 mt-1">{{ $t('admin.devicesView.noDevicesDesc') }}</p>
      </div>
    </div>
  </div>
</template>
