import { NextResponse, after } from 'next/server';
import { fromZonedTime } from 'date-fns-tz';
import { requireAdmin } from '@/lib/admin-auth';
import { getActiveOpenMicDate } from '@/lib/repos/dates';
import { runDayOfReminders } from '@/lib/reminders';
import { sendReminderReport } from '@/lib/resend';
import { formatClock, todayEastern } from '@/lib/openMic';

// The test waits in the background until its send time, within this limit.
export const maxDuration = 300;
const MAX_WAIT_MS = 4 * 60_000;

/**
 * Schedule a real test of the day-of reminders for HH:mm today (show timezone).
 * At that moment, on the real clock, the reminder logic runs against the
 * upcoming show's signups with the chosen time standing in for 10am. Only the
 * organizer is emailed, and nothing is recorded.
 */
export async function POST(request: Request) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const { time } = await request.json();
    const show = await getActiveOpenMicDate();
    const sendAt = fromZonedTime(`${todayEastern()}T${time}`, show.timezone);
    const wait = sendAt.getTime() - Date.now();
    if (isNaN(wait)) return NextResponse.json({ error: 'Pick a time' }, { status: 400 });
    if (wait > MAX_WAIT_MS) {
      return NextResponse.json({ error: 'Pick a time within the next 4 minutes' }, { status: 400 });
    }

    after(async () => {
      await new Promise((r) => setTimeout(r, Math.max(0, wait)));
      const run = await runDayOfReminders(new Date(), { test: true, show, sendAt });
      if (!run.ran) {
        await sendReminderReport({ test: true, eventDate: show.date, sent: [], failed: [], note: run.message });
      }
    });

    const at = formatClock(sendAt, show.timezone);
    return NextResponse.json({
      message:
        wait > 0
          ? `Scheduled. At ${at} the reminder run will fire using the ${show.date} show's signups, and you'll get the test emails then.`
          : `Running now using the ${show.date} show's signups. Check your email.`,
    });
  } catch (error) {
    console.error('Reminder test error:', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Reminder test failed' }, { status: 500 });
  }
}
