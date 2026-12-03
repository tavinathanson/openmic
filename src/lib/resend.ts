import { Resend } from 'resend';
import { format } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';
import { getDateText } from './date-utils';
import { VENUE_MAP_URL, VENUE_NAME, formatClock } from './openMic';

if (!process.env.RESEND_API_KEY) {
  throw new Error('Missing env.RESEND_API_KEY');
}

if (!process.env.NEXT_PUBLIC_APP_EMAIL) {
  throw new Error('Missing env.NEXT_PUBLIC_APP_EMAIL');
}

if (!process.env.EXTRA_NOTIFY_EMAIL) {
  throw new Error('Missing env.EXTRA_NOTIFY_EMAIL');
}

export const resend = new Resend(process.env.RESEND_API_KEY);

const SENDER_NAME = process.env.NODE_ENV === 'development' 
  ? 'Tavi Nathanson Test Account'
  : 'Tavi Nathanson';

const EXTRA_NOTIFY_EMAIL = process.env.EXTRA_NOTIFY_EMAIL;
const FROM = `${SENDER_NAME} <${process.env.NEXT_PUBLIC_APP_EMAIL}>`;

function cancelUrlFor(id: string, type: 'comedian' | 'audience'): string {
  return `${process.env.NEXT_PUBLIC_APP_URL}/cancel?id=${id}&type=${type}`;
}

interface EmailParams {
  email: string;
  id: string;
  date: Date;
  time: string;
  timezone?: string;
  type?: 'comedian' | 'audience';
  isWaitlist?: boolean;
  comicCount?: number;
}

/** e.g. "12 comics are signed up to perform." */
function comicsSentence(count: number): string {
  return `${count} comic${count === 1 ? ' is' : 's are'} signed up to perform.`;
}

async function sendEmail({
  email,
  id,
  date,
  time,
  timezone = 'America/New_York',
  type = 'comedian',
  isWaitlist = false,
  comicCount,
}: EmailParams) {
  // Validate date
  if (!date || isNaN(date.getTime())) {
    throw new Error('Invalid date provided for email');
  }

  const cancelUrl = cancelUrlFor(id, type);
  
  // Format the date text using timezone-aware logic
  const dateText = getDateText(date, timezone);

  // Format time from 24h to 12h (time is already in correct local timezone)
  const [hours, minutes] = time.split(':');
  const formattedTime = format(new Date(2000, 0, 1, parseInt(hours), parseInt(minutes)), 'h:mm a');

  let message: string;
  if (isWaitlist) {
    message = `Thank you for adding your name to the waitlist for the Crave Laughs open mic at ${formattedTime} ${dateText}! I'll let you know if a spot opens up.`;
  } else if (type === 'comedian') {
    message = `Thank you for signing up to perform at the Crave Laughs open mic at ${formattedTime} ${dateText}! If you can't make it, please cancel your spot by replying to this email or <a href="${cancelUrl}">clicking here</a>. Canceling is fine, no-showing is not.`;
  } else {
    message = `Thank you for signing up to attend the Crave Laughs open mic night at ${formattedTime} ${dateText}!${comicCount === undefined ? '' : ` ${comicsSentence(comicCount)}`} See you there!`;
  }
  
  await resend.emails.send({
    from: FROM,
    to: email,
    bcc: EXTRA_NOTIFY_EMAIL,
    subject: isWaitlist 
      ? 'Crave Laughs Open Mic Waitlist Confirmation'
      : 'Crave Laughs Open Mic Signup Confirmation',
    html: `<p>${message}</p>`,
  });
}

export async function sendConfirmationEmail(
  email: string, 
  type: 'comedian' | 'audience', 
  id: string,
  date: Date,
  time: string,
  timezone: string = 'America/New_York',
  comicCount?: number
) {
  return sendEmail({
    email,
    id,
    date,
    time,
    timezone,
    type,
    comicCount,
  });
}

