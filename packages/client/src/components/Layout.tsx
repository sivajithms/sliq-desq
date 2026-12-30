import { Link, NavLink, Outlet } from 'react-router-dom';
import { RoleBadge } from './Badges';
import { useAuth } from '../features/auth/AuthContext';

export function Layout() {
  const { session, socketConnected, slaAlerts, dismissSlaAlert, logout } = useAuth();
  if (!session) {
    return null;
  }

  return (
    <>
      <header className="topbar">
        <div className="topbar-left">
          <Link to="/tickets" className="brand">
            SliqDesk
          </Link>
          <span className="brand-org">{session.organization.name}</span>
          <nav className="row" aria-label="Main navigation">
            <NavLink
              to="/tickets"
              className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
            >
              Tickets
            </NavLink>
            {session.user.role === 'admin' && (
              <NavLink
                to="/members"
                className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
              >
                Members
              </NavLink>
            )}
          </nav>
        </div>

        <div className="topbar-right">
          <span
            className={`badge ${socketConnected ? 'badge-conn-ok' : 'badge-conn-off'}`}
          >
            {socketConnected ? 'Live' : 'Reconnecting'}
          </span>
          <span className="muted">{session.user.name}</span>
          <RoleBadge role={session.user.role} />
          <button type="button" className="btn btn-sm" onClick={() => void logout()}>
            Log out
          </button>
        </div>
      </header>

      <main className="container">
        {slaAlerts.map((alert) => (
          <div key={alert.ticketId} className="alert alert-sla" role="alert">
            <span>
              <strong>SLA Overdue:</strong>{' '}
              <Link to={`/tickets/${alert.ticketId}`}>{alert.title}</Link> (
              {alert.priority})
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => dismissSlaAlert(alert.ticketId)}
            >
              Dismiss
            </button>
          </div>
        ))}
        <Outlet />
      </main>
    </>
  );
}
