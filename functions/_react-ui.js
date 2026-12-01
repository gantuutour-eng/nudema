// Opt-in migration: operational URLs keep their current application by default.
const REACT_PAGES = new Set(['/', '/search', '/product', '/admin', '/design-system']);
export function requestsReactUi(request) {
  const url = new URL(request.url);
  return url.searchParams.get('ui') === 'react' && REACT_PAGES.has(url.pathname);
}
export async function serveReactUi(context) {
  const url = new URL(context.request.url);
  const pathname = url.pathname;
  url.pathname = '/react-ui/';
  url.search = '';
  url.hash = '';
  const response = await context.env.ASSETS.fetch(new Request(url, context.request));
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-cache, must-revalidate');
  headers.set('Content-Location', pathname);
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  return new Response(response.body, {status:response.status, statusText:response.statusText, headers});
}
