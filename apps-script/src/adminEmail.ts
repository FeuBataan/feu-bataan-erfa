import { requireCapability } from './auth';
import { audit } from './audit';
import { normalizeEmail } from './core';
import { sendEmail } from './mailer';
import { flushPendingRows, getSetting, insert, newId, nowIso, settingBoolean, updateBy } from './store';
import type { SessionUser } from './types';

/** Send one labeled test to the authenticated administrator, never to a caller-supplied address. */
export function sendAdminTestEmail(actor: SessionUser): { recipient: string; subject: string; provider: string; sentAt: string } {
  requireCapability(actor, 'IS_ADMIN');
  const recipient = normalizeEmail(actor.EMAIL);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) throw new Error('Your administrator account needs a valid email address.');
  if (!settingBoolean('EMAIL_ENABLED')) throw new Error('Email delivery is disabled. No test email was sent.');
  const subject = '[eRFA TEST] Administrator notification test';
  const body = `Hello ${actor.FULL_NAME},\n\nThis is a real test notification from UNC Bataan eRFA, sent to your signed-in administrator account.\n\nNo approval action is required.\n\nRequested at: ${nowIso()}\nWebsite: ${getSetting('FRONTEND_URL')}\n\nIf you can read this message, the test email reached your mailbox.\n\nUNC Bataan eRFA`;
  const id = newId('ntf');
  insert('NOTIFICATIONS', { NOTIFICATION_ID: id, RFA_ID: '', RECIPIENT: actor.FULL_NAME, RECIPIENT_EMAIL: recipient, NOTIFICATION_TYPE: 'ADMIN_TEST', SUBJECT: subject, SENT_AT: '', STATUS: 'SENDING', ERROR_MESSAGE: '', RETRY_COUNT: 0 });
  flushPendingRows('NOTIFICATIONS');
  let provider: string;
  try { provider = sendEmail({ to: recipient, subject, body }); }
  catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    updateBy('NOTIFICATIONS', 'NOTIFICATION_ID', id, { STATUS: 'FAILED', ERROR_MESSAGE: message });
    audit('ADMIN_TEST_EMAIL_FAILED', actor, '', '', '', message, { recipient });
    throw new Error(`The test email could not be sent: ${message}`);
  }
  const sentAt = nowIso();
  updateBy('NOTIFICATIONS', 'NOTIFICATION_ID', id, { STATUS: 'SENT', SENT_AT: sentAt });
  audit('ADMIN_TEST_EMAIL_SENT', actor, '', '', '', subject, { recipient, provider });
  return { recipient, subject, provider, sentAt };
}
