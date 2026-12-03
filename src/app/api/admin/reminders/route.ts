import { NextResponse } from 'next/server';
import { fromZonedTime } from 'date-fns-tz';
import { requireAdmin } from '@/lib/admin-auth';
import { getActiveOpenMicDate } from '@/lib/repos/dates';
import { runDayOfReminders } from '@/lib/reminders';

/**
 * Test the day-of reminders as if it were a given time (HH:mm) on the upcoming
 * show's date, in the show's timezone. Never emails anyone but the organizer
 * and never records anything.
 */
export async function POST(request: Request) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const { time } = await request.json();
    const date = await getActiveOpenMicDate();
    const now = fromZonedTime(`${date.date}T${time}`, date.timezone);
    if (isNaN(now.getTime())) {
      return NextResponse.json({ error: 'Pick a time' }, { status: 400 });
    }
    const run = await runDayOfReminders(now, { test: true });
    return NextResponse.json({ ...run, message: `As if it were ${time} on ${date.date}: ${run.message}` });
  } catch (error) {
    console.error('Reminder test error:', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Reminder test failed' }, { status: 500 });
  }
}
