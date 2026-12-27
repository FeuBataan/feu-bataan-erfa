import { audit } from './audit';
import { requireCapability } from './auth';
import { normalizeEmail, toBoolean } from './core';
import { sendEmail } from './mailer';
import { all, allTail, flushPendingRows, getSetting, insert, newId, nowIso, settingBoolean, updateBy } from './store';
import type { SessionUser, SheetRecord, UserRecord } from './types';

/** Invitations are restricted to accounts actually created by a recorded import; successful sends are never repeated. */
export function inviteImportedUsers(actor: SessionUser, requested: unknown): { sent: string[]; skipped: string[]; failed: Array<{ email: string; error: string }> } {
  requireCapability(actor, 'IS_ADMIN');
  if (!Array.isArray(requested) || !requested.length || requested.length > 100) throw new Error('Choose 1 to 100 newly imported accounts.');
  if (!settingBoolean('EMAIL_ENABLED')) throw new Error('Email delivery is disabled. No invitations were sent.');
  const frontendUrl = getSetting('FRONTEND_URL').replace(/\/$/, '');
  if (!/^https:\/\//.test(frontendUrl)) throw new Error('A public HTTPS frontend URL is required before invitations can be sent.');
  const imported = new Set<string>();
  flushPendingRows('RFA_AUDIT');
  for (const row of allTail<SheetRecord>('RFA_AUDIT', 1000).filter(r => r.ACTION === 'USERS_IMPORTED')) {
    let metadata: { createdUsers?: string[] } = {};
    try { metadata = JSON.parse(String(row.METADATA_JSON || '{}')); } catch { continue; }
    for (const email of metadata.createdUsers || []) imported.add(normalizeEmail(email));
  }
  const users = new Map(all<UserRecord>('USERS').map(u => [normalizeEmail(u.EMAIL), u]));
  const emails = [...new Set(requested.map(e => normalizeEmail(String(e))))];
  for (const email of emails) {
    if (!imported.has(email) || !toBoolean(users.get(email)?.ACTIVE)) throw new Error(`${email} is not an active newly imported account.`);
  }
  const logs = all<SheetRecord>('NOTIFICATIONS').filter(r => r.NOTIFICATION_TYPE === 'USER_INVITATION');
  const result = { sent: [] as string[], skipped: [] as string[], failed: [] as Array<{ email: string; error: string }> };
  for (const email of emails) {
    if (logs.some(r => normalizeEmail(String(r.RECIPIENT_EMAIL)) === email && ['SENT', 'SENDING'].includes(String(r.STATUS)))) { result.skipped.push(email); continue; }
    const user = users.get(email)!;
    const id = newId('ntf');
    const subject = 'Invitation to UNC Bataan eRFA';
    // Persist before sending. An interrupted send stays SENDING for manual reconciliation, preventing duplicate messages.
    insert('NOTIFICATIONS', { NOTIFICATION_ID: id, RFA_ID: '', RECIPIENT: user.FULL_NAME, RECIPIENT_EMAIL: email, NOTIFICATION_TYPE: 'USER_INVITATION', SUBJECT: subject, SENT_AT: '', STATUS: 'SENDING', ERROR_MESSAGE: '', RETRY_COUNT: 0 });
    flushPendingRows('NOTIFICATIONS');
    const body = `Hello ${user.FULL_NAME},\n\nYour UNC Bataan eRFA account has been registered. Open Electronic Request for Approval at:\n${frontendUrl}/\n\nSelect Sign in with Microsoft and use ${email}. Access follows the permissions assigned to your account. If sign-in does not complete, please contact the eRFA administrator.\n\nUNC Bataan eRFA Administration`;
    try {
      sendEmail({ to: email, subject, body });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      updateBy('NOTIFICATIONS', 'NOTIFICATION_ID', id, { STATUS: 'FAILED', ERROR_MESSAGE: message });
      audit('USER_INVITATION_FAILED', actor, '', '', '', message, { email });
      result.failed.push({ email, error: message });
      continue;
    }
    updateBy('NOTIFICATIONS', 'NOTIFICATION_ID', id, { STATUS: 'SENT', SENT_AT: nowIso() });
    audit('USER_INVITATION_SENT', actor, '', '', '', subject, { email });
    result.sent.push(email);
  }
  return result;
}
