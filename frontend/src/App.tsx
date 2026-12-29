import { Navigate, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import { EditorProvider } from './components/EntityEditor'
import Sphere from './components/Sphere'
import UpdatePrompt from './components/UpdatePrompt'
import WakingNotice from './components/WakingNotice'
import { AppProvider, ToastProvider, useApp } from './lib/store'
import Login from './pages/Login'
import Overview from './pages/Overview'
import Reminders from './pages/Reminders'
import Payments from './pages/Payments'
import Purchases from './pages/Purchases'
import Tasks from './pages/Tasks'
import Appointments from './pages/Appointments'
import Assistant from './pages/Assistant'
import HistoryPage from './pages/History'
import SettingsPage from './pages/Settings'

function Gate() {
  const { user, loading } = useApp()
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Sphere state="normal" size={120} float />
      </div>
    )
  }
  if (!user) {
    return (
      <Routes>
        <Route path="*" element={<Login />} />
      </Routes>
    )
  }
  return (
    <EditorProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Overview />} />
          <Route path="lembretes" element={<Reminders />} />
          <Route path="pagamentos" element={<Payments />} />
          <Route path="parceladas" element={<Purchases />} />
          <Route path="tarefas" element={<Tasks />} />
          <Route path="compromissos" element={<Appointments />} />
          <Route path="assistente" element={<Assistant />} />
          <Route path="historico" element={<HistoryPage />} />
          <Route path="configuracoes" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </EditorProvider>
  )
}

export default function App() {
  return (
    <ToastProvider>
      <AppProvider>
        <Gate />
      </AppProvider>
      <WakingNotice />
      <UpdatePrompt />
    </ToastProvider>
  )
}
