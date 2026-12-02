import test,{before,after,beforeEach,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {fixture,pilots,authorBibliographyHash} from './helpers/magazordCharacteristicsFixture.mjs';
const cached=resolve('node_modules/.sql-validation/package/dist/index.js');
const modulePath=process.env.ISBN_AUTHOR_PGLITE_MODULE||(existsSync(cached)?cached:undefined);
const sqlTest=(name,run)=>test(name,{skip:modulePath?false:'Set ISBN_AUTHOR_PGLITE_MODULE'},run);
const actor='11111111-1111-4111-8111-111111111111',store='22222222-2222-4222-8222-222222222222';
const registration='33333333-3333-4333-8333-333333333333';
const oldRegistration='88888888-8888-4888-8888-888888888888';
const oldAttempt='77777777-7777-4777-8777-777777777777';
let db,oldHistory;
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
  console.log('Reusable author SQL:',(await db.query('select version() as v')).rows[0].v);
});
after(async()=>{await db?.close();});
beforeEach(async context=>{
  if(!db)return;await db.exec('begin');
  await seed(context.name.startsWith('LVP024')?pilots[1]:pilots[0]);
});
afterEach(async()=>{if(db)await db.exec('rollback');});
for(const pilot of pilots)sqlTest(pilot.parent+': capture, prepare, send and reconcile use real PostgreSQL rows without code changes',async()=>{
  await db.exec('set local role service_role');
  const f=fixture(pilot,{storage});
  assert.equal((await f.act('status')).body.status,'bibliography_missing');
  const captured=await f.act('capture');assert.equal(captured.body.author,pilot.author);
  const prepared=await f.act('prepare');assert.equal(prepared.body.status,'prepared');
  const sent=await f.act('send');assert.equal(sent.body.outcome,'accepted_value_confirmed');
  assert.equal(sent.body.journalRecorded,true);
  await f.act('send');await f.act('status');assert.equal(f.puts,1);
  assert.equal((await db.query('select count(*)::int as n from public.magazord_author_jobs')).rows[0].n,1);
});
sqlTest('additive migration preserves historical events byte-for-byte apart from nullable new column',async()=>{
  const after=(await db.query('select * from public.magazord_author_diagnostic_events where id=$1',[oldAttempt])).rows[0];
  assert.equal(after.bibliography_hash,null);delete after.bibliography_hash;assert.deepEqual(after,oldHistory);
  const f=fixture({...pilots[0],parent:'LVP022'},{storage});
  assert.equal((await f.act('capture')).body.code,'historical_author_blocked');
  assert.equal(f.puts,0);
});
sqlTest('integrity, ISBN checksum, scope, frozen snapshots, single attempt and grants are enforced',async()=>{
  const f=fixture(undefined,{storage});
  await db.exec('set local role service_role');
  await f.act('capture');
  const metadata=(await db.query('select * from public.magazord_author_bibliography')).rows[0];
  const bad={...metadata,registration_id:crypto.randomUUID(),snapshot_hash:'b'.repeat(64)};
  await rejects(()=>insert('magazord_author_bibliography',bad));
  for(const table of ['magazord_author_bibliography','magazord_author_jobs'])
    for(const command of ['update public.'+table+" set actor_id='"+actor+"'",'delete from public.'+table,'truncate public.'+table])
      await rejects(()=>db.exec(command),'42501');
  await f.act('send');
  const job=(await db.query('select * from public.magazord_author_jobs')).rows[0];
  await rejects(()=>insert('magazord_author_jobs',{...job,id:crypto.randomUUID()}),'23505');
  for(const role of ['anon','authenticated']){
    await db.exec('reset role;set local role '+role);
    await rejects(()=>db.query('select * from public.magazord_author_bibliography'),'42501');
    await rejects(()=>db.query('select * from public.magazord_author_jobs'),'42501');
  }
  await db.exec('reset role');
  for(const command of ['update public.magazord_author_bibliography set author=author',
    'delete from public.magazord_author_jobs','truncate public.magazord_author_bibliography cascade'])
    await rejects(()=>db.exec(command));
});
for(const phase of ['magazord_author_jobs','attempt_started','put_result','read_result'])
  sqlTest('PostgreSQL persistence rejection at '+phase+' does not permit another PUT',async()=>{
    await db.exec('set local role service_role');
    const f=fixture(undefined,{storage:async(table,method,params,value)=>{
      if(method==='POST' && (table===phase || value?.event_kind===phase)){
        const invalid=table==='magazord_author_jobs'?{...value,characteristic_id:999}:{...value,elapsed_ms:-1};
        return storage(table,method,params,invalid);
      }
      return storage(table,method,params,value);
    }});
    await f.act('capture');await f.act('send');const count=f.puts;
    await f.act('send');await f.act('status');
    assert.equal(f.puts,count);assert.equal(count,['magazord_author_jobs','attempt_started'].includes(phase)?0:1);
  });
