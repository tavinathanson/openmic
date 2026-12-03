import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the Resend module
const mockSend = vi.fn();
vi.mock('resend', () => ({
  Resend: vi.fn(() => ({
    emails: {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      send: (...args: any[]) => mockSend(...args)
    }
  }))
}));

// Now import the functions to test
import { sendEmailErrorNotification, sendCancellationNotification, sendConfirmationEmail, buildDayOfReminder } from './resend';

describe('sendEmailErrorNotification', () => {
  beforeEach(() => {
    mockSend.mockClear();
    mockSend.mockResolvedValue({ data: { id: 'test-email-id' } });
  });

  it('sends error notification with full context', async () => {
    await sendEmailErrorNotification(
      'user@example.com',
      'confirmation',
      new Error('Test error'),
      {
        fullName: 'Test User',
        type: 'comedian',
        date: '2025-11-20'
      }
    );

    expect(mockSend).toHaveBeenCalledTimes(1);

    // Verify the email was sent with correct structure
    const callArg = mockSend.mock.calls[0][0];
    expect(callArg.subject).toBe('Email Error: Failed to send confirmation email');
    expect(callArg.html).toContain('user@example.com');
    expect(callArg.html).toContain('Test User');
    expect(callArg.html).toContain('comedian');
    expect(callArg.html).toContain('2025-11-20');
    expect(callArg.html).toContain('Test error');
    expect(callArg.html).toContain('Failed to send confirmation email');
  });

  it('sends error notification without optional context', async () => {
    await sendEmailErrorNotification(
      'user@example.com',
      'waitlist',
      new Error('Rate limit exceeded')
    );

    expect(mockSend).toHaveBeenCalledTimes(1);

    const callArg = mockSend.mock.calls[0][0];
    expect(callArg.subject).toBe('Email Error: Failed to send waitlist email');
    expect(callArg.html).toContain('user@example.com');
    expect(callArg.html).toContain('Rate limit exceeded');
    expect(callArg.html).toContain('Failed to send waitlist email');
  });

  it('handles cancellation error notifications', async () => {
    await sendEmailErrorNotification(
      'user@example.com',
      'cancellation',
      new Error('API failure'),
      {
        fullName: 'Jane Doe',
        type: 'audience'
      }
    );

    expect(mockSend).toHaveBeenCalledTimes(1);

    const callArg = mockSend.mock.calls[0][0];
    expect(callArg.subject).toBe('Email Error: Failed to send cancellation email');
    expect(callArg.html).toContain('Jane Doe');
    expect(callArg.html).toContain('audience');
  });

  it('does not throw if error notification itself fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockSend.mockRejectedValueOnce(new Error('Resend API down'));

    // Should not throw
    await expect(
      sendEmailErrorNotification(
        'user@example.com',
        'confirmation',
        new Error('Original error')
      )
    ).resolves.toBeUndefined();
  });

  it('formats error messages correctly for non-Error objects', async () => {
    await sendEmailErrorNotification(
      'user@example.com',
      'confirmation',
      { code: 'INVALID_EMAIL', details: 'Malformed address' }
    );

    expect(mockSend).toHaveBeenCalledTimes(1);
    const callArg = mockSend.mock.calls[0][0];
    expect(callArg.html).toContain('INVALID_EMAIL');
    expect(callArg.html).toContain('Malformed address');
  });
});

describe('sendCancellationNotification', () => {
  beforeEach(() => {
    mockSend.mockClear();
    mockSend.mockResolvedValue({ data: { id: 'test-email-id' } });
  });

  it('sends cancellation notification without note', async () => {
    await sendCancellationNotification(
      'comedian@example.com',
      'John Doe',
      'comedian'
    );

    expect(mockSend).toHaveBeenCalledTimes(1);
    const callArg = mockSend.mock.calls[0][0];

    expect(callArg.subject).toBe('Open Mic Cancellation: John Doe');
    expect(callArg.html).toContain('John Doe');
    expect(callArg.html).toContain('comedian@example.com');
    expect(callArg.html).toContain('comedian');
    expect(callArg.html).not.toContain('Reason:');
  });

  it('sends cancellation notification with note', async () => {
    await sendCancellationNotification(
      'comedian@example.com',
      'John Doe',
      'comedian',
      'Schedule conflict - have to work late'
    );

    expect(mockSend).toHaveBeenCalledTimes(1);
    const callArg = mockSend.mock.calls[0][0];

    expect(callArg.subject).toBe('Open Mic Cancellation: John Doe');
    expect(callArg.html).toContain('John Doe');
    expect(callArg.html).toContain('comedian@example.com');
    expect(callArg.html).toContain('comedian');
    expect(callArg.html).toContain('Reason:');
    expect(callArg.html).toContain('Schedule conflict - have to work late');
  });

  it('sends cancellation notification for audience member', async () => {
    await sendCancellationNotification(
      'audience@example.com',
      'Jane Smith',
      'audience',
      'Found other plans'
    );

    expect(mockSend).toHaveBeenCalledTimes(1);
    const callArg = mockSend.mock.calls[0][0];

    expect(callArg.subject).toBe('Open Mic Cancellation: Jane Smith');
    expect(callArg.html).toContain('Jane Smith');
    expect(callArg.html).toContain('audience@example.com');
    expect(callArg.html).toContain('audience');
    expect(callArg.html).toContain('Found other plans');
  });
});

describe('buildDayOfReminder', () => {
  const base = {
    signupId: 'signup-1',
    startsAt: new Date('2026-11-12T00:00:00Z'), // 7pm EST on Nov 11
    checkInBy: new Date('2026-11-11T23:45:00Z'),
    timezone: 'America/New_York',
    comicCount: 12,
  };

  it('gives comics the full rundown with times in the event timezone', () => {
    const { subject, html } = buildDayOfReminder({ ...base, type: 'comedian' });
    expect(subject).toBe("Reminder: you're signed up for tonight's open mic at Crave @7pm");
    expect(html).toContain('showing up by 6:45');
    expect(html).toContain('We start at 7:00pm');
    expect(html).toContain('/cancel?id=signup-1&type=comedian');
    expect(html).toContain('/list');
  });

  it('gives audience one line with the comic count and the sign-off', () => {
    const { subject, html } = buildDayOfReminder({ ...base, type: 'audience' });
    expect(subject).toBe("Reminder: tonight's open mic at Crave @7pm");
    expect(html).toContain("You're signed up to watch tonight's open mic!");
    expect(html).toContain('come any time. 12 comics are signed up to perform.');
    expect(html).toContain('Thanks!<br>Tavi');
    expect(html).not.toContain('cancel');
    expect(html).not.toContain('/list');
  });
});

describe('sendConfirmationEmail', () => {
  beforeEach(() => {
    mockSend.mockClear();
    mockSend.mockResolvedValue({ data: { id: 'test-email-id' } });
  });

  const send = (comicCount?: number) =>
    sendConfirmationEmail('a@example.com', 'audience', 'signup-1', new Date('2025-12-03'), '19:00', 'America/New_York', comicCount);

  it('tells same-day audience how many comics are signed up', async () => {
    await send(13);
    expect(mockSend.mock.calls[0][0].html).toContain('! 13 comics are signed up to perform. See you there!');
  });

  it('leaves the count out when none is given', async () => {
    await send();
    expect(mockSend.mock.calls[0][0].html).not.toContain('signed up to perform');
  });
});
