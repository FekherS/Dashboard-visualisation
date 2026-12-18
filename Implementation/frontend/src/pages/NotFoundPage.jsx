import { Link } from 'react-router-dom'

function NotFoundPage() {
  return (
    <section className="not-found">
      <p className="eyebrow">PAGE NOT FOUND</p>
      <h1>This page isn’t here.</h1>
      <p className="page-description">The address may be outdated or incorrect.</p>
      <Link className="primary-button link-button" to="/">Back to dashboard</Link>
    </section>
  )
}

export default NotFoundPage
