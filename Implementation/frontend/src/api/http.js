export async function apiRequest(path, options = {}) {
  const { headers, ...requestOptions } = options
  const response = await fetch(path, {
    ...requestOptions,
    headers: {
      Accept: 'application/json',
      ...(requestOptions.body ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
  })

  if (response.status === 204) {
    return null
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null)
    const detail = typeof body?.detail === 'string' ? body.detail : null
    throw new Error(detail || `Request failed (${response.status})`)
  }

  return response.json()
}
