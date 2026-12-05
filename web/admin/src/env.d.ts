/** Set at build time by vite.config.ts. */
declare const __ADMIN_ENV__: 'staging' | 'production';
/** The Supabase project URL and anon key for this deployment, or null when the build was given none. */
declare const __ADMIN_BACKEND__: { readonly url: string; readonly anonKey: string } | null;
