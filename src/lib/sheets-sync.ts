import { google, type sheets_v4 } from 'googleapis';
import { format, subDays } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';
import { db } from './db';

/** Lowercased emails already in the main sheet's "Email" column. */
async function getExistingEmails(sheets: sheets_v4.Sheets, sheetId: string): Promise<Set<string>> {
  const response = await sheets.spreadsheets.values.get({ spreadsheetId: sheetId, range: '1:10000' });
  const [headers = [], ...rows] = response.data.values || [];
  const col = headers.findIndex((h: string) => h.toLowerCase().trim() === 'email');
  if (col === -1) throw new Error('No "Email" column found in the main sheet');
  return new Set(rows.map((r) => r[col]).filter(Boolean).map((e: string) => e.toLowerCase().trim()));
}

/** Create a "New Comedians - <date>" spreadsheet holding the given [email, name] rows. Returns its URL. */
async function createDateSheet(sheets: sheets_v4.Sheets, date: string, rows: string[][]): Promise<string> {
  const created = await sheets.spreadsheets.create({
    requestBody: {
      properties: { title: `New Comedians - ${date}` },
      sheets: [{ properties: { title: 'New Emails' } }],
    },
  });
  const id = created.data.spreadsheetId!;
  await sheets.spreadsheets.values.update({
    spreadsheetId: id,
    range: 'New Emails!A1',
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [['Email', 'Name', 'Date'], ...rows.map((r) => [...r, date])] },
  });
  return `https://docs.google.com/spreadsheets/d/${id}`;
}

/**
 * The day after an open mic, put any comedian emails that aren't already in the
 * main Google Sheet into a new "New Comedians - <date>" sheet for manual review.
 * Returns a one-line description of what happened.
 */
export async function syncNewComedianEmails(now: Date = new Date()): Promise<string> {
  const sheetId = process.env.GOOGLE_SHEET_ID;
  const key = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  if (!sheetId || !key) return 'Google Sheets sync is not configured (GOOGLE_SHEET_ID, GOOGLE_SERVICE_ACCOUNT_KEY).';

  const yesterday = format(subDays(toZonedTime(now, 'America/New_York'), 1), 'yyyy-MM-dd');
  const date = await db.selectFrom('open_mic_dates').select(['id', 'date']).where('date', '=', yesterday).executeTakeFirst();
  if (!date) return `No open mic on ${yesterday}, so nothing to sync.`;

  const auth = new google.auth.GoogleAuth({
    credentials: JSON.parse(key),
    scopes: ['https://www.googleapis.com/auth/spreadsheets', 'https://www.googleapis.com/auth/drive.file'],
  });
  const sheets = google.sheets({ version: 'v4', auth });

  const existing = await getExistingEmails(sheets, sheetId);
  const signups = await db
    .selectFrom('sign_ups')
    .innerJoin('people', 'people.id', 'sign_ups.person_id')
    .select(['people.email as email', 'people.full_name as full_name'])
    .where('sign_ups.signup_type', '=', 'comedian')
    .where('sign_ups.open_mic_date_id', '=', date.id)
    .orderBy('sign_ups.created_at', 'asc')
    .execute();
  const newRows = signups
    .filter((s) => s.email && !existing.has(s.email.toLowerCase().trim()))
    .map((s) => [s.email, s.full_name || '']);
  if (newRows.length === 0) return `No new comedian emails from ${date.date}.`;

  const url = await createDateSheet(sheets, date.date, newRows);
  return `Created a sheet with ${newRows.length} new comedian email(s) from ${date.date}: ${url}`;
}
