import { useId } from 'react'

function RevisionNumberInput({ label, onChange, placeholder, revisions, value }) {
  const generatedId = useId().replaceAll(':', '')
  const listId = `revision-options-${generatedId}`

  return (
    <label className="analysis-field">
      {label}
      <input
        autoComplete="off"
        inputMode="numeric"
        list={listId}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        type="text"
        value={value}
      />
      <datalist id={listId}>
        {revisions.map((revision) => (
          <option
            key={revision.id}
            label={`Revision ${revision.seq_number}`}
            value={revision.seq_number}
          />
        ))}
      </datalist>
    </label>
  )
}

export default RevisionNumberInput
