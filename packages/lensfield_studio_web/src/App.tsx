import { QueryClientProvider } from '@tanstack/react-query'
import SessionGate from './features/auth/SessionGate'
import { sessions } from './features/auth/session'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import Layout from './components/Layout'
import Charts from './pages/Charts'
import Home from './pages/Home'
import DataManagement from './pages/DataManagement'
import TradeRecords from './pages/TradeRecords'
import OpeningLots from './pages/OpeningLots'
import ReviewJournal from './pages/ReviewJournal'
import OpportunityScan from './pages/OpportunityScan'

export default function App() {
  return (
    <QueryClientProvider client={sessions}>
      <BrowserRouter>
        <SessionGate>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/" element={<Home />} />
              <Route path="/charts" element={<Charts />} />
              <Route path="/data" element={<DataManagement />} />
              <Route path="/trade-records" element={<TradeRecords />} />
              <Route path="/review-journal" element={<ReviewJournal />} />
              <Route path="/opening-lots" element={<OpeningLots />} />
            </Route>
            <Route path="/opportunity-scan" element={<OpportunityScan />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </SessionGate>
      </BrowserRouter>
    </QueryClientProvider>
  )
}
