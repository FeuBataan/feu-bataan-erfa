import { normalizeEmail, toBoolean } from './core';
import { all, getSetting, setSetting } from './store';
import type { ApprovalSection, DepartmentRecord, SessionUser, UserRecord } from './types';

export const POLICY_KEY = 'DEPARTMENT_APPROVAL_POLICY_V1';
export const POLICY_MARKER = 'RFA_DEPARTMENT_POLICY_V1';
export const POLICY_SECTIONS = ['REVIEWED_AND_NOTED', 'RECOMMENDING_APPROVAL', 'APPROVED_BY'] as const satisfies readonly ApprovalSection[];
export interface DepartmentPolicy {
  departmentId: string;
  requestors: string[];
  budgetReviewNoting: string[];
  finalUpTo30000: string[];
  recommendingOver30000: string[];
  finalOver30000: string[];
}
export interface ApprovalPolicy {
  version: 1;
  executiveEmail: string;
  allRfasViewerEmails: string[];
  routes: DepartmentPolicy[];
}

export function loadApprovalPolicy(): ApprovalPolicy | null {
  const raw = getSetting(POLICY_KEY);
  if (!raw) return null;
  const policy = JSON.parse(raw) as ApprovalPolicy;
  if (policy.version !== 1 || !Array.isArray(policy.routes)) throw new Error('The imported approval policy is invalid.');
  return policy;
}

/** Validate the entire policy before replacing the active configuration. No names or emails are inferred here. */
export function saveApprovalPolicy(input: unknown): ApprovalPolicy {
  if (!input || typeof input !== 'object') throw new Error('An approval policy is required.');
  const source = input as Record<string, unknown>;
  const users = new Map(all<UserRecord>('USERS').map(u => [normalizeEmail(u.EMAIL), u]));
  const departments = all<DepartmentRecord>('DEPARTMENTS');
  const emails = (value: unknown, approvers = false): string[] => {
    if (!Array.isArray(value)) throw new Error('Policy email lists must be arrays.');
    return [...new Set(value.map(v => normalizeEmail(String(v))))].map(email => {
      const user = users.get(email);
      if (!user || !toBoolean(user.ACTIVE) || (approvers && !toBoolean(user.CAN_APPROVE_RFA))) throw new Error(`Policy account ${email} must be active${approvers ? ' and able to approve' : ''}.`);
      return email;
    });
  };
  const executiveEmail = emails([source.executiveEmail], true)[0];
  if (!Array.isArray(source.routes) || !source.routes.length) throw new Error('Policy routes are required.');
  const seen = new Set<string>();
  const routes = source.routes.map((value: unknown) => {
    const row = value as Record<string, unknown>;
    const department = departments.find(d => d.DEPARTMENT_ID === row.departmentId || d.DEPARTMENT_NAME === row.departmentName);
    if (!department || !toBoolean(department.ACTIVE) || seen.has(department.DEPARTMENT_ID)) throw new Error('Each policy route must refer to a distinct active department.');
    seen.add(department.DEPARTMENT_ID);
    const route: DepartmentPolicy = {
      departmentId: department.DEPARTMENT_ID,
      requestors: emails(row.requestors), budgetReviewNoting: emails(row.budgetReviewNoting, true),
      finalUpTo30000: emails(row.finalUpTo30000, true), recommendingOver30000: emails(row.recommendingOver30000, true),
      finalOver30000: emails(row.finalOver30000, true)
    };
    if (!route.requestors.length || !route.budgetReviewNoting.length || route.finalUpTo30000.length !== 1 || route.finalOver30000.length !== 1 || route.finalOver30000[0] !== executiveEmail) throw new Error('Each route needs requestors, budget reviewers, one designated final officer, and the Executive Director for amounts over PHP 30,000.');
    return route;
  });
  const policy: ApprovalPolicy = { version: 1, executiveEmail, allRfasViewerEmails: emails(source.allRfasViewerEmails), routes };
  const serialized = JSON.stringify(policy);
  if (serialized.length > 45000) throw new Error('The approval policy is too large.');
  setSetting(POLICY_KEY, serialized, 'Imported department approval routes: PHP 30,000 and PHP 100,000 limits');
  return policy;
}

export function requestingDepartmentIds(user: Pick<SessionUser, 'EMAIL' | 'DEPARTMENT_ID'>, policy = loadApprovalPolicy()): string[] {
  return [...new Set([user.DEPARTMENT_ID, ...(policy?.routes.filter(r => r.requestors.includes(normalizeEmail(user.EMAIL))).map(r => r.departmentId) || [])].filter(Boolean))];
}

/** Pure routing decision. Finance reviews first; only the ED gives final approval over PHP 30,000. */
export function policyRoute(policy: ApprovalPolicy, departmentId: string, amountCents: number, requesterEmail: string) {
  const route = policy.routes.find(r => r.departmentId === departmentId);
  if (!route) throw new Error('No imported approval route is configured for this department.');
  const requester = normalizeEmail(requesterEmail);
  const above30000 = amountCents > 3_000_000;
  const designated = above30000 ? route.finalOver30000 : route.finalUpTo30000;
  const finalEmails = designated.length && !designated.includes(requester) ? designated : [policy.executiveEmail];
  // Never silently finish an RFA when the ED is also the requester. An administrator must resolve this conflict.
  if (finalEmails.includes(requester)) throw new Error('The Executive Director cannot approve their own RFA. An administrator must configure an independent authorized final approver.');
  return {
    REVIEWED_AND_NOTED: route.budgetReviewNoting.filter(e => e !== requester),
    RECOMMENDING_APPROVAL: above30000 ? route.recommendingOver30000.filter(e => e !== requester && !finalEmails.includes(e)) : [],
    APPROVED_BY: finalEmails,
    consultationRequired: amountCents > 10_000_000
  };
}
