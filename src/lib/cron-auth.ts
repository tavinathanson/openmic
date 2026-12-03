/**
 * True when a request comes from Vercel Cron. Vercel sends the project's
 * CRON_SECRET as a bearer token; without that variable set, nothing gets in.
 */
export function isCronRequest(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  return !!secret && request.headers.get('authorization') === `Bearer ${secret}`;
}
