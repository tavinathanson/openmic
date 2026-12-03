import { describe, it, expect, vi, beforeEach } from 'vitest';

const repos = vi.hoisted(() => ({
  getOpenMicDateOn: vi.fn(),
  listComediansForDate: vi.fn(),
  listReminderRecipients: vi.fn(),
  claimReminder: vi.fn(),
  sendDayOfReminder: vi.fn(),
  sendReminderReport: vi.fn(),
}));
vi.mock('./repos/dates', () => ({ getOpenMicDateOn: repos.getOpenMicDateOn }));
vi.mock('./repos/signups', () => ({
  listComediansForDate: repos.listComediansForDate,
  listReminderRecipients: repos.listReminderRecipients,
  claimReminder: repos.claimReminder,
}));
vi.mock('./resend', () => ({
  sendDayOfReminder: repos.sendDayOfReminder,
  sendReminderReport: repos.sendReminderReport,
}));

import { runDayOfReminders } from './reminders';

const SHOW = { id: 'd1', date: '2026-11-12', time: '19:00:00', timezone: 'America/New_York' };
const ELEVEN_AM_EST = new Date('2026-11-12T16:00:00Z');

describe('runDayOfReminders', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    repos.getOpenMicDateOn.mockResolvedValue(SHOW);
    repos.listComediansForDate.mockResolvedValue([]);
    repos.claimReminder.mockResolvedValue(true);
    repos.listReminderRecipients.mockResolvedValue([
      { id: 's1', email: 'ok@example.com', full_name: 'Ok Comic', signup_type: 'comedian' },
      { id: 's2', email: 'bad@example.com', full_name: 'Bad Email', signup_type: 'audience' },
    ]);
  });

  it('does nothing before 10am in the event timezone', async () => {
    const run = await runDayOfReminders(new Date('2026-11-12T14:59:00Z'), { test: false }); // 9:59 EST
    expect(run.message).toMatch(/Too early/);
    expect(repos.sendDayOfReminder).not.toHaveBeenCalled();
  });

  it('does nothing once the show has started', async () => {
    const run = await runDayOfReminders(new Date('2026-11-13T00:00:00Z'), { test: false }); // 7pm EST
    expect(run.message).toMatch(/Too late/);
    expect(repos.sendDayOfReminder).not.toHaveBeenCalled();
  });

  it('reports by name anyone whose reminder failed', async () => {
    repos.sendDayOfReminder.mockImplementation(async (_p: unknown, to: string) => {
      if (to === 'bad@example.com') throw new Error('bounced');
    });
    const run = await runDayOfReminders(ELEVEN_AM_EST, { test: false });
    expect(run.sent.map((p) => p.email)).toEqual(['ok@example.com']);
    expect(run.failed).toEqual([expect.objectContaining({ name: 'Bad Email', error: 'bounced' })]);
    expect(repos.sendReminderReport).toHaveBeenCalledWith(
      expect.objectContaining({ test: false, failed: [expect.objectContaining({ email: 'bad@example.com' })] })
    );
  });

  it('skips people another run already claimed', async () => {
    repos.claimReminder.mockImplementation(async (id: string) => id !== 's1');
    const run = await runDayOfReminders(ELEVEN_AM_EST, { test: false });
    expect(run.sent.map((p) => p.id)).toEqual(['s2']);
  });

  it('in test mode, only emails samples to the organizer and records nothing', async () => {
    const run = await runDayOfReminders(ELEVEN_AM_EST, { test: true });
    expect(repos.claimReminder).not.toHaveBeenCalled();
    expect(repos.sendDayOfReminder).toHaveBeenCalledTimes(2);
    for (const call of repos.sendDayOfReminder.mock.calls) expect(call[1]).toBeUndefined();
    expect(run.sent).toHaveLength(2);
  });

  it('uses a test show and send time instead of today at 10am', async () => {
    const at = new Date('2026-11-10T14:40:00Z'); // 9:40am EST, two days before the show
    const early = await runDayOfReminders(new Date(at.getTime() - 60_000), { test: true, show: SHOW as never, sendAt: at });
    expect(early).toMatchObject({ ran: false, message: expect.stringMatching(/Too early.*9:40am/) });

    const run = await runDayOfReminders(at, { test: true, show: SHOW as never, sendAt: at });
    expect(repos.getOpenMicDateOn).not.toHaveBeenCalled();
    expect(run.ran).toBe(true);
    expect(repos.sendDayOfReminder).toHaveBeenCalledTimes(2);
  });
});
