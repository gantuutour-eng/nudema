// Public product uploads use immutable keys. Crawlers cannot fetch /api/ paths.
import { onRequestGet as loadImage } from '../api/images/[key].js';

export async function onRequestGet(context) {
  const key = context.params.key;
  if (!/^\d{13}-[a-f0-9]{32}\.webp$/.test(key)) return new Response(null, {status: 404});
  const image = await loadImage(context);
  if (image.ok) return image;
  return Response.redirect('https://nudema-mongolia.com/assets/brand/nudema-share-v1.jpg', 302);
}

export async function onRequestHead(context) {
  const response = await onRequestGet(context);
  return new Response(null, {status: response.status, headers: response.headers});
}
