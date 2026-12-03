// Manual run of the daily Google Sheets sync (normally done by Vercel Cron).
import { syncNewComedianEmails } from '../src/lib/sheets-sync';
import { db } from '../src/lib/db';

syncNewComedianEmails()
  .then((message) => console.log(message))
  .catch((err) => {
    console.error('Sync failed:', err);
    process.exitCode = 1;
  })
  .finally(() => db.destroy());
