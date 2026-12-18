import { useEffect, useState } from 'react'
import { getLogs } from '../api/logs.js'
import ErrorMessage from '../components/ErrorMessage.jsx'
import PageHeader from '../components/PageHeader.jsx'

const PAGE_SIZE = 100

function LogsPage() {
  const [apiFilter, setApiFilter] = useState('')
  const [actionFilter, setActionFilter] = useState('')
  const [offset, setOffset] = useState(0)
  const [logPage, setLogPage] = useState({
    entries: [],
    total: 0,
    apis: [],
    actions: [],
  })
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let isCurrent = true
    getLogs({ api: apiFilter, action: actionFilter, limit: PAGE_SIZE, offset })
      .then((response) => {
        if (isCurrent) {
          setLogPage(response)
          setError('')
        }
      })
      .catch((loadError) => {
        if (isCurrent) setError(loadError.message)
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false)
      })

    return () => {
      isCurrent = false
    }
  }, [actionFilter, apiFilter, offset])

  function updateApiFilter(event) {
    setIsLoading(true)
    setApiFilter(event.target.value)
    setOffset(0)
  }

  function updateActionFilter(event) {
    setIsLoading(true)
    setActionFilter(event.target.value)
    setOffset(0)
  }

  function clearFilters() {
    setIsLoading(true)
    setApiFilter('')
    setActionFilter('')
    setOffset(0)
  }

  const firstVisible = logPage.total === 0 ? 0 : offset + 1
  const lastVisible = Math.min(offset + logPage.entries.length, logPage.total)

  return (
    <>
      <PageHeader
        description="Review timestamped API activity and ingestion results. Filter entries by endpoint or action."
        eyebrow="SYSTEM ACTIVITY"
        title="Activity log"
      />
      <ErrorMessage>{error}</ErrorMessage>

      <section aria-label="Activity log filters" className="workspace log-workspace">
        <div className="log-filters">
          <label>
            API
            <select onChange={updateApiFilter} value={apiFilter}>
              <option value="">All APIs</option>
              {logPage.apis.map((api) => (
                <option key={api} value={api}>{api}</option>
              ))}
            </select>
          </label>
          <label>
            Action
            <select onChange={updateActionFilter} value={actionFilter}>
              <option value="">All actions</option>
              {logPage.actions.map((action) => (
                <option key={action} value={action}>{action}</option>
              ))}
            </select>
          </label>
          <button
            className="small-button"
            disabled={!apiFilter && !actionFilter}
            onClick={clearFilters}
            type="button"
          >
            Clear filters
          </button>
        </div>

        <div className="section-heading log-list-heading">
          <div>
            <p className="eyebrow">API EVENTS</p>
            <h2>Recent activity</h2>
          </div>
          <span className="record-count">{logPage.total} entries</span>
        </div>
        {isLoading ? (
          <p className="domain-empty">Loading activity…</p>
        ) : logPage.entries.length === 0 ? (
          <p className="domain-empty">No activity matches these filters.</p>
        ) : (
          <>
            <div className="api-log-list">
              {logPage.entries.map((entry) => (
                <article className="api-log-entry" key={entry.id}>
                  <div className="api-log-heading">
                    <time dateTime={entry.timestamp}>
                      {new Date(entry.timestamp).toLocaleString()}
                    </time>
                    <span className={`api-log-level ${entry.level.toLowerCase()}`}>
                      {entry.level}
                    </span>
                  </div>
                  <div className="api-log-meta">
                    <code>{entry.api}</code>
                    <strong>{entry.action}</strong>
                  </div>
                  <p>{entry.message}</p>
                </article>
              ))}
            </div>
            <div className="log-pagination">
              <span>Showing {firstVisible}–{lastVisible} of {logPage.total}</span>
              <div>
                <button
                  className="small-button"
                  disabled={offset === 0}
                  onClick={() => {
                    setIsLoading(true)
                    setOffset(Math.max(0, offset - PAGE_SIZE))
                  }}
                  type="button"
                >
                  Previous
                </button>
                <button
                  className="small-button"
                  disabled={offset + PAGE_SIZE >= logPage.total}
                  onClick={() => {
                    setIsLoading(true)
                    setOffset(offset + PAGE_SIZE)
                  }}
                  type="button"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </>
  )
}

export default LogsPage
