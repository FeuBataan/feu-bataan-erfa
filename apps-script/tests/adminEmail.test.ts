import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sendAdminTestEmail } from '../src/adminEmail';
import { sendEmail } from '../src/mailer';
import { insert, updateBy } from '../src/store';
import type { SessionUser } from '../src/types';

let enabled = true;
vi.mock('../src/auth', () => ({ requireCapability: (user: SessionUser) => { if (!user.IS_ADMIN) throw new Error('Administrator required'); } }));
vi.mock('../src/audit', () => ({ audit: vi.fn() }));
vi.mock('../src/mailer', () => ({ sendEmail: vi.fn(() => 'google') }));
vi.mock('../src/store', () => ({ insert: vi.fn(), updateBy: vi.fn(), flushPendingRows: vi.fn(), getSetting: () => 'https://erfa.example.edu', newId: () => 'test_id', nowIso: () => '2026-12-29T00:00:00Z', settingBoolean: () => enabled }));
const admin = { USER_ID: 'admin', EMAIL: 'admin@example.edu', FULL_NAME: 'Administrator', IS_ADMIN: true } as SessionUser;
beforeEach(() => { vi.clearAllMocks(); enabled = true; });

describe('administrator email test', () => {
  it('sends exactly one labeled message to the authenticated administrator and records acceptance', () => {
    expect(sendAdminTestEmail(admin)).toMatchObject({ recipient: admin.EMAIL, provider: 'google' });
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: admin.EMAIL, subject: '[eRFA TEST] Administrator notification test', body: expect.stringContaining('No approval action is required.') }));
    expect(insert).toHaveBeenCalledWith('NOTIFICATIONS', expect.objectContaining({ STATUS: 'SENDING', RECIPIENT_EMAIL: admin.EMAIL }));
    expect(updateBy).toHaveBeenCalledWith('NOTIFICATIONS', 'NOTIFICATION_ID', 'test_id', expect.objectContaining({ STATUS: 'SENT' }));
  });
  it('rejects non-administrators and disabled mail before sending', () => {
    expect(() => sendAdminTestEmail({ ...admin, IS_ADMIN: false })).toThrow('Administrator required');
    enabled = false;
    expect(() => sendAdminTestEmail(admin)).toThrow('disabled');
    expect(sendEmail).not.toHaveBeenCalled();
  });
  it('logs a failed transport without claiming that the message was sent', () => {
    vi.mocked(sendEmail).mockImplementationOnce(() => { throw new Error('Transport unavailable'); });
    expect(() => sendAdminTestEmail(admin)).toThrow('Transport unavailable');
    expect(updateBy).toHaveBeenCalledWith('NOTIFICATIONS', 'NOTIFICATION_ID', 'test_id', { STATUS: 'FAILED', ERROR_MESSAGE: 'Transport unavailable' });
    expect(updateBy).not.toHaveBeenCalledWith('NOTIFICATIONS', 'NOTIFICATION_ID', 'test_id', expect.objectContaining({ STATUS: 'SENT' }));
  });
});
