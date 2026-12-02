import { useApp } from './context/AppContext'
import Login from './components/Login'
import Shell from './components/Shell'

export default function App() {
  const { session } = useApp()
  return session ? <Shell /> : <Login />
}
