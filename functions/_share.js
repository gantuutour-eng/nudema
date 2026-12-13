const origin = 'https://nudema-mongolia.com';
const escapeAttribute = value => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
  .replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// Get only public fields. Leave the static JPEG in place for missing products or D1 errors.
export async function productPreview(context, response) {
  const id = new URL(context.request.url).searchParams.get('id');
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)) ||
      response.status !== 200 || context.request.method !== 'GET') return response;
  let product;
  try {
    product = await context.env.DB.prepare(`
      SELECT p.value ->> '$.title' AS title,
             coalesce(nullif(p.value ->> '$.img', ''), p.value ->> '$.images[0]') AS image
      FROM app_state AS s, json_each(s.value) AS p
      WHERE s.name='products' AND p.value ->> '$.id' = ?
        AND coalesce(p.value ->> '$.draft', 0) = 0 LIMIT 1
    `).bind(Number(id)).first();
  } catch {
    return response;
  }
  if (!product?.title) return response;
  const title = escapeAttribute(String(product.title).replace(/\s+/g,' ').trim().slice(0,160));
  const url = origin + '/product?id=' + id;
  const key = /^\/api\/images\/(\d{13}-[a-f0-9]{32}\.webp)$/.exec(product.image)?.[1];
  let html = await response.text();
  html = html.replace(/<meta property="og:title"[^>]*>/, () => `<meta property="og:title" content="${title} | NUDEMA">`)
    .replace(/<meta property="og:url"[^>]*>/, () => `<meta property="og:url" content="${url}">`)
    .replace(/<link id="seoCanonical"[^>]*>/, () => `<link id="seoCanonical" rel="canonical" href="${url}">`);
  if (key) {
    // Keep the JPEG as a second Open Graph image for clients without WebP support.
    html = html.replace(/<meta name="twitter:image"[^>]*>/, () => `<meta name="twitter:image" content="${origin}/share/${key}">`);
    html = html.replace('<meta property="og:image"', () => `<meta property="og:image" content="${origin}/share/${key}">
<meta property="og:image:type" content="image/webp">
<meta property="og:image:alt" content="${title}">
<meta property="og:image"`);
  }
  const headers = new Headers(response.headers);
  for (const name of ['Content-Length','Content-Encoding','ETag','Last-Modified']) headers.delete(name);
  headers.set('Cache-Control', 'no-store');
  return new Response(html, {headers});
}
