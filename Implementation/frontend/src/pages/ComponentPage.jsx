import { lazy, Suspense, useEffect, useId, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getComponentAnalysis } from '../api/projects.js'
import ErrorMessage from '../components/ErrorMessage.jsx'
import PageHeader from '../components/PageHeader.jsx'
import RevisionNumberInput from '../components/RevisionNumberInput.jsx'
import { getRevisionsWithComponentData } from '../utils/revisions.js'

const PeakTrendChart = lazy(() => import('../components/AnalysisCharts.jsx')
  .then((module) => ({ default: module.PeakTrendChart })))
const ResponseComparisonChart = lazy(() => import('../components/AnalysisCharts.jsx')
  .then((module) => ({ default: module.ResponseComparisonChart })))
const FrequencyTrendChart = lazy(() => import('../components/AnalysisCharts.jsx')
  .then((module) => ({ default: module.FrequencyTrendChart })))

const EMPTY_REVISIONS = []

function ChartLoadingState() {
  return (
    <div
      aria-label="Loading chart"
      className="analysis-chart"
      role="status"
    />
  )
}

function getRevisionRange(revisions, startNumber, endNumber, projectName) {
  const firstSequence = revisions[0]?.revision.seq_number
  const lastSequence = revisions[revisions.length - 1]?.revision.seq_number
  const startRevision = revisions.find(
    (entry) => String(entry.revision.seq_number) === startNumber,
  )
  const endRevision = revisions.find(
    (entry) => String(entry.revision.seq_number) === endNumber,
  )
  const startSequence = startRevision?.revision.seq_number ?? firstSequence
  const endSequence = endRevision?.revision.seq_number ?? lastSequence
  const hasInvalidInput = (startNumber && !startRevision) || (endNumber && !endRevision)
  const error = hasInvalidInput
    ? `Choose available revision numbers from ${projectName}.`
    : startSequence > endSequence
      ? 'The start revision must not be later than the end revision.'
      : ''

  return {
    error,
    startSequence,
    endSequence,
    revisions: error
      ? []
      : revisions.filter(({ revision }) => (
        revision.seq_number >= startSequence && revision.seq_number <= endSequence
      )),
  }
}

