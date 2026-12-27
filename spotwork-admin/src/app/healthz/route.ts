/** Container health check. Says nothing about the API, which has its own. */
export const GET = () => Response.json({ status: 'ok' });
