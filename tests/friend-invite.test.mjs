import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { friendPage } from '../api/friend.js';

const read = file => readFileSync(new URL('../' + file,import.meta.url));
const profile = name => async (url, options) => {
  assert.match(url,/rpc\/validate_invite_code$/);
  assert.deepEqual(JSON.parse(options.body), {code_to_check:'ABCD2345'});
  return {ok:true,json:async()=>({valid:true,inviter_display_name:name,inviter_avatar_url:'https://example.org/abc',phone:'5550189'})};
};
test('Friend invites leave plain profile routing independent', () => {
  const rules = JSON.parse(read('vercel.json')).rewrites.filter(r=>r.source==='/invite/:code');
  assert.deepEqual(rules.map(r=>r.destination),['/api/friend?code=:code','/shared-profile.html?code=:code']);
  assert.deepEqual(rules[0].has,[{type:'query',key:'via',value:'friend'}]);
  assert.equal(rules[1].has, undefined);
});
test('Messages sees the inviter first name and common artwork, with ordinary connection handoff', async()=>{
  const page=await friendPage('abcd2345',profile('Kit James'));
  assert.match(page,/og:title" content="Kit invited you to Spotted"/);
  assert.match(page,/og:image" content="https:\/\/go.joinspottedapp.com\/brand\/friend-invite-v3.png"/);
  assert.match(page,/href="spotted:\/\/invite\/ABCD2345"/);
  assert.match(page,/Request access/);
  for (const rel of ['icon','apple-touch-icon']) {
    const link = page.split('<link ').find(line=>line.startsWith('rel="'+rel+'"'));
    assert.ok(link.includes('href="https://go.joinspottedapp.com/brand/friend-icon-v3.png"'));
  }
  assert.doesNotMatch(page,/spotted-(?:app-icon|favicon)-v1/);
  assert.doesNotMatch(page,/James|example.org|5550189|early access|expires in|picked you/i);
  for(const [name,w,h] of [['friend-invite',960,960],['friend-icon',192,192]]){
    const image=read('public/brand/'+name+'-v3.png');
    assert.ok(image.length<1000000);
    assert.deepEqual([image.readUInt32BE(16),image.readUInt32BE(20)],[w,h]);
  }
});
test('Inviter text is escaped, invalid and unavailable links have no invitation actions',async()=>{
  assert.match(await friendPage('ABCD2345',profile('"><script>alert(1)')), /&quot;&gt;&lt;script&gt;/);
  let calls=0;
  for(const c of ['xyz',null,['ABCD2345'],'ABCD2345/','ABCD2345?pass=pearl']){
    assert.match(await friendPage(c,()=>{calls++}), /Invite unavailable/);
  }
  assert.equal(calls,0);
  const bad=await friendPage('ABCD2345',async()=>({ok:true,json:async()=>({valid:false})}));
  assert.doesNotMatch(bad,/spotted:\/\/invite|og:image|invited you/);
  assert.match(await friendPage('ABCD2345',async()=>{throw Error('offline')}), /Try again/);
});

import { cardImage } from '../api/friend-card.js';
const key = 'bb454ae7-0993-4c43-b6f2-a748f125564d';

test('Messages and the web accept link use the same card without putting the photo key into the app',async()=>{
  const html = await friendPage('ABCD2345',profile('Kit James'),key);
  const picture = '/api/friend-card?code=ABCD2345&amp;card='+key;
  assert.ok(html.includes('property="og:image" content="https://go.joinspottedapp.com'+picture+'"'));
  assert.ok(html.includes('<a class="invite" href="spotted://invite/ABCD2345" aria-label="Accept invite and open Spotted"><img src="'+picture+'"'));
  assert.doesNotMatch(html,/ABCD2345\?via=friend|\bphoto\.png|file:\/\//);
  const malformed=await friendPage('ABCD2345',profile('Kit James'),'"><script>alert(1)</script>');
  assert.doesNotMatch(malformed,/script>|api\/friend-card/);
  const unverified=await friendPage('ABCD2345',async()=>({ok:true,json:async()=>({valid:false})}),key);
  assert.doesNotMatch(unverified,/api\/friend-card|spotted:\/\/invite|Accept invite/);
});
test('The preview service requires an exact token and falls back to generic art for expired cards',async()=>{
  const sample=read('public/brand/friend-icon-v3.png');
  const result=await cardImage('ABCD2345',key,async (url,opts)=>{
    assert.match(url,/\/rpc\/read_friend_card$/);
    assert.deepEqual(JSON.parse(opts.body),{p_code:'ABCD2345',p_card:key});
    return {ok:true,json:async()=>sample.toString('base64')};
  });
  assert.deepEqual(result,sample);
  const generic=read('public/brand/friend-invite-v3.png');
  for(const response of [null, 'not an image', false]) {
    assert.deepEqual(await cardImage('ABCD2345',key,async()=>({ok:true,json:async()=>response})),generic);
  }
  let calls=0;
  assert.deepEqual(await cardImage('ABCD2345','not-a-key',()=>{calls++;}),generic);
  assert.equal(calls,0);
});
