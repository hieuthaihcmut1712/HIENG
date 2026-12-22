const TOKEN_KEY = 'hieng-auth-token'

export function getStoredToken() {
  try {
    return window.localStorage.getItem(TOKEN_KEY) || ''
  } catch {
    return ''
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_KEY, token)
    }
  } catch {
    // ignore storage errors
  }
}

export function clearStoredToken() {
  try {
    window.localStorage.removeItem(TOKEN_KEY)
  } catch {
    // ignore storage errors
  }
}

export async function authFetch(url, options = {}) {
  const token = getStoredToken()
  const headers = new Headers(options.headers || {})
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const response = await fetch(url, { ...options, headers })
  if (response.status === 401 && token) {
    clearStoredToken()
    window.dispatchEvent(new Event('hieng:unauthorized'))
  }
  return response
}
