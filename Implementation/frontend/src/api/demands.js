import { apiRequest } from './http.js'

export function getDemands(filters = {}) {
  const query = new URLSearchParams()
  if (filters.status) query.set('status', filters.status)
  if (filters.componentId) query.set('component_id', filters.componentId)
  if (filters.projectId) query.set('project_id', filters.projectId)
  const encoded = query.toString()
  const suffix = encoded ? `?${encoded}` : ''
  return apiRequest(`/api/demands${suffix}`)
}

export function createDemand(demand) {
  return apiRequest('/api/demands', {
    method: 'POST',
    body: JSON.stringify(demand),
  })
}

export function getDemand(demandId) {
  return apiRequest(`/api/demands/${demandId}`)
}

export function updateDemand(demandId, changes) {
  return apiRequest(`/api/demands/${demandId}`, {
    method: 'PATCH',
    body: JSON.stringify(changes),
  })
}

export function getDemandHistory(demandId) {
  return apiRequest(`/api/demands/${demandId}/history`)
}

export function refreshDemandHistory(demandId) {
  return apiRequest(`/api/demands/${demandId}/history/refresh`, {
    method: 'POST',
  })
}
