import 'server-only';

/** Change à chaque mise en ligne (fourni par Vercel). */
export const VERSION = process.env.VERCEL_GIT_COMMIT_SHA || 'local';
