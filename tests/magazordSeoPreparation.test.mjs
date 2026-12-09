import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mfaToken} from './helpers/mfa.mjs';
const built=await build({stdin:{resolveDir:process.cwd(),contents:"export * from './server/magazordSeo';export * from './shared/magazordSeo';export * from './server/magazordSeoOperation';export * from './server/magazordSeoTransport';"},
  bundle:true,write:false,platform:'node',format:'esm'});
const {createMagazordSeoFunction,seoPage,seoPageIssue,sameSeoBefore,sameSeo,executeSeoOperation,createSeoTransport}=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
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
    policy:async()=>undefined,reserve:async job=>{reserved.push(job);saved=job;return job;},advance:()=>assert.fail('No journal transition allowed')};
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
      body:JSON.stringify({action,registrationId:registration,...(action==='prepare'?{metaDescription:'Texto revisado'}:{}),...(action==='send'?{operationId:saved?.id,fingerprint:saved?.fingerprint}:{})})}));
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



const realDetail=()=>({id:25,loja:{id:1},titleSeo:'Unchanged',title:privateText});
const realFixture=()=>fixture({firstList:()=>listing([{...item(),metaDescription:null}]),
  detail:()=>Response.json({status:'success',data:realDetail()})});

test('evidenced listing null and nested detail absent preserve the exact review without releasing PATCH',async t=>{
  captureLogs(t);const f=realFixture(),result=await f.act('prepare');
  assert.equal(result.body.status,'prepared');assert.equal(result.body.writeEnabled,false);
  assert.deepEqual(result.body.snapshot.before,{kind:'absent'});
  assert.deepEqual(result.body.snapshot.desired,{kind:'text',value:'Texto revisado'});
  assert.equal(result.body.pageId,25);assert.equal(result.body.channelId,1);
  assert.equal((await f.act('send')).http,403);
  const remote=f.calls.filter(call=>call.url.origin.includes('magazord.com.br'));
  assert.equal(remote.length,2);
  assert.equal(remote[0].url.searchParams.get('codigoDerivacao'),'SEO-C');
  assert.equal(remote[0].url.searchParams.get('id_loja'),'1');
  assert.equal(remote[1].url.pathname,'/api/v2/site/paginas/25');
});
test('detail identity permits the evidenced nested numeric store and rejects all conflicting identities',()=>{
  assert.equal(seoPage(realDetail(),1,true).storeId,1);
  assert.equal(seoPage(realDetail(),1),undefined,'Listing must still supply id_loja');
  for(const patch of [{loja:{id:2}},{loja:{id:'1'}},{loja:null},{loja:{}},
    {id_loja:2},{id_loja:'1'},{id_loja:null},{id:'25'}])
    assert.equal(seoPage({...realDetail(),...patch},1,true),undefined);
  assert.equal(seoPage({...realDetail(),id_loja:1},1,true).storeId,1);
  assert.equal(seoPage({...item(),loja:{id:2}},1,true),undefined);
});
test('absence compatibility is limited to baseline comparison, never text, empty or confirmation',()=>{
  assert.equal(sameSeoBefore({kind:'null'},{kind:'absent'}),true);
  assert.equal(sameSeoBefore({kind:'absent'},{kind:'null'}),true);
  assert.equal(sameSeo({kind:'null'},{kind:'absent'}),false);
  for(const kind of ['empty','invalid','text']){
    const state={kind,value:'Texto revisado'};
    assert.equal(sameSeoBefore({kind:'absent'},state),false);
    assert.equal(sameSeoBefore({kind:'null'},state),false);
  }
});
for(const [label,meta,confirmed] of [
  ['missing',{},false],['null',{metaDescription:null},false],['empty',{metaDescription:''},false],
  ['different',{metaDescription:'Outro texto'},false],['matching',{metaDescription:'Texto revisado'},true],
]){
  test('same detail parser before/after mocked write: '+label+' never produces false confirmation',async t=>{
    captureLogs(t);const f=realFixture();await f.act('prepare');const job=f.reserved[0];
    // Exercise the shared lifecycle only with an in-memory write port; no PATCH request.
    let reads=0,writes=0;
    const transport=createSeoTransport(env,async(url,init)=>{
      assert.equal(init.method,'GET');
      assert.equal(new URL(url).pathname,'/api/v2/site/paginas/25');
      reads++;
      return Response.json({status:'success',data:{...realDetail(),...(reads>1?meta:{metaDescription:null})}});
    });
    const outcome=await executeSeoOperation(job,{
      store:{advance:async(record,next)=>({...record,stage:next,revision:record.revision+1})},lookup:async()=>({status:'single_candidate',pages:[seoPage(item(),1)]}),
      read:()=>transport.read(25,1),write:async()=>{writes++;return {status:200};},
      authorize:()=>{},remainingMs:()=>20000,requirePreservation:true,
    });
    assert.equal(writes,1);assert.equal(reads,2);
    assert.equal(outcome.status,confirmed?'confirmed':'uncertain');
    assert.equal(outcome.observed,confirmed?'matches':'divergent');
  });
}
test('nested channel or page mismatch is rejected by the shared detail reader before any write',async t=>{
  captureLogs(t);const f=realFixture();await f.act('prepare');const job=f.reserved[0];
  for(const patch of [{id:26},{loja:{id:2}},{id_loja:2}]){
    const transport=createSeoTransport(env,async()=>Response.json({status:'success',data:{...realDetail(),...patch}}));
    await assert.rejects(executeSeoOperation(job,{
      store:{advance:async()=>assert.fail('No transition')},
      lookup:async()=>({status:'single_candidate',pages:[seoPage(item(),1)]}),
      read:()=>transport.read(25,1),write:async()=>assert.fail('No write'),
      authorize:()=>{},remainingMs:()=>20000,
    }));
  }
});
test('normal lookup performs no temporary detail GET or schema instrumentation',async t=>{
  const logs=captureLogs(t),f=fixture({parentCode:'LVP027',childCode:'9788535929881'});
  assert.equal((await f.act('lookup')).body.status,'single_candidate');
  assert.equal(f.calls.filter(call=>call.url.origin.includes('magazord.com.br')).length,1);
  assert.ok(!logs.some(([tag])=>tag==='[SEO SCHEMA DIAG]'));
  assert.equal(f.reserved.length,0);
});

