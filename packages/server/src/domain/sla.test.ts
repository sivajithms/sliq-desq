import { describe, expect, it } from 'vitest';
import {
  computeInitialSlaDueAt,
  computeSlaOnPriorityChange,
  getSlaLimitMinutes,
} from './sla.js';

const config = { highMinutes: 2, urgentMinutes: 1 };
const t0 = new Date('2026-01-01T10:00:00.000Z');

describe('domain/sla', () => {
  it('returns configured SLA minutes only for high and urgent priorities', () => {
    expect(getSlaLimitMinutes('low', config)).toBeNull();
    expect(getSlaLimitMinutes('medium', config)).toBeNull();
    expect(getSlaLimitMinutes('high', config)).toBe(2);
    expect(getSlaLimitMinutes('urgent', config)).toBe(1);
  });

  it('computes initial SLA deadlines only for high and urgent tickets', () => {
    expect(computeInitialSlaDueAt('low', t0, config)).toBeNull();
    expect(computeInitialSlaDueAt('medium', t0, config)).toBeNull();
    expect(computeInitialSlaDueAt('high', t0, config)?.toISOString()).toBe(
      '2026-01-01T10:02:00.000Z',
    );
    expect(computeInitialSlaDueAt('urgent', t0, config)?.toISOString()).toBe(
      '2026-01-01T10:01:00.000Z',
    );
  });

  it('starts SLA when escalating from low/medium to high/urgent', () => {
    const result = computeSlaOnPriorityChange({
      currentPriority: 'medium',
      nextPriority: 'urgent',
      firstAgentResponseAt: null,
      slaDueAt: null,
      slaOverdueAt: null,
      now: t0,
      config,
    });
    expect(result.slaDueAt?.toISOString()).toBe('2026-01-01T10:01:00.000Z');
    expect(result.slaOverdueAt).toBeNull();
  });

  it('clears pending SLA when downgrading below high', () => {
    const result = computeSlaOnPriorityChange({
      currentPriority: 'high',
      nextPriority: 'low',
      firstAgentResponseAt: null,
      slaDueAt: new Date('2026-01-01T10:02:00.000Z'),
      slaOverdueAt: new Date('2026-01-01T10:02:10.000Z'),
      now: t0,
      config,
    });
    expect(result.slaDueAt).toBeNull();
    expect(result.slaOverdueAt).toBeNull();
  });

  it('keeps earlier deadline or shortens deadline when escalating high -> urgent', () => {
    const earlierDue = new Date('2026-01-01T10:00:30.000Z');
    expect(
      computeSlaOnPriorityChange({
        currentPriority: 'high',
        nextPriority: 'urgent',
        firstAgentResponseAt: null,
        slaDueAt: earlierDue,
        slaOverdueAt: null,
        now: t0,
        config,
      }).slaDueAt?.toISOString(),
    ).toBe(earlierDue.toISOString());

    const laterDue = new Date('2026-01-01T10:05:00.000Z');
    expect(
      computeSlaOnPriorityChange({
        currentPriority: 'high',
        nextPriority: 'urgent',
        firstAgentResponseAt: null,
        slaDueAt: laterDue,
        slaOverdueAt: null,
        now: t0,
        config,
      }).slaDueAt?.toISOString(),
    ).toBe('2026-01-01T10:01:00.000Z');
  });

  it('resets deadline relative to now when relaxing urgent -> high before breach', () => {
    const result = computeSlaOnPriorityChange({
      currentPriority: 'urgent',
      nextPriority: 'high',
      firstAgentResponseAt: null,
      slaDueAt: new Date('2026-01-01T10:01:00.000Z'),
      slaOverdueAt: null,
      now: t0,
      config,
    });
    expect(result.slaDueAt?.toISOString()).toBe('2026-01-01T10:02:00.000Z');
    expect(result.slaOverdueAt).toBeNull();
  });

  it('preserves breach state when changing between high and urgent after overdue', () => {
    const due = new Date('2026-01-01T09:58:00.000Z');
    const overdue = new Date('2026-01-01T09:58:10.000Z');
    const result = computeSlaOnPriorityChange({
      currentPriority: 'high',
      nextPriority: 'urgent',
      firstAgentResponseAt: null,
      slaDueAt: due,
      slaOverdueAt: overdue,
      now: t0,
      config,
    });
    expect(result.slaDueAt).toBe(due);
    expect(result.slaOverdueAt).toBe(overdue);
  });

  it('keeps SLA unchanged after first agent response', () => {
    const existingDue = new Date('2026-01-01T10:02:00.000Z');
    const result = computeSlaOnPriorityChange({
      currentPriority: 'high',
      nextPriority: 'low',
      firstAgentResponseAt: new Date('2026-01-01T10:00:20.000Z'),
      slaDueAt: existingDue,
      slaOverdueAt: null,
      now: t0,
      config,
    });
    expect(result.slaDueAt).toBe(existingDue);
  });
});
