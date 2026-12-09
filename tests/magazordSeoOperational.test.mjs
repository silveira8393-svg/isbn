import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mfaToken} from './helpers/mfa.mjs';
const b=await build({stdin:{resolveDir:process.cwd(),contents:"export * from './server/magazordSeo';export * from './server/magazordSeoStore';export * from './server/magazordSeoAuthorization';export * from './server/magazordSeoTransport';export * from './server/magazordSeoOperation';"},bundle:true,write:false,platform:'node',format:'esm'});
const api=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
const store='6058abd1-96e5-465b-a1df-292e5cf76de3',actor='c551813b-236c-4d24-8778-b748fa6a02cc';
const registration='17916a3e-4026-4b1f-8c72-715e77af3289',operation='125cf424-9adc-467c-8141-56471bd3fd7d';
const text='Frankenstein, de Mary Shelley. Uma criatura quase humana que deseja ser um de nós, mas só encontra medo, ódio e morte pelo caminho.';
const host='isbn-fixture-silveira8393-svgs-projects.vercel.app',origin='https://'+host;
const env={MAGAZORD_BASE_URL:'https://homologacaosilveiralab.painel.magazord.com.br/api',MAGAZORD_STORE_ID:store,
 MAGAZORD_API_USER:'fixture',MAGAZORD_API_PASSWORD:'fixture',MAGAZORD_HOMOLOGATION_CHANNELS:JSON.stringify({[store]:1}),
 SUPABASE_URL:'https://auth.invalid',SUPABASE_SERVICE_ROLE_KEY:'sb_secret_fixture',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',
 VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'feature/magazord-homologacao-etapa3',VERCEL_GIT_COMMIT_SHA:'d20aedd11836bdbfd79fbfef8ebf5b06001c168e',
 VERCEL_URL:host,VERCEL_DEPLOYMENT_ID:'dpl_fixture'};
function job(){const j={id:operation,registration_id:registration,store_id:store,actor_id:actor,environment:'homologation',parent_code:'LVP032',child_code:'9788594540188',channel_id:1,page_id:89,
 snapshot:{before:{kind:'absent'},desired:{kind:'text',value:text},preserved:{title:'Frankenstein - Frankenstein',opcoes:[],conteudoEspecifico:false},writeEnabled:false},stage:'prepared',revision:0,write_authorization:{}};return {...j,fingerprint:api.seoFingerprint(j)};}
