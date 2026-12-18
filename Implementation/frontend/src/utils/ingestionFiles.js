export const INGESTION_FILE_STATUSES = [
  { value: 'new', label: 'New' },
  { value: 'changed', label: 'Changed' },
  { value: 'failed', label: 'Failed' },
  { value: 'unchanged', label: 'Unchanged' },
]

export const INGESTION_FILE_FILTERS = [
  { value: 'changes', label: 'New, changed, and failed' },
  { value: 'all', label: 'All statuses' },
  ...INGESTION_FILE_STATUSES,
]

export function groupIngestionFiles(files, filter) {
  const statuses = filter === 'all'
    ? INGESTION_FILE_STATUSES.map(({ value }) => value)
    : filter === 'changes'
      ? ['new', 'changed', 'failed']
      : [filter]

  return statuses
    .map((status) => ({
      status,
      label: INGESTION_FILE_STATUSES.find((entry) => entry.value === status)?.label ?? status,
      files: files.filter((file) => file.status === status),
    }))
    .filter((group) => group.files.length > 0)
}
