import test from 'node:test';
import assert from 'node:assert/strict';
import {profileCode,profileAppLink,safeAvatar,getSharedProfile,mountProfilePage} from '../public/invitation-assets/shared-profile.js';
const valid={valid:true,inviter_display_name:'Jane Reynolds',inviter_username:'jane',inviter_avatar_url:'https://images.example.test/avatar.jpg',phone:'private',location:'private'};
const reply=value=>({ok:true,json:async()=>value});
test('legacy routes and static fallback preserve the same validated friend code',()=>{
 assert.equal(profileCode('/invite/abcdefgh'),'ABCDEFGH');assert.equal(profileCode('/invite/ABCDEFGH/'),'ABCDEFGH');assert.equal(profileCode('/shared-profile.html','?code=ABCDEFGH'),'ABCDEFGH');assert.equal(profileAppLink('abcdefgh'),'spotted://invite/ABCDEFGH');
 for(const path of ['/invite/ABCD0FGH','/invite/%','/invite/ABCDEFGH/other','/other'])assert.equal(profileCode(path),null);
 assert.equal(profileCode('/invite/invalid','?code=ABCDEFGH'),null);
});
test('profile preview is a read-only allowlisted projection, not a membership grant',async()=>{
 const calls=[];const result=await getSharedProfile('ABCDEFGH',async(url,options)=>{calls.push([url,options]);return reply(valid)});
 assert.deepEqual(result,{name:'Jane Reynolds',username:'jane',avatar:valid.inviter_avatar_url});assert.equal(calls.length,1);assert.match(calls[0][0],/rpc\/validate_invite_code$/);assert.deepEqual(JSON.parse(calls[0][1].body),{code_to_check:'ABCDEFGH'});assert.equal(calls[0][1].headers.Authorization,undefined);
 assert.equal(await getSharedProfile('bad',()=>{throw Error('Unexpected call')}),null);
 assert.equal(await getSharedProfile('ABCDEFGH',async()=>reply({valid:false})),null);
 await assert.rejects(getSharedProfile('ABCDEFGH',async()=>({ok:false})),/unavailable/);
});
test('avatars never accept executable, insecure or credential-bearing URLs',()=>{
 for(const value of [null,'javascript:alert(1)','data:image/svg+xml,x','http://x.test/a','https://user:secret@x.test/a','https://x.test:444/a'])assert.equal(safeAvatar(value),null);
});
function dom(){const elements=new Map();const el=()=>({hidden:false,textContent:'',events:{},addEventListener(n,f){this.events[n]=f;}});return {getElementById(id){if(!elements.has(id))elements.set(id,el());return elements.get(id)},querySelector:()=>({content:''})};}
test('failed loading can retry; repeated retry taps produce only one request',async()=>{
 const doc=dom();let calls=0,resolve;
 await mountProfilePage(doc,{pathname:'/invite/ABCDEFGH',search:''},async()=>{calls++;if(calls===1)throw Error('offline');return new Promise(r=>resolve=r)});
 assert.equal(doc.getElementById('profile-retry').hidden,false);assert.equal(doc.getElementById('open-profile').hidden,true);assert.match(doc.getElementById('profile-status').textContent,/retry/);
 const click=doc.getElementById('profile-retry').events.click,p=click();await click();assert.equal(calls,2);resolve(reply(valid));await p;
 assert.equal(doc.getElementById('open-profile').href,'spotted://invite/ABCDEFGH');assert.equal(doc.getElementById('open-profile').hidden,false);assert.equal(doc.getElementById('profile-title').textContent,'Jane Reynolds');
});
test('invalid links offer honest recovery without an active profile action',async()=>{
 const doc=dom();await mountProfilePage(doc,{pathname:'/invite/INVALID0'},()=>{throw Error('Should not fetch')});
 assert.equal(doc.getElementById('open-profile').hidden,true);assert.match(doc.getElementById('profile-status').textContent,/new profile link/);
});
test('open is explicit with no redirect; copying keeps the same connection code and has a denied-permission fallback',async()=>{
 for(const allowed of [true,false]){const doc=dom();let copied;const location={pathname:'/invite/ABCDEFGH',search:''};
 await mountProfilePage(doc,location,async()=>reply(valid),{writeText:async code=>{if(!allowed)throw Error('denied');copied=code}});
 doc.getElementById('open-profile').events.click();assert.equal(doc.getElementById('open-help').hidden,false);assert.equal(location.pathname,'/invite/ABCDEFGH');
 await doc.getElementById('copy-code').events.click();assert.equal(copied,allowed?'ABCDEFGH':undefined);assert.match(doc.getElementById('copy-status').textContent,allowed?/copied/:/Press and hold/);
 }
});
