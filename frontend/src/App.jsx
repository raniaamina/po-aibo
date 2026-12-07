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
        <nav className="navbar">
          <NavLink to="/" className="navbar-brand">
            <img src="/favicon.svg" alt="" width={20} height={20} />
            <span>po-aibo</span>
          </NavLink>
          <NavLink to="/" end className={({ isActive }) => `navbar-link${isActive ? ' active' : ''}`}>Home</NavLink>
          <NavLink to="/settings" className={({ isActive }) => `navbar-link${isActive ? ' active' : ''}`}>Settings</NavLink>
        </nav>
        <datalist id="po-lang-presets">
          <option value="en">English (en)</option>
          <option value="id">Indonesian (id)</option>
          <option value="ja">Japanese (ja)</option>
          <option value="zh">Chinese (zh)</option>
          <option value="ko">Korean (ko)</option>
          <option value="fr">French (fr)</option>
          <option value="de">German (de)</option>
          <option value="es">Spanish (es)</option>
          <option value="ar">Arabic (ar)</option>
          <option value="nl">Dutch (nl)</option>
        </datalist>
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
