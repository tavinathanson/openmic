import { NextResponse } from 'next/server';
import { isCronRequest } from '@/lib/cron-auth';
import { runDayOfReminders } from '@/lib/reminders';

// Sends are spaced out for Resend's rate limit, so a big night takes a while.
export const maxDuration = 300;

/** Vercel Cron polls this; runDayOfReminders decides whether it's time to send. */
export async function GET(request: Request) {
  if (!isCronRequest(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const run = await runDayOfReminders(new Date(), { test: false });
  console.log(run.message);
  return NextResponse.json(run, { status: run.failed.length ? 500 : 200 });
}
