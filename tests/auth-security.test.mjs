import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const html=await readFile(new URL('../auth.html',import.meta.url),'utf8');
assert.match(html,/id="loginMode"/);assert.match(html,/id="signupMode"/);assert.match(html,/Content-Security-Policy/);assert.match(html,/script-src-attr 'none'/);
const script=(await readFile(new URL('../auth.mjs',import.meta.url),'utf8')).replace(/^import[^\n]*\n/gm,'');
async function page(overrides={}){
 const calls=[],redirects=[];
 function el(value=''){return {value,textContent:'',disabled:false,hidden:false,required:false,type:'password',autocomplete:'current-password',attrs:{},listeners:{},addEventListener(n,h){this.listeners[n]=h;},setAttribute(n,v){this.attrs[n]=v;},focus(){this.focused=true;},reportValidity(){return true;}};}
 const ids=['email','password','fullName','confirmPassword','msg','loginForm','loginMode','signupMode','nameWrap','confirmWrap','pageTitle','pageIntro','passwordHint','submitAuth','logout','togglePassword'];
 const elements=Object.fromEntries(ids.map(id=>[id,el(id==='email'?'farmer@example.test':id==='password'?'existing6':'' )]));
 elements.loginForm.reportValidity=()=>true;
 const auth={async getSession(){return {data:{session:null},error:null};},async signInWithPassword(v){calls.push({method:'login',value:v});return {data:{session:{user:{id:'fixture'}}},error:null};},async signUp(v){calls.push({method:'signup',value:v});return {data:{session:null},error:null};},async signOut(){calls.push({method:'logout'});return {error:null};},...overrides};
 const context={createClient:()=>({auth}),withDeadline:p=>Promise.resolve(p),document:{getElementById:id=>elements[id],querySelectorAll:()=>ids.filter(id=>['loginMode','signupMode','submitAuth','logout','togglePassword'].includes(id)).map(id=>elements[id])},window:{location:{assign:p=>redirects.push(p)}},console:{log(){throw Error('must not log');}},};
 await vm.runInNewContext(script,context);
 const click=id=>elements[id].listeners.click();
 return {elements,calls,redirects,submit:()=>elements.loginForm.listeners.submit({preventDefault(){}}),click};
}
test('signup is guided, validates name and matching 12-character passphrases, and stores name only as auth metadata',async()=>{
 const p=await page();p.click('signupMode');p.elements.fullName.value='مزارع واسط';p.elements.password.value='shortpass11';p.elements.confirmPassword.value='shortpass11';await p.submit();assert.equal(p.calls.length,0);assert.match(p.elements.msg.textContent,/12 حرفاً/);
 p.elements.password.value='قمحنا_في_الموسم_2027';p.elements.confirmPassword.value='different';await p.submit();assert.equal(p.calls.length,0);assert.match(p.elements.msg.textContent,/غير متطابقتين/);
 p.elements.confirmPassword.value=p.elements.password.value;await p.submit();assert.equal(p.calls[0].method,'signup');assert.equal(p.calls[0].value.options.data.full_name,'مزارع واسط');assert.equal(p.elements.password.value,'');assert.equal(p.elements.confirmPassword.value,'');assert.match(p.elements.msg.textContent,/افتح بريدك الإلكتروني/);
});
test('existing shorter login passwords remain valid and redirect on success',async()=>{
 const p=await page();p.elements.password.value='old123';await p.submit();assert.equal(p.calls[0].method,'login');assert.equal(p.calls[0].value.password,'old123');assert.equal(p.elements.password.value,'');assert.deepEqual(p.redirects,['./dashboard.html']);
});
test('provider failures stay private and controls recover',async()=>{
 const marker='private-provider-detail';const p=await page({async signInWithPassword(){return {data:null,error:{message:marker}};},async signUp(){throw Error(marker);}});
 await p.submit();assert.match(p.elements.msg.textContent,/لم يتم الدخول/);assert.ok(!p.elements.msg.textContent.includes(marker));
 p.click('signupMode');p.elements.fullName.value='مزارع';p.elements.password.value='long synthetic passphrase';p.elements.confirmPassword.value=p.elements.password.value;await p.submit();assert.match(p.elements.msg.textContent,/الاتصال بالإنترنت/);assert.ok(!p.elements.msg.textContent.includes(marker));assert.ok(!p.elements.submitAuth.disabled);
});
test('concurrent submits cannot send credentials twice',async()=>{
 let resolve,requests=0;const p=await page({signInWithPassword(){requests++;return new Promise(done=>resolve=done);}});
 const pending=p.submit();await p.submit();assert.equal(requests,1);resolve({data:{session:null},error:null});await pending;assert.equal(p.elements.password.value,'');
});
test('session and logout failures are handled without exposing provider details',async()=>{
 const marker='private-session-detail';const p=await page({async getSession(){throw Error(marker);},async signOut(){throw Error(marker);}});
 await Promise.resolve();assert.ok(!p.elements.msg.textContent.includes(marker));await p.click('logout');assert.match(p.elements.msg.textContent,/تعذر الاتصال/);assert.ok(!p.elements.msg.textContent.includes(marker));
});
