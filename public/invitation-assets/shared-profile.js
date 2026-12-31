const endpoint = 'https://rwavbyvdytdegntdryll.supabase.co/rest/v1/rpc/validate_invite_code';
const publishableKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ3YXZieXZkeXRkZWdudGRyeWxsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU2MjQ5NzksImV4cCI6MjA5MTIwMDk3OX0.5JNlNJ8HkEGvrfhDdsHzOWBSbUZm8V1hbfaY9Clpz94";
export function profileCode(pathname, search = '') {
  let value;
  try { const match = /^\/invite\/([^/]+)\/?$/.exec(pathname); value = match ? decodeURIComponent(match[1]) : pathname === '/shared-profile.html' ? new URLSearchParams(search).get('code') : null; } catch { return null; }
  return typeof value === 'string' && /^[A-HJ-NP-Z2-9]{8}$/i.test(value) ? value.toUpperCase() : null;
}
export function profileAppLink(code) { return profileCode('/invite/' + code) ? 'spotted://invite/' + code.toUpperCase() : null; }
export function safeAvatar(value) {
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password && !url.port ? url.href : null; } catch { return null; }
}
export async function getSharedProfile(code, transport = fetch, signal) {
  if (!profileAppLink(code)) return null;
  const response = await transport(endpoint, {method:'POST', headers:{apikey:publishableKey,'Content-Type':'application/json'},body:JSON.stringify({code_to_check:code.toUpperCase()}),signal});
  if (!response.ok) throw new Error('Profile unavailable');
  const value = await response.json();
  if (!value?.valid) return null;
  return {name:typeof value.inviter_display_name === 'string' && value.inviter_display_name.trim() ? value.inviter_display_name.trim() : 'Your friend', username:typeof value.inviter_username === 'string' ? value.inviter_username : '', avatar:safeAvatar(value.inviter_avatar_url)};
}
export function mountProfilePage(doc, location, transport = fetch, clipboard = globalThis.navigator?.clipboard) {
  const code = profileCode(location.pathname, location.search), title = doc.getElementById('profile-title'), status = doc.getElementById('profile-status'), retry = doc.getElementById('profile-retry'), open = doc.getElementById('open-profile'), avatar = doc.getElementById('profile-avatar');
  let loading = false;
  async function load() {
    if (loading) return;
    loading = true; retry.hidden = true; open.hidden = true; avatar.hidden = true; status.textContent = 'Loading this profile…';
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const profile = code ? await getSharedProfile(code, transport, controller.signal) : null;
      if (!profile) { title.textContent = 'This link is unavailable.'; status.textContent = 'Ask your friend for a new profile link.'; return; }
      title.textContent = profile.name; doc.title = profile.name + ' · Spotted';
      doc.getElementById('profile-handle').textContent = profile.username ? '@' + profile.username : 'ON SPOTTED';
      doc.getElementById('profile-initial').textContent = profile.name.slice(0, 1).toUpperCase();
      if (profile.avatar) { avatar.src = profile.avatar; avatar.hidden = false; avatar.onerror = () => {avatar.hidden = true;}; }
      status.textContent = 'Find your friend. Meet them out.';
      open.href = profileAppLink(code); open.hidden = false;
      doc.getElementById('connection-help').hidden = false; doc.getElementById('profile-code').textContent = code;
      doc.querySelector('meta[name="apple-itunes-app"]').content = 'app-id=6760576197, app-argument=' + open.href;
    } catch { title.textContent = 'Let’s try that again.'; status.textContent = 'Couldn’t load this profile. Check your connection and retry.'; retry.hidden = false; }
    finally { clearTimeout(timeout); loading = false; }
  }
  retry.addEventListener('click', load);
  // Explicit handoff only: never race an installed app with a timed Store redirect.
  open.addEventListener('click', () => { doc.getElementById('open-help').hidden = false; });
  doc.getElementById('copy-code').addEventListener('click', async () => {
    const message = doc.getElementById('copy-status');
    try { if (!clipboard?.writeText) throw new Error('Unavailable'); await clipboard.writeText(code); message.textContent = 'Code copied.'; }
    catch { message.textContent = 'Press and hold the code to copy it.'; }
  });
  return load();
}
if (typeof document !== 'undefined') void mountProfilePage(document, location);

// A preview is readable only with the per-draft capability and its matching
// profile code. No caller supplies a fetch URL.
export function validCardKey(value) {
  return typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
}
export async function readInviteCard(code, key, transport = fetch) {
  if (!validCardKey(key) || typeof code !== 'string' || !/^[A-HJ-NP-Z2-9]{8}$/.test(code)) return null;
  const response = await transport(endpoint.replace('/validate_invite_code','/read_friend_card'), {
    method: 'POST', signal: AbortSignal.timeout(3000),
    headers: { apikey: publishableKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_code: code, p_card: key }),
  });
  return response.ok ? response.json() : null;
}
