import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  getProject,
  getProjectComponents,
  getProjectRevisions,
  getRevisionResults,
} from '../api/projects.js'
import ErrorMessage from '../components/ErrorMessage.jsx'
import PaginationControls from '../components/PaginationControls.jsx'
import PageHeader from '../components/PageHeader.jsx'
import { getPageItems, getTotalPages, PAGE_SIZE } from '../utils/pagination.js'
import { filterRevisionsByBounds } from '../utils/revisions.js'

function formatMeasurement(value) {
  return value == null
    ? '—'
    : Number(value).toLocaleString(undefined, { maximumFractionDigits: 3 })
}

function ProjectDetailPage() {
  const { projectId } = useParams()
  const [projectData, setProjectData] = useState(null)
  const [loadedProjectId, setLoadedProjectId] = useState(null)
  const [pageIssue, setPageIssue] = useState({ projectId: null, message: '' })
  const [revisionDetails, setRevisionDetails] = useState({})
  const [componentSearch, setComponentSearch] = useState('')
  const [componentPage, setComponentPage] = useState(1)
  const [revisionGreaterThan, setRevisionGreaterThan] = useState('')
  const [revisionLessThan, setRevisionLessThan] = useState('')
  const [revisionPage, setRevisionPage] = useState(1)
  const revisionDetailsInFlight = useRef(new Set())
  const currentProjectId = Number(projectId)
  const isLoading = loadedProjectId !== currentProjectId
  const project = loadedProjectId === currentProjectId ? projectData?.project : null
  const components = loadedProjectId === currentProjectId ? projectData?.components ?? [] : []
  const revisions = loadedProjectId === currentProjectId ? projectData?.revisions ?? [] : []
  const error = pageIssue.projectId === currentProjectId ? pageIssue.message : ''

  useEffect(() => {
    let isCurrent = true
    Promise.all([
      getProject(projectId),
      getProjectComponents(projectId),
      getProjectRevisions(projectId),
    ])
      .then(([projectRecord, componentRecords, revisionRecords]) => {
        if (!isCurrent) return
        setProjectData({
          project: projectRecord,
          components: componentRecords,
          revisions: revisionRecords,
        })
        setPageIssue({ projectId: currentProjectId, message: '' })
        setLoadedProjectId(currentProjectId)
      })
      .catch((loadError) => {
        if (isCurrent) {
          setPageIssue({ projectId: currentProjectId, message: loadError.message })
          setLoadedProjectId(currentProjectId)
        }
      })
    return () => {
      isCurrent = false
    }
  }, [currentProjectId, projectId])

  const sortedComponents = [...components].sort((left, right) => (
    left.name.localeCompare(right.name)
  ))
  const sortedRevisions = [...revisions].sort(
    (left, right) => right.seq_number - left.seq_number,
  )
  const filteredComponents = sortedComponents.filter((component) => (
    component.name.toLowerCase().includes(componentSearch.trim().toLowerCase())
  ))
  const totalComponentPages = getTotalPages(filteredComponents.length)
  const currentComponentPage = Math.min(componentPage, totalComponentPages)
  const visibleComponents = getPageItems(filteredComponents, currentComponentPage)
  const filteredRevisions = filterRevisionsByBounds(
    sortedRevisions,
    revisionGreaterThan,
    revisionLessThan,
  )
  const totalRevisionPages = getTotalPages(filteredRevisions.length)
  const currentRevisionPage = Math.min(revisionPage, totalRevisionPages)
  const visibleRevisions = getPageItems(filteredRevisions, currentRevisionPage)
  const componentsById = new Map(components.map((component) => [component.id, component]))

  function updateComponentSearch(value) {
    setComponentSearch(value)
    setComponentPage(1)
  }

  function updateRevisionBound(bound, value) {
    if (bound === 'greaterThan') setRevisionGreaterThan(value)
    else setRevisionLessThan(value)
    setRevisionPage(1)
  }

  function loadRevisionDetails(revisionId) {
    if (
      revisionDetails[revisionId]?.status === 'loaded'
      || revisionDetailsInFlight.current.has(revisionId)
    ) {
      return
    }

    revisionDetailsInFlight.current.add(revisionId)
    setRevisionDetails((current) => ({
      ...current,
      [revisionId]: { status: 'loading', results: [] },
    }))
    getRevisionResults(revisionId)
      .then((results) => {
        setRevisionDetails((current) => ({
          ...current,
          [revisionId]: { status: 'loaded', results },
        }))
      })
      .catch((loadError) => {
        setRevisionDetails((current) => ({
          ...current,
          [revisionId]: { status: 'error', results: [], error: loadError.message },
        }))
      })
      .finally(() => {
        revisionDetailsInFlight.current.delete(revisionId)
      })
  }

  if (isLoading) return <p className="domain-empty">Loading project…</p>
  if (!project) {
    return (
      <>
        <PageHeader
          description="The requested project could not be loaded."
          eyebrow="PROJECT"
          title="Project unavailable"
        />
        <ErrorMessage>{error || 'Project not found.'}</ErrorMessage>
      </>
    )
  }

  return (
    <>
      <PageHeader
        description="Review the imported components and revisions for this project."
        eyebrow="PROJECT"
        title={project?.name ?? 'Project'}
      >
        <Link className="text-button page-header-link" to="/projects">
          All projects
        </Link>
      </PageHeader>

      <ErrorMessage>{error}</ErrorMessage>
      {project?.archived && (
        <p className="context-banner">
          <strong>{project.name}</strong> is archived. Its imported simulation data remains available.
        </p>
      )}

      <div className="project-detail-sections">
        <section className="workspace detail-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">{project?.name}</p>
              <h2>Components</h2>
            </div>
            <span className="record-count">
              {filteredComponents.length} of {components.length} components
            </span>
          </div>
          {components.length === 0 ? (
            <p className="domain-empty project-components-empty">
              No components have been imported.
            </p>
          ) : (
            <>
              <div aria-label="Filter components" className="list-filters">
                <label>
                  Search components
                  <input
                    onChange={(event) => updateComponentSearch(event.target.value)}
                    placeholder="Type a component name"
                    type="search"
                    value={componentSearch}
                  />
                </label>
              </div>
              {filteredComponents.length === 0 ? (
                <p className="domain-empty project-components-empty">
                  No components match your search.
                </p>
              ) : (
                <ul className="project-component-grid">
                  {visibleComponents.map((component) => (
                    <li key={component.id}>
                      <Link to={`/projects/${project.id}/components/${component.id}`}>
                        {component.name}
                        <span>View component</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <PaginationControls
                currentPage={currentComponentPage}
                label="Components"
                onPageChange={setComponentPage}
                pageSize={PAGE_SIZE}
                totalItems={filteredComponents.length}
              />
            </>
          )}
        </section>

        <section className="workspace detail-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">{project?.name}</p>
              <h2>Revisions</h2>
            </div>
            <span className="record-count">
              {filteredRevisions.length} of {revisions.length} revisions
            </span>
          </div>
          {revisions.length === 0 ? (
            <p className="domain-empty">No revisions have been imported.</p>
          ) : (
            <>
              <div aria-label="Filter revisions" className="list-filters revision-filters">
                <label>
                  Revision number at least
                  <input
                    min="0"
                    onChange={(event) => updateRevisionBound('greaterThan', event.target.value)}
                    step="1"
                    type="number"
                    value={revisionGreaterThan}
                  />
                </label>
                <label>
                  Revision number at most
                  <input
                    min="1"
                    onChange={(event) => updateRevisionBound('lessThan', event.target.value)}
                    step="1"
                    type="number"
                    value={revisionLessThan}
                  />
                </label>
              </div>
              {filteredRevisions.length === 0 ? (
                <p className="domain-empty">No revisions match these number filters.</p>
              ) : (
                <div className="revision-accordion">
                  {visibleRevisions.map((revision) => {
                    const details = revisionDetails[revision.id]
                    const hasFailures = revision.failed_component_count > 0
                    return (
                      <div className="revision-accordion-item" key={revision.id}>
                        <details onToggle={(event) => {
                          if (event.currentTarget.open) loadRevisionDetails(revision.id)
                        }}>
                          <summary>
                            <strong>Revision {revision.seq_number}</strong>
                            <span className={`revision-verdict ${hasFailures ? 'is-fail' : 'is-pass'}`}>
                              {hasFailures ? 'Fail' : 'Pass'}
                            </span>
                          </summary>
                          <div className="revision-accordion-body">
                            <p className="revision-results-summary">
                              <strong>{revision.component_count}</strong>
                              {' '}components ·{' '}
                              <strong>{revision.failed_component_count}</strong>
                              {' '}{revision.failed_component_count === 1 ? 'failure' : 'failures'}
                            </p>
                            {details?.status === 'loading' && (
                              <p className="domain-empty">Loading component results…</p>
                            )}
                            {details?.status === 'error' && (
                              <div>
                                <ErrorMessage>{details.error}</ErrorMessage>
                                <button
                                  className="text-button"
                                  onClick={() => loadRevisionDetails(revision.id)}
                                  type="button"
                                >
                                  Retry
                                </button>
                              </div>
                            )}
                            {details?.status === 'loaded' && details.results.length === 0 && (
                              <p className="domain-empty">No component results are available.</p>
                            )}
                            {details?.status === 'loaded' && details.results.length > 0 && (
                              <ul className="revision-component-grid">
                                {details.results.map((result) => {
                                  const failed = result.result === 'fail'
                                  const component = componentsById.get(result.component_id)
                                  return (
                                    <li
                                      className={`revision-component-card ${failed ? 'is-failed' : ''}`}
                                      key={result.id}
                                    >
                                      <div className="revision-component-heading">
                                        <strong>{component?.name ?? `Component ${result.component_id}`}</strong>
                                        <span className={`revision-verdict ${failed ? 'is-fail' : 'is-pass'}`}>
                                          {failed ? 'Fail' : 'Pass'}
                                        </span>
                                      </div>
                                      <dl>
                                        <div>
                                          <dt>Max displacement ≤50 Hz</dt>
                                          <dd>{formatMeasurement(result.peak_magnitude)} mm</dd>
                                        </div>
                                        <div>
                                          <dt>Frequency</dt>
                                          <dd>{formatMeasurement(result.peak_freq)} Hz</dd>
                                        </div>
                                      </dl>
                                    </li>
                                  )
                                })}
                              </ul>
                            )}
                          </div>
                        </details>
                        <Link
                          className="text-button revision-page-link"
                          to={`/projects/${project.id}/revisions/${revision.id}`}
                        >
                          Open revision
                        </Link>
                      </div>
                    )
                  })}
                </div>
              )}
              <PaginationControls
                currentPage={currentRevisionPage}
                label="Revisions"
                onPageChange={setRevisionPage}
                pageSize={PAGE_SIZE}
                totalItems={filteredRevisions.length}
              />
            </>
          )}
        </section>
      </div>
    </>
  )
}

export default ProjectDetailPage
