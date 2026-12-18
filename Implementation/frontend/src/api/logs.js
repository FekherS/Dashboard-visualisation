import { apiRequest } from './http.js'

export function getLogs({ api, action, limit = 100, offset = 0 } = {}) {
  const query = new URLSearchParams()
  if (api) query.set('api', api)
  if (action) query.set('action', action)
  query.set('limit', String(limit))
  query.set('offset', String(offset))
  return apiRequest(`/api/logs?${query.toString()}`)
}
