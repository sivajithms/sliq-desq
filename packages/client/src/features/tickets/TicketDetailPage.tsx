import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ALLOWED_STATUS_TRANSITIONS,
  API_ROUTES,
  PRIORITY_LABELS,
  STATUS_LABELS,
  TICKET_PRIORITIES,
  type TicketPriority,
  type TicketStatus,
} from '@sliqdesk/shared';
import { apiRequest, ApiError } from '../../api/httpClient';
import { PriorityBadge, RoleBadge, SlaBadge, StatusBadge } from '../../components/Badges';
import { useAuth } from '../auth/AuthContext';
import { useMembers } from '../members/useMembers';
import { useTicketDetail } from './useTicketDetail';

export function TicketDetailPage() {
  const { id } = useParams();
  const { session } = useAuth();
  const { members } = useMembers();
  const { detail, loading, error, refresh } = useTicketDetail(id);
  const [commentBody, setCommentBody] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (loading) {
    return <p className="muted">Loading ticket...</p>;
  }

  if (error || !detail) {
    return (
      <div className="card">
        <div className="alert alert-error">{error ?? 'Ticket not found'}</div>
        <Link to="/tickets" className="btn">
          Back to tickets
        </Link>
      </div>
    );
  }

  const { ticket, comments } = detail;
  const role = session?.user.role;
  const userId = session?.user.id;
  const isClosed = ticket.status === 'closed';
  const canComment = (role === 'admin' || role === 'agent') && !isClosed;
  const canEdit =
    !isClosed &&
    (role === 'admin' ||
      (role === 'agent' && (ticket.assignee === null || ticket.assignee.id === userId)));

  const statusOptions: TicketStatus[] = [
    ticket.status,
    ...ALLOWED_STATUS_TRANSITIONS[ticket.status],
  ];

  const handleUpdate = async (patch: {
    status?: TicketStatus;
    priority?: TicketPriority;
    assigneeId?: string | null;
  }) => {
    setActionError(null);
    try {
      await apiRequest(API_ROUTES.TICKETS.byId(ticket.id), {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await refresh();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to update ticket');
    }
  };

  const handleComment = async (event: FormEvent) => {
    event.preventDefault();
    if (!commentBody.trim()) return;
    setActionError(null);
    setSubmitting(true);
    try {
      await apiRequest(API_ROUTES.TICKETS.comments(ticket.id), {
        method: 'POST',
        body: JSON.stringify({ body: commentBody }),
      });
      setCommentBody('');
      await refresh();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to post comment');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <Link to="/tickets" className="muted">
            &larr; Back to tickets
          </Link>
          <h1 style={{ marginTop: '0.25rem' }}>{ticket.title}</h1>
        </div>
        <div className="row">
          <StatusBadge status={ticket.status} />
          <PriorityBadge priority={ticket.priority} />
          <SlaBadge
            slaDueAt={ticket.slaDueAt}
            slaOverdueAt={ticket.slaOverdueAt}
            firstAgentResponseAt={ticket.firstAgentResponseAt}
          />
        </div>
      </div>

      {actionError && <div className="alert alert-error">{actionError}</div>}

      <div className="detail-grid">
        <div>
          <div className="card">
            <h2 style={{ marginTop: 0, fontSize: '1rem' }}>Description</h2>
            <p style={{ whiteSpace: 'pre-wrap', marginBottom: '0.75rem' }}>
              {ticket.description}
            </p>
            <p className="muted" style={{ marginBottom: 0 }}>
              Created by {ticket.createdBy.name} on{' '}
              {new Date(ticket.createdAt).toLocaleString()}
            </p>
          </div>

          <div className="card">
            <h2 style={{ marginTop: 0, fontSize: '1rem' }}>
              Comments ({comments.length})
            </h2>
            {comments.length === 0 ? (
              <p className="muted">No comments yet.</p>
            ) : (
              comments.map((comment) => (
                <div key={comment.id} className="comment-item">
                  <div className="comment-meta">
                    <strong>
                      {comment.author.name}
                      {!comment.author.isActive ? ' (removed)' : ''}
                    </strong>
                    <RoleBadge role={comment.author.role} />
                    <span className="muted">
                      {new Date(comment.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{comment.body}</div>
                </div>
              ))
            )}

            {canComment && (
              <form
                onSubmit={(e) => void handleComment(e)}
                style={{
                  marginTop: '1rem',
                  borderTop: '1px solid var(--border)',
                  paddingTop: '1rem',
                }}
              >
                <div className="field">
                  <label htmlFor="comment-body">Add a comment</label>
                  <textarea
                    id="comment-body"
                    required
                    maxLength={4000}
                    placeholder="Write an update or response..."
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                  />
                </div>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? 'Posting...' : 'Post comment'}
                </button>
              </form>
            )}

            {isClosed && (
              <p className="muted" style={{ marginTop: '1rem', marginBottom: 0 }}>
                This ticket is closed and cannot be edited or commented on.
              </p>
            )}
          </div>
        </div>

        <div>
          <div className="card">
            <h2 style={{ marginTop: 0, fontSize: '1rem' }}>Ticket details</h2>

            <div className="field">
              <label htmlFor="detail-status">Status</label>
              <select
                id="detail-status"
                disabled={!canEdit}
                value={ticket.status}
                onChange={(e) =>
                  void handleUpdate({ status: e.target.value as TicketStatus })
                }
              >
                {statusOptions.map((status) => (
                  <option key={status} value={status}>
                    {STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="detail-priority">Priority</label>
              <select
                id="detail-priority"
                disabled={!canEdit}
                value={ticket.priority}
                onChange={(e) =>
                  void handleUpdate({ priority: e.target.value as TicketPriority })
                }
              >
                {TICKET_PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    {PRIORITY_LABELS[priority]}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="detail-assignee">Assignee</label>
              <select
                id="detail-assignee"
                disabled={!canEdit}
                value={ticket.assignee?.id ?? ''}
                onChange={(e) =>
                  void handleUpdate({ assigneeId: e.target.value || null })
                }
              >
                <option value="">Unassigned</option>
                {ticket.assignee && !ticket.assignee.isActive && (
                  <option value={ticket.assignee.id}>
                    {ticket.assignee.name} (removed)
                  </option>
                )}
                {members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name} ({member.role})
                  </option>
                ))}
              </select>
            </div>

            {!canEdit && !isClosed && (
              <p className="muted" style={{ marginBottom: 0 }}>
                {role === 'viewer'
                  ? 'Viewers have read-only access.'
                  : 'Assigned to another member. Only Admins or the assignee can update this ticket.'}
              </p>
            )}

            {ticket.firstAgentResponseAt && (
              <p className="muted" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
                First response: {new Date(ticket.firstAgentResponseAt).toLocaleString()}
              </p>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
