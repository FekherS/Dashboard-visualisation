export function mergeFrequencyResponses(primaryPoints, comparisonPoints) {
  const primaryByFrequency = new Map(
    primaryPoints.map((point) => [point.freq, point.magnitude]),
  )
  const comparisonByFrequency = new Map(
    comparisonPoints.map((point) => [point.freq, point.magnitude]),
  )
  const frequencies = new Set([
    ...primaryByFrequency.keys(),
    ...comparisonByFrequency.keys(),
  ])

  return [...frequencies]
    .sort((left, right) => left - right)
    .map((frequency) => ({
      frequency,
      primary: primaryByFrequency.get(frequency) ?? null,
      comparison: comparisonByFrequency.get(frequency) ?? null,
    }))
}
