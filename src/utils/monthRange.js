// Delhi operations use the Indian calendar month; UTC timestamps in PostgreSQL.
export function indiaMonthRange(now = new Date()) {
  const shifted = new Date(now.getTime() + 330*60000)
  const year=shifted.getUTCFullYear(),month=shifted.getUTCMonth()
  return {
    start:new Date(Date.UTC(year,month,1)-330*60000).toISOString(),
    end:new Date(Date.UTC(year,month+1,1)-330*60000).toISOString(),year,month
  }
}
