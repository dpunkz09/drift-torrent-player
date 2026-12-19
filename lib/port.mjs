export function readPort(raw) {
  const value = raw?.trim() || '3000'
  if (!/^[1-9]\d{0,4}$/.test(value) || Number(value) > 65535) {
    throw new Error('PORT must be a whole number from 1 to 65535.')
  }
  return Number(value)
}
