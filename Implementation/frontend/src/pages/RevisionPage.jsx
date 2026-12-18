import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { createDemand } from '../api/demands.js'
import { getProjectRevisions, getRevisionAnalysis } from '../api/projects.js'
import ErrorMessage from '../components/ErrorMessage.jsx'
import PageHeader from '../components/PageHeader.jsx'
import RevisionNumberInput from '../components/RevisionNumberInput.jsx'

const ResponseComparisonChart = lazy(() => import('../components/AnalysisCharts.jsx')
  .then((module) => ({ default: module.ResponseComparisonChart })))

function ChartLoadingState() {
  return (
    <div
      aria-label="Loading chart"
      className="analysis-chart"
      role="status"
    />
  )
}

function RevisionPage() {
  const { projectId, revisionId } = useParams()
  const [storedAnalysis, setStoredAnalysis] = useState(null)
  const [storedProjectRevisions, setStoredProjectRevisions] = useState([])
  const [loadedRevisionId, setLoadedRevisionId] = useState(null)
  const [comparisonSelection, setComparisonSelection] = useState({
    revisionId: null,
    number: '',
  })
  const [componentSelection, setComponentSelection] = useState({
    revisionId: null,
    ids: [],
  })
  const [demandComponentSelection, setDemandComponentSelection] = useState({
    revisionId: null,
    componentId: '',
  })
  const [demandTriggerSelection, setDemandTriggerSelection] = useState({
    revisionId: null,
    trigger: 'manual',
  })
  const [shortDescription, setShortDescription] = useState('')
  const [longDescription, setLongDescription] = useState('')
  const [isCreatingDemand, setIsCreatingDemand] = useState(false)
  const [pageIssue, setPageIssue] = useState({ revisionId: null, message: '' })
  const [comparisonIssue, setComparisonIssue] = useState({
    revisionId: null,
    comparisonRevisionId: null,
    message: '',
  })
  const [demandNotice, setDemandNotice] = useState({
    revisionId: null,
    demandId: null,
    message: '',
  })

  const currentRevisionId = Number(revisionId)
  const isLoading = loadedRevisionId !== currentRevisionId
  const analysis = loadedRevisionId === currentRevisionId
    && storedAnalysis?.project.id === Number(projectId)
    && storedAnalysis?.primary.revision.id === currentRevisionId
    ? storedAnalysis
    : null
  const projectRevisions = loadedRevisionId === currentRevisionId
    ? storedProjectRevisions
    : []
  const comparisonNumber = comparisonSelection.revisionId === currentRevisionId
    ? comparisonSelection.number
    : ''
  const error = pageIssue.revisionId === currentRevisionId ? pageIssue.message : ''
  const demandMessage = demandNotice.revisionId === currentRevisionId
    ? demandNotice.message
    : ''

  useEffect(() => {
    let isCurrent = true
    getRevisionAnalysis(revisionId)
      .then(async (response) => {
        if (Number(projectId) !== response.project.id) {
          throw new Error('This revision does not belong to the requested project.')
        }
        const revisions = await getProjectRevisions(response.project.id)
        if (!isCurrent) return
        setStoredAnalysis(response)
        setStoredProjectRevisions(revisions)
        setPageIssue({ revisionId: currentRevisionId, message: '' })
        setLoadedRevisionId(currentRevisionId)
      })
      .catch((loadError) => {
        if (isCurrent) {
          setPageIssue({ revisionId: currentRevisionId, message: loadError.message })
          setLoadedRevisionId(currentRevisionId)
        }
      })
    return () => {
      isCurrent = false
    }
  }, [currentRevisionId, projectId, revisionId])

  const primaryRevisionId = analysis?.primary.revision.id
  const compareRevision = projectRevisions.find(
    (revision) => String(revision.seq_number) === comparisonNumber,
  )
  const comparisonRevisionId = compareRevision?.id
  const comparison = analysis
    && comparisonRevisionId !== undefined
    && analysis.comparison?.revision.id === comparisonRevisionId
    ? analysis.comparison
    : null
  const comparisonError = comparisonIssue.revisionId === currentRevisionId
    && comparisonIssue.comparisonRevisionId === comparisonRevisionId
    ? comparisonIssue.message
    : ''
  const selectedComponentIds = componentSelection.revisionId === primaryRevisionId
    ? componentSelection.ids
    : (analysis?.primary.components ?? [])
      .filter((entry) => entry.result !== null)
      .map((entry) => entry.component.id)
  const demandComponentId = demandComponentSelection.revisionId === primaryRevisionId
    ? demandComponentSelection.componentId
    : ''
  const selectedDemandComponent = (analysis?.primary.components ?? []).find(
    (entry) => String(entry.component.id) === demandComponentId,
  )
  const demandTrigger = demandTriggerSelection.revisionId === primaryRevisionId
    ? demandTriggerSelection.trigger
    : 'manual'
  const selectedDemandComponentFails = selectedDemandComponent?.result?.result === 'fail'

  useEffect(() => {
    if (!primaryRevisionId || !comparisonRevisionId) return

    let isCurrent = true
    getRevisionAnalysis(revisionId, comparisonRevisionId)
      .then((response) => {
        if (isCurrent) setStoredAnalysis(response)
      })
      .catch((loadError) => {
        if (isCurrent) {
          setComparisonIssue({
            revisionId: currentRevisionId,
            comparisonRevisionId,
            message: loadError.message,
          })
        }
      })
    return () => {
      isCurrent = false
    }
  }, [comparisonRevisionId, currentRevisionId, primaryRevisionId, revisionId])

  async function handleCreateDemand(event) {
    event.preventDefault()
    if (!analysis || !selectedDemandComponent || !shortDescription.trim()) return

    setIsCreatingDemand(true)
    setPageIssue({ revisionId: currentRevisionId, message: '' })
    setDemandNotice({ revisionId: currentRevisionId, message: '' })
    const demand = {
      component_id: selectedDemandComponent.component.id,
      project_id: analysis.project.id,
      short_description: shortDescription.trim(),
      long_description: longDescription.trim(),
      origin_type: demandTrigger === 'failure' ? 'finding' : 'manual',
      started_revision_id: analysis.primary.revision.id,
    }

    try {
      const created = await createDemand(demand)
      setShortDescription('')
      setLongDescription('')
      setDemandNotice({
        revisionId: currentRevisionId,
        demandId: created.id,
        message: `Demand ${created.id} created for ${analysis.project.name} · ${selectedDemandComponent.component.name}.`,
      })
    } catch (createError) {
      setPageIssue({ revisionId: currentRevisionId, message: createError.message })
    } finally {
      setIsCreatingDemand(false)
    }
  }

  function toggleComponent(componentId) {
    const currentIds = componentSelection.revisionId === primaryRevisionId
      ? componentSelection.ids
      : selectedComponentIds
    setComponentSelection({
      revisionId: primaryRevisionId,
      ids: currentIds.includes(componentId)
        ? currentIds.filter((id) => id !== componentId)
        : [...currentIds, componentId],
    })
  }

  if (isLoading) return <p className="domain-empty">Loading revision analysis…</p>

  const primary = analysis?.primary
  const comparableRevisions = projectRevisions.filter(
    (revision) => revision.id !== primary?.revision.id,
  )

  return (
    <>
      <PageHeader
        description="Select components to inspect and optionally overlay data from another revision in this project."
        eyebrow={analysis
          ? `${analysis.project.name} · REVISION ${primary.revision.seq_number}`
          : 'REVISION'}
        title={`Revision ${primary?.revision.seq_number ?? ''}`}
      >
        {analysis && (
          <Link className="text-button page-header-link" to={`/projects/${analysis.project.id}`}>
            Back to {analysis.project.name}
          </Link>
        )}
      </PageHeader>

      <ErrorMessage>{error || comparisonError}</ErrorMessage>
      {analysis && primary && (
        <>
          <section className="revision-context context-banner">
            <div>
              <span>Project</span>
              <Link to={`/projects/${analysis.project.id}`}>{analysis.project.name}</Link>
            </div>
            <div>
              <span>Current revision</span>
              <strong>Revision {primary.revision.seq_number}</strong>
            </div>
            {comparison && (
              <div>
                <span>Comparing with</span>
                <strong>
                  {analysis.project.name} · Revision {comparison.revision.seq_number}
                </strong>
              </div>
            )}
          </section>

          <section className="workspace analysis-section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">{analysis.project.name} · REVISION {primary.revision.seq_number}</p>
                <h2>Choose components</h2>
              </div>
              <span className="record-count">{selectedComponentIds.length} selected</span>
            </div>
            <div className="analysis-section-body">
              <fieldset className="component-checkbox-list">
                <legend>Components in {analysis.project.name}</legend>
                {primary.components.map(({ component, result }) => (
                  <label className="component-checkbox" key={component.id}>
                    <input
                      checked={selectedComponentIds.includes(component.id)}
                      onChange={() => toggleComponent(component.id)}
                      type="checkbox"
                    />
                    <span>{component.name}</span>
                    {result && (
                      <span className={`result-pill ${result.result}`}>{result.result}</span>
                    )}
                  </label>
                ))}
              </fieldset>
              <div className="analysis-controls revision-comparison-control">
                <RevisionNumberInput
                  label="Compare with another revision in this project"
                  onChange={(number) => setComparisonSelection({
                    revisionId: currentRevisionId,
                    number,
                  })}
                  revisions={comparableRevisions}
                  value={comparisonNumber}
                />
                {comparisonNumber && !compareRevision && (
                  <p className="comparison-context">
                    Choose a revision number listed for {analysis.project.name}.
                  </p>
                )}
                {compareRevision && !comparison && !comparisonError && (
                  <p className="comparison-context" role="status">
                    Loading comparison with Revision {compareRevision.seq_number}…
                  </p>
                )}
                {comparison && (
                  <p className="comparison-context">
                    Overlaying Revision {comparison.revision.seq_number} from {analysis.project.name}
                    {' '}with Revision {primary.revision.seq_number}.
                  </p>
                )}
              </div>
            </div>
          </section>

          <section className="revision-analysis-grid">
            {selectedComponentIds.length === 0 ? (
              <p className="workspace domain-empty">
                Select at least one component to display its frequency response.
              </p>
            ) : selectedComponentIds.map((componentId) => {
              const primaryEntry = primary.components.find(
                (entry) => entry.component.id === componentId,
              )
              const comparisonEntry = comparison?.components.find(
                (entry) => entry.component.id === componentId,
              )
              if (!primaryEntry) return null

              return (
                <article className="workspace revision-component-chart" key={componentId}>
                  <div className="section-heading">
                    <div>
                      <p className="eyebrow">
                        {analysis.project.name} · REVISION {primary.revision.seq_number}
                      </p>
                      <h2>{primaryEntry.component.name}</h2>
                    </div>
                    {primaryEntry.result && (
                      <span className={`result-pill ${primaryEntry.result.result}`}>
                        {primaryEntry.result.result}
                      </span>
                    )}
                  </div>
                  <div className="analysis-section-body">
                    {comparison && !comparisonEntry?.result && (
                      <p className="chart-notice">
                        No result for {primaryEntry.component.name} in comparison Revision{' '}
                        {comparison.revision.seq_number}.
                      </p>
                    )}
                    <Suspense fallback={<ChartLoadingState />}>
                      <ResponseComparisonChart
                        comparisonLabel={comparison
                          ? `Revision ${comparison.revision.seq_number}`
                          : 'Comparison revision'}
                        comparisonPoints={comparisonEntry?.data_points ?? []}
                        primaryLabel={`Revision ${primary.revision.seq_number}`}
                        primaryPoints={primaryEntry.data_points}
                        showPassLimit
                      />
                    </Suspense>
                  </div>
                </article>
              )
            })}
          </section>

          <section className="workspace analysis-section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">{analysis.project.name} · REVISION {primary.revision.seq_number}</p>
                <h2>Create a demand</h2>
              </div>
            </div>
            <form className="demand-form" onSubmit={handleCreateDemand}>
              <div className="demand-form-controls">
                <label>
                  Component
                  <select
                    onChange={(event) => {
                      setDemandComponentSelection({
                        revisionId: primary.revision.id,
                        componentId: event.target.value,
                      })
                      setDemandTriggerSelection({
                        revisionId: primary.revision.id,
                        trigger: 'manual',
                      })
                    }}
                    required
                    value={demandComponentId}
                  >
                    <option value="">Select a component</option>
                    {primary.components.map(({ component, result }) => (
                      <option key={component.id} value={component.id}>
                        {component.name}{result ? ` · ${result.result}` : ' · no result'}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Trigger
                  <select
                    disabled={!selectedDemandComponentFails}
                    onChange={(event) => setDemandTriggerSelection({
                      revisionId: primary.revision.id,
                      trigger: event.target.value,
                    })}
                    value={selectedDemandComponentFails ? demandTrigger : 'manual'}
                  >
                    <option value="manual">Manual</option>
                    {selectedDemandComponentFails && (
                      <option value="failure">Failure</option>
                    )}
                  </select>
                </label>
              </div>
              <label className="demand-form-field">
                Short description
                <textarea
                  maxLength="240"
                  onChange={(event) => setShortDescription(event.target.value)}
                  required
                  rows="3"
                  value={shortDescription}
                />
              </label>
              <label className="demand-form-field">
                Detailed description (optional)
                <textarea
                  maxLength="20000"
                  onChange={(event) => setLongDescription(event.target.value)}
                  rows="5"
                  value={longDescription}
                />
              </label>
              <button
                className="primary-button"
                disabled={
                  isCreatingDemand
                  || !selectedDemandComponent
                  || !shortDescription.trim()
                  || (demandTrigger === 'failure' && !selectedDemandComponentFails)
                }
                type="submit"
              >
                {isCreatingDemand ? 'Creating…' : 'Create demand'}
              </button>
            </form>
            {demandMessage && (
              <p className="success-message" role="status">
                {demandMessage}{' '}
                <Link to={`/demands/${demandNotice.demandId}`}>View demand</Link>
              </p>
            )}
          </section>
        </>
      )}
    </>
  )
}

export default RevisionPage
