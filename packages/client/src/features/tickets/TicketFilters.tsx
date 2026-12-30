import {
  PRIORITY_LABELS,
  STATUS_LABELS,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type MemberDto,
  type TicketPriority,
  type TicketStatus,
} from '@sliqdesk/shared';
import type { TicketFiltersState } from './useTickets';

interface TicketFiltersProps {
  filters: TicketFiltersState;
  members: MemberDto[];
  onChange: (patch: Partial<TicketFiltersState>) => void;
  onReset: () => void;
}

export function TicketFilters({
  filters,
  members,
  onChange,
  onReset,
}: TicketFiltersProps) {
  return (
    <div className="card">
      <div className="filters-bar">
        <div className="field">
          <label htmlFor="filter-status">Status</label>
          <select
            id="filter-status"
            value={filters.status}
            onChange={(e) =>
              onChange({ status: e.target.value as TicketStatus | '', page: 1 })
            }
          >
            <option value="">All statuses</option>
            {TICKET_STATUSES.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="filter-priority">Priority</label>
          <select
            id="filter-priority"
            value={filters.priority}
            onChange={(e) =>
              onChange({ priority: e.target.value as TicketPriority | '', page: 1 })
            }
          >
            <option value="">All priorities</option>
            {TICKET_PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {PRIORITY_LABELS[priority]}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="filter-assignee">Assignee</label>
          <select
            id="filter-assignee"
            value={filters.assigneeId}
            onChange={(e) => onChange({ assigneeId: e.target.value, page: 1 })}
          >
            <option value="">Anyone</option>
            <option value="unassigned">Unassigned</option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </select>
        </div>

        <button type="button" className="btn" onClick={onReset}>
          Reset
        </button>
      </div>
    </div>
  );
}