test('reconciliation of an existing attempt with missing meta remains uncertain and never resends',async t=>{
  captureLogs(t);const f=realFixture();await f.act('prepare');
  const job={...f.reserved[0],stage:'attempt_started',revision:1};
  const outcome=await executeSeoOperation(job,{
    store:{advance:async(record,next)=>({...record,stage:next,revision:record.revision+1})},
    lookup:async()=>({status:'single_candidate',pages:[seoPage(item(),1)]}),
    read:async()=>seoPage(realDetail(),1,true),write:async()=>assert.fail('No retry'),
    authorize:()=>assert.fail('Read-only reconciliation'),remainingMs:()=>20000,reconcileOnly:true,
  });
  assert.equal(outcome.status,'uncertain');assert.equal(outcome.observed,'divergent');
});
test('a different candidate returned by the bound SKU/channel lookup blocks the operation',async t=>{
  captureLogs(t);const f=realFixture();await f.act('prepare');
  await assert.rejects(executeSeoOperation(f.reserved[0],{
    store:{advance:async()=>assert.fail('No transition')},
    lookup:async()=>({status:'single_candidate',pages:[seoPage({...item(),id:26},1)]}),
    read:async()=>assert.fail('No detail for a changed candidate'),write:async()=>assert.fail('No write'),
    authorize:()=>{},remainingMs:()=>20000,
  }),error=>error.code==='seo_target_changed');
});
