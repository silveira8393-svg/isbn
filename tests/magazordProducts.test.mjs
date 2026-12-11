import { mfaToken } from './helpers/mfa.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
const fixtures=JSON.parse(await readFile('tests/fixtures/magazord-products.json','utf8'));
const built=await build({stdin:{resolveDir:process.cwd(),loader:'ts',contents:`export * from './server/magazordProducts';export * from './shared/magazordProducts';`},bundle:true,write:false,platform:'node',format:'esm'});
const api=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const uid='11111111-1111-4111-8111-111111111111',store='22222222-2222-4222-8222-222222222222';
const env={MAGAZORD_BASE_URL:'https://livrariasul.painel.magazord.com.br/api',MAGAZORD_API_USER:'synthetic-user',MAGAZORD_API_PASSWORD:'synthetic-password',MAGAZORD_STORE_ID:store,SUPABASE_URL:'https://database.invalid',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture'};
const page=(items,limit)=>Response.json({status:'success',data:{items,total:items.length,page:1,limit,total_pages:items.length?1:0,has_more:false}});
function network({member=true,profile=true,activeStore=true,override,fixture=structuredClone(fixtures)}={}){
 const calls=[];const fetcher=async(input,init)=>{const url=new URL(input);calls.push({url,init});assert.equal(init.method,'GET');assert.equal(init.redirect,'error');
  if(url.hostname==='database.invalid'){
   assert.ok(!init.headers.Authorization.startsWith('Basic'));
   if(url.pathname==='/auth/v1/user')return Response.json({id:uid});
   if(url.pathname==='/rest/v1/profiles')return Response.json([{id:uid,active:profile}]);
   if(url.pathname==='/rest/v1/store_users')return Response.json(member?[{user_id:uid,store_id:store,role:'operator',active:true}]:[]);
   if(url.pathname==='/rest/v1/stores')return Response.json([{id:store,active:activeStore}]);
  }
  assert.equal(url.origin,'https://livrariasul.painel.magazord.com.br');assert.ok(init.headers.Authorization.startsWith('Basic'));
  if(override){const r=await override(url,init);if(r)return r;}
  if(url.pathname==='/api/v2/site/produtoDerivacoes'){
   assert.ok(url.searchParams.get('codigo'));return page(fixture.children.filter(c=>c.codigo===url.searchParams.get('codigo')),Number(url.searchParams.get('limit')));
  }
  if(url.pathname==='/api/v2/site/produto'){
   assert.ok(url.searchParams.get('ean'));const matches=fixture.children.filter(c=>[c.ean,...(c.derivacaoEan||[]).map(x=>x.ean)].includes(url.searchParams.get('ean')));
   return page(fixture.parents.filter(p=>matches.some(c=>c.agrupador===p.codigo)),Number(url.searchParams.get('limit')));
  }
  const match=url.pathname.match(/^\/api\/v2\/site\/produto\/([^/]+)(\/derivacao)?$/);assert.ok(match,'Unexpected API path');
  const p=fixture.parents.find(p=>p.codigo===decodeURIComponent(match[1]));if(!p)return new Response(null,{status:404});
  return Response.json({status:'success',data:match[2]?fixture.children.filter(c=>c.agrupador===p.codigo):p});
 };return{calls,fetcher,fixture};
}
const query=(kind,value)=>api.normalizeProductQuery(kind,value);
const request=(kind='child',value='FIXTURE-U-001',headers={})=>new Request('https://isbn.invalid/api/magazord/products?'+new URLSearchParams({kind,value}),{headers:{authorization:`Bearer ${mfaToken(uid)}`,'x-isbn-store-id':store,...headers}});
const lookup=async(kind,value,flags={})=>{const n=network(flags);return{n,result:await api.createProductLookup({env,fetcher:n.fetcher})(query(kind,value))};};

test('exact parent query returns only its related children',async()=>{const {result,n}=await lookup('parent','FIXTURE-U-P');assert.equal(result.status,'found');assert.equal(result.parents[0].code,'FIXTURE-U-P');assert.deepEqual(result.parents[0].children.map(c=>c.code),['FIXTURE-U-001']);assert.equal(n.calls.length,2);});
test('exact child query verifies Filho to Pai association using direct parent GET',async()=>{const {result,n}=await lookup('child','FIXTURE-U-001');assert.equal(result.status,'found');assert.equal(result.parents[0].code,'FIXTURE-U-P');assert.equal(result.parents[0].children[0].code,'FIXTURE-U-001');assert.equal(n.calls[1].url.pathname,'/api/v2/site/produto/FIXTURE-U-P');});
test('existing NEW retains commercial identifiers without stock quantities',async()=>{const {result}=await lookup('child','9788551003664');assert.equal(result.parents[0].code,'FIXTURE-N-P');assert.equal(result.parents[0].children[0].ean,'9788551003664');assert.ok(!JSON.stringify(result).includes('quantidade'));});
test('existing USED retains independent internal code even when inactive',async()=>{const {result}=await lookup('child','FIXTURE-U-002');assert.equal(result.parents[0].children[0].code,'FIXTURE-U-002');assert.equal(result.parents[0].active,false);assert.equal(result.parents[0].children[0].active,false);});
test('EAN locates distinct NEW and USED copies without selecting or merging them',async()=>{const {result}=await lookup('ean','9788551003664');assert.equal(result.status,'multiple');assert.equal(result.match,'bibliographic');assert.deepEqual(result.parents.flatMap(p=>p.children.map(c=>c.code)),['9788551003664','FIXTURE-U-001','FIXTURE-U-002']);assert.equal(result.selected,undefined);});
test('two USED copies with one bibliographic ISBN remain distinct under one parent too',async()=>{const n=network();n.fixture.children[2].agrupador='FIXTURE-U-P';const result=await api.createProductLookup({env,fetcher:n.fetcher})(query('parent','FIXTURE-U-P'));assert.equal(result.status,'multiple');assert.equal(result.parents[0].children.length,2);assert.notEqual(result.parents[0].children[0].code,result.parents[0].children[1].code);});
test('ISBN-free product is found by exact internal code without generating an EAN',async()=>{const {result}=await lookup('child','FIXTURE-X-001');assert.equal(result.status,'found');assert.equal(result.parents[0].children[0].ean,null);assert.equal(result.match,'commercial');});
test('completed empty filtered query and documented parent 404 mean not found',async()=>{for(const kind of ['parent','child'])assert.equal((await lookup(kind,'FIXTURE-MISSING')).result.status,'not_found');const {result}=await lookup('ean','9788535914849');assert.equal(result.status,'not_found');});
test('HTTP errors, malformed data and unexpected list 404 are unavailable, never not-found',async()=>{for(const status of [401,403,404,429,500,503]){const {result}=await lookup('child','FIXTURE-U-001',{override:()=>new Response('synthetic-password',{status})});assert.equal(result.status,'unavailable');assert.ok(!JSON.stringify(result).includes('synthetic-password'));}const {result}=await lookup('parent','FIXTURE-U-P',{override:()=>Response.json({status:'success',data:{codigo:'OTHER'}})});assert.equal(result.status,'unavailable');});
test('timeout during response streaming is unavailable',async()=>{const n=network({override:()=>new Response(new ReadableStream({start(){}}),{headers:{'content-type':'application/json'}})});const result=await api.createProductLookup({env,fetcher:n.fetcher,timeoutMs:15})(query('child','FIXTURE-U-001'));assert.equal(result.status,'unavailable');assert.equal(result.code,'timeout');});
test('mismatched parent relationships are rejected',async()=>{const {result}=await lookup('parent','FIXTURE-U-P',{override:url=>url.pathname.endsWith('/derivacao')?Response.json({status:'success',data:[fixtures.children[2]]}):null});assert.equal(result.status,'unavailable');assert.equal(result.code,'invalid_relationship');});
test('exact commercial matching rejects partial code matches and never cleans separators',async()=>{const {result}=await lookup('child','FIXTURE-U-001',{override:url=>url.pathname.endsWith('produtoDerivacoes')?page([fixtures.children[2]],20):null});assert.equal(result.status,'not_found');assert.deepEqual(query('child','  Ab-001.2  '),{kind:'child',value:'Ab-001.2'});});
test('ISBN-10 query uses existing canonical ISBN-13, while internal codes never become ISBN',async()=>{assert.deepEqual(query('ean','8551003666'),{kind:'ean',value:'9788551003664'});assert.equal(query('ean','FIXTURE-U-001'),null);assert.equal(query('ean','9788551003665'),null);const {result}=await lookup('ean','8551003666');assert.equal(result.parents.length,3);});
test('bounded partial results are explicit, and partial absence is not reported as not-found',async()=>{const n=network({override:url=>url.pathname.endsWith('produtoDerivacoes')?Response.json({status:'success',data:{items:[fixtures.children[2]],page:1,limit:20,total:21,total_pages:2,has_more:true}}):null});const r=await api.createProductLookup({env,fetcher:n.fetcher})(query('child','MISSING'));assert.equal(r.status,'unavailable');assert.equal(r.code,'query_limit');assert.equal(n.calls.length,1);});
test('EAN-filtered parent without verifiable EAN derivation fails closed',async()=>{const {result}=await lookup('ean','9788551003664',{override:url=>url.pathname.endsWith('/derivacao')?Response.json({status:'success',data:[]}):null});assert.equal(result.status,'unavailable');assert.equal(result.code,'unverified_ean');});
test('response contains only necessary identifiers and status, not prices or condition inference',async()=>{const {result}=await lookup('ean','9788551003664');const text=JSON.stringify(result);for(const field of ['preco','fixtureCondition','quantidade','synthetic-password','synthetic-user'])assert.ok(!text.includes(field));});
test('unauthenticated caller never reaches Auth, Magazord or cache',async()=>{const n=network();const h=api.createMagazordProductsFunction({env,fetcher:n.fetcher});const r=await h(new Request('https://isbn.invalid/api/magazord/products?kind=child&value=FIXTURE-U-001'));assert.equal(r.status,401);assert.equal(n.calls.length,0);});
test('active operational store membership is required; another tenant cannot reuse credentials',async()=>{for(const flags of [{member:false},{profile:false},{activeStore:false}]){const n=network(flags);assert.equal((await api.createMagazordProductsFunction({env,fetcher:n.fetcher})(request())).status,403);assert.ok(n.calls.every(c=>c.url.hostname==='database.invalid'));}const n=network();assert.equal((await api.createMagazordProductsFunction({env,fetcher:n.fetcher})(request('child','FIXTURE-U-001',{'x-isbn-store-id':uid}))).status,403);assert.equal(n.calls.length,0);});
test('short cache deduplicates lookup but validates session and store on every request',async()=>{let now=0;const n=network();const h=api.createMagazordProductsFunction({env,fetcher:n.fetcher,now:()=>now});assert.equal((await h(request())).status,200);await h(request());assert.equal(n.calls.filter(c=>c.url.hostname!=='database.invalid').length,2);assert.equal(n.calls.filter(c=>c.url.pathname==='/auth/v1/user').length,2);now=31000;await h(request());assert.equal(n.calls.filter(c=>c.url.hostname!=='database.invalid').length,4);});
test('missing configuration is unavailable; unsupported methods, unsafe queries and cross-origin calls are blocked',async()=>{const n=network();const h=api.createMagazordProductsFunction({env,fetcher:n.fetcher});assert.equal((await h(new Request('https://isbn.invalid/api/magazord/products',{method:'POST'}))).status,405);assert.equal((await h(request('child','../secret'))).status,400);assert.equal((await h(request('child','FIXTURE-U-001',{origin:'https://other.invalid'}))).status,403);assert.equal(n.calls.length,0);assert.equal((await api.createMagazordProductsFunction({env:{...env,MAGAZORD_STORE_ID:''},fetcher:n.fetcher})(request())).status,503);});
test('all fixture operations are GETs and never query stock or mutation endpoints',async()=>{for(const [kind,value]of [['parent','FIXTURE-U-P'],['child','FIXTURE-U-002'],['ean','9788551003664']]){const {n}=await lookup(kind,value);assert.ok(n.calls.length<=8);for(const {url,init}of n.calls){assert.equal(init.method,'GET');assert.ok(!url.pathname.includes('estoque'));assert.equal(init.body,undefined);}}});
test('early exact EAN route authenticates every request, bypasses cache and rejects unsafe modes',async()=>{
 const n=network(),h=api.createMagazordProductsFunction({env,fetcher:n.fetcher});
 const exact=(headers={})=>{const r=request('ean','9788551003664',headers);return new Request(r.url+'&exactEan=1',r);};
 for(let i=0;i<2;i++){const r=await h(exact());assert.equal(r.status,200);assert.equal((await r.json()).status,'multiple');}
 assert.equal(n.calls.filter(c=>c.url.pathname==='/auth/v1/user').length,2);
 assert.equal(n.calls.filter(c=>c.url.pathname==='/api/v2/site/produto').length,2);
 assert.equal((await h(exact({'x-isbn-store-id':uid}))).status,403);
 assert.equal((await h(exact({authorization:''}))).status,401);
 assert.equal((await h(exact({origin:'https://other.invalid'}))).status,403);
 for(const suffix of ['&exactEan=1','&exactEan=0'])assert.equal((await h(new Request(request().url+suffix))).status,400);
 assert.equal((await h(new Request(exact().url+'&exactEan=1'))).status,400);
 const denied=network({member:false}),deniedHandler=api.createMagazordProductsFunction({env,fetcher:denied.fetcher});
 assert.equal((await deniedHandler(exact())).status,403);assert.equal(denied.calls.some(c=>c.url.hostname!=='database.invalid'),false);
});
test('exact EAN mode rejects ISBN equivalence while ordinary bibliography retains it',async()=>{
 const flags={override:url=>url.pathname==='/api/v2/site/produto'?page([fixtures.parents[0]],5):url.pathname.endsWith('/derivacao')?Response.json({status:'success',data:[{...fixtures.children[0],ean:'8551003666',derivacaoEan:[]}]}):null};
 const n=network(flags),result=await api.createProductLookup({env,fetcher:n.fetcher,exactEan:true})(query('ean','9788551003664'));
 assert.equal(result.status,'unavailable');assert.equal((await lookup('ean','9788551003664',flags)).result.status,'found');
});
// Explicit .js extensions are equivalent for this source comparison; all function bodies remain frozen.
const normalizeSource = source => source.replaceAll('\r\n','\n').replace(/(from\s+['"]\.\.?\/[^'"]+)\.js(['"])/g, '$1$2');
test('unrelated category UI, manual rules, bibliography, images and laboratory presentation match the stage baseline',async()=>{for(const path of ['src/components/magazord/MagazordCategoryPicker.tsx','src/utils/draft.ts','src/services/magazordMockService.ts','src/components/BookDetailsCard.tsx','src/services/amazonOfficial.ts','src/services/amazonLabClient.ts','src/services/brasilApi.ts','src/services/distribuidoraCuritiba.ts','src/services/googleBooks.ts','server/amazonAuthorization.ts'])assert.ok(normalizeSource(await readFile(path,'utf8'))===normalizeSource(execFileSync('git',['show','e04d31566d9a4791f019f48c3a16894088d2925c:'+path],{encoding:'utf8'})),path);});
