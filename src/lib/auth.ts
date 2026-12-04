// Identifiants administrateur (stockés en local, défaut admin / admin).
const DEFAULT = { username: 'admin', password: 'admin' }

export function getCredentials(): { username: string; password: string } {
  try { return { ...DEFAULT, ...JSON.parse(localStorage.admin || '{}') } } catch { return DEFAULT }
}

export const verifyPassword = (password: string) => password === getCredentials().password

export function setPassword(password: string) {
  localStorage.admin = JSON.stringify({ username: getCredentials().username, password })
}
