import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import {
  getDemand,
  getDemands,
  refreshDemandHistory,
} from '../src/api/demands.js'
import { runIngestion } from '../src/api/ingestion.js'
import { getLogs } from '../src/api/logs.js'
import { getRevisionAnalysis, setProjectArchived } from '../src/api/projects.js'

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
})

test('runIngestion sends the single write action to the API', async () => {
  const report = { new: 2, changed: 1, unchanged: 0, failed: 0 }
  globalThis.fetch = async (path, options) => {
    assert.equal(path, '/api/ingest')
    assert.equal(options.method, 'POST')
    assert.equal(options.body, undefined)
    return new Response(JSON.stringify(report), {
      headers: { 'Content-Type': 'application/json' },
    })
  }

  assert.deepEqual(await runIngestion(), report)
})

test('getDemands encodes status, component, and project filters', async () => {
  const demands = [{ id: 8, status: 'In Progress' }]
  globalThis.fetch = async (path) => {
    assert.equal(
      path,
      '/api/demands?status=In+Progress&component_id=4&project_id=2',
    )
    return new Response(JSON.stringify(demands), {
      headers: { 'Content-Type': 'application/json' },
    })
  }

  assert.deepEqual(
    await getDemands({ status: 'In Progress', componentId: 4, projectId: 2 }),
    demands,
  )
})

test('getDemands supports the not-closed status group', async () => {
  globalThis.fetch = async (path) => {
    assert.equal(path, '/api/demands?status=not_closed')
    return new Response(JSON.stringify([]), {
      headers: { 'Content-Type': 'application/json' },
    })
  }

  assert.deepEqual(await getDemands({ status: 'not_closed' }), [])
})

test('getLogs encodes API and action filters', async () => {
  const result = { entries: [], total: 0, apis: [], actions: [] }
  globalThis.fetch = async (path) => {
    assert.equal(
      path,
      '/api/logs?api=%2Fapi%2Fingest&action=file.failed&limit=100&offset=0',
    )
    return new Response(JSON.stringify(result), {
      headers: { 'Content-Type': 'application/json' },
    })
  }

  assert.deepEqual(await getLogs({ api: '/api/ingest', action: 'file.failed' }), result)
})

test('getDemand reads the selected demand detail', async () => {
  const demand = { id: 8, short_description: 'Inspect bracket response' }
  globalThis.fetch = async (path) => {
    assert.equal(path, '/api/demands/8')
    return new Response(JSON.stringify(demand), {
      headers: { 'Content-Type': 'application/json' },
    })
  }

  assert.deepEqual(await getDemand(8), demand)
})

test('refreshDemandHistory requests server-side reconciliation', async () => {
  const refreshed = { history: [], added_count: 1, updated_count: 2 }
  globalThis.fetch = async (path, options) => {
    assert.equal(path, '/api/demands/8/history/refresh')
    assert.equal(options.method, 'POST')
    assert.equal(options.body, undefined)
    return new Response(JSON.stringify(refreshed), {
      headers: { 'Content-Type': 'application/json' },
    })
  }

  assert.deepEqual(await refreshDemandHistory(8), refreshed)
})

test('revision comparison requests carry a secondary revision id', async () => {
  const analysis = { primary: { revision: { id: 1 } }, comparison: null }
  globalThis.fetch = async (path) => {
    assert.equal(path, '/api/revisions/1/analysis?compare_to=3')
    return new Response(JSON.stringify(analysis), {
      headers: { 'Content-Type': 'application/json' },
    })
  }

  assert.deepEqual(await getRevisionAnalysis(1, 3), analysis)
})

test('project archive action only updates the archived flag', async () => {
  const project = { id: 4, name: 'Program A', archived: true }
  globalThis.fetch = async (path, options) => {
    assert.equal(path, '/api/projects/4/archive')
    assert.equal(options.method, 'PATCH')
    assert.deepEqual(JSON.parse(options.body), { archived: true })
    return new Response(JSON.stringify(project), {
      headers: { 'Content-Type': 'application/json' },
    })
  }

  assert.deepEqual(await setProjectArchived(4, true), project)
})

test('API errors include the server detail', async () => {
  globalThis.fetch = async () => new Response(
    JSON.stringify({ detail: 'Input directory is unavailable' }),
    { status: 503, headers: { 'Content-Type': 'application/json' } },
  )

  await assert.rejects(runIngestion(), { message: 'Input directory is unavailable' })
})
