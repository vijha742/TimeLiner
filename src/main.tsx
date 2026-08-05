import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import AppV2 from './AppV2.tsx'
import AppV3 from './AppV3.tsx'
import AppV4 from './AppV4.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/v1" element={<App />} />
        <Route path="/v2" element={<AppV2 />} />
        <Route path="/v3" element={<AppV3 />} />
        <Route path="/v4" element={<AppV4 />} />
        <Route path="/" element={<Navigate to="/v1" replace />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