const policy=()=>({environment:'homologation',store_id:store,channel_id:1,enabled:true,policy_version:2});
function evidence(j,p){return {mode:'seo_operational_v1',policyVersion:p.policy_version,operationId:j.id,registrationId:j.registration_id,storeId:j.store_id,actorId:j.actor_id,environment:j.environment,channelId:j.channel_id,pageId:j.page_id,fingerprint:j.fingerprint,authorizedAt:new Date().toISOString()};}
function fixture(options={}){
 let record=structuredClone(options.job??job()),rule=Object.hasOwn(options,'policy')?options.policy:policy(),patches=0,lists=0,details=0,cas=0,policyReads=0;const calls=[];
 const configured={...env,...options.env};
 const fetcher=async(target,init)=>{
  const u=new URL(target);calls.push({path:u.pathname,method:init.method});
  if(u.origin==='https://auth.invalid'){
   if(u.pathname==='/auth/v1/user')return Response.json({id:actor});
   if(u.pathname==='/rest/v1/profiles')return Response.json([{id:actor,active:options.active!==false}]);
   if(u.pathname==='/rest/v1/store_users')return Response.json(options.membership===false?[]:[{user_id:actor,store_id:store,active:true,role:options.role??'operator'}]);
   if(u.pathname==='/rest/v1/stores')return Response.json([{id:store,active:true}]);
   if(u.pathname==='/rest/v1/magazord_registration_jobs')return Response.json(options.verified===false?[]:[{id:registration,parent_code:'LVP032',child_code:'9788594540188'}]);
   if(u.pathname==='/rest/v1/magazord_seo_operational_policies'){
    policyReads++;if(options.policyError)throw Error('synthetic policy unavailable');
    if(record.stage==='attempt_started'&&options.revokeAfterCas)rule={...rule,enabled:false,policy_version:3};
    if(record.stage==='attempt_started'&&options.versionAfterCas)rule={...rule,policy_version:4};
    return Response.json(rule?[rule]:[]);
   }
   if(u.pathname==='/rest/v1/magazord_seo_jobs'){
    if(init.method==='GET')return Response.json([structuredClone(record)]);
    assert.equal(init.method,'PATCH','Existing revision must not be recreated');
    assert.equal(u.searchParams.get('id'),'eq.'+operation);assert.equal(u.searchParams.get('fingerprint'),'eq.'+record.fingerprint);
    const update=JSON.parse(init.body);assert.deepEqual(Object.keys(update).sort(),['revision','stage']);
    if(u.searchParams.get('stage')!=='eq.'+record.stage||u.searchParams.get('revision')!=='eq.'+record.revision)return Response.json([]);
    cas++;
    if(update.stage==='attempt_started'){
     assert.ok(rule?.enabled);record={...record,...update,write_authorization:options.noEvidence?{}:evidence(record,rule)};
     if(options.lostCas)throw Error('lost CAS acknowledgment');
    }else record={...record,...update};
    return Response.json([structuredClone(record)]);
   }
   assert.fail('Unexpected backend request '+u.pathname);
  }
  assert.equal(u.origin,'https://homologacaosilveiralab.painel.magazord.com.br');
  const page={id:89,id_loja:1,...record.snapshot.preserved,...(patches?{metaDescription:options.divergent?'other':text}:options.beforeChanged?{metaDescription:'changed'}:{})};
  if(init.method==='PATCH'){
   patches++;assert.equal(u.pathname,'/api/v2/site/paginas/89');assert.deepEqual(JSON.parse(init.body),{metaDescription:text});
   assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');
   if(options.lostPatch)throw Error('lost PATCH response');
   return Response.json({status:'success'},{status:options.patchStatus??200});
  }
  assert.equal(init.method,'GET');
  if(u.pathname==='/api/v2/site/paginas'){lists++;return Response.json({status:'success',data:{items:[{...page,id:options.otherPage?90:89}],page:1,limit:25,has_more:false,total:1,total_pages:1}});}
  details++;if(patches&&options.lostGet)throw Error('lost GET');
  return Response.json({status:'success',data:{...page,...(patches&&options.preservedChanged?{title:'other'}:{})}});
 };
 const handler=api.createMagazordSeoFunction({env:configured,fetcher});
 const act=async(action='send',changes={})=>{
  const response=await handler(new Request(origin+'/api/magazord/price?seo=1',{method:'POST',headers:{origin:options.origin??origin,'content-type':'application/json','x-isbn-store-id':store,authorization:'Bearer '+mfaToken(actor,options.aal??'aal2')},
   body:JSON.stringify({action,registrationId:registration,...(action==='send'?{operationId:operation,fingerprint:record.fingerprint}:{}),...changes})}));return {http:response.status,body:await response.json()};
 };
 return {act,record:()=>record,counts:()=>({patches,lists,details,cas,policyReads}),calls,setPolicy:p=>{rule=p;}};
}
for(const [name,rule] of [['absent',undefined],['disabled',{...policy(),enabled:false}],['wrong store',{...policy(),store_id:actor}],['wrong channel',{...policy(),channel_id:2}],['wrong environment',{...policy(),environment:'production'}],['invalid version',{...policy(),policy_version:'2'}]])test('policy '+name+' denies without consuming the operation',async()=>{
 const f=fixture({policy:rule}),before=structuredClone(f.record());assert.equal((await f.act('status')).body.writeEnabled,false);assert.notEqual((await f.act()).http,200);assert.equal(f.counts().patches,0);assert.equal(f.counts().cas,0);assert.deepEqual(f.record(),before);
});
test('policy outage denies send but preserves read-only status',async()=>{const f=fixture({policyError:true});assert.equal((await f.act('status')).http,200);assert.equal((await f.act('status')).body.writeEnabled,false);assert.equal((await f.act()).http,503);assert.equal(f.counts().cas,0);});
test('LVP032 revision is recovered and sent once without prepare, new reservation or fingerprint change',async()=>{
 const f=fixture(),before=structuredClone(f.record());assert.equal(before.fingerprint,'9347107da209182ac863d321787d63749276a5dd1cd19dfdd098414f13d96585');
 assert.equal((await f.act('status')).body.writeEnabled,true);assert.equal(f.counts().cas,0);
 const result=await f.act();assert.equal(result.body.status,'confirmed');assert.equal(f.counts().patches,1);assert.equal(f.record().id,before.id);assert.equal(f.record().fingerprint,before.fingerprint);assert.deepEqual(f.record().snapshot,before.snapshot);assert.ok(api.seoEvidenceMatches(f.record()));
 f.setPolicy(undefined);await f.act();await f.act('reconcile');assert.equal(f.counts().patches,1);
});
for(const options of [{aal:'aal1'},{membership:false},{role:'viewer'},{active:false},{verified:false},{env:{VERCEL_ENV:'production'}},{env:{MAGAZORD_BASE_URL:'https://production.invalid/api'}},{env:{VERCEL_GIT_COMMIT_REF:'main'}},{env:{VERCEL_URL:'isbn-git-alias.vercel.app'}},{origin:'https://other.invalid'}])test('existing Auth/runtime guard denies '+JSON.stringify(options),async()=>{
 const f=fixture(options);assert.notEqual((await f.act()).http,200);assert.equal(f.counts().patches,0);assert.equal(f.counts().cas,0);
});
for(const kind of ['fingerprint','revision','preserved','legacy'])test('incompatible '+kind+' cannot start',async()=>{
 const j=job();if(kind==='fingerprint')j.fingerprint='a'.repeat(64);if(kind==='revision')j.revision=1;if(kind==='preserved'){delete j.snapshot.preserved;j.fingerprint=api.seoFingerprint(j);}if(kind==='legacy')j.write_authorization={operationId:j.id,expiresAt:'2099-01-01'};
 const f=fixture({job:j,env:{MAGAZORD_SEO_HOMOLOGATION_RELEASE:'true'}});assert.notEqual((await f.act()).http,200);assert.equal(f.counts().patches,0);assert.equal(f.counts().cas,0);
});
for(const opts of [{beforeChanged:true},{otherPage:true}])test('preflight divergence prevents intent '+JSON.stringify(opts),async()=>{const f=fixture(opts);assert.notEqual((await f.act()).http,200);assert.equal(f.counts().cas,0);assert.equal(f.counts().patches,0);});
for(const opts of [{revokeAfterCas:true},{versionAfterCas:true},{patchStatus:409},{patchStatus:201},{lostPatch:true},{lostGet:true},{divergent:true},{preservedChanged:true}])test('uncertainty/revocation never retries '+JSON.stringify(opts),async()=>{
 const f=fixture(opts);assert.equal((await f.act()).body.status,'uncertain');const sent=f.counts().patches;
 if(opts.revokeAfterCas||opts.versionAfterCas)assert.equal(sent,0);else assert.equal(sent,1);
 await f.act();await f.act('reconcile');assert.equal(f.counts().patches,sent);assert.notEqual(f.record().stage,'prepared');
});
for(const opts of [{lostCas:true},{noEvidence:true}])test('lost/unproven intent stops before PATCH '+JSON.stringify(opts),async()=>{const f=fixture(opts);assert.notEqual((await f.act()).http,200);assert.equal(f.counts().patches,0);await f.act('reconcile');assert.equal(f.counts().patches,0);});
test('concurrent send produces at most one PATCH',async()=>{const f=fixture();await Promise.all([f.act(),f.act(),f.act()]);assert.equal(f.counts().patches,1);assert.notEqual(f.record().stage,'prepared');});
test('historical legacy attempt reconciles with missing policy and never invokes write authorization',async()=>{const j={...job(),stage:'attempt_started',revision:1,write_authorization:{legacy:true}},f=fixture({job:j,policyError:true});assert.equal((await f.act('reconcile')).body.status,'uncertain');assert.equal(f.counts().policyReads,0);assert.equal(f.counts().patches,0);});
test('proof mismatch is rejected without intent',async()=>{const f=fixture();assert.equal((await f.act('send',{fingerprint:'a'.repeat(64)})).http,409);assert.equal(f.counts().cas,0);});
test('transport cannot write with an operational-looking record but no policy provider',async()=>{const j=job();j.stage='attempt_started';j.revision=1;j.write_authorization=evidence(j,policy());const t=api.createSeoTransport(env,()=>assert.fail('No fetch'));await assert.rejects(t.write(j),{code:'seo_write_disabled'});});

