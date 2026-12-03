// Run by the day-of-reminders GitHub Actions schedule, which only polls:
// runDayOfReminders decides whether it's actually time to send.
import { runDayOfReminders } from '../src/lib/reminders';
import { db } from '../src/lib/db';

runDayOfReminders(new Date(), { test: false })
  .then((run) => {
    console.log(run.message);
    if (run.failed.length) process.exitCode = 1;
  })
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.destroy());