export async function sendWaitlistEmail(
  email: string,
  id: string,
  date: Date,
  time: string,
  timezone: string = 'America/New_York'
) {
  return sendEmail({
    email,
    id,
    date,
    time,
    timezone,
    isWaitlist: true
  });
}

export async function sendWaitlistPromotionEmail(
  email: string,
  id: string,
  date: Date,
  time: string,
  timezone: string = 'America/New_York'
) {
  if (!date || isNaN(date.getTime())) {
    throw new Error('Invalid date provided for email');
  }

  const cancelUrl = cancelUrlFor(id, 'comedian');
  const dateText = getDateText(date, timezone);
  const [hours, minutes] = time.split(':');
  const formattedTime = format(new Date(2000, 0, 1, parseInt(hours), parseInt(minutes)), 'h:mm a');

  await resend.emails.send({
    from: FROM,
    to: email,
    bcc: EXTRA_NOTIFY_EMAIL,
    subject: `You're off the waitlist for Crave Laughs Open Mic ${dateText}`,
    html: `<p>A spot opened up for the Crave Laughs open mic at ${formattedTime} ${dateText} and you're in! If you can't make it, please cancel your spot by replying to this email or <a href="${cancelUrl}">clicking here</a>. Canceling is fine, no-showing is not.</p>`,
  });
}

export async function sendCancellationNotification(
  email: string,
  fullName: string,
  type: 'comedian' | 'audience',
  note?: string
) {
  await resend.emails.send({
    from: FROM,
    to: EXTRA_NOTIFY_EMAIL,
    subject: `Open Mic Cancellation: ${fullName}`,
    html: `
      <p>Someone has cancelled their signup:</p>
      <ul>
        <li>Name: ${fullName}</li>
        <li>Email: ${email}</li>
        <li>Type: ${type}</li>
        ${note ? `<li>Reason: ${note}</li>` : ''}
      </ul>
    `,
  });
}

export async function sendEmailErrorNotification(
  failedEmail: string,
  errorType: 'confirmation' | 'waitlist' | 'cancellation' | 'signup_api_error',
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  error: any,
  context?: {
    fullName?: string;
    type?: string;
    date?: string;
    timestamp?: string;
  }
) {
  const isApiError = errorType === 'signup_api_error';
  const subject = isApiError
    ? 'API Error: Signup failed'
    : `Email Error: Failed to send ${errorType} email`;
  const footer = isApiError
    ? '<p>The signup FAILED. The user saw an error. You may want to reach out.</p>'
    : '<p>The signup was successful, but the user did not receive a confirmation email. You may want to contact them manually.</p>';

  try {
    await resend.emails.send({
      from: FROM,
      to: EXTRA_NOTIFY_EMAIL,
      subject,
      html: `
        <p><strong>${isApiError ? 'Signup API error' : `Failed to send ${errorType} email`}</strong></p>
        <ul>
          <li><strong>Email:</strong> ${failedEmail}</li>
          ${context?.fullName ? `<li><strong>Name:</strong> ${context.fullName}</li>` : ''}
          ${context?.type ? `<li><strong>Type:</strong> ${context.type}</li>` : ''}
          ${context?.date ? `<li><strong>Date:</strong> ${context.date}</li>` : ''}
          ${context?.timestamp ? `<li><strong>Timestamp:</strong> ${context.timestamp}</li>` : ''}
          <li><strong>Error:</strong> ${error?.message || JSON.stringify(error)}</li>
          ${error?.code ? `<li><strong>Code:</strong> ${error.code}</li>` : ''}
        </ul>
        ${footer}
      `,
    });
  } catch (notificationError) {
    // If we can't even send the error notification, just log it
    console.error('Failed to send error notification:', notificationError);
  }
}
export interface DayOfReminderParams {
  signupId: string;
  type: 'comedian' | 'audience';
  startsAt: Date;
  checkInBy: Date;
  timezone: string;
  comicCount: number;
}

const SIGN_OFF = `<p>Thanks!<br>Tavi<br><a href="https://tavicomedy.com">tavicomedy.com</a></p>`;

