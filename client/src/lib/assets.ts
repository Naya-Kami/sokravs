/**
 * GitHub Pages などのサブパス配信（例: /sokravs/）でも
 * /images/... のアセットを正しく解決するヘルパー
 */
export function resolveAssetUrl(url: string): string {
  if (!url) return url;
  if (/^(https?:)?\/\//i.test(url) || url.startsWith('data:') || url.startsWith('blob:')) {
    return url;
  }
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const stripped = url.startsWith('/') ? url.slice(1) : url;
  return `${normalizedBase}${stripped}`;
}