sqlTest('server hash equals SQL hash with accented bibliographic values and rejects tampering',async()=>{
  const f=fixture(undefined,{storage});await f.act('capture');
  const row=(await db.query('select * from public.magazord_author_bibliography')).rows[0];
  assert.equal(row.snapshot_hash,authorBibliographyHash(row));
  // A second verified registration must have its own immutable identity and checksum.
  const id=crypto.randomUUID();await seed({parent:'LVP025',child:'9788535914849'},id);
  const data={registration_id:id,store_id:store,actor_id:actor,registration_fingerprint:'a'.repeat(64),
    parent_code:'LVP025',child_code:'9788535914849',title:'EDIÇÃO — Memória',isbn:'9788535914849',
    author:'AUTOR ÁÉÍ',category_id:null,snapshot_hash:''};
  data.snapshot_hash=authorBibliographyHash(data);await insert('magazord_author_bibliography',data);
  const other=crypto.randomUUID();await seed({parent:'LVP026',child:'9788551003664'},other);
  await rejects(()=>insert('magazord_author_bibliography',{...data,registration_id:other,parent_code:'LVP026',
    child_code:'9788551003664',isbn:'9788551003664'}));
});
sqlTest('unknown/rejected HTTP and asymmetric GET diagnostics remain SQL-compatible',async()=>{
  await db.exec('set local role service_role');
  for(const config of [
    ...[400,401,403,422].map(putHttp=>({putHttp})),
    ...['lost','timeout','invalid_json','not_json'].map(put=>({put})),
    {current:{parent:'match',child:'empty'}},{current:{parent:'empty',child:'match'}},
    {current:{parent:'unavailable',child:'divergent'}},
  ]){
    await db.exec('savepoint scenario');
    const f=fixture(undefined,{...config,storage});
    await f.act('capture');const result=await f.act('send');
    assert.equal(result.body.journalRecorded,true,JSON.stringify(config));
    await f.act('send');assert.equal(f.puts,1);
    await db.exec('rollback to savepoint scenario;release savepoint scenario');
  }
});

sqlTest('SQL ISBN validator agrees with canonical book prefixes and rejects malformed diagnostic summaries',async()=>{
  for(const isbn of ['0000000000000','9788528617932','8528617939','invalid',null])
    assert.equal((await db.query('select public.magazord_author_isbn13($1) as valid',[isbn])).rows[0].valid,false);
  assert.equal((await db.query('select public.magazord_author_isbn13($1) as valid',['9788528617931'])).rows[0].valid,true);
  const put={kind:'indeterminate',http:201,json:'valid',updatedIds:[],errorsPresent:null,reason:'unexpected_response'};
  for(const responseSummary of [null,{root:'object',status:'missing',updatedCount:null,errorCount:null,token:'secret'},
    {root:'object',status:'missing',updatedCount:-1,errorCount:null}])
    assert.equal((await db.query('select public.magazord_author_valid_put($1::jsonb) as valid',
      [JSON.stringify({...put,responseSummary})])).rows[0].valid,false);
});
