import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom'
import { Header } from './components/organisms/Header'
import { CandidateDetailPage } from './pages/CandidateDetailPage'
import { CandidatesPage } from './pages/CandidatesPage'
import { ComparePage } from './pages/ComparePage'
import { HomePage } from './pages/HomePage'
import { HowItWorksPage } from './pages/HowItWorksPage'
import { SourcesPage } from './pages/SourcesPage'
import { ChatPage } from './pages/ChatPage'
import { PartiesPage, PartyDetailPage } from './pages/PartiesPage'
import './App.css'
import './Phase4.css'

function App() {
  return <BrowserRouter><div className="app-shell"><Header /><Routes>
    <Route path="/" element={<HomePage />} />
    <Route path="/candidatos" element={<CandidatesPage />} />
    <Route path="/candidatos/:id" element={<CandidateDetailPage />} />
    <Route path="/comparar" element={<ComparePage />} />
    <Route path="/como-funciona" element={<HowItWorksPage />} />
    <Route path="/partidos" element={<PartiesPage />} />
    <Route path="/partidos/:id" element={<PartyDetailPage />} />
    <Route path="/fuentes" element={<SourcesPage />} />
    <Route path="/consultas" element={<ChatPage />} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes><footer className="site-footer"><span>Prisma Electoral · Simulación académica</span><Link to="/como-funciona">Cómo funciona</Link></footer></div></BrowserRouter>
}

export default App
