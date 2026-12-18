import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getProjects, setProjectArchived } from '../api/projects.js'
import { runIngestion } from '../api/ingestion.js'
import ErrorMessage from '../components/ErrorMessage.jsx'
import PageHeader from '../components/PageHeader.jsx'
import PaginationControls from '../components/PaginationControls.jsx'
import { getPageItems, getTotalPages, PAGE_SIZE } from '../utils/pagination.js'
import {
  groupIngestionFiles,
  INGESTION_FILE_FILTERS,
} from '../utils/ingestionFiles.js'

function IngestionSummary({ report }) {
  const [fileStatusFilter, setFileStatusFilter] = useState('changes')
  if (!report) return null

  const hasFailures = report.failed > 0
  const fileGroups = groupIngestionFiles(report.files, fileStatusFilter)
  const visibleFileCount = fileGroups.reduce(
    (total, group) => total + group.files.length,
    0,
  )
  const selectedFileFilterLabel = INGESTION_FILE_FILTERS.find(
    ({ value }) => value === fileStatusFilter,
  )?.label

  return (
    <section
      aria-label="Ingestion report"
      className={`ingestion-report ${hasFailures ? 'has-failures' : ''}`}
      role={hasFailures ? 'alert' : 'status'}
    >
      <div className="ingestion-report-heading">
        <div>
          <p className="eyebrow">REFRESH COMPLETE</p>
          <h2>{report.total_files} CSV files checked</h2>
        </div>
        <Link className="small-button" to="/logs">View activity log</Link>
      </div>
      <div className="ingestion-counts">
        <span><strong>{report.new}</strong> new</span>
        <span><strong>{report.changed}</strong> changed</span>
        <span><strong>{report.unchanged}</strong> unchanged</span>
        <span className={hasFailures ? 'count-failed' : ''}>
          <strong>{report.failed}</strong> failed
        </span>
      </div>
      {report.files.length > 0 && (
        <details className="ingestion-files">
          <summary>
            Show file results grouped by status ({selectedFileFilterLabel}; {visibleFileCount} shown)
          </summary>
          <div className="ingestion-file-filter">
            <label>
              Filter by status
              <select
                onChange={(event) => setFileStatusFilter(event.target.value)}
                value={fileStatusFilter}
              >
                {INGESTION_FILE_FILTERS.map(({ value, label }) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <span>{visibleFileCount} of {report.files.length} files</span>
          </div>
          {fileGroups.length === 0 ? (
            <p className="ingestion-files-empty">
              No files match this filter. Choose Unchanged or All statuses to include unchanged files.
            </p>
          ) : fileGroups.map((group) => (
            <section className={`ingestion-file-group ${group.status}`} key={group.status}>
              <h3>{group.label} <span>({group.files.length})</span></h3>
              <ul>
                {group.files.map((file) => (
                  <li
                    className={`ingestion-file ${file.status}`}
                    key={`${file.path}-${file.status}`}
                  >
                    <span className="ingestion-status">{group.label}</span>
                    <span className="ingestion-file-detail">
                      <strong>{file.path}</strong>
                      <span>{file.message}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </details>
      )}
    </section>
  )
}

function ProjectsPage() {
  const [projects, setProjects] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [isIngesting, setIsIngesting] = useState(false)
  const [archivingProjectId, setArchivingProjectId] = useState(null)
  const [error, setError] = useState('')
  const [report, setReport] = useState(null)
  const [projectSearch, setProjectSearch] = useState('')
  const [archiveFilter, setArchiveFilter] = useState('all')
  const [projectPage, setProjectPage] = useState(1)

  const filteredProjects = projects.filter((project) => {
    const matchesSearch = project.name.toLowerCase().includes(projectSearch.trim().toLowerCase())
    const matchesArchive = archiveFilter === 'all'
      || (archiveFilter === 'archived' ? project.archived : !project.archived)
    return matchesSearch && matchesArchive
  })
  const totalProjectPages = getTotalPages(filteredProjects.length)
  const currentProjectPage = Math.min(projectPage, totalProjectPages)
  const visibleProjects = getPageItems(filteredProjects, currentProjectPage)

  function updateProjectSearch(value) {
    setProjectSearch(value)
    setProjectPage(1)
  }

  function updateArchiveFilter(value) {
    setArchiveFilter(value)
    setProjectPage(1)
  }

  async function loadProjects() {
    const records = await getProjects(true)
    setProjects(records)
  }

  useEffect(() => {
    let isCurrent = true
    getProjects(true)
      .then((records) => {
        if (isCurrent) setProjects(records)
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
  }, [])

  async function handleIngest() {
    setIsIngesting(true)
    setError('')
    try {
      setReport(await runIngestion())
      await loadProjects()
    } catch (ingestError) {
      setError(ingestError.message)
    } finally {
      setIsIngesting(false)
    }
  }

  async function handleArchive(project) {
    setArchivingProjectId(project.id)
    setError('')
    try {
      await setProjectArchived(project.id, !project.archived)
      await loadProjects()
    } catch (archiveError) {
      setError(archiveError.message)
    } finally {
      setArchivingProjectId(null)
    }
  }

  return (
    <>
      <PageHeader
        description="Browse imported projects and archive projects that are no longer active. Refresh scans the configured CSV folder."
        eyebrow="ENGINEERING DATA"
        title="Projects"
      >
        <button
          className="primary-button ingest-button"
          disabled={isIngesting}
          onClick={handleIngest}
          type="button"
        >
          {isIngesting ? 'Scanning and importing…' : 'Ingest / refresh'}
        </button>
      </PageHeader>

      <ErrorMessage>{error}</ErrorMessage>
      <IngestionSummary report={report} />

      <section aria-label="Project register" className="workspace project-register">
        <div className="section-heading">
          <div>
            <p className="eyebrow">PROJECT REGISTER</p>
            <h2>All projects</h2>
          </div>
          <span className="record-count">
            {filteredProjects.length} of {projects.length} projects
          </span>
        </div>
        {isLoading ? (
          <p className="domain-empty">Loading projects…</p>
        ) : projects.length === 0 ? (
          <p className="domain-empty">
            No projects have been imported. Use “Ingest / refresh” to scan the input folder.
          </p>
        ) : (
          <>
            <div aria-label="Filter projects" className="list-filters">
              <label>
                Search by name
                <input
                  onChange={(event) => updateProjectSearch(event.target.value)}
                  placeholder="Type a project name"
                  type="search"
                  value={projectSearch}
                />
              </label>
              <label>
                Project status
                <select
                  onChange={(event) => updateArchiveFilter(event.target.value)}
                  value={archiveFilter}
                >
                  <option value="all">All projects</option>
                  <option value="active">Active</option>
                  <option value="archived">Archived</option>
                </select>
              </label>
            </div>
            {filteredProjects.length === 0 ? (
              <p className="domain-empty">No projects match these filters.</p>
            ) : (
              <div className="project-register-list">
                {visibleProjects.map((project) => (
                  <article
                    className={`project-register-row ${project.archived ? 'is-archived' : ''}`}
                    key={project.id}
                  >
                    <div className="project-register-identity">
                      <Link className="project-register-link" to={`/projects/${project.id}`}>
                        {project.name}
                      </Link>
                      {project.archived && <span className="archive-label">Archived</span>}
                    </div>
                    <button
                      className="small-button"
                      disabled={archivingProjectId === project.id}
                      onClick={() => handleArchive(project)}
                      type="button"
                    >
                      {archivingProjectId === project.id
                        ? 'Saving…'
                        : project.archived
                          ? 'Restore project'
                          : 'Archive project'}
                    </button>
                  </article>
                ))}
              </div>
            )}
            <PaginationControls
              currentPage={currentProjectPage}
              label="Projects"
              onPageChange={setProjectPage}
              pageSize={PAGE_SIZE}
              totalItems={filteredProjects.length}
            />
          </>
        )}
      </section>
    </>
  )
}

export default ProjectsPage
