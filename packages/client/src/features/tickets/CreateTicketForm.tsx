import { useState, type FormEvent } from 'react';
import {
  API_ROUTES,
  DEFAULT_TICKET_PRIORITY,
  PRIORITY_LABELS,
  TICKET_PRIORITIES,
  type MemberDto,
  type TicketPriority,
} from '@sliqdesk/shared';
import { apiRequest, ApiError } from '../../api/httpClient';

interface CreateTicketFormProps {
  members: MemberDto[];
  onCreated: () => void;
  onCancel: () => void;
}

export function CreateTicketForm({
  members,
  onCreated,
  onCancel,
}: CreateTicketFormProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TicketPriority>(DEFAULT_TICKET_PRIORITY);
  const [assigneeId, setAssigneeId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiRequest(API_ROUTES.TICKETS.BASE, {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          priority,
          assigneeId: assigneeId || null,
        }),
      });
      setTitle('');
      setDescription('');
      setPriority(DEFAULT_TICKET_PRIORITY);
      setAssigneeId('');
      onCreated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create ticket');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="card">
      <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>New ticket</h2>
      {error && <div className="alert alert-error">{error}</div>}
      <form onSubmit={(e) => void handleSubmit(e)}>
        <div className="field">
          <label htmlFor="ticket-title">Title</label>
          <input
            id="ticket-title"
            required
            minLength={3}
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="ticket-desc">Description</label>
          <textarea
            id="ticket-desc"
            required
            maxLength={4000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <div className="filters-bar" style={{ marginBottom: '0.9rem' }}>
          <div className="field">
            <label htmlFor="ticket-priority">Priority</label>
            <select
              id="ticket-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as TicketPriority)}
            >
              {TICKET_PRIORITIES.map((item) => (
                <option key={item} value={item}>
                  {PRIORITY_LABELS[item]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="ticket-assignee">Assignee (optional)</label>
            <select
              id="ticket-assignee"
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
            >
              <option value="">Unassigned</option>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name} ({member.role})
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="row">
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Creating...' : 'Create ticket'}
          </button>
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}
