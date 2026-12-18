import { useEffect, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { getHealth } from '../api/health.js'
import StatusBadge from './StatusBadge.jsx'

function AppShell() {
  const [apiStatus, setApiStatus] = useState('checking')

  useEffect(() => {
    let isCurrent = true

    getHealth()
      .then((health) => {
        if (isCurrent) {
          setApiStatus(health.database)
        }
      })
      .catch(() => {
        if (isCurrent) {
          setApiStatus('unavailable')
        }
      })

    return () => {
      isCurrent = false
    }
  }, [])

  return (
    <div className="app-shell">
      <header className="topbar">
        <NavLink className="brand" to="/projects">
          <span aria-hidden="true" className="brand-mark">E</span>
          <span>Engineering Dashboard</span>
        </NavLink>
        <StatusBadge status={apiStatus} />
      </header>

      <div className="content-layout">
        <aside aria-label="Main navigation" className="sidebar">
          <p className="nav-label">WORKSPACE</p>
          <nav className="main-nav">
            <NavLink className="nav-link" to="/projects">
              <span aria-hidden="true" className="nav-icon">01</span>
              Projects
            </NavLink>
            <NavLink className="nav-link" to="/demands">
              <span aria-hidden="true" className="nav-icon">02</span>
              Demands
            </NavLink>
            <NavLink className="nav-link" to="/logs">
              <span aria-hidden="true" className="nav-icon">03</span>
              Activity log
            </NavLink>
          </nav>
          <div className="sidebar-note">
            <span className="note-mark">i</span>
            <p>Imported results and engineering follow-up stay linked to their project context.</p>
          </div>
        </aside>

        <main className="main-content">
          <Outlet />
          <footer className="page-footer">
            <span>Engineering data workspace</span>
            <span>React · FastAPI · SQLite</span>
          </footer>
        </main>
      </div>
    </div>
  )
}

export default AppShell
