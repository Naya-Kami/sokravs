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

/**
 * サーバーや内部データ由来のカラー絵文字を除去し、古典テーブルトップ盤面の活字トーンに揃える
 */
export function cleanGameText(text: string): string {
  return text.replace(/[\p{Extended_Pictographic}\u2600-\u27BF]\uFE0F?\s*/gu, '').trim();
}
