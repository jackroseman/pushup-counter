/** True when Apple or Supabase sent the person back with an error, such as cancelling the sign-in. */
export function signInFailedInUrl(search: string, hash: string): boolean {
  const query = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.replace(/^#/, ''));
  return query.has('error') || query.has('error_code') || fragment.has('error') || fragment.has('error_code');
}
