import assert from 'node:assert/strict'
import test from 'node:test'
import { groupIngestionFiles } from '../src/utils/ingestionFiles.js'

const sampleFiles = [
  { path: 'a.csv', status: 'new' },
  { path: 'b.csv', status: 'changed' },
  { path: 'c.csv', status: 'unchanged' },
  { path: 'd.csv', status: 'failed' },
]

test('default ingestion file grouping hides unchanged files', () => {
  const groups = groupIngestionFiles(sampleFiles, 'changes')

  assert.deepEqual(groups.map((group) => group.status), ['new', 'changed', 'failed'])
  assert.equal(groups.reduce((count, group) => count + group.files.length, 0), 3)
})

test('ingestion file status filter isolates changed files', () => {
  const groups = groupIngestionFiles(sampleFiles, 'changed')

  assert.deepEqual(groups.map((group) => group.status), ['changed'])
  assert.deepEqual(groups[0].files, [sampleFiles[1]])
})

test('all ingestion file statuses can be shown together', () => {
  const groups = groupIngestionFiles(sampleFiles, 'all')

  assert.deepEqual(groups.map((group) => group.status), [
    'new',
    'changed',
    'failed',
    'unchanged',
  ])
})
