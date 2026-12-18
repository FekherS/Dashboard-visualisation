function StatusBadge({ status }) {
  const label = status === 'connected' ? 'Connected' : status

  return (
    <span className={`connection ${status === 'connected' ? 'is-online' : ''}`}>
      <span aria-hidden="true" className="status-dot" />
      API {label}
    </span>
  )
}

export default StatusBadge
