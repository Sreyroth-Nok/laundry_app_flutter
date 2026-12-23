import { Navigate } from 'react-router'
import { useUser } from '../auth/context'
import { homePath } from '../auth/roles'

/** "/" -> the right dashboard for the role. */
export function HomeRedirect() {
  const user = useUser()
  return <Navigate to={homePath(user.role)} replace />
}
