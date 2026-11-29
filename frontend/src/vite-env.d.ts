/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY: string;
  readonly VITE_DEMO_MODE?: string;
  readonly VITE_DEMO_LOGIN?: string;
  /** D253: the hosted project's region (e.g. ap-southeast-2); Edge Functions then run next to the database. */
  readonly VITE_SUPABASE_FUNCTIONS_REGION?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