for(const remaining of [17999,18000])test('SEO execution budget boundary '+remaining+' ms',async()=>{
 const record=job(),snapshot=structuredClone(record);let authorizations=0,reads=0,writes=0;const transitions=[];
 const outcome=api.executeSeoOperation(record,{
  authorize:async()=>{authorizations++;},remainingMs:()=>remaining,requirePreservation:true,
  lookup:async()=>({status:'single_candidate',pages:[{id:89,storeId:1}]}),
  read:async()=>({id:89,storeId:1,metaDescription:++reads===1?record.snapshot.before:record.snapshot.desired,preserved:record.snapshot.preserved}),
  store:{advance:async(current,next)=>{transitions.push(next);return {...current,stage:next,revision:current.revision+1};}},
  write:async()=>{writes++;return {status:200};},
 });
 if(remaining<18000){await assert.rejects(outcome,{code:'seo_budget_insufficient'});assert.equal(authorizations,1);assert.equal(reads,1);assert.equal(writes,0);assert.deepEqual(transitions,[]);}
 else{assert.equal((await outcome).status,'confirmed');assert.equal(authorizations,2);assert.equal(reads,2);assert.equal(writes,1);assert.deepEqual(transitions,['attempt_started','confirmed']);}
 assert.deepEqual(record,snapshot);
});