function ComponentPage() {
  const { projectId, componentId } = useParams()
  const frequencyListId = `frequency-options-${useId().replaceAll(':', '')}`
  const [storedAnalysis, setStoredAnalysis] = useState(null)
  const [loadedComponentId, setLoadedComponentId] = useState(null)
  const [pageIssue, setPageIssue] = useState({
    componentId: null,
    projectId: null,
    message: '',
  })
  const [firstRevisionNumber, setFirstRevisionNumber] = useState('')
  const [secondRevisionNumber, setSecondRevisionNumber] = useState('')
  const [selectedFrequency, setSelectedFrequency] = useState('')
  const [startPeakRevision, setStartPeakRevision] = useState('')
  const [endPeakRevision, setEndPeakRevision] = useState('')
  const [startFrequencyRevision, setStartFrequencyRevision] = useState('')
  const [endFrequencyRevision, setEndFrequencyRevision] = useState('')

  const currentComponentId = Number(componentId)
  const isLoading = loadedComponentId !== currentComponentId
  const analysis = loadedComponentId === currentComponentId
    && storedAnalysis?.project.id === Number(projectId)
    ? storedAnalysis
    : null
  const error = pageIssue.componentId === currentComponentId
    && pageIssue.projectId === Number(projectId)
    ? pageIssue.message
    : ''

  useEffect(() => {
    let isCurrent = true
    getComponentAnalysis(componentId)
      .then((response) => {
        if (Number(projectId) !== response.project.id) {
          throw new Error('This component does not belong to the requested project.')
        }
        if (isCurrent) {
          setStoredAnalysis(response)
          setLoadedComponentId(currentComponentId)
          setPageIssue({
            componentId: currentComponentId,
            projectId: Number(projectId),
            message: '',
          })
        }
      })
      .catch((loadError) => {
        if (isCurrent) {
          setPageIssue({
            componentId: currentComponentId,
            projectId: Number(projectId),
            message: loadError.message,
          })
          setLoadedComponentId(currentComponentId)
        }
      })
    return () => {
      isCurrent = false
    }
  }, [componentId, currentComponentId, projectId])

  const revisions = useMemo(
    () => [...(analysis?.revisions ?? EMPTY_REVISIONS)].sort(
      (left, right) => left.revision.seq_number - right.revision.seq_number,
    ),
    [analysis],
  )
  const comparisonRevisions = useMemo(
    () => getRevisionsWithComponentData(revisions),
    [revisions],
  )
  const availableFrequencies = useMemo(
    () => [...new Set(revisions.flatMap((entry) => (
      entry.data_points.map((point) => point.freq)
    )))].sort((left, right) => left - right),
    [revisions],
  )
  const frequencyValue = selectedFrequency
  const hasAvailableFrequency = Boolean(frequencyValue)
    && availableFrequencies.includes(Number(frequencyValue))
  const firstRevision = firstRevisionNumber !== secondRevisionNumber
    ? comparisonRevisions.find(
      (entry) => String(entry.revision.seq_number) === firstRevisionNumber,
    )
    : null
  const secondRevision = firstRevisionNumber !== secondRevisionNumber
    ? comparisonRevisions.find(
      (entry) => String(entry.revision.seq_number) === secondRevisionNumber,
    )
    : null
  const peakRange = getRevisionRange(
    revisions,
    startPeakRevision,
    endPeakRevision,
    analysis?.project.name ?? 'this project',
  )
  const frequencyRange = getRevisionRange(
    revisions,
    startFrequencyRevision,
    endFrequencyRevision,
    analysis?.project.name ?? 'this project',
  )
  const peakTrend = peakRange.revisions.map(({ revision, result }) => ({
    revision: revision.seq_number,
    peak_magnitude: result?.peak_magnitude ?? null,
    peak_freq: result?.peak_freq ?? null,
    result: result?.result ?? null,
  }))
  const frequencyTrend = frequencyRange.revisions.map(({ revision, data_points: points }) => ({
    revision: revision.seq_number,
    magnitude: frequencyValue
      ? points.find((point) => point.freq === Number(frequencyValue))?.magnitude ?? null
      : null,
  }))

  if (isLoading) return <p className="domain-empty">Loading component analysis…</p>

  return (
    <>
      <PageHeader
        description="Track this component’s pass/fail peaks and compare its frequency response across revisions."
        eyebrow={analysis
          ? `${analysis.project.name} · COMPONENT`
          : 'COMPONENT'}
        title={analysis?.component.name ?? 'Component'}
      >
        {analysis && (
          <Link className="text-button page-header-link" to={`/projects/${analysis.project.id}`}>
            Back to {analysis.project.name}
          </Link>
        )}
      </PageHeader>

      <ErrorMessage>{error}</ErrorMessage>
      {analysis && (
        <>
          <section className="component-context context-banner">
            <div>
              <span>Project</span>
              <Link to={`/projects/${analysis.project.id}`}>{analysis.project.name}</Link>
            </div>
            <div className="open-demand-summary">
              <strong>{analysis.unresolved_demand_count}</strong>
              <span>unresolved demands</span>
              <Link
                className="small-button"
                to={`/demands?projectId=${analysis.project.id}&componentId=${analysis.component.id}`}
              >
                View component demands
              </Link>
            </div>
          </section>

          <section className="workspace analysis-section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">{analysis.project.name} · {analysis.component.name}</p>
                <h2>Peak magnitude by revision</h2>
              </div>
              <span className="analysis-rule">Pass limit: 15 mm</span>
            </div>
            <div className="analysis-section-body">
              <div className="analysis-controls">
                <RevisionNumberInput
                  label="Start at revision"
                  onChange={setStartPeakRevision}
                  placeholder="Earliest by default"
                  revisions={revisions.map((entry) => entry.revision)}
                  value={startPeakRevision}
                />
                <RevisionNumberInput
                  label="End at revision"
                  onChange={setEndPeakRevision}
                  placeholder="Latest by default"
                  revisions={revisions.map((entry) => entry.revision)}
                  value={endPeakRevision}
                />
              </div>
              {peakRange.error ? (
                <p className="domain-empty" role="status">{peakRange.error}</p>
              ) : (
                <>
                  {peakRange.startSequence !== undefined && (
                    <p className="comparison-context">
                      {analysis.project.name} · {analysis.component.name} · Revisions{' '}
                      {peakRange.startSequence}–{peakRange.endSequence}
                    </p>
                  )}
                  <Suspense fallback={<ChartLoadingState />}>
                    <PeakTrendChart
                      data={peakTrend}
                      endRevision={peakRange.endSequence}
                      startRevision={peakRange.startSequence}
                    />
                  </Suspense>
                </>
              )}
            </div>
          </section>

          <section className="workspace analysis-section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">{analysis.project.name} · {analysis.component.name}</p>
                <h2>Compare two revisions</h2>
              </div>
            </div>
            <div className="analysis-section-body">
              <div className="analysis-controls">
                <RevisionNumberInput
                  label="First revision"
                  onChange={setFirstRevisionNumber}
                  revisions={comparisonRevisions
                    .filter((entry) => String(entry.revision.seq_number) !== secondRevisionNumber)
                    .map((entry) => entry.revision)}
                  value={firstRevisionNumber}
                />
                <RevisionNumberInput
                  label="Second revision"
                  onChange={setSecondRevisionNumber}
                  revisions={comparisonRevisions
                    .filter((entry) => String(entry.revision.seq_number) !== firstRevisionNumber)
                    .map((entry) => entry.revision)}
                  value={secondRevisionNumber}
                />
              </div>
              {firstRevision && secondRevision ? (
                <>
                  <p className="comparison-context">
                    Comparing {analysis.project.name}, Revision {firstRevision.revision.seq_number}
                    {' '}with Revision {secondRevision.revision.seq_number} · {analysis.component.name}
                  </p>
                  <Suspense fallback={<ChartLoadingState />}>
                    <ResponseComparisonChart
                      comparisonLabel={`Revision ${secondRevision.revision.seq_number}`}
                      comparisonPoints={secondRevision.data_points}
                      primaryLabel={`Revision ${firstRevision.revision.seq_number}`}
                      primaryPoints={firstRevision.data_points}
                      showPassLimit
                    />
                  </Suspense>
                </>
              ) : (
                <p className="domain-empty">
                  {firstRevisionNumber && firstRevisionNumber === secondRevisionNumber
                    ? 'Choose two different revisions.'
                    : `Choose two available revision numbers from ${analysis.project.name}.`}
                </p>
              )}
            </div>
          </section>

          <section className="workspace analysis-section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">{analysis.project.name} · {analysis.component.name}</p>
                <h2>Frequency evolution</h2>
              </div>
            </div>
            <div className="analysis-section-body">
              {availableFrequencies.length === 0 ? (
                <p className="domain-empty">No frequency measurements are available.</p>
              ) : (
                <>
                  <div className="analysis-controls">
                    <RevisionNumberInput
                      label="Start at revision"
                      onChange={setStartFrequencyRevision}
                      placeholder="Earliest by default"
                      revisions={revisions.map((entry) => entry.revision)}
                      value={startFrequencyRevision}
                    />
                    <RevisionNumberInput
                      label="End at revision"
                      onChange={setEndFrequencyRevision}
                      placeholder="Latest by default"
                      revisions={revisions.map((entry) => entry.revision)}
                      value={endFrequencyRevision}
                    />
                    <label className="analysis-field frequency-picker">
                      Frequency (Hz)
                      <input
                        autoComplete="off"
                        inputMode="decimal"
                        list={frequencyListId}
                        onChange={(event) => setSelectedFrequency(event.target.value)}
                        placeholder="Type or choose a frequency"
                        type="text"
                        value={frequencyValue}
                      />
                      <datalist id={frequencyListId}>
                        {availableFrequencies.map((frequency) => (
                          <option
                            key={frequency}
                            label={`${frequency} Hz`}
                            value={frequency}
                          />
                        ))}
                      </datalist>
                    </label>
                  </div>
                  <p className="info-note">
                    Not all revisions contain the same frequencies or components, so some gaps in
                    the available measurements are expected.
                  </p>
                  {frequencyRange.error ? (
                    <p className="domain-empty" role="status">{frequencyRange.error}</p>
                  ) : !frequencyValue ? (
                    <p className="domain-empty" role="status">
                      Choose a frequency to display the chart.
                    </p>
                  ) : !hasAvailableFrequency ? (
                    <p className="domain-empty" role="status">
                      Enter or choose a frequency from the available suggestions.
                    </p>
                  ) : (
                    <>
                      <p className="comparison-context">
                        {analysis.project.name} · {analysis.component.name} · {frequencyValue} Hz
                        {' '}· Revisions {frequencyRange.startSequence}–{frequencyRange.endSequence}
                      </p>
                      <Suspense fallback={<ChartLoadingState />}>
                        <FrequencyTrendChart data={frequencyTrend} />
                      </Suspense>
                    </>
                  )}
                </>
              )}
            </div>
          </section>
        </>
      )}
    </>
  )
}

export default ComponentPage
