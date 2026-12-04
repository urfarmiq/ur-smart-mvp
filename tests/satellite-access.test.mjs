import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../satellite-backend/worker.js';

const FIELD='11111111-1111-4111-8111-111111111111';
const OWNER='22222222-2222-4222-8222-222222222222';
const OTHER='44444444-4444-4444-8444-444444444444';
const ORIGIN='https://ur-smart-urfarmiq.pages.dev';
const TODAY=new Date().toISOString().slice(0,10);
const GEOMETRY={type:'Polygon',coordinates:[[[44,33],[44.001,33],[44.001,33.001],[44,33.001],[44,33]]]};
const ENV={SENTINEL_CLIENT_ID:'fixture-private-client',SENTINEL_CLIENT_SECRET:'fixture-private-sentinel-secret',SUPABASE_URL:'https://supabase.test',SUPABASE_PUBLISHABLE_KEY:'fixture-public-key'};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
const request=(body={field_id:FIELD},{path='/',headers={},url}={})=>new Request(url||'https://worker.test'+path,{method:'POST',headers:{Origin:ORIGIN,Authorization:'Bearer fixture-owner-session','Content-Type':'application/json',...headers},body:JSON.stringify(body)});
async function fixture(run,{owner=OWNER,boundaryOwner=OWNER,custom}={}){
 const original=globalThis.fetch,calls=[];
 globalThis.fetch=async(url,options={})=>{
  const href=String(url);calls.push({url:href,options});
  if(custom){const response=await custom(href,options);if(response)return response;}
  if(href.endsWith('/auth/v1/user'))return json({id:owner,is_anonymous:false});
  if(href.includes('/rest/v1/research_orders?'))return json([]);
  if(href.includes('/rest/v1/fields?'))return json([{id:FIELD,farms:{owner_id:owner}}]);
  if(href.includes('/rest/v1/field_boundaries?'))return json([{owner_id:boundaryOwner,geometry:GEOMETRY,area_m2:10000}]);
  if(href.includes('/openid-connect/token'))return json({access_token:'fixture-private-upstream-token'});
  if(href.endsWith('/statistics/v1'))return json({data:[{interval:{from:TODAY+'T00:00:00Z'},outputs:{indices:{bands:{B0:{stats:{mean:.5,sampleCount:10,noDataCount:0}},B1:{stats:{mean:.2}}}}}}],geometryPixelCount:10});
  if(href.endsWith('/process/v1'))return new Response(new Uint8Array([137,80,78,71]),{headers:{'Content-Type':'image/png'}});
  throw Error('Unexpected fixture URL: '+href);
 };
 try{return await run(calls);}finally{globalThis.fetch=original;}
}
const providerCalls=calls=>calls.filter(c=>c.url.includes('/openid-connect/token')||c.url.endsWith('/statistics/v1')||c.url.endsWith('/process/v1'));
const entitlementCalls=calls=>calls.filter(c=>c.url.endsWith('/rpc/satellite_access_status'));

test('satellite status is free by default and never exposes provider credentials',async()=>{
 const response=await worker.fetch(new Request('https://worker.test/satellite/status',{headers:{Origin:ORIGIN}}),ENV),body=await response.json();
 assert.equal(response.status,200);assert.equal(body.available,true);assert.equal(body.paid_service,false);assert.equal(body.free_launch,true);assert.equal(body.manual_admin_approval_required,false);assert.equal(body.quote_required,false);assert.equal(body.customer_acceptance_required,false);assert.equal(body.authenticated_owner_required,true);
 for(const secret of [ENV.SENTINEL_CLIENT_ID,ENV.SENTINEL_CLIENT_SECRET])assert.ok(!JSON.stringify(body).includes(secret));
});

test('statistics and imagery are free for an authenticated owner without payment RPC',async()=>{
 for(const body of [{field_id:FIELD},{field_id:FIELD,action:'imagery',map_date:TODAY,map_index:'NDRE'}])await fixture(async calls=>{
  const response=await worker.fetch(request(body),ENV),result=body.action==='imagery'?null:await response.json();
  assert.equal(response.status,200);if(result)assert.equal(result.field_id,FIELD);
  assert.equal(entitlementCalls(calls).length,0);assert.ok(providerCalls(calls).length>=2);
  for(const call of calls)assert.ok(!JSON.stringify(call.options).includes(ENV.SENTINEL_CLIENT_SECRET));
 });
});

test('free satellite analysis still requires a valid login session',async()=>{
 await fixture(async calls=>{
  const response=await worker.fetch(request({}, {headers:{Authorization:''}}),ENV);
  assert.equal(response.status,401);assert.equal(providerCalls(calls).length,0);
 });
});

test('free satellite analysis cannot read another owner field boundary',async()=>{
 await fixture(async calls=>{
  const response=await worker.fetch(request(),ENV);assert.equal(response.status,404);
  assert.equal(entitlementCalls(calls).length,0);assert.equal(providerCalls(calls).length,0);
 },{boundaryOwner:OTHER});
});

test('malformed requests fail before calling Copernicus',async()=>{
 for(const body of ['{broken','null','[]',{}, {field_id:'not-a-uuid'}, {field_id:FIELD,action:'unsupported'}])await fixture(async calls=>{
  const response=await worker.fetch(request(body),ENV);assert.equal(response.status,400);assert.equal(providerCalls(calls).length,0);
 });
});

test('research report imagery remains scoped to an authenticated completed paid report',async()=>{
 await fixture(async calls=>{
  const response=await worker.fetch(request({order_id:FIELD},{path:'/research/imagery'}),ENV);
  assert.equal(response.status,404);assert.equal(providerCalls(calls).length,0);
 });
});
