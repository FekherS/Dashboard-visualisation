import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import AppShell from './components/AppShell.jsx'
import ComponentPage from './pages/ComponentPage.jsx'
import DemandDetailPage from './pages/DemandDetailPage.jsx'
import DemandsPage from './pages/DemandsPage.jsx'
import LogsPage from './pages/LogsPage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import ProjectsPage from './pages/ProjectsPage.jsx'
import ProjectDetailPage from './pages/ProjectDetailPage.jsx'
import RevisionPage from './pages/RevisionPage.jsx'

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Navigate replace to="/projects" />} />
          <Route path="projects" element={<ProjectsPage />} />
          <Route path="projects/:projectId" element={<ProjectDetailPage />} />
          <Route
            path="projects/:projectId/components/:componentId"
            element={<ComponentPage />}
          />
          <Route
            path="projects/:projectId/revisions/:revisionId"
            element={<RevisionPage />}
          />
          <Route path="demands" element={<DemandsPage />} />
          <Route path="demands/:demandId" element={<DemandDetailPage />} />
          <Route path="logs" element={<LogsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}

export default App
