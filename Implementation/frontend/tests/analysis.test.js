import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mergeFrequencyResponses } from '../src/utils/analysis.js'

test('frequency response overlay retains samples unique to either revision', () => {
  assert.deepEqual(
    mergeFrequencyResponses(
      [{ freq: 5, magnitude: 2 }, { freq: 50, magnitude: 10 }],
      [{ freq: 5, magnitude: 3 }, { freq: 75, magnitude: 14 }],
    ),
    [
      { frequency: 5, primary: 2, comparison: 3 },
      { frequency: 50, primary: 10, comparison: null },
      { frequency: 75, primary: null, comparison: 14 },
    ],
  )
})
