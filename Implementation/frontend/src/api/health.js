import { apiRequest } from './http.js'

export function getHealth() {
  return apiRequest('/api/health')
}
