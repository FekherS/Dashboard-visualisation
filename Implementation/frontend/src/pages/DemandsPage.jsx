import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { getDemands, updateDemand } from '../api/demands.js'
import {
  getProjectComponents,
  getProjects,
} from '../api/projects.js'
import ErrorMessage from '../components/ErrorMessage.jsx'
import PageHeader from '../components/PageHeader.jsx'

const DEMAND_STATUSES = ['Open', 'In Progress', 'Resolved']
const DEMAND_STATUS_FILTERS = [
  { value: '', label: 'All statuses' },
  { value: 'Open', label: 'Open' },
  { value: 'In Progress', label: 'In Progress' },
  { value: 'Resolved', label: 'Resolved' },
  { value: 'not_closed', label: 'Not closed' },
]

function DemandsPage() {
  const [demands, setDemands] = useState([])
  const [projects, setProjects] = useState([])
  const [components, setComponents] = useState([])
  const [loadedFilterKey, setLoadedFilterKey] = useState(null)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const [projectSearch, setProjectSearch] = useState('')
  const [componentSearch, setComponentSearch] = useState('')
  const [searchParams, setSearchParams] = useSearchParams()
  const componentFilter = searchParams.get('componentId') ?? ''
  const projectFilter = searchParams.get('projectId') ?? ''
  const statusFilter = searchParams.get('status') ?? ''
  const filterKey = JSON.stringify([componentFilter, projectFilter, statusFilter])
  const isLoading = loadedFilterKey !== filterKey
  const filteredComponent = components.find(
    (component) => String(component.id) === componentFilter,
  )
  const selectedProjectId = projectFilter || String(filteredComponent?.project_id ?? '')
  const selectedProjectName = projects.find(
    (project) => String(project.id) === selectedProjectId,
  )?.name ?? ''
  const selectedComponentName = filteredComponent?.name ?? ''
  const projectComponents = components.filter(
    (component) => String(component.project_id) === selectedProjectId,
  )
  const projectInputValue = projectSearch?.projectId === selectedProjectId
    ? projectSearch.value
    : selectedProjectName
  const componentSearchKey = `${selectedProjectId}:${componentFilter}`
  const componentInputValue = componentSearch?.key === componentSearchKey
    ? componentSearch.value
    : selectedComponentName

  function updateFilter(name, value) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      if (value) next.set(name, value)
      else next.delete(name)
      if (name === 'projectId') next.delete('componentId')
      return next
    })
  }

  function handleProjectSearch(value) {
    setProjectSearch({ projectId: selectedProjectId, value })
    const match = projects.find(
      (project) => project.name.toLowerCase() === value.trim().toLowerCase(),
    )
    if (match) updateFilter('projectId', String(match.id))
    else if (!value) updateFilter('projectId', '')
  }

  function handleComponentSearch(value) {
    setComponentSearch({ key: componentSearchKey, value })
    const match = projectComponents.find(
      (component) => component.name.toLowerCase() === value.trim().toLowerCase(),
    )
    if (match) updateFilter('componentId', String(match.id))
    else if (!value) updateFilter('componentId', '')
  }

  useEffect(() => {
    let isCurrent = true

    async function loadDomainData() {
      try {
        const [demandRecords, projectRecords] = await Promise.all([
          getDemands({
            componentId: componentFilter || undefined,
            projectId: projectFilter || undefined,
            status: statusFilter || undefined,
          }),
          getProjects(true),
        ])
        const projectComponents = await Promise.all(projectRecords.map(
          (project) => getProjectComponents(project.id),
        ))

        if (isCurrent) {
          setDemands(demandRecords)
          setProjects(projectRecords)
          setComponents(projectComponents.flat())
          setError('')
          setLoadedFilterKey(filterKey)
        }
      } catch (loadError) {
        if (isCurrent) {
          setError(loadError.message)
          setLoadedFilterKey(filterKey)
        }
      }
    }

    loadDomainData()
    return () => {
      isCurrent = false
    }
  }, [componentFilter, filterKey, projectFilter, statusFilter])

  async function handleStatusChange(demand, status) {
    setIsSaving(true)
    setError('')
    try {
      const updated = await updateDemand(demand.id, { status })
      setDemands((current) => current.map(
        (record) => record.id === updated.id
          ? { ...record, status: updated.status }
          : record,
      ))
    } catch (actionError) {
      setError(actionError.message)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <>
      <PageHeader
        description="Review component follow-ups and open each demand to inspect its data-verified history."
        eyebrow="ENGINEERING FOLLOW-UP"
        title="Demands"
      />

      <ErrorMessage>{error}</ErrorMessage>

      <section className="workspace domain-workspace">
        <div className="section-heading">
          <div>
            <p className="eyebrow">FOLLOW-UP REGISTER</p>
            <h2>Demands</h2>
          </div>
          <span className="record-count">{demands.length} demands</span>
        </div>
        <div aria-label="Filter demands" className="demands-filters">
          <label>
            Project
            <input
              autoComplete="off"
              list="demand-project-options"
              onBlur={() => setProjectSearch(null)}
              onChange={(event) => handleProjectSearch(event.target.value)}
              placeholder="Type or choose a project"
              value={projectInputValue}
            />
            <datalist id="demand-project-options">
              {projects.map((project) => (
                <option key={project.id} value={project.name} />
              ))}
            </datalist>
          </label>
          <label>
            Component
            <input
              autoComplete="off"
              disabled={!selectedProjectId}
              list="demand-component-options"
              onBlur={() => setComponentSearch(null)}
              onChange={(event) => handleComponentSearch(event.target.value)}
              placeholder={selectedProjectId ? 'Type or choose a component' : 'Choose a project first'}
              value={componentInputValue}
            />
            <datalist id="demand-component-options">
              {projectComponents.map((component) => (
                <option key={component.id} value={component.name} />
              ))}
            </datalist>
          </label>
          <label>
            Status
            <select
              onChange={(event) => updateFilter('status', event.target.value)}
              value={statusFilter}
            >
              {DEMAND_STATUS_FILTERS.map(({ value, label }) => (
                <option key={value || 'all'} value={value}>{label}</option>
              ))}
            </select>
          </label>
          {(componentFilter || projectFilter || statusFilter) && (
            <Link className="text-button demands-clear-filter" to="/demands">
              Clear filters
            </Link>
          )}
        </div>
        {isLoading ? (
          <p className="domain-empty">Loading demands…</p>
        ) : demands.length === 0 ? (
          <p className="domain-empty">No demands recorded.</p>
        ) : (
          <div className="demand-list">
            {demands.map((demand) => {
              const component = components.find(
                (record) => record.id === demand.component_id,
              )
              const project = projects.find(
                (record) => record.id === demand.project_id,
              )

              return (
                <article className="demand-card" key={demand.id}>
                  <div className="demand-card-heading">
                    <div>
                      <p className="eyebrow">
                        {project ? (
                          <Link to={`/projects/${project.id}`}>{project.name}</Link>
                        ) : `Project ${demand.project_id}`}
                        {' · '}
                        {component ? (
                          <Link to={`/projects/${project?.id}/components/${component.id}`}>
                            {component.name}
                          </Link>
                        ) : `Component ${demand.component_id}`}
                      </p>
                      <h3>
                        <Link className="demand-title-link" to={`/demands/${demand.id}`}>
                          {demand.short_description}
                        </Link>
                      </h3>
                    </div>
                    <label className="status-select">
                      Status
                      <select
                        disabled={isSaving}
                        onChange={(event) => handleStatusChange(demand, event.target.value)}
                        value={demand.status}
                      >
                        {DEMAND_STATUSES.map((status) => (
                          <option key={status} value={status}>{status}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <p className="demand-origin">
                    {demand.origin_type === 'finding'
                      ? `Failure trigger · ${demand.trigger_metric} ${demand.trigger_value} mm at ${demand.trigger_freq} Hz (limit ${demand.trigger_limit} mm)`
                      : 'Manual trigger'}
                  </p>
                  <div className="demand-latest-measurement">
                    {demand.latest_result ? (
                      <>
                        <span>Latest result</span>
                        <strong className={`result-pill ${demand.latest_result}`}>
                          {demand.latest_result}
                        </strong>
                        {demand.latest_revision_number !== null && (
                          <span>Revision {demand.latest_revision_number}</span>
                        )}
                        <span>
                          Peak {demand.latest_peak_magnitude ?? '—'} mm at{' '}
                          {demand.latest_peak_frequency ?? '—'} Hz
                        </span>
                      </>
                    ) : (
                      <span>Latest component result unavailable.</span>
                    )}
                  </div>
                  <Link className="text-button demand-detail-link" to={`/demands/${demand.id}`}>
                    View demand and history
                  </Link>
                </article>
              )
            })}
          </div>
        )}
      </section>
    </>
  )
}

export default DemandsPage
