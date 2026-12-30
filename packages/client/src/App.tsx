import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AuthProvider, useAuth } from './features/auth/AuthContext';
import { LoginPage } from './features/auth/LoginPage';
import { SignupPage } from './features/auth/SignupPage';
import { MembersPage } from './features/members/MembersPage';
import { TicketDetailPage } from './features/tickets/TicketDetailPage';
import { TicketsPage } from './features/tickets/TicketsPage';

function AppRoutes() {
  const { session, loading } = useAuth();

  if (loading) {
    return (
      <div className="container">
        <p className="muted">Loading SliqDesk...</p>
      </div>
    );
  }

  return (
    <Routes>
      <Route
        path="/login"
        element={session ? <Navigate to="/tickets" replace /> : <LoginPage />}
      />
      <Route
        path="/signup"
        element={session ? <Navigate to="/tickets" replace /> : <SignupPage />}
      />
      <Route element={session ? <Layout /> : <Navigate to="/login" replace />}>
        <Route path="/tickets" element={<TicketsPage />} />
        <Route path="/tickets/:id" element={<TicketDetailPage />} />
        <Route path="/members" element={<MembersPage />} />
      </Route>
      <Route
        path="*"
        element={<Navigate to={session ? '/tickets' : '/login'} replace />}
      />
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
