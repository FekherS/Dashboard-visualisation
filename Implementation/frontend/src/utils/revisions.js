export function getRevisionsWithComponentData(revisions) {
  return revisions.filter((entry) => entry.result !== null)
}

export function filterRevisionsByBounds(revisions, minimumNumber, maximumNumber) {
  return revisions.filter(({ seq_number: sequenceNumber }) => (
    (minimumNumber === '' || sequenceNumber >= Number(minimumNumber))
    && (maximumNumber === '' || sequenceNumber <= Number(maximumNumber))
  ))
}
