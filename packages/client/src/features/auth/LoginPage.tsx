import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/httpClient';
import { useAuth } from './AuthContext';

export function LoginPage() {
  const { login, revokedMessage, clearRevokedMessage } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    clearRevokedMessage();
    setSubmitting(true);
    try {
      await login({ email, password });
      navigate('/tickets');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to log in');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="card">
        <h1 style={{ marginTop: 0 }}>Log in to SliqDesk</h1>
        <p className="muted">Multi-tenant support desk for your team.</p>

        {revokedMessage && <div className="alert alert-error">{revokedMessage}</div>}
        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="field">
            <label htmlFor="login-email">Email</label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="login-password">Password</label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%' }}
            disabled={submitting}
          >
            {submitting ? 'Logging in...' : 'Log in'}
          </button>
        </form>

        <p className="muted" style={{ marginBottom: 0, marginTop: '1rem' }}>
          Need a new organization? <Link to="/signup">Sign up</Link>
        </p>
      </div>
    </div>
  );
}
