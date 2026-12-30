import { requiresSla, type TicketPriority } from '@sliqdesk/shared';

export interface SlaConfig {
  highMinutes: number;
  urgentMinutes: number;
}

export function getSlaLimitMinutes(
  priority: TicketPriority,
  config: SlaConfig,
): number | null {
  if (priority === 'urgent') {
    return config.urgentMinutes;
  }
  if (priority === 'high') {
    return config.highMinutes;
  }
  return null;
}

export function computeInitialSlaDueAt(
  priority: TicketPriority,
  createdAt: Date,
  config: SlaConfig,
): Date | null {
  const limitMinutes = getSlaLimitMinutes(priority, config);
  if (limitMinutes === null) {
    return null;
  }
  return new Date(createdAt.getTime() + limitMinutes * 60_000);
}

export function computeSlaOnPriorityChange(params: {
  currentPriority: TicketPriority;
  nextPriority: TicketPriority;
  firstAgentResponseAt: Date | null;
  slaDueAt: Date | null;
  slaOverdueAt: Date | null;
  now: Date;
  config: SlaConfig;
}): { slaDueAt: Date | null; slaOverdueAt: Date | null } {
  const {
    currentPriority,
    nextPriority,
    firstAgentResponseAt,
    slaDueAt,
    slaOverdueAt,
    now,
    config,
  } = params;

  // Already responded by an Admin/Agent — SLA outcome is locked.
  if (firstAgentResponseAt !== null) {
    return { slaDueAt, slaOverdueAt };
  }

  // Downgraded below SLA priorities: cancel pending SLA tracking.
  if (!requiresSla(nextPriority)) {
    return { slaDueAt: null, slaOverdueAt: null };
  }

  const nextDue = computeInitialSlaDueAt(nextPriority, now, config)!;

  // Escalated from low/medium to high/urgent: start SLA timer now.
  if (!requiresSla(currentPriority) || slaDueAt === null) {
    return { slaDueAt: nextDue, slaOverdueAt: null };
  }

  // Already overdue: preserve breach state and original deadline.
  if (slaOverdueAt !== null) {
    return { slaDueAt, slaOverdueAt };
  }

  // Escalating high -> urgent never extends an earlier deadline.
  if (currentPriority === 'high' && nextPriority === 'urgent') {
    return {
      slaDueAt: nextDue.getTime() < slaDueAt.getTime() ? nextDue : slaDueAt,
      slaOverdueAt: null,
    };
  }

  // Relaxing urgent -> high resets the deadline relative to now.
  return { slaDueAt: nextDue, slaOverdueAt: null };
}
