import { BrowserRouter, Routes, Route, NavLink } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import Home from './pages/Home'
import LiveTranslation from './pages/LiveTranslation'
import MassTranslation from './pages/MassTranslation'
import Settings from './pages/Settings'

const queryClient = new QueryClient()

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <nav style={{ padding: '0.75rem 2rem', borderBottom: '1px solid #e0e0e0', display: 'flex', gap: '1.5rem', alignItems: 'center', background: '#fff' }}>
          <span style={{ fontWeight: 700, fontSize: 18, color: '#1a1a2e' }}>po-aibo</span>
          <NavLink to="/" style={({ isActive }) => ({ color: isActive ? '#2196f3' : '#555', textDecoration: 'none' })}>Home</NavLink>
          <NavLink to="/settings" style={({ isActive }) => ({ color: isActive ? '#2196f3' : '#555', textDecoration: 'none' })}>Settings</NavLink>
        </nav>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/live/:filename" element={<LiveTranslation />} />
          <Route path="/mass/:filename" element={<MassTranslation />} />
          <Route path="/settings" element={<Settings />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  )
}
