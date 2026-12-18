import { apiRequest } from './http.js'

export function runIngestion() {
  return apiRequest('/api/ingest', { method: 'POST' })
}
