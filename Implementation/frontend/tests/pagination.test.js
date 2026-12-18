import assert from 'node:assert/strict'
import test from 'node:test'
import { getPageItems, getTotalPages } from '../src/utils/pagination.js'

test('pagination creates another page after one full page of results', () => {
  assert.equal(getTotalPages(10), 1)
  assert.equal(getTotalPages(11), 2)
})

test('pagination returns only the records for the selected page', () => {
  const records = Array.from({ length: 11 }, (_, index) => index + 1)

  assert.deepEqual(getPageItems(records, 1), records.slice(0, 10))
  assert.deepEqual(getPageItems(records, 2), [11])
})
