export const formatDate = (isoString) => {
  if (!isoString) return '—'
  return new Date(isoString).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

export const formatTime = (isoString) => {
  if (!isoString) return '—'
  return new Date(isoString).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
}

export const isToday = (isoString) => {
  if (!isoString) return false
  const d = new Date(isoString), t = new Date()
  return d.getDate() === t.getDate() && d.getMonth() === t.getMonth() && d.getFullYear() === t.getFullYear()
}

export const calcAcceptanceRate = (completed, total) => {
  if (!total || total === 0) return '0%'
  return `${Math.round((completed / total) * 100)}%`
}

export const getGreetingKey = () => {
  const h = new Date().getHours()
  if (h < 12) return 'goodMorning'
  if (h < 17) return 'goodAfternoon'
  return 'goodEvening'
}
