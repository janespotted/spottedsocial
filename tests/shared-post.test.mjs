import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {sharedPostId,sharedPostAppLink} from '../public/invitation-assets/shared-post.js';
const id='11111111-1111-4111-8111-111111111111';
test('post links preserve only a UUID and open the existing native post-detail route',()=>{
 assert.equal(sharedPostId('/post/'+id),id);assert.equal(sharedPostAppLink('/shared-post.html','?id='+id),'spotted://post-detail?postId='+id);
 for(const path of ['/post/javascript:alert(1)','/post/'+id+'/other','/unknown'])assert.equal(sharedPostId(path),null);
});
test('shared posts expose no public post data and have no automatic store redirect',()=>{
 const js=readFileSync(new URL('../public/invitation-assets/shared-post.js',import.meta.url),'utf8');assert.doesNotMatch(js,/fetch\(|supabase|setTimeout|location\.href\s*=/);
 const html=readFileSync(new URL('../public/shared-post.html',import.meta.url),'utf8');assert.match(html,/Posts stay private/);assert.match(html,/id6760576197/);
});
