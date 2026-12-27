import { beforeEach, describe, expect, it, vi } from 'vitest';
import { inviteImportedUsers } from '../src/invitations';
import { sendEmail } from '../src/mailer';
import type { SheetRecord } from '../src/types';

const sheets = new Map<string, SheetRecord[]>();
let enabled = true;
let sequence = 0;
vi.mock('../src/store', () => ({
  all: vi.fn((name: string) => sheets.get(name) || []),
  allTail: vi.fn((name: string) => sheets.get(name) || []),
  flushPendingRows: vi.fn(),
  insert: vi.fn((name: string, row: SheetRecord) => { sheets.set(name, [...(sheets.get(name) || []), row]); }),
  updateBy: vi.fn((name: string, key: string, value: string, update: SheetRecord) => { Object.assign(sheets.get(name)!.find(r => r[key] === value)!, update); }),
  getSetting: vi.fn(() => 'https://erfa.example.edu'),
  settingBoolean: vi.fn(() => enabled), newId: vi.fn(() => `n${++sequence}`), nowIso: vi.fn(() => '2026-12-17T00:00:00Z')
}));
vi.mock('../src/auth', () => ({ requireCapability: vi.fn() }));
vi.mock('../src/mailer', () => ({ sendEmail: vi.fn() }));
vi.mock('../src/audit', () => ({ audit: vi.fn() }));
const admin = { IS_ADMIN: true } as never;

beforeEach(() => {
  vi.clearAllMocks(); sheets.clear(); enabled = true; sequence = 0;
  sheets.set('USERS', [{ EMAIL: 'new@example.edu', FULL_NAME: 'New User', ACTIVE: true }, { EMAIL: 'existing@example.edu', ACTIVE: true }]);
  sheets.set('RFA_AUDIT', [{ ACTION: 'USERS_IMPORTED', METADATA_JSON: JSON.stringify({ createdUsers: ['new@example.edu'], updatedUsers: ['existing@example.edu'] }) }]);
});

describe('new-user invitations', () => {
  it('sends to an imported account once and logs a successful delivery', () => {
    expect(inviteImportedUsers(admin, ['new@example.edu', 'NEW@example.edu']).sent).toEqual(['new@example.edu']);
    expect(inviteImportedUsers(admin, ['new@example.edu']).skipped).toEqual(['new@example.edu']);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sheets.get('NOTIFICATIONS')?.[0]).toMatchObject({ STATUS: 'SENT', SENT_AT: '2026-12-17T00:00:00Z' });
  });
  it('rejects existing users before sending any message', () => {
    expect(() => inviteImportedUsers(admin, ['new@example.edu', 'existing@example.edu'])).toThrow('not an active newly imported');
    expect(sendEmail).not.toHaveBeenCalled();
  });
  it('records failed mail delivery without reporting it as sent', () => {
    vi.mocked(sendEmail).mockImplementationOnce(() => { throw new Error('Mailbox unavailable'); });
    expect(inviteImportedUsers(admin, ['new@example.edu'])).toEqual({ sent: [], skipped: [], failed: [{ email: 'new@example.edu', error: 'Mailbox unavailable' }] });
    expect(sheets.get('NOTIFICATIONS')?.[0].STATUS).toBe('FAILED');
  });
  it('does not send when mail is disabled or a prior send has an uncertain outcome', () => {
    enabled = false;
    expect(() => inviteImportedUsers(admin, ['new@example.edu'])).toThrow('disabled');
    enabled = true;
    sheets.set('NOTIFICATIONS', [{ RECIPIENT_EMAIL: 'new@example.edu', NOTIFICATION_TYPE: 'USER_INVITATION', STATUS: 'SENDING' }]);
    expect(inviteImportedUsers(admin, ['new@example.edu']).skipped).toEqual(['new@example.edu']);
    expect(sendEmail).not.toHaveBeenCalled();
  });
});
