import { NextResponse } from 'next/server';
import { isCronRequest } from '@/lib/cron-auth';
import { syncNewComedianEmails } from '@/lib/sheets-sync';

/** Vercel Cron calls this each morning to collect new comedian emails from last night's mic. */
export async function GET(request: Request) {
  if (!isCronRequest(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const message = await syncNewComedianEmails();
  console.log(message);
  return NextResponse.json({ message });
}
