import { apiRequest } from './http.js'

export function getProjects(includeArchived = false) {
  const query = includeArchived ? '?include_archived=true' : ''
  return apiRequest(`/api/projects${query}`)
}

export function getProject(projectId) {
  return apiRequest(`/api/projects/${projectId}`)
}

export function getComponent(componentId) {
  return apiRequest(`/api/components/${componentId}`)
}

export function setProjectArchived(projectId, archived) {
  return apiRequest(`/api/projects/${projectId}/archive`, {
    method: 'PATCH',
    body: JSON.stringify({ archived }),
  })
}

export function getProjectComponents(projectId) {
  return apiRequest(`/api/projects/${projectId}/components`)
}

export function getProjectRevisions(projectId) {
  return apiRequest(`/api/projects/${projectId}/revisions`)
}

export function getComponentAnalysis(componentId) {
  return apiRequest(`/api/components/${componentId}/analysis`)
}

export function getRevisionAnalysis(revisionId, compareTo) {
  const query = compareTo ? `?compare_to=${encodeURIComponent(compareTo)}` : ''
  return apiRequest(`/api/revisions/${revisionId}/analysis${query}`)
}

export function getRevisionResults(revisionId) {
  return apiRequest(`/api/revisions/${revisionId}/simulation-results`)
}

export function getDataPoints(resultId) {
  return apiRequest(`/api/simulation-results/${resultId}/data-points`)
}
