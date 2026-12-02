export function sharedPostId(pathname, search = '') {
  const match = /^\/post\/([^/]+)\/?$/.exec(pathname);
  const value = match ? match[1] : pathname === '/shared-post.html' ? new URLSearchParams(search).get('id') : null;
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value : null;
}
export function sharedPostAppLink(pathname, search) {
  const id = sharedPostId(pathname, search);
  return id ? 'spotted://post-detail?postId=' + id : null;
}
// Never fetch or embed the post, its author, media, audience or comments on the public page.
if (typeof document !== 'undefined') {
  const link = sharedPostAppLink(location.pathname, location.search);
  if (link) {
    const open = document.getElementById('open-post'); open.href = link; open.hidden = false;
    document.querySelector('meta[name="apple-itunes-app"]').content = 'app-id=6760576197, app-argument=' + link;
  } else document.getElementById('post-status').textContent = 'This link is unavailable. Ask your friend to share it again.';
}
