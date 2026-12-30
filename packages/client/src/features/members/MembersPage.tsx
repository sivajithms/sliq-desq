import { useState, type FormEvent } from 'react';
import { API_ROUTES, ROLES, ROLE_LABELS, type Role } from '@sliqdesk/shared';
import { apiRequest, ApiError } from '../../api/httpClient';
import { useAuth } from '../auth/AuthContext';
import { useMembers } from './useMembers';

export function MembersPage() {
  const { session } = useAuth();
  const { members, loading, error, refresh } = useMembers();
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('agent');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (session?.user.role !== 'admin') {
    return (
      <div className="card">
        <h1>Access denied</h1>
        <p className="muted">Only organization Admins can manage members.</p>
      </div>
    );
  }

  const handleAddMember = async (event: FormEvent) => {
    event.preventDefault();
    setActionError(null);
    setActionSuccess(null);
    setSubmitting(true);
    try {
      await apiRequest(API_ROUTES.MEMBERS.BASE, {
        method: 'POST',
        body: JSON.stringify({ name, email, role, password }),
      });
      setName('');
      setEmail('');
      setPassword('');
      setRole('agent');
      setActionSuccess('Member added. They can log in immediately with that password.');
      await refresh();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to add member');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleChange = async (memberId: string, nextRole: Role) => {
    setActionError(null);
    setActionSuccess(null);
    try {
      await apiRequest(API_ROUTES.MEMBERS.byId(memberId), {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      });
      await refresh();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to change role');
    }
  };

  const handleRemove = async (memberId: string, memberName: string) => {
    setActionError(null);
    setActionSuccess(null);
    try {
      await apiRequest(API_ROUTES.MEMBERS.byId(memberId), { method: 'DELETE' });
      setActionSuccess(`Removed ${memberName} and revoked their active sessions.`);
      await refresh();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to remove member');
    }
  };

  return (
    <>
      <div className="page-header">
        <h1>Organization Members</h1>
      </div>

      {(error || actionError) && (
        <div className="alert alert-error">{actionError ?? error}</div>
      )}
      {actionSuccess && <div className="alert alert-info">{actionSuccess}</div>}

      <div className="card">
        <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Add member</h2>
        <form className="filters-bar" onSubmit={(e) => void handleAddMember(e)}>
          <div className="field">
            <label htmlFor="member-name">Name</label>
            <input
              id="member-name"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="member-email">Email</label>
            <input
              id="member-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="member-role">Role</label>
            <select
              id="member-role"
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
            >
              {ROLES.map((item) => (
                <option key={item} value={item}>
                  {ROLE_LABELS[item]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="member-password">Initial password</label>
            <input
              id="member-password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Adding...' : 'Add member'}
          </button>
        </form>
      </div>

      <div className="card table-wrap">
        {loading ? (
          <p className="muted">Loading members...</p>
        ) : members.length === 0 ? (
          <div className="empty-state">No members found.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Joined</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => (
                <tr key={member.id}>
                  <td>
                    {member.name}
                    {member.id === session.user.id && (
                      <span className="muted"> (you)</span>
                    )}
                  </td>
                  <td>{member.email}</td>
                  <td>
                    <select
                      aria-label={`Role for ${member.name}`}
                      value={member.role}
                      onChange={(e) =>
                        void handleRoleChange(member.id, e.target.value as Role)
                      }
                    >
                      {ROLES.map((item) => (
                        <option key={item} value={item}>
                          {ROLE_LABELS[item]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="muted">
                    {new Date(member.createdAt).toLocaleDateString()}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => void handleRemove(member.id, member.name)}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
