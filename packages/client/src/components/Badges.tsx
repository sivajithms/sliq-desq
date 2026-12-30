import {
  PRIORITY_LABELS,
  ROLE_LABELS,
  STATUS_LABELS,
  type Role,
  type TicketPriority,
  type TicketStatus,
} from '@sliqdesk/shared';

export function StatusBadge({ status }: { status: TicketStatus }) {
  return <span className={`badge badge-status-${status}`}>{STATUS_LABELS[status]}</span>;
}

export function PriorityBadge({ priority }: { priority: TicketPriority }) {
  return (
    <span className={`badge badge-priority-${priority}`}>
      {PRIORITY_LABELS[priority]}
    </span>
  );
}

export function RoleBadge({ role }: { role: Role }) {
  return <span className="badge badge-role">{ROLE_LABELS[role]}</span>;
}

export function SlaBadge({
  slaDueAt,
  slaOverdueAt,
  firstAgentResponseAt,
}: {
  slaDueAt: string | null;
  slaOverdueAt: string | null;
  firstAgentResponseAt: string | null;
}) {
  if (slaOverdueAt && !firstAgentResponseAt) {
    return <span className="badge badge-overdue">SLA Overdue</span>;
  }
  if (!slaDueAt || firstAgentResponseAt) {
    return null;
  }
  return (
    <span
      className="muted"
      title={`SLA deadline: ${new Date(slaDueAt).toLocaleString()}`}
    >
      Due{' '}
      {new Date(slaDueAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
    </span>
  );
}
