import assert from 'node:assert/strict'
import test from 'node:test'
import {
  filterRevisionsByBounds,
  getRevisionsWithComponentData,
} from '../src/utils/revisions.js'

test('component comparison revisions exclude revisions without component data', () => {
  const revisions = [
    { revision: { seq_number: 1 }, result: { result: 'pass' } },
    { revision: { seq_number: 2 }, result: null },
    { revision: { seq_number: 3 }, result: { result: 'fail' } },
  ]

  assert.deepEqual(
    getRevisionsWithComponentData(revisions).map(({ revision }) => revision.seq_number),
    [1, 3],
  )
})

test('revision bounds include revisions equal to either bound', () => {
  const revisions = [1, 2, 3, 4, 5].map((seq_number) => ({ seq_number }))

  assert.deepEqual(
    filterRevisionsByBounds(revisions, '2', '4').map(({ seq_number }) => seq_number),
    [2, 3, 4],
  )
})
