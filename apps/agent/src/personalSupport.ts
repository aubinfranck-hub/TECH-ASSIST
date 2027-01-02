/** URL locale au produit, seulement après accord utilisateur. Aucun token ou mot de passe transmis. */
export function personalSupportUrl(site: string, code: string | undefined): string | null {
  if (!code || !/^\d{9}$/.test(code)) return null;
  try {
    const origin = new URL(site);
    if (origin.protocol !== 'https:' || origin.username || origin.password) return null;
    const url = new URL('/session', origin.origin);
    url.searchParams.set('code', code);
    return url.href;
  } catch { return null; }
}
