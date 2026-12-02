import test,{before,after,beforeEach,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {fixture,pilots,authorBibliographyHash,bibliographicApi as api} from './helpers/magazordCharacteristicsFixture.mjs';
const cached=resolve('node_modules/.sql-validation/package/dist/index.js');
const modulePath=process.env.ISBN_AUTHOR_PGLITE_MODULE||(existsSync(cached)?cached:undefined);
const sqlTest=(name,run)=>test(name,{skip:modulePath?false:'Set ISBN_AUTHOR_PGLITE_MODULE'},run);
const actor='11111111-1111-4111-8111-111111111111',store='22222222-2222-4222-8222-222222222222';
const registration='33333333-3333-4333-8333-333333333333';
const oldRegistration='88888888-8888-4888-8888-888888888888';
const oldAttempt='77777777-7777-4777-8777-777777777777';
let db,oldHistory,historicalRows;
const full=api.captureBibliographicDraft({title:pilots[0].title,authors:[pilots[0].author],publisher:'BERTRAND',
  year:'2026',language:'Português',pageCount:160,format:'Capa dura',isbn13:pilots[0].child,ean:pilots[0].child,edition:'1ª edição',condition:'novo'});
const history=async()=>Promise.all(['magazord_author_bibliography','magazord_author_jobs','magazord_author_diagnostic_events']
  .map(async table=>(await db.query("select to_jsonb(t)-'condition'-'bibliographic_values' as row from public."+table+" t order by 1")).rows));
async function seed(pilot,id=registration,verified=true) {
  await db.query("insert into public.magazord_registration_jobs(id,store_id,actor_id,parent_code,child_code,fingerprint) values($1,$2,$3,$4,$5,repeat('a',64))",
    [id,store,actor,pilot.parent,pilot.child]);
  if(verified)for(const stage of ['parent_started','parent_confirmed','child_started','verified'])
    await db.query('update public.magazord_registration_jobs set stage=$1 where id=$2',[stage,id]);
}
async function insert(table,row){
  const keys=Object.keys(row);
  assert.ok(keys.every(k=>/^[a-z_]+$/.test(k)));
  return (await db.query('insert into public.'+table+'('+keys.join(',')+') values('+
    keys.map((_,i)=>'$'+(i+1)).join(',')+') returning *',
    Object.values(row).map(v=>v!==null&&typeof v==='object'?JSON.stringify(v):v))).rows;
}
async function storage(table,method,params,row){
  assert.ok(['magazord_author_bibliography','magazord_author_jobs','magazord_author_diagnostic_events'].includes(table));
  await db.exec('savepoint storage');
  try{
    let result;
    if(method==='POST')result=await insert(table,row);
    else{
      assert.equal(method,'GET');
      const filters=[...params].filter(([,v])=>v.startsWith('eq.'));
      assert.ok(filters.every(([k])=>/^[a-z_]+$/.test(k)));
      result=(await db.query('select * from public.'+table+(filters.length?' where '+
        filters.map(([k],i)=>k+'=$'+(i+1)).join(' and '):'')+' limit 2',filters.map(([,v])=>v.slice(3)))).rows;
    }
    await db.exec('release savepoint storage');return result;
  }catch(error){await db.exec('rollback to savepoint storage;release savepoint storage');throw error;}
}
async function rejects(action,code='23514'){
  await db.exec('savepoint invalid');
  try{await assert.rejects(action,{code});}finally{await db.exec('rollback to savepoint invalid;release savepoint invalid');}
}
before(async()=>{
  if(!modulePath)return;
  const {PGlite}=await import(pathToFileURL(resolve(modulePath)).href);db=new PGlite();
  await db.exec('create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to service_role,anon,authenticated;');
  await db.exec(await readFile('supabase/setup/magazord_registration_journal.sql','utf8'));
  await db.exec(await readFile('supabase/setup/PROPOSTA_magazord_author_diagnostic_events.sql','utf8'));
  await seed({parent:'LVP022',child:'9788551006757'},oldRegistration);
  await insert('magazord_author_diagnostic_events',{id:oldAttempt,attempt_id:oldAttempt,registration_id:oldRegistration,
    store_id:store,actor_id:actor,parent_code:'LVP022',child_code:'9788551006757',event_kind:'attempt_started',
    prior_state:'not_started',endpoint:'/v2/site/produto/LVP022/caracteristica',observed_at:new Date().toISOString(),elapsed_ms:1});
  oldHistory=(await db.query('select * from public.magazord_author_diagnostic_events where id=$1',[oldAttempt])).rows[0];
  await db.exec(await readFile('supabase/setup/PROPOSTA_magazord_author_reutilizavel.sql','utf8'));
  const historicId='66666666-6666-4666-8666-666666666666',attempt=crypto.randomUUID();
  const historic=fixture({parent:'LVP026',child:'9786554481311',author:'RYAN PARROTT',title:'Histórico fictício',table:'magazord_author_jobs'}).metadata;
  historic.registration_id=historicId;historic.snapshot_hash=authorBibliographyHash(historic);
  await seed({parent:historic.parent_code,child:historic.child_code},historicId);
  await insert('magazord_author_bibliography',historic);
  await insert('magazord_author_jobs',{id:attempt,registration_id:historicId,store_id:store,actor_id:actor,
    parent_code:historic.parent_code,child_code:historic.child_code,bibliography_hash:historic.snapshot_hash,characteristic_id:5,stage:'attempt_started'});
  const event={registration_id:historicId,store_id:store,actor_id:actor,parent_code:historic.parent_code,child_code:historic.child_code,
    bibliography_hash:historic.snapshot_hash,attempt_id:attempt,endpoint:'/v2/site/produto/LVP026/caracteristica',observed_at:new Date().toISOString(),elapsed_ms:1};
  await insert('magazord_author_diagnostic_events',{...event,id:attempt,event_kind:'attempt_started',prior_state:'not_started'});
  await insert('magazord_author_diagnostic_events',{...event,id:crypto.randomUUID(),event_kind:'put_result',prior_state:'attempt_started',
    put_result:{kind:'accepted',http:201,json:'valid',updatedIds:[5],errorsPresent:false,reason:'accepted_contract'}});
  const read={http:200,dataShape:'array',characteristicCount:1,author5Found:true,author5ValueMatches:true,reason:'matched'};
  await insert('magazord_author_diagnostic_events',{...event,id:crypto.randomUUID(),event_kind:'read_result',prior_state:'put_result',
    reads:{parent:read,child:read},outcome:'accepted_value_confirmed',reason:'accepted_and_both_reads_match'});
  historicalRows=await history();
  await db.exec(await readFile('supabase/setup/PROPOSTA_magazord_bibliographic_fields.sql','utf8'));
  console.log('Joint bibliographic SQL:',(await db.query('select version() as v')).rows[0].v);
});
after(async()=>{await db?.close();});
beforeEach(async context=>{
  if(!db)return;await db.exec('begin');
  await seed(context.name.startsWith('LVP024')?pilots[1]:pilots[0]);
});
afterEach(async()=>{if(db)await db.exec('rollback');});

sqlTest('additive joint migration preserves historical author snapshots, attempts and confirmed evidence',async()=>{
  assert.deepEqual(await history(),historicalRows);
  const confirmed=(await db.query("select * from public.magazord_author_diagnostic_events where parent_code='LVP026' and event_kind='read_result'")).rows[0];
  assert.equal(confirmed.outcome,'accepted_value_confirmed');
  await rejects(()=>db.exec("update public.magazord_author_bibliography set author=author where parent_code='LVP026'"));
});
for(const condition of ['novo','usado'])sqlTest(condition+': complete joint handler persists SQL-compatible snapshot and diagnostics',async()=>{
  await db.exec('set local role service_role');
  const bibliography=structuredClone(full);bibliography.condition=condition;
  if(condition==='usado')delete bibliography.bibliographic_values['12'];
  const f=fixture(undefined,{storage,bibliography,...(condition==='usado'?{childPatch:{ean:''}}:{})});
  const capture=await f.act('capture');assert.equal(capture.body.status,'captured',JSON.stringify(capture));
  const prepared=await f.act('prepare');assert.equal(prepared.body.status,'prepared');
  const sent=await f.act('send');assert.equal(sent.body.outcome,'accepted_value_confirmed',JSON.stringify(sent));
  assert.equal(sent.body.journalRecorded,true);
  const row=(await db.query('select * from public.magazord_author_bibliography where registration_id=$1',[registration])).rows[0];
  assert.equal(row.snapshot_hash,authorBibliographyHash(row));
  assert.deepEqual(row.bibliographic_values,bibliography.bibliographic_values);
  await f.act('send');await f.act('status');assert.equal(f.puts,1);
});
sqlTest('legacy author-only operation still uses the same SQL journal and confirms',async()=>{
  await db.exec('set local role service_role');const f=fixture(undefined,{storage});
  assert.equal((await f.act('capture')).body.status,'captured');
  const sent=await f.act('send');assert.equal(sent.body.outcome,'accepted_value_confirmed');assert.equal(sent.body.journalRecorded,true);
  await f.act('send');assert.equal(f.puts,1);
});
sqlTest('optional author and ISBN are omitted without fabricated payload values',async()=>{
  await db.exec('set local role service_role');
  const bibliography={title:full.title,isbn:'',author:'',condition:'novo',bibliographic_values:{'6':'BERTRAND'}};
  const f=fixture(undefined,{storage,bibliography});
  assert.equal((await f.act('capture')).body.status,'captured');
  const sent=await f.act('send');assert.equal(sent.body.outcome,'accepted_value_confirmed');assert.equal(sent.body.journalRecorded,true);
  assert.deepEqual(sent.body.put.expectedIds,[6]);
});
sqlTest('invalid fields, scope, tampering and immutable snapshots are rejected by PostgreSQL',async()=>{
  const f=fixture(undefined,{storage,bibliography:full});await f.act('capture');
  const row=(await db.query('select * from public.magazord_author_bibliography where registration_id=$1',[registration])).rows[0];
  for(const patch of [{author:'WRONG'},{condition:'usado'},{actor_id:crypto.randomUUID()},
    {bibliographic_values:{...full.bibliographic_values,'9':'-1'}},{bibliographic_values:{...full.bibliographic_values,'6':'OTHER'}}])
    await rejects(()=>insert('magazord_author_bibliography',{...row,...patch}));
  for(const role of ['anon','authenticated','service_role']){
    await db.exec('set local role '+role);
    for(const command of ['update public.magazord_author_bibliography set author=author','delete from public.magazord_author_jobs',
      'truncate public.magazord_author_bibliography cascade'])
      await rejects(()=>db.exec(command),'42501');
    if(role!=='service_role')await rejects(()=>db.exec('select * from public.magazord_author_bibliography'),'42501');
    await db.exec('reset role');
  }
  for(const parent of ['LVP025','LVP026'])
    await rejects(()=>db.query('insert into public.magazord_author_jobs(id,registration_id,store_id,actor_id,parent_code,child_code,bibliography_hash,characteristic_id,stage) values($1,$2,$3,$4,$5,$6,$7,5,$8)',
      [crypto.randomUUID(),registration,store,actor,parent,pilots[0].child,row.snapshot_hash,'attempt_started']));
});
for(const phase of ['attempt_started','put_result','read_result'])sqlTest('joint persistence failure at '+phase+' retains permanent attempt lock',async()=>{
  await db.exec('set local role service_role');
  const f=fixture(undefined,{bibliography:full,storage:async(table,method,params,value)=>storage(table,method,params,
    method==='POST'&&value.event_kind===phase?{...value,elapsed_ms:-1}:value)});
  await f.act('capture');await f.act('send');const count=f.puts;await f.act('send');await f.act('status');
  assert.equal(count,phase==='attempt_started'?0:1);assert.equal(f.puts,count);
});
sqlTest('partial PUT, divergent GET, timeout and unknown JSON persist truthful joint evidence',async()=>{
  await db.exec('set local role service_role');
  for(const config of [{putHttp:403},{put:'timeout'},{put:'lost'},{put:'invalid_json'},
    {putBody:{status:'success',data:{caracteristicasAtualizadas:[5],erros:[]}}},
    {current:{parent:'match',child:'wrong_6'}},{current:{parent:'unavailable',child:'empty'}}]){
    await db.exec('savepoint scenario');const f=fixture(undefined,{storage,bibliography:full,...config});
    await f.act('capture');const result=await f.act('send');
    assert.notEqual(result.body.outcome,'accepted_value_confirmed');assert.equal(result.body.journalRecorded,true,JSON.stringify(result));
    await f.act('send');assert.equal(f.puts,1);
    await db.exec('rollback to savepoint scenario;release savepoint scenario');
  }
});
sqlTest('SQL does not accept fabricated complete read or PUT evidence with missing IDs',async()=>{
  await db.exec('set local role service_role');const f=fixture(undefined,{storage,bibliography:full});
  await f.act('capture');await f.act('send');
  const events=(await db.query('select * from public.magazord_author_diagnostic_events where registration_id=$1',[registration])).rows;
  const read=events.find(event=>event.event_kind==='read_result'),put=events.find(event=>event.event_kind==='put_result');
  const malformed=structuredClone(read.reads.parent);malformed.fields[1].valueMatches=false;
  assert.equal((await db.query('select public.magazord_author_valid_read($1::jsonb) as valid',[JSON.stringify(malformed)])).rows[0].valid,false);
  const wrongPut={...put.put_result,updatedIds:[5]};
  assert.equal((await db.query('select public.magazord_author_valid_put($1::jsonb) as valid',[JSON.stringify(wrongPut)])).rows[0].valid,false);
});
