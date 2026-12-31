import { readFile } from 'node:fs/promises';
import { readInviteCard, validCardKey } from '../public/invitation-assets/shared-profile.js';

export async function cardImage(code, key, transport = fetch) {
  const encoded = await readInviteCard(code, key, transport).catch(() => null);
  if (typeof encoded === 'string' && encoded.length <= 1677724) {
    const image = Buffer.from(encoded, 'base64');
    if (image.length >= 64 && image.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return image;
  }
  // Links forwarded after the artwork expires must still open a valid invite.
  return readFile(new URL('../public/brand/friend-invite-v3.png', import.meta.url));
}

export default async function image(req, res) {
  res.setHeader('Cache-Control','private, no-store, max-age=0');
  res.setHeader('X-Robots-Tag','noindex, noimageindex, noarchive');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  if (!['GET','HEAD'].includes(req.method)) return res.status(405).end();
  if (!validCardKey(req.query.card) || typeof req.query.code !== 'string' || !/^[A-HJ-NP-Z2-9]{8}$/.test(req.query.code)) {
    return res.status(404).end();
  }
  const image = await cardImage(req.query.code, req.query.card);
  res.setHeader('Content-Type','image/png');
  res.setHeader('Content-Length', String(image.length));
  return res.status(200).end(req.method === 'HEAD' ? undefined : image);
}
