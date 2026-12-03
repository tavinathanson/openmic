import { getOpenMicDateOn } from './repos/dates';
import { claimReminder, listComediansForDate, listReminderRecipients } from './repos/signups';
import { getCheckInOpensAt, getEventStart, getReminderSendAt, todayEastern, formatClock } from './openMic';
import { sendDayOfReminder, sendReminderReport, type ReminderPerson } from './resend';
import type { OpenMicDate } from './db-types';

// Resend's default rate limit is a few requests per second; stay under it.
const SEND_SPACING_MS = 600;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Comics on the lineup for a date: off the waitlist and not marked as not coming. */
export async function countPerformingComics(dateId: string): Promise<number> {
  const comics = await listComediansForDate(dateId);
  return comics.filter((c) => !c.is_waitlist && c.check_in_status !== 'not_coming').length;
}

export interface ReminderRun {
  test: boolean;
  ran: boolean; // false when there was no show or it wasn't reminder time
  message: string;
  sent: ReminderPerson[];
  failed: ReminderPerson[];
}

/**
 * Decide whether day-of reminders go out at `now`, and send them. Reminders go
 * out from 10am in the event's timezone until showtime, to each person once.
 *
 * In test mode nobody else is emailed and nothing is recorded: the organizer
 * gets one sample of each email plus a report of who would have gotten one.
 * Tests can pass the show and the send time to use instead of today's show at 10am.
 * Otherwise each person is claimed right before their email, and the organizer
 * gets a report naming anyone whose reminder failed.
 */
export async function runDayOfReminders(
  now: Date,
  { test, show, sendAt: sendAtOverride }: { test: boolean; show?: OpenMicDate; sendAt?: Date }
): Promise<ReminderRun> {
  const done = (message: string, sent: ReminderPerson[] = [], failed: ReminderPerson[] = [], ran = true) =>
    ({ test, ran, message, sent, failed });
  const skip = (message: string) => done(message, [], [], false);

  const today = todayEastern(now);
  const date = show ?? (await getOpenMicDateOn(today));
  if (!date) return skip(`No open mic on ${today}, so no reminders.`);

  const sendAt = sendAtOverride ?? getReminderSendAt(date.date, date.timezone);
  const startsAt = getEventStart(date.date, date.time, date.timezone);
  if (now < sendAt) return skip(`Too early: reminders for ${date.date} go out at ${formatClock(sendAt, date.timezone)}.`);
  if (now >= startsAt) return skip(`Too late: the ${date.date} show has already started, so no reminders.`);

  const comicCount = await countPerformingComics(date.id);
  const email = {
    startsAt,
    checkInBy: getCheckInOpensAt(date.date, date.time, date.timezone),
    timezone: date.timezone,
    comicCount,
  };
  const recipients = (await listReminderRecipients(date.id, sendAt)).map((r) => ({
    id: r.id,
    name: r.full_name || r.email,
    email: r.email,
    type: r.signup_type,
  }));

  if (test) {
    for (const type of ['comedian', 'audience'] as const) {
      await sendDayOfReminder({ ...email, signupId: 'test', type }); // no recipient: a sample to the organizer
    }
    await sendReminderReport({ test, eventDate: date.date, sent: recipients, failed: [] });
    return done(`Would send ${recipients.length} reminder(s). Samples and the list were emailed to you.`, recipients);
  }

  if (recipients.length === 0) return done('Everyone has already been reminded.');

  const sent: ReminderPerson[] = [];
  const failed: ReminderPerson[] = [];
  for (const r of recipients) {
    try {
      if (!(await claimReminder(r.id))) continue; // another run got them
      await sendDayOfReminder({ ...email, signupId: r.id, type: r.type }, r.email);
      sent.push(r);
    } catch (err) {
      failed.push({ ...r, error: err instanceof Error ? err.message : String(err) });
    }
    await sleep(SEND_SPACING_MS);
  }

  if (sent.length || failed.length) {
    await sendReminderReport({ test, eventDate: date.date, sent, failed });
  }
  return done(`Sent ${sent.length} reminder(s), ${failed.length} failed.`, sent, failed);
}
