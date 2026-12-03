import { NextResponse } from 'next/server';
import { fromZonedTime } from 'date-fns-tz';
import { requireAdmin } from '@/lib/admin-auth';
import { runDayOfReminders } from '@/lib/reminders';

/**
 * Test the day-of reminders as if it were a given time (YYYY-MM-DDTHH:mm, Eastern).
 * Never emails anyone but the organizer and never records anything.
 */
export async function POST(request: Request) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { at } = await request.json();
  const now = fromZonedTime(String(at), 'America/New_York');
  if (isNaN(now.getTime())) {
    return NextResponse.json({ error: 'Pick a date and time' }, { status: 400 });
  }
  try {
    return NextResponse.json(await runDayOfReminders(now, { test: true }));
  } catch (error) {
    console.error('Reminder test error:', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Reminder test failed' }, { status: 500 });
  }
}
