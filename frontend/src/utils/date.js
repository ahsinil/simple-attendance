export function toDateInputValue(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

export function toStartOfMonthInputValue(date = new Date()) {
  return toDateInputValue(new Date(date.getFullYear(), date.getMonth(), 1))
}

export function formatDateTime(iso, locale = 'id') {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso

  const intlLocale = locale === 'id' ? 'id-ID' : 'en-GB'
  return new Intl.DateTimeFormat(intlLocale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}
