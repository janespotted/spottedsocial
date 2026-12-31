import { getSharedProfile, profileAppLink, profileCode, validCardKey } from '../public/invitation-assets/shared-profile.js';

const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#39;');

// A regular connection link. Never expose a recipient's address book entry
// in a URL or depend on a crawler running JS to build the Messages preview.
export async function friendPage(value, transport = fetch, card = null) {
  const code = typeof value === 'string' && /^[A-HJ-NP-Z2-9]{8}$/i.test(value)
    ? profileCode('/invite/' + value) : null;
  let profile;
  let offline = false;
  if (code) {
    try { profile = await getSharedProfile(code, transport, AbortSignal.timeout(3000)); }
    catch { offline = true; }
  }
  const first = profile?.name.split(/\s+/)[0];
  const who = first && first.length <= 22 && profile.name !== 'Your friend' ? escape(first) : 'A friend';
  const title = profile ? who + ' invited you to Spotted' : offline ? 'Check your invite' : 'Invite unavailable';
  const detail = profile ? 'Tap the card to connect. New to Spotted? Request access with your phone number.'
    : offline ? 'We couldn’t check this link. Try again in a moment.' : 'Ask your friend for a new link.';
  const app = profile ? profileAppLink(code) : null;
  const personalized = profile && validCardKey(card);
  const artwork = personalized
    ? `/api/friend-card?code=${code}&card=${card}`
    : '/brand/friend-invite-v3.png';
  const image = escape(artwork);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#110a24">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<title>${title}</title>
<meta name="description" content="${detail}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Spotted">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${detail}">
${profile ? `<meta property="og:image" content="https://go.joinspottedapp.com${image}">
<meta property="og:image:type" content="image/png">
${personalized ? '' : '<meta property="og:image:width" content="960"><meta property="og:image:height" content="960">'}
<meta name="twitter:card" content="summary_large_image">
<meta property="og:image:alt" content="Your Spotted invitation in a violet envelope.">` : ''}
<meta name="apple-itunes-app" content="app-id=6760576197${app ? ', app-argument=' + app : ''}">
<link rel="icon" type="image/png" href="https://go.joinspottedapp.com/brand/friend-icon-v3.png" sizes="192x192">
<link rel="apple-touch-icon" href="https://go.joinspottedapp.com/brand/friend-icon-v3.png" sizes="192x192">
<link rel="stylesheet" href="/invitation-assets/pearl.css">
<style>
body { background-image:radial-gradient(ellipse at 50% 34%, #603586 0%, #271841 32%, #110a24 66%); }
section { margin:20px auto; }
.invite { display:block; width:min(100%, 342px, 46svh); margin:auto; border-radius:22px; overflow:hidden; }
.invite img { width:100%; max-width:none; }
.invite:active { opacity:.85; }
h1 { text-wrap:balance; }
.primary { border-radius:30px; }
details { font-size:13px; line-height:1.55; color:#b6adbf; }
summary { cursor:pointer; min-height:44px; color:#dac2ff; line-height:44px; }
code { display:block; font:500 18px Montserrat, sans-serif; letter-spacing:3px; color:white; user-select:all; }
@media(max-height:670px) {
  main { padding-top:calc(18px + env(safe-area-inset-top)); }
  section { margin:12px auto; }
  .invite { width:min(100%, 39svh); }
  h1 { margin-top:8px; }
  p { font-size:14px; }
}
</style>
</head>
<body><main>
<header>Spotted</header>
<section>
${app ? `<a class="invite" href="${app}" aria-label="Accept invite and open Spotted"><img src="${image}" width="960" height="960" alt="Accept invite"></a>` : ''}
<h1>${title}.</h1>
<p>${detail}</p>
</section>
<footer>
${offline ? '<a class="primary" href="">Try again</a>' : ''}

<a href="https://apps.apple.com/app/id6760576197">Get Spotted</a>
${app ? `<details><summary>Need your friend’s code?</summary>Reopen this invite, or go to Friends → Share profile → Have a friend’s code? and enter <code>${code}</code></details>` : ''}
</footer>
</main></body></html>`;
}

export default async function friend(req, res) {
  if (!['GET', 'HEAD'].includes(req.method)) return res.status(405).end();
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.status(200).end(await friendPage(req.query.code, fetch, req.query.card));
}
