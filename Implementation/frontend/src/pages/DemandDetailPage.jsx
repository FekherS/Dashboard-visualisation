import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  getDemand,
  getDemandHistory,
  refreshDemandHistory,
  updateDemand,
} from '../api/demands.js'
import { getComponent, getProject, getProjectRevisions } from '../api/projects.js'
import ErrorMessage from '../components/ErrorMessage.jsx'
import PageHeader from '../components/PageHeader.jsx'
import PaginationControls from '../components/PaginationControls.jsx'
import { getPageItems, getTotalPages, PAGE_SIZE } from '../utils/pagination.js'

const DEMAND_STATUSES = ['Open', 'In Progress', 'Resolved']

function DemandDetailPage() {
  const { demandId } = useParams()
  const currentDemandId = Number(demandId)
  const [detail, setDetail] = useState(null)
  const [history, setHistory] = useState([])
  const [historyPage, setHistoryPage] = useState(1)
  const [revisions, setRevisions] = useState([])
  const [loadedDemandId, setLoadedDemandId] = useState(null)
  const [shortDescription, setShortDescription] = useState('')
  const [longDescription, setLongDescription] = useState('')
  const [statusValue, setStatusValue] = useState('Open')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const isLoading = loadedDemandId !== currentDemandId

  useEffect(() => {
    let isCurrent = true

    async function loadDemand() {
      try {
        const [demand, historyRecords] = await Promise.all([
          getDemand(currentDemandId),
          getDemandHistory(currentDemandId),
        ])
        const [project, component, projectRevisions] = await Promise.all([
          getProject(demand.project_id),
          getComponent(demand.component_id),
          getProjectRevisions(demand.project_id),
        ])
        if (component.project_id !== project.id) {
          throw new Error('The demand component does not belong to its project.')
        }
        if (!isCurrent) return

        setDetail({ demand, project, component })
        setHistory(historyRecords)
        setHistoryPage(1)
        setRevisions(projectRevisions)
        setShortDescription(demand.short_description)
        setLongDescription(demand.long_description)
        setStatusValue(demand.status)
        setError('')
        setLoadedDemandId(currentDemandId)
      } catch (loadError) {
        if (isCurrent) {
          setError(loadError.message)
          setLoadedDemandId(currentDemandId)
        }
      }
    }

    loadDemand()
    return () => {
      isCurrent = false
    }
  }, [currentDemandId])

  async function handleSave(event) {
    event.preventDefault()
    if (!detail || !shortDescription.trim()) return

    setIsSaving(true)
    setError('')
    setNotice('')
    try {
      const demand = await updateDemand(detail.demand.id, {
        short_description: shortDescription.trim(),
        long_description: longDescription.trim(),
        status: statusValue,
      })
      setDetail((current) => ({ ...current, demand }))
      setNotice('Demand details saved.')
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setIsSaving(false)
    }
  }

  async function handleRefreshHistory() {
    if (!detail) return
    setIsSaving(true)
    setError('')
    setNotice('')
    try {
      const refreshed = await refreshDemandHistory(detail.demand.id)
      setHistory(refreshed.history)
      setHistoryPage(1)
      setNotice(
        `History updated from current data points: ${refreshed.added_count} added, ${refreshed.updated_count} updated.`,
      )
    } catch (refreshError) {
      setError(refreshError.message)
    } finally {
      setIsSaving(false)
    }
  }

  if (isLoading) return <p className="domain-empty">Loading demand…</p>
  if (!detail) {
    return (
      <>
        <PageHeader eyebrow="DEMAND" title={`Demand ${demandId}`} />
        <ErrorMessage>{error || 'Demand not found.'}</ErrorMessage>
      </>
    )
  }

  const { demand, project, component } = detail
  const revisionById = new Map(revisions.map((revision) => [revision.id, revision]))
  const sourceRevision = revisionById.get(demand.started_revision_id)
  const totalHistoryPages = getTotalPages(history.length, PAGE_SIZE)
  const currentHistoryPage = Math.min(historyPage, totalHistoryPages)
  const visibleHistory = getPageItems(history, currentHistoryPage, PAGE_SIZE)

  return (
    <>
      <PageHeader
        description="Demand details and its revision-by-revision measurement history."
        eyebrow={`${project.name} · ${component.name} · DEMAND ${demand.id}`}
        title={demand.short_description}
      >
        <Link className="text-button page-header-link" to="/demands">Back to demands</Link>
      </PageHeader>

      <ErrorMessage>{error}</ErrorMessage>
      {notice && <p className="success-message" role="status">{notice}</p>}

      <div className="demand-detail-content">
        <section aria-label="Demand context" className="context-banner demand-context">
          <div>
            <span>Project</span>
            <Link to={`/projects/${project.id}`}>{project.name}</Link>
          </div>
          <div>
            <span>Component</span>
            <Link to={`/projects/${project.id}/components/${component.id}`}>
              {component.name}
            </Link>
          </div>
          <div>
            <span>Started at</span>
            {sourceRevision ? (
              <Link to={`/projects/${project.id}/revisions/${sourceRevision.id}`}>
                Revision {sourceRevision.seq_number}
              </Link>
            ) : <strong>Legacy demand</strong>}
          </div>
          <div>
            <span>Trigger</span>
            <strong>
              {demand.origin_type === 'finding'
                ? `Failure · ${demand.trigger_value} mm at ${demand.trigger_freq} Hz`
                : 'Manual'}
            </strong>
          </div>
        </section>

        <section className="workspace analysis-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">DEMAND {demand.id}</p>
              <h2>Demand details</h2>
            </div>
          </div>
          <form className="demand-form demand-detail-form" onSubmit={handleSave}>
            <label className="wide-field">
              Short description
              <input
                maxLength="240"
                onChange={(event) => setShortDescription(event.target.value)}
                required
                value={shortDescription}
              />
            </label>
            <label className="status-select">
              Status
              <select
                onChange={(event) => setStatusValue(event.target.value)}
                value={statusValue}
              >
                {DEMAND_STATUSES.map((status) => (
                  <option key={status} value={status}>{status}</option>
                ))}
              </select>
            </label>
            <label className="wide-field">
              Detailed description
              <textarea
                maxLength="20000"
                onChange={(event) => setLongDescription(event.target.value)}
                rows="6"
                value={longDescription}
              />
            </label>
            <button className="primary-button" disabled={isSaving} type="submit">
              {isSaving ? 'Saving…' : 'Save demand details'}
            </button>
          </form>
        </section>

        <section className="workspace analysis-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">{project.name} · {component.name}</p>
              <h2>Demand history</h2>
            </div>
            <button
              className="small-button primary-small"
              disabled={isSaving}
              onClick={handleRefreshHistory}
              type="button"
            >
              {isSaving ? 'Updating…' : 'Update history from data'}
            </button>
          </div>
          <p className="history-explanation">
            Recorded entries stay unchanged when an existing CSV changes. Ingestion adds history for new
            revisions to active demands; use this action to reconcile all available data points.
          </p>
          {history.length === 0 ? (
            <p className="domain-empty">No revision data is recorded for this demand yet.</p>
          ) : (
            <ol className="demand-history-list">
              {visibleHistory.map((entry) => {
                const revision = revisionById.get(entry.revision_id)
                return (
                  <li className="demand-history-entry" key={entry.id}>
                    <div className="demand-history-heading">
                      <strong>
                        {revision ? (
                          <Link to={`/projects/${project.id}/revisions/${revision.id}`}>
                            Revision {revision.seq_number}
                          </Link>
                        ) : `Revision ${entry.revision_id}`}
                      </strong>
                      <span className={`history-sync-state ${entry.matches_current_data ? 'is-current' : 'is-stale'}`}>
                        {entry.matches_current_data
                          ? 'Matches current data'
                          : entry.current_result === null
                            ? 'Current data unavailable'
                            : 'History differs from current data'}
                      </span>
                    </div>
                    <div className="demand-history-values">
                      <span>
                        Recorded: <strong className={`result-pill ${entry.result}`}>
                          {entry.result}
                        </strong>
                        {' · '}{entry.peak_magnitude} mm at {entry.associated_peak_freq} Hz
                      </span>
                      {!entry.matches_current_data && entry.current_result !== null && (
                        <span className="current-history-data">
                          Current data: <strong className={`result-pill ${entry.current_result}`}>
                            {entry.current_result}
                          </strong>
                          {' · '}{entry.current_peak_magnitude} mm at{' '}
                          {entry.current_associated_peak_freq} Hz
                        </span>
                      )}
                    </div>
                  </li>
                )
              })}
            </ol>
          )}
          <PaginationControls
            currentPage={currentHistoryPage}
            label="Demand history"
            onPageChange={setHistoryPage}
            pageSize={PAGE_SIZE}
            totalItems={history.length}
          />
        </section>
      </div>
    </>
  )
}

export default DemandDetailPage
