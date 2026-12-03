import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom'
import ApiDocumentation from './pages/ApiDocumentation'

function LegacyApiDocsRedirect() {
  const { slug } = useParams()
  return <Navigate to={slug ? `/${slug}` : '/introduction'} replace />
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/introduction" replace />} />
        <Route path="/api-docs" element={<Navigate to="/introduction" replace />} />
        <Route path="/api-docs/:slug" element={<LegacyApiDocsRedirect />} />
        <Route path="/:slug" element={<ApiDocumentation />} />
        <Route path="*" element={<Navigate to="/introduction" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
