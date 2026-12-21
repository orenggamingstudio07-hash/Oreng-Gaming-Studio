import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import ProtectedRoute from './components/ProtectedRoute'
import Dashboard from './pages/Dashboard'
import Login from './pages/Login'
import Operators from './pages/Operators'
import AddOperator from './pages/AddOperator'
import EditOperator from './pages/EditOperator'
import Games from './pages/Games'
import GameAdmins from './pages/GameAdmins'
import AddGame from './pages/AddGame'
import GameDetails from './pages/GameDetails'
import EditGame from './pages/EditGame'
import Sessions from './pages/Sessions'
import SessionDetails from './pages/SessionDetails'
import SessionStats from './pages/SessionStats'
import SessionRoundEvents from './pages/SessionRoundEvents'
import Rounds from './pages/Rounds'
import Players from './pages/Players'
import PlayerHistory from './pages/PlayerHistory'
import Transactions from './pages/Transactions'
import Wallet from './pages/Wallet'
import Revenue from './pages/Revenue'
import OperatorReports from './pages/OperatorReports'
import SettlementReport from './pages/SettlementReport'
import PaidSettlements from './pages/PaidSettlements'
import GameBreakdown from './pages/GameBreakdown'
import Analytics from './pages/Analytics'
import ApiLogs from './pages/ApiLogs'
import ApiDocumentation from './pages/ApiDocumentation'
import AdminUsers from './pages/AdminUsers'
import MfaSettings from './pages/MfaSettings'
import PlatformSettings from './pages/PlatformSettings'

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<Layout />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/operators" element={<Operators />} />
            <Route path="/operators/add" element={<AddOperator />} />
            <Route path="/operators/:id/edit" element={<EditOperator />} />
            <Route path="/games" element={<Games />} />
            <Route path="/games-admin" element={<GameAdmins />} />
            <Route path="/games/add" element={<AddGame />} />
            <Route path="/games/:id/edit" element={<EditGame />} />
            <Route path="/games/:id" element={<GameDetails />} />
            <Route path="/sessions" element={<Sessions />} />
            <Route path="/sessions/stats" element={<SessionStats />} />
            <Route path="/sessions/round-events" element={<SessionRoundEvents />} />
            <Route path="/sessions/:sessionId" element={<SessionDetails />} />
            <Route path="/rounds" element={<Rounds />} />
            <Route path="/players" element={<Players />} />
            <Route path="/players/:playerKey" element={<PlayerHistory />} />
            <Route path="/player-history" element={<PlayerHistory />} />
            <Route path="/transactions" element={<Transactions />} />
            <Route path="/wallet" element={<Wallet />} />
            <Route path="/revenue" element={<Revenue />} />
            <Route path="/operator-reports" element={<OperatorReports />} />
            <Route path="/settlements" element={<SettlementReport />} />
            <Route path="/paid-settlements" element={<PaidSettlements />} />
            <Route path="/game-breakdown" element={<GameBreakdown />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/api-logs" element={<ApiLogs />} />
            <Route path="/api-docs" element={<ApiDocumentation />} />
            <Route path="/api-docs/:slug" element={<ApiDocumentation />} />
            <Route path="/admin-users" element={<AdminUsers />} />
            <Route path="/mfa-settings" element={<MfaSettings />} />
            <Route path="/platform-settings" element={<PlatformSettings />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
