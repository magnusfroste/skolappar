/** An app's page: /app/<slug>, the readable address (server/slug.mjs); /app/<id> for an app without one. */
export const appPath = (app: { id: string; slug?: string | null }) => `/app/${app.slug || app.id}`;
