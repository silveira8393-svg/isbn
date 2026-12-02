import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mfaToken} from './helpers/mfa.mjs';
const built=await build({stdin:{resolveDir:process.cwd(),contents:"export * from './server/magazordSeo';export * from './shared/magazordSeo';export * from './server/magazordSeoSchemaDiagnostic';"},
  bundle:true,write:false,platform:'node',format:'esm'});
const {createMagazordSeoFunction,seoPage,seoPageIssue,seoSchemaFields}=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const store='22222222-2222-4222-8222-222222222222',actor='11111111-1111-4111-8111-111111111111',registration='33333333-3333-4333-8333-333333333333';
const privateText='PRIVATE META TEXT fixture-secret https://private.invalid/path';
const env={MAGAZORD_BASE_URL:'https://homologacaosilveiralab.painel.magazord.com.br/api',MAGAZORD_STORE_ID:store,
  MAGAZORD_API_USER:'fixture-user',MAGAZORD_API_PASSWORD:'fixture-secret',MAGAZORD_HOMOLOGATION_CHANNELS:JSON.stringify({[store]:1}),
  SUPABASE_URL:'https://auth.invalid',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture'};
const item=()=>({id:25,id_loja:1,title:privateText,metaDescription:privateText,titleSeo:'Unchanged'});
const listing=items=>Response.json({status:'success',data:{items,page:1,limit:25,has_more:false,total:items.length,total_pages:items.length?1:0}});
function fixture(config={}){
  let lists=0,finds=0,saved;const calls=[],reserved=[];
  const journal={registration:async()=>({id:registration,parent_code:config.parentCode || 'SEO-P',child_code:config.childCode || 'SEO-C'}),find:async()=>{finds++;return saved;},
    reserve:async job=>{reserved.push(job);saved=job;return job;},advance:()=>assert.fail('No journal transition allowed')};
  const handler=createMagazordSeoFunction({env:{...env,...config.env},journal,fetcher:async(target,init)=>{
    const url=new URL(target);calls.push({url,method:init.method});assert.equal(init.method,'GET','No remote write is allowed');
    if(url.origin==='https://auth.invalid'){
      if(url.pathname==='/auth/v1/user')return Response.json({id:actor});
      if(url.pathname==='/rest/v1/profiles')return Response.json([{id:actor,active:true}]);
      if(url.pathname==='/rest/v1/store_users')return Response.json([{store_id:store,user_id:actor,active:true,role:'operator'}]);
      if(url.pathname==='/rest/v1/stores')return Response.json([{id:store,active:true}]);
      assert.fail('Unexpected auth path');
    }
    assert.equal(url.origin,new URL(env.MAGAZORD_BASE_URL).origin);
    if(url.pathname==='/api/v2/site/paginas'){
      lists++;return config.firstList&&lists===1?config.firstList():lists>1&&config.secondList?config.secondList():listing([item()]);
    }
    assert.equal(url.pathname,'/api/v2/site/paginas/25');
    return config.detail?config.detail():Response.json({status:'success',data:item()});
  }});
  const act=async action=>{
    const response=await handler(new Request('https://isbn.invalid/api/magazord/price?seo=1',{
      method:'POST',headers:{origin:'https://isbn.invalid','content-type':'application/json','x-isbn-store-id':store,authorization:'Bearer '+mfaToken(actor)},
      body:JSON.stringify({action,registrationId:registration,...(action==='prepare'?{metaDescription:'Texto revisado'}:{})})}));
    return {http:response.status,body:await response.json()};
  };
  return {act,calls,reserved,get lists(){return lists;},get finds(){return finds;}};
}
function captureLogs(t){
  const logs=[],original=console.warn;console.warn=(...args)=>logs.push(args);
  t.after(()=>{console.warn=original;});return logs;
}
function assertSanitized(diagnostic,logs){
  const serialized=JSON.stringify({diagnostic,logs});
  for(const value of [privateText,'fixture-secret','fixture-user',actor,store,registration,'SEO-P','SEO-C',
    Buffer.from('fixture-user:fixture-secret').toString('base64'),'Authorization'])
    assert.ok(!serialized.includes(value),'Sensitive value leaked: '+value);
}
test('candidate lookup followed by identical detail preserves review with writing disabled',async t=>{
  captureLogs(t);const f=fixture();
  assert.equal((await f.act('lookup')).body.status,'single_candidate');
  const prepared=await f.act('prepare');
  assert.equal(prepared.body.status,'prepared');assert.equal(prepared.body.writeEnabled,false);assert.equal(f.lists,2);
  assert.equal(f.reserved.length,1);assert.equal(prepared.body.snapshot.before.value,privateText);
  assert.equal((await f.act('prepare')).body.status,'prepared');assert.equal(f.reserved.length,1);
  assert.equal((await f.act('send')).http,403);assert.ok(f.calls.every(call=>call.method==='GET'));
});
for(const [name,secondList,reason,http] of [
  ['HTTP',()=>new Response(privateText,{status:403}),'http_error',403],
  ['JSON',()=>new Response('{'+privateText,{headers:{'content-type':'application/json'}}),'json_invalid',200],
  ['shape',()=>Response.json({status:'success',data:[]}), 'unexpected_response',200],
  ['network',()=>{throw new Error(privateText);},'network_error',null],
]){
  test('second listing '+name+' is distinct from detail failure',async t=>{
    const logs=captureLogs(t),f=fixture({secondList});
    assert.equal((await f.act('lookup')).body.status,'single_candidate');
    const result=await f.act('prepare');assert.equal(result.body.status,'inconclusive');
    assert.equal(result.body.diagnostic.phase,'prepare_lookup');assert.equal(result.body.diagnostic.reason,reason);
    assert.equal(result.body.diagnostic.httpStatus,http);assert.equal(f.reserved.length,0);
    assert.ok(!f.calls.some(call=>call.url.pathname.endsWith('/25')));assertSanitized(result.body.diagnostic,logs);
  });
}
for(const [name,detail,reason,http,pageIssue] of [
  ['HTTP 404',()=>new Response(privateText,{status:404}),'http_error',404],
  ['HTTP 500',()=>new Response(privateText,{status:500}),'http_error',500],
  ['content type',()=>new Response(privateText),'content_type_invalid',200],
  ['JSON',()=>new Response('{'+privateText,{headers:{'content-type':'application/json'}}),'json_invalid',200],
  ['envelope',()=>Response.json({status:'failure',data:item(),message:privateText}),'unexpected_response',200],
  ['array',()=>Response.json({status:'success',data:[item()]}),'unexpected_response',200,'page_not_object'],
  ['missing channel',()=>Response.json({status:'success',data:{...item(),id_loja:undefined}}),'unexpected_response',200,'page_store_mismatch'],
  ['different channel',()=>Response.json({status:'success',data:{...item(),id_loja:2}}),'unexpected_response',200,'page_store_mismatch'],
  ['string page ID',()=>Response.json({status:'success',data:{...item(),id:'25'}}),'unexpected_response',200,'page_id_invalid'],
  ['other page',()=>Response.json({status:'success',data:{...item(),id:26}}),'unexpected_response',200,'page_id_mismatch'],
  ['invalid meta',()=>Response.json({status:'success',data:{...item(),metaDescription:{secret:privateText}}}),'unexpected_response',200,'meta_description_invalid'],
  ['timeout',()=>{throw new DOMException(privateText,'TimeoutError');},'timeout',null],
]){
  test('detailed read '+name+' is sanitized and never preserves an unverified review',async t=>{
    const logs=captureLogs(t),f=fixture({detail});assert.equal((await f.act('lookup')).body.status,'single_candidate');
    const result=await f.act('prepare');assert.equal(result.body.status,'inconclusive');
    assert.equal(result.body.diagnostic.phase,'prepare_detail');assert.equal(result.body.diagnostic.reason,reason);
    assert.equal(result.body.diagnostic.httpStatus,http);assert.equal(result.body.diagnostic.pageIssue,pageIssue);
    assert.equal(f.reserved.length,0);assertSanitized(result.body.diagnostic,logs);
  });
}
for(const metaDescription of ['DIFFERENT PRIVATE TEXT',null,'',undefined])
  test('Meta Description divergence is distinct, including missing/null/empty states '+String(metaDescription),async t=>{
    const logs=captureLogs(t),f=fixture({detail:()=>Response.json({status:'success',data:{...item(),metaDescription}})});
    assert.equal((await f.act('lookup')).body.status,'single_candidate');
    const result=await f.act('prepare');
    assert.equal(result.body.diagnostic.phase,'prepare_compare');assert.equal(result.body.diagnostic.reason,'meta_description_mismatch');
    assert.equal(result.body.diagnostic.listMetaKind,'text');assert.equal(f.reserved.length,0);
    assertSanitized(result.body.diagnostic,logs);assert.ok(!JSON.stringify(logs).includes('DIFFERENT PRIVATE TEXT'));
  });
test('second listing with no unique candidate is identified before any detail read',async t=>{
  captureLogs(t);const f=fixture({secondList:()=>listing([])});await f.act('lookup');
  const result=await f.act('prepare');
  assert.equal(result.body.status,'not_found');assert.equal(result.body.diagnostic.phase,'prepare_lookup');
  assert.equal(result.body.diagnostic.reason,'candidate_not_unique');assert.equal(f.reserved.length,0);
});
test('seoPage keeps exact numeric page/channel checks and distinct absent/null/empty values',()=>{
  assert.equal(seoPageIssue([] ,1),'page_not_object');
  assert.equal(seoPage({...item(),id_loja:'1'},1),undefined);
  assert.equal(seoPage({...item(),id:'25'},1),undefined);
  const {metaDescription,...absent}=item();
  assert.equal(seoPage(absent,1).metaDescription.kind,'absent');
  assert.equal(seoPage({...item(),metaDescription:undefined},1),undefined);
  assert.equal(seoPage({...item(),metaDescription:null},1).metaDescription.kind,'null');
  assert.equal(seoPage({...item(),metaDescription:''},1).metaDescription.kind,'empty');
});


const schemaConfig={parentCode:'LVP027',childCode:'9788535929881',env:{
  VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'feature/magazord-homologacao-etapa3',MAGAZORD_SEO_SCHEMA_DIAGNOSTIC:'LVP027'}};
test('opt-in Preview lookup performs exactly listing plus detail, logs field facts and never reserves or writes',async t=>{
  const logs=captureLogs(t);
  const f=fixture({...schemaConfig,detail:()=>Response.json({status:'success',data:{...item(),id_loja:'1',codigoDerivacao:'9788535929881'}})});
  const result=await f.act('lookup');
  assert.equal(result.body.status,'single_candidate');assert.equal(result.body.writeEnabled,false);
  assert.equal(result.body.diagnostic.pageIssue,'page_store_mismatch','Instrumentation must NOT fix or bypass the mismatch');
  const remote=f.calls.filter(call=>call.url.origin.includes('magazord.com.br'));
  assert.equal(remote.length,2);assert.equal(remote[0].url.searchParams.get('codigoDerivacao'),'9788535929881');
  assert.equal(remote[0].url.searchParams.get('id_loja'),'1');
  assert.equal(remote[0].url.searchParams.get('page'),'1');assert.equal(remote[0].url.searchParams.get('limit'),'25');
  assert.equal(remote[1].url.pathname,'/api/v2/site/paginas/25');
  assert.ok(remote.every(call=>call.method==='GET'));assert.equal(f.finds,0);assert.equal(f.reserved.length,0);
  const events=logs.filter(([tag])=>tag==='[SEO SCHEMA DIAG]').map(([,event])=>event);
  assert.equal(events.length,2);
  assert.equal(events[0].phase,'listing');assert.equal(events[0].validation,'single_candidate');
  assert.equal(events[0].fields.id_loja.type,'number');assert.equal(events[0].fields.id_loja.matchesExpected,true);
  assert.equal(events[1].phase,'detail');assert.equal(events[1].fields.id_loja.type,'string');
  assert.equal(events[1].fields.id_loja.matchesExpected,false);assert.equal(events[1].fields.id_loja.canonicalNumericStringMatches,true);
  assert.equal(events[1].pageIdMatchesListing,true);assert.equal(events[1].fields.codigoDerivacao.matchesExpected,true);
  assertSanitized(result.body.diagnostic,logs);
  assert.ok(!JSON.stringify(events).includes('9788535929881'));assert.ok(!JSON.stringify(events).includes('Unchanged'));
});
test('absent store and nested candidate store fields remain blocked and only structural facts are logged',async t=>{
  const logs=captureLogs(t),{id_loja,...withoutStore}=item();
  const f=fixture({...schemaConfig,detail:()=>Response.json({status:'success',data:{...withoutStore,loja:{id:1,secret:privateText}}})});
  const result=await f.act('lookup');
  assert.equal(result.body.diagnostic.pageIssue,'page_store_mismatch');assert.equal(f.reserved.length,0);assert.equal(f.finds,0);
  const detail=logs.find(([tag,event])=>tag==='[SEO SCHEMA DIAG]'&&event.phase==='detail')[1];
  assert.equal(detail.fields.id_loja.present,false);assert.equal(detail.fields.id_loja.type,'absent');
  assert.equal(detail.fields['loja.id'].type,'number');assert.equal(detail.fields['loja.id'].matchesExpected,true);
  assertSanitized(result.body.diagnostic,logs);assert.ok(!JSON.stringify(detail).includes('secret'));
});
test('normal lookup has no extra GET or schema log when the temporary flag is absent',async t=>{
  const logs=captureLogs(t);const f=fixture({...schemaConfig,env:{...schemaConfig.env,MAGAZORD_SEO_SCHEMA_DIAGNOSTIC:undefined}});
  await f.act('lookup');
  assert.equal(f.calls.filter(call=>call.url.origin.includes('magazord.com.br')).length,1);
  assert.ok(!logs.some(([tag])=>tag==='[SEO SCHEMA DIAG]'));assert.equal(f.finds,0);
});
test('schema instrumentation cannot activate outside the exact Preview branch or SKU',async t=>{
  const logs=captureLogs(t);
  for(const patch of [
    {env:{...schemaConfig.env,VERCEL_ENV:'production'}},
    {env:{...schemaConfig.env,VERCEL_GIT_COMMIT_REF:'main'}},{childCode:'OTHER-SKU'},
  ]){
    const f=fixture({...schemaConfig,...patch});await f.act('lookup');
    assert.equal(f.calls.filter(call=>call.url.origin.includes('magazord.com.br')).length,1);
  }
  assert.ok(!logs.some(([tag])=>tag==='[SEO SCHEMA DIAG]'));
});
test('diagnostic lookup never reads detail for multiple candidates and never uses the parent-code fallback',async t=>{
  captureLogs(t);
  for(const firstList of [
    ()=>listing([item(),{...item(),id:26}]),
    ()=>new Response(privateText,{status:503}),
  ]){
    const f=fixture({...schemaConfig,firstList});await f.act('lookup');
    assert.equal(f.calls.filter(call=>call.url.origin.includes('magazord.com.br')).length,1);
    assert.equal(f.reserved.length,0);assert.equal(f.finds,0);
  }
});
test('schema field summaries distinguish null, missing, noncanonical string and numeric mismatch without values',()=>{
  const summary=seoSchemaFields({id:25,id_loja:null,idLoja:'01',lojaId:2,metaDescription:privateText},1,'9788535929881',25);
  assert.equal(summary.fields.id_loja.type,'null');assert.equal(summary.fields.idLoja.canonicalNumericStringMatches,false);
  assert.equal(summary.fields.lojaId.matchesExpected,false);assert.equal(summary.fields.codigoDerivacao.type,'absent');
  assert.ok(!JSON.stringify(summary).includes(privateText));assert.ok(!JSON.stringify(summary).includes('01'));
});

test('reviewed investigation Preview can collect read-only evidence without merge or SEO write release',async t=>{
  captureLogs(t);
  const f=fixture({...schemaConfig,env:{...schemaConfig.env,VERCEL_GIT_COMMIT_REF:'investigacao/magazord-caracteristicas'}});
  const result=await f.act('lookup');
  assert.equal(result.body.writeEnabled,false);assert.equal(f.reserved.length,0);assert.equal(f.finds,0);
  assert.equal(f.calls.filter(call=>call.url.origin.includes('magazord.com.br')).length,2);
  assert.equal((await f.act('send')).http,403);
});
