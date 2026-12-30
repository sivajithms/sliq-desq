import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PriorityBadge, SlaBadge, StatusBadge } from '../../components/Badges';
import { useAuth } from '../auth/AuthContext';
import { useMembers } from '../members/useMembers';
import { CreateTicketForm } from './CreateTicketForm';
import { TicketFilters } from './TicketFilters';
import { useTickets, type TicketFiltersState } from './useTickets';

const INITIAL_FILTERS: TicketFiltersState = {
  status: '',
  priority: '',
  assigneeId: '',
  page: 1,
  limit: 10,
};

export function TicketsPage() {
  const { session } = useAuth();
  const [filters, setFilters] = useState<TicketFiltersState>(INITIAL_FILTERS);
  const [showCreate, setShowCreate] = useState(false);
  const { members } = useMembers();
  const { data, loading, error, refresh } = useTickets(filters);

  const canCreate = session?.user.role === 'admin' || session?.user.role === 'agent';

  return (
    <>
      <div className="page-header">
        <h1>Tickets</h1>
        {canCreate && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowCreate((prev) => !prev)}
          >
            {showCreate ? 'Close form' : 'New ticket'}
          </button>
        )}
      </div>

      {canCreate && showCreate && (
        <CreateTicketForm
          members={members}
          onCreated={() => {
            setShowCreate(false);
            void refresh();
          }}
          onCancel={() => setShowCreate(false)}
        />
      )}

      <TicketFilters
        filters={filters}
        members={members}
        onChange={(patch) => setFilters((prev) => ({ ...prev, ...patch }))}
        onReset={() => setFilters(INITIAL_FILTERS)}
      />

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card table-wrap">
        {loading ? (
          <p className="muted">Loading tickets...</p>
        ) : data.items.length === 0 ? (
          <div className="empty-state">No tickets match the current filters.</div>
        ) : (
          <>
            <table>
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Status</th>
                  <th>Priority</th>
                  <th>Assignee</th>
                  <th>Comments</th>
                  <th>SLA</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((ticket) => (
                  <tr key={ticket.id}>
                    <td>
                      <Link to={`/tickets/${ticket.id}`}>
                        <strong>{ticket.title}</strong>
                      </Link>
                      <div className="muted">
                        by {ticket.createdBy.name} ·{' '}
                        {new Date(ticket.createdAt).toLocaleString()}
                      </div>
                    </td>
                    <td>
                      <StatusBadge status={ticket.status} />
                    </td>
                    <td>
                      <PriorityBadge priority={ticket.priority} />
                    </td>
                    <td>{ticket.assignee ? ticket.assignee.name : 'Unassigned'}</td>
                    <td>{ticket.commentCount}</td>
                    <td>
                      <SlaBadge
                        slaDueAt={ticket.slaDueAt}
                        slaOverdueAt={ticket.slaOverdueAt}
                        firstAgentResponseAt={ticket.firstAgentResponseAt}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="pagination">
              <span className="muted">
                Showing {data.items.length} of {data.total} ticket
                {data.total === 1 ? '' : 's'} (page {data.page} of {data.totalPages})
              </span>
              <div className="row">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={data.page <= 1}
                  onClick={() =>
                    setFilters((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }))
                  }
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={data.page >= data.totalPages}
                  onClick={() => setFilters((prev) => ({ ...prev, page: prev.page + 1 }))}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}