/** Subject and HTML for the 10am day-of reminder. Comics get the full rundown; audience get one line. */
export function buildDayOfReminder(p: DayOfReminderParams): { subject: string; html: string } {
  const start = formatClock(p.startsAt, p.timezone);
  const venue = `<a href="${VENUE_MAP_URL}">${VENUE_NAME}</a>`;

  if (p.type === 'audience') {
    return {
      subject: `Reminder: tonight's open mic at ${VENUE_NAME} @${start}`,
      html: `<p>You're signed up to watch tonight's open mic! The show starts at ${start} at ${venue}, come any time. ${comicsSentence(p.comicCount)}</p>\n${SIGN_OFF}`,
    };
  }

  const listUrl = `${process.env.NEXT_PUBLIC_APP_URL}/list`;
  return {
    subject: `Reminder: you're signed up for tonight's open mic at ${VENUE_NAME} @${start}`,
    html: [
      `<p>See you tonight at ${venue}! Order is by weighted lottery: extra "tickets" for signing up early online and showing up by ${formatInTimeZone(p.checkInBy, p.timezone, 'h:mm')}. <strong>We start at ${formatInTimeZone(p.startsAt, p.timezone, 'h:mmaaa')}.</strong></p>`,
      `<p>If you can't make it please let me know (or cancel <a href="${cancelUrlFor(p.signupId, 'comedian')}">here</a>) so I can open your spot for someone else.</p>`,
      `<p>Once we start, you can <strong>check the list anytime</strong> to see the order: <a href="${listUrl}">live updated order</a></p>`,
      SIGN_OFF,
    ].join('\n'),
  };
}

/**
 * Send one day-of reminder to `to`. With no recipient it's a test: the email
 * goes to the organizer instead, marked [TEST]. Throws if Resend rejects it.
 */
export async function sendDayOfReminder(p: DayOfReminderParams, to?: string): Promise<void> {
  const { subject, html } = buildDayOfReminder(p);
  const { error } = await resend.emails.send({
    from: FROM,
    to: to ?? EXTRA_NOTIFY_EMAIL,
    subject: to ? subject : `[TEST ${p.type}] ${subject}`,
    html,
  });
  if (error) throw new Error(`${error.name}: ${error.message}`);
}

export interface ReminderPerson {
  id: string;
  name: string;
  email: string;
  type: 'comedian' | 'audience';
  error?: string;
}

function personList(people: ReminderPerson[]): string {
  const items = people.map((p) => `<li>${p.name} (${p.email}, ${p.type})${p.error ? `: ${p.error}` : ''}</li>`);
  return `<ul>${items.join('')}</ul>`;
}

/** Tell the organizer who got the day-of reminder, and loudly, who didn't. */
export async function sendReminderReport(r: {
  test: boolean;
  eventDate: string;
  sent: ReminderPerson[];
  failed: ReminderPerson[];
  note?: string; // for a test run that didn't send, why not
}): Promise<void> {
  const subject = r.note
    ? `[TEST] Reminder run didn't send: ${r.note}`
    : r.test
    ? `[TEST] Day-of reminders for ${r.eventDate} would go to ${r.sent.length} people`
    : r.failed.length
      ? `${r.failed.length} people did NOT get their day-of reminder for ${r.eventDate}`
      : `Day-of reminders for ${r.eventDate} sent to ${r.sent.length} people`;
  const sections = [
    r.failed.length && `<p><strong>These people did NOT get a reminder. You may want to reach out:</strong></p>${personList(r.failed)}`,
    r.sent.length && `<p>${r.test ? 'Would send to' : 'Sent to'}:</p>${personList(r.sent)}`,
    r.test && '<p>This was a test. Only you were emailed and nothing was recorded.</p>',
  ];
  await resend.emails.send({ from: FROM, to: EXTRA_NOTIFY_EMAIL, subject, html: sections.filter(Boolean).join('\n') });
}
