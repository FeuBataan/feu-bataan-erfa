import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dashboardHome } from '../src/dashboard';
import { canViewExpenses } from '../src/auth';
import { expenseMonitoringReport } from '../src/budget';
import { dashboardRfas } from '../src/workflow';
import type { SessionUser } from '../src/types';

vi.mock('../src/budget', () => ({ expenseMonitoringReport: vi.fn() }));
vi.mock('../src/workflow', () => ({ dashboardRfas: vi.fn() }));
beforeEach(() => { vi.resetAllMocks(); vi.mocked(dashboardRfas).mockReturnValue({ rfas: [], approvals: [] }); });
describe('targeted dashboard consolidation', () => {
  it('does no financial work for a requester', () => {
    expect(dashboardHome({ IS_ADMIN: false } as SessionUser)).toEqual({ rfas: [], approvals: [], expenseMonitoring: null, budget: null });
    expect(expenseMonitoringReport).not.toHaveBeenCalled();
  });
  it('returns the existing authorized summary for admins and keeps summary errors optional', () => {
    vi.mocked(expenseMonitoringReport).mockReturnValue({ totals: {} });
    expect(dashboardHome({ IS_ADMIN: true } as SessionUser).expenseMonitoring).toEqual({ totals: {} });
    expect(dashboardHome({ IS_ADMIN: true } as SessionUser).budget).toEqual({ totals: {} });
    vi.mocked(expenseMonitoringReport).mockImplementation(() => { throw new Error('unavailable'); });
    expect(dashboardHome({ IS_ADMIN: true } as SessionUser).expenseMonitoring).toBeNull();
  });
  it('shows the expense summary to a non-admin the administrator allowed to view expense reports', () => {
    vi.mocked(expenseMonitoringReport).mockReturnValue({ totals: {} });
    expect(dashboardHome({ IS_ADMIN: false, CAN_VIEW_EXPENSES: true } as SessionUser).expenseMonitoring).toEqual({ totals: {} });
    expect(canViewExpenses({ IS_ADMIN: false, CAN_VIEW_EXPENSES: true } as SessionUser)).toBe(true);
    expect(canViewExpenses({ IS_ADMIN: true } as SessionUser)).toBe(true);
    expect(canViewExpenses({ IS_ADMIN: false, CAN_VIEW_EXPENSES: false } as SessionUser)).toBe(false);
    expect(canViewExpenses({ IS_ADMIN: false } as SessionUser)).toBe(false);
  });
});
