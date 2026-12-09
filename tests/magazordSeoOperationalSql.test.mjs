import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID,randomBytes} from 'node:crypto';
import net from 'node:net';
const postgresModule=process.env.ISBN_SEO_POSTGRES_MODULE || join(tmpdir(),'isbn-seo-582-postgres/node_modules/embedded-postgres/dist/index.js');
const migration='supabase/migrations/20261209012138_seo_operational_authorization.sql';

test('SEO migration: actual PostgreSQL, effective privileges, independent connections and transactional revocation',
 {skip:!existsSync(postgresModule),timeout:90000},async t=>{
 const {default:EmbeddedPostgres}=await import(pathToFileURL(postgresModule).href);
 const directory=await mkdtemp(join(tmpdir(),'isbn-seo-582-db-'));
 const listener=net.createServer();await new Promise(r=>listener.listen(0,'127.0.0.1',r));const port=listener.address().port;await new Promise(r=>listener.close(r));
 const logs=[];const server=new EmbeddedPostgres({databaseDir:join(directory,'data'),user:'postgres',password:randomBytes(24).toString('hex'),port,
 persistent:true,createPostgresUser:false,autoRehydrateSymlinks:true,postgresFlags:['-h','127.0.0.1'],onLog:m=>logs.push(String(m)),onError:m=>logs.push(String(m))});
 const clients=[];let started=false;
 const connect=async(role)=>{const client=server.getPgClient('postgres','127.0.0.1');await client.connect();clients.push(client);await client.query("set statement_timeout='5s'");if(role)await client.query('set role '+role);return client;};
 try{
  await server.initialise();await server.start();started=true;const db=await connect();
  await db.query('create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to service_role;');
  await db.query(await readFile('supabase/setup/magazord_registration_journal.sql','utf8'));
  await db.query(await readFile('supabase/setup/magazord_seo_journal.sql','utf8'));
  const store='22222222-2222-4222-8222-222222222222',actor='11111111-1111-4111-8111-111111111111';let index=0;
  async function reserve(channel=1){const id=randomUUID(),reg=randomUUID(),n=++index;
   await db.query("insert into public.magazord_registration_jobs(id,store_id,actor_id,parent_code,child_code,fingerprint) values($1,$2,$3,$4,$5,repeat('a',64))",[reg,store,actor,'FIXP'+n,'FIXC'+n]);
   for(const stage of ['parent_started','parent_confirmed','child_started','verified'])await db.query('update public.magazord_registration_jobs set stage=$1 where id=$2',[stage,reg]);
   await db.query("insert into public.magazord_seo_jobs(id,registration_id,store_id,actor_id,environment,parent_code,child_code,channel_id,page_id,fingerprint,snapshot) values($1,$2,$3,$4,'homologation',$5,$6,$9,$7,repeat('b',64),$8)",[id,reg,store,actor,'FIXP'+n,'FIXC'+n,n,JSON.stringify({desired:{kind:'text',value:'Reviewed'},before:{kind:'absent'},preserved:{title:'Kept'},writeEnabled:false}),channel]);return id;
  }
  const original=await reserve(),historical=await reserve(),legacyPrepared=await reserve();
  async function legacyReceipt(id){const j=(await db.query('select * from public.magazord_seo_jobs where id=$1',[id])).rows[0];return {operationId:j.id,registrationId:j.registration_id,storeId:store,actorId:actor,channelId:1,pageId:j.page_id,fingerprint:j.fingerprint,commitSha:'a'.repeat(40),previewHost:'isbn-fixture-silveira8393-svgs-projects.vercel.app',deploymentId:'dpl_fixture',issuedAt:new Date(Date.now()-1000).toISOString(),expiresAt:new Date(Date.now()+60000).toISOString()};}
  for(const id of [historical,legacyPrepared])await db.query('update public.magazord_seo_jobs set write_authorization=$1 where id=$2',[await legacyReceipt(id),id]);
  await db.query("update public.magazord_seo_jobs set stage='attempt_started',revision=1 where id=$1",[historical]);
  const before=(await db.query('select * from public.magazord_seo_jobs order by id')).rows;
  const commercialBefore=(await db.query('select * from public.magazord_registration_jobs order by id')).rows;
  await db.query(await readFile(migration,'utf8'));
  const service=await connect('service_role');
  const read=id=>db.query('select * from public.magazord_seo_jobs where id=$1',[id]).then(r=>r.rows[0]);
  const attempt=(client,id)=>client.query("update public.magazord_seo_jobs set stage='attempt_started',revision=1 where id=$1 and stage='prepared' and revision=0 and fingerprint=repeat('b',64) returning *",[id]);
  const toggle=value=>db.query('update public.magazord_seo_operational_policies set enabled=$1 where store_id=$2 and channel_id=1 returning policy_version',[value,store]).then(r=>Number(r.rows[0].policy_version));
  await t.test('migration preserves every existing job and commercial row and activates nothing',async()=>{
   assert.deepEqual((await db.query('select * from public.magazord_seo_jobs order by id')).rows,before);assert.deepEqual((await db.query('select * from public.magazord_registration_jobs order by id')).rows,commercialBefore);
   assert.equal((await db.query('select * from public.magazord_seo_operational_policies')).rowCount,0);await assert.rejects(attempt(service,original),{code:'23514'});assert.equal((await read(original)).stage,'prepared');
  });
  await t.test('effective column grants, RLS and policy ownership remain restrictive',async()=>{
   for(const role of ['anon','authenticated']){const client=await connect(role);for(const table of ['magazord_seo_jobs','magazord_seo_operational_policies'])await assert.rejects(client.query('select * from public.'+table),{code:'42501'});}
   await assert.rejects(service.query("insert into public.magazord_seo_operational_policies(environment,store_id,channel_id) values('homologation',$1,1)",[store]),{code:'42501'});
   await assert.rejects(service.query("update public.magazord_seo_jobs set write_authorization='{}' where id=$1",[original]),{code:'42501'});
   await assert.rejects(service.query("update public.magazord_seo_jobs set snapshot='{}' where id=$1",[original]),{code:'42501'});
   const flags=(await db.query("select relrowsecurity from pg_class where oid in ('public.magazord_seo_jobs'::regclass,'public.magazord_seo_operational_policies'::regclass)")).rows;assert.ok(flags.every(r=>r.relrowsecurity));
  });
  await t.test('policy starts disabled; only owner increments its version; no delete/reinsert reset',async()=>{
   await assert.rejects(db.query("insert into public.magazord_seo_operational_policies(environment,store_id,channel_id,enabled) values('homologation',$1,1,true)",[store]),{code:'23514'});
   await db.query("insert into public.magazord_seo_operational_policies(environment,store_id,channel_id) values('homologation',$1,1)",[store]);
   await assert.rejects(attempt(service,original),{code:'23514'});
   assert.equal(await toggle(true),2);assert.equal(await toggle(false),3);assert.equal(await toggle(true),4);
   await assert.rejects(db.query('update public.magazord_seo_operational_policies set policy_version=1'),{code:'23514'});
   await assert.rejects(db.query('delete from public.magazord_seo_operational_policies'),{code:'23514'});await assert.rejects(db.query('truncate public.magazord_seo_operational_policies'),{code:'23514'});
   await assert.rejects(service.query('update public.magazord_seo_operational_policies set enabled=false'),{code:'42501'});
   await assert.rejects(db.query("insert into public.magazord_seo_operational_policies(environment,store_id,channel_id) values('production',$1,1)",[store]),{code:'23514'});
  });
  await t.test('CAS writes automatic evidence through the trigger without granting UPDATE on that column',async()=>{
   const r=await attempt(service,original);assert.equal(r.rowCount,1);const j=r.rows[0];assert.equal(j.write_authorization.mode,'seo_operational_v1');assert.equal(j.write_authorization.policyVersion,4);assert.equal(j.write_authorization.operationId,original);assert.ok(j.write_authorization.authorizedAt);assert.equal(j.revision,1);
   assert.equal((await attempt(service,original)).rowCount,0);await assert.rejects(db.query("update public.magazord_seo_jobs set write_authorization='{}' where id=$1",[original]),{code:'23514'});
  });
  await t.test('legacy prepared authorization is rejected while historical attempts still reconcile',async()=>{
   await assert.rejects(attempt(service,legacyPrepared),{code:'23514'});
   await toggle(false);await service.query("update public.magazord_seo_jobs set stage='reconciling',revision=revision+1 where id=$1",[historical]);await service.query("update public.magazord_seo_jobs set stage='uncertain',revision=revision+1 where id=$1",[historical]);
   await assert.rejects(service.query("update public.magazord_seo_jobs set stage='prepared',revision=0 where id=$1",[historical]),{code:'23514'});await toggle(true);
  });
  await t.test('three independent connections produce one CAS winner',async()=>{
   const id=await reserve(),a=await connect('service_role'),b=await connect('service_role'),d=await connect('service_role');const results=await Promise.all([attempt(a,id),attempt(b,id),attempt(d,id)]);assert.equal(results.reduce((n,r)=>n+r.rowCount,0),1);assert.equal((await read(id)).revision,1);
  });
  async function waiting(client){for(let n=0;n<100;n++){const r=await db.query('select wait_event from pg_stat_activity where pid=$1',[client.processID]);if(r.rows[0]?.wait_event==='advisory')return;await new Promise(r=>setTimeout(r,10));}assert.fail('Expected transaction advisory lock wait');}
  await t.test('uncommitted disable serializes ahead of a competing service CAS',async()=>{
   const id=await reserve(),owner=await connect(),other=await connect('service_role');await owner.query('begin');await owner.query('update public.magazord_seo_operational_policies set enabled=false');
   const pending=attempt(other,id).then(r=>({result:r}),error=>({error}));await waiting(other);await owner.query('commit');assert.equal((await pending).error?.code,'23514');assert.equal((await read(id)).stage,'prepared');await toggle(true);
  });
  await t.test('CAS holds a shared policy lock, disable waits, then invalidates its evidence version',async()=>{
   const id=await reserve(),other=await connect('service_role'),owner=await connect();await other.query('begin');const attempted=(await attempt(other,id)).rows[0];
   const pending=owner.query('update public.magazord_seo_operational_policies set enabled=false returning policy_version');await waiting(owner);await other.query('commit');const disabled=await pending;assert.ok(Number(disabled.rows[0].policy_version)>attempted.write_authorization.policyVersion);await toggle(true);
  });
  await t.test('missing scope, insufficient policy privilege and immutable identities fail closed',async()=>{
   const id=await reserve();await db.query('revoke select on public.magazord_seo_operational_policies from service_role');await assert.rejects(attempt(service,id),{code:'42501'});await db.query('grant select on public.magazord_seo_operational_policies to service_role');assert.equal((await read(id)).stage,'prepared');
   await assert.rejects(db.query("update public.magazord_seo_jobs set fingerprint=repeat('c',64) where id=$1",[id]),{code:'23514'});
   const other=await reserve();await db.query("update public.magazord_seo_jobs set channel_id=2 where id=$1",[other]).then(()=>assert.fail('Immutable channel'),e=>assert.equal(e.code,'23514'));
  });
  await t.test('enabled policy in channel 1 cannot authorize a channel 2 job',async()=>{
   const id=await reserve(2),before=await read(id);
   assert.equal((await db.query('select enabled from public.magazord_seo_operational_policies where store_id=$1 and channel_id=1',[store])).rows[0].enabled,true);
   await assert.rejects(attempt(service,id),{code:'23514'});assert.deepEqual(await read(id),before);
  });
  await t.test('historical reconciliation does not require SELECT on operational policy',async()=>{
   const before=await read(historical);await db.query('revoke select on public.magazord_seo_operational_policies from service_role');
   try{
    await assert.rejects(service.query('select * from public.magazord_seo_operational_policies'),{code:'42501'});
    await service.query("update public.magazord_seo_jobs set stage='reconciling',revision=revision+1 where id=$1",[historical]);
    await service.query("update public.magazord_seo_jobs set stage='confirmed',revision=revision+1 where id=$1",[historical]);
    const after=await read(historical);assert.equal(after.stage,'confirmed');assert.equal(after.revision,before.revision+2);
    assert.deepEqual(after.write_authorization,before.write_authorization);assert.deepEqual(after.snapshot,before.snapshot);assert.equal(after.fingerprint,before.fingerprint);
   }finally{await db.query('grant select on public.magazord_seo_operational_policies to service_role');}
  });
  console.log('PostgreSQL SQL validation: '+(await db.query('show server_version')).rows[0].server_version+'; independent connections; loopback only.');
 }catch(error){error.message+=' [isolated PostgreSQL: '+logs.slice(-3).join(' ').slice(-600)+']';throw error;}
 finally{for(const client of clients){try{await client.query('rollback');await client.end();}catch{}}
  if(started)await server.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));assert.ok(directory.startsWith(join(tmpdir(),'isbn-seo-582-db-')));await rm(directory,{recursive:true,force:true});}
});
