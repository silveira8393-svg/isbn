import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID,randomBytes} from 'node:crypto';
import net from 'node:net';
import {build} from 'esbuild';
const built=await build({stdin:{resolveDir:process.cwd(),contents:"export * from './server/magazordMediaReuse'; export {duplicateTemplate} from './server/magazordMediaConflict';"},bundle:true,write:false,platform:'node',format:'esm'});
const api=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const postgresModule=process.env.ISBN_SEO_POSTGRES_MODULE || join(tmpdir(),'isbn-seo-582-postgres/node_modules/embedded-postgres/dist/index.js');
const migration='supabase/migrations/20261210115728_media_reuse_evidence.sql';

test('media reuse migration: actual PostgreSQL, journal CAS, preexisting media and normal flow',
 {skip:!existsSync(postgresModule),timeout:90000},async t=>{
 const {default:EmbeddedPostgres}=await import(pathToFileURL(postgresModule).href);
 const directory=await mkdtemp(join(tmpdir(),'isbn-media-5963-db-'));
 const listener=net.createServer();await new Promise(r=>listener.listen(0,'127.0.0.1',r));const port=listener.address().port;await new Promise(r=>listener.close(r));
 const logs=[];const server=new EmbeddedPostgres({databaseDir:join(directory,'data'),user:'postgres',password:randomBytes(24).toString('hex'),port,
 persistent:true,createPostgresUser:false,autoRehydrateSymlinks:true,postgresFlags:['-h','127.0.0.1'],onLog:m=>logs.push(String(m)),onError:m=>logs.push(String(m))});
 const clients=[];let started=false;
 const connect=async(role)=>{const client=server.getPgClient('postgres','127.0.0.1');await client.connect();clients.push(client);await client.query("set statement_timeout='5s'");if(role)await client.query('set role '+role);return client;};
 try{
  await server.initialise();await server.start();started=true;const db=await connect();
  await db.query('create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to service_role;');
  await db.query(await readFile('supabase/setup/magazord_registration_journal.sql','utf8'));
  await db.query(await readFile('supabase/migrations/20261120010000_magazord_media_journal.sql','utf8'));
  const store='22222222-2222-4222-8222-222222222222',actor='11111111-1111-4111-8111-111111111111',sha='a'.repeat(64),fp='b'.repeat(64);let seq=0;
  const service=await connect('service_role');
  const apiRow=j=>j&&({...j,media_id:j.media_id===null?null:Number(j.media_id)});
  const read=id=>db.query('select * from public.magazord_media_jobs where id=$1',[id]).then(r=>apiRow(r.rows[0]));
  async function reserve(stage='prepared'){
    const n=++seq,id=randomUUID(),reg=randomUUID(),parent='P'+n,child='C'+n;
    await db.query("insert into public.magazord_registration_jobs(id,store_id,actor_id,parent_code,child_code,fingerprint) values($1,$2,$3,$4,$5,$6)",[reg,store,actor,parent,child,fp]);
    for(const state of ['parent_started','parent_confirmed','child_started','verified'])await db.query('update public.magazord_registration_jobs set stage=$1 where id=$2',[state,reg]);
    await service.query("insert into public.magazord_media_jobs(id,registration_id,store_id,actor_id,parent_code,child_code,image_position,image_reference,fingerprint) values($1,$2,$3,$4,$5,$6,0,$7,$8)",[id,reg,store,actor,parent,child,'local-photo:v1:'+sha+':jpg:'+sha,fp]);
    if(stage!=='prepared')await service.query("update public.magazord_media_jobs set stage='upload_started' where id=$1",[id]);
    if(stage==='linked')for(const state of ['uploaded','link_started','linked'])await service.query('update public.magazord_media_jobs set stage=$1,media_id=104 where id=$2',[state,id]);
    return read(id);
  }
  const historical=await reserve('upload_started');
  const before=(await db.query('select to_jsonb(j) as j from public.magazord_media_jobs j order by id')).rows.map(r=>r.j);
  await db.query(await readFile(migration,'utf8'));
  await t.test('additive migration preserves every historic field and uncertain stage',async()=>{
    const after=(await db.query("select to_jsonb(j)-'duplicate_evidence'-'reuse_evidence' as j from public.magazord_media_jobs j order by id")).rows.map(r=>r.j);
    assert.deepEqual(JSON.parse(JSON.stringify(after)),JSON.parse(JSON.stringify(before)));
    assert.equal((await read(historical.id)).stage,'upload_started');
  });
  await t.test('effective grants deny public access, identity changes and seeded evidence',async()=>{
    for(const role of ['anon','authenticated']){const c=await connect(role);await assert.rejects(c.query('select * from public.magazord_media_jobs'),{code:'42501'});}
    await assert.rejects(service.query("update public.magazord_media_jobs set fingerprint=repeat('c',64) where id=$1",[historical.id]),{code:'42501'});
    const seeded=await reserve();
    await assert.rejects(service.query("insert into public.magazord_media_jobs(id,registration_id,store_id,actor_id,parent_code,child_code,image_position,image_reference,fingerprint,duplicate_evidence) values($1,$2,$3,$4,$5,$6,1,$7,$8,'{}')",[randomUUID(),seeded.registration_id,store,actor,seeded.parent_code,seeded.child_code,seeded.image_reference,'c'.repeat(64)]),{code:'23514'});
    assert.equal((await db.query("select relrowsecurity from pg_class where oid='public.magazord_media_jobs'::regclass")).rows[0].relrowsecurity,true);
  });
  await t.test('normal new-image lifecycle remains unchanged',async()=>{
    const j=await reserve('linked');assert.equal(j.stage,'linked');assert.equal(j.reuse_evidence,null);
  });
  const diagnostic={bodyRead:'json_ok',remoteMessage:api.duplicateTemplate,returnedMediaId:104,returnedMediaIdField:'message',transmittedSha256:sha};
  async function observation(j){const d=api.duplicateEvidence(409,diagnostic,j.fingerprint,Date.now());await service.query("update public.magazord_media_jobs set duplicate_evidence=$1 where id=$2 and stage='upload_started' and duplicate_evidence is null",[d,j.id]);return read(j.id);}
  let target=await observation(await reserve('upload_started'));
  await t.test('duplicate observation is immutable and cannot release without verified evidence',async()=>{
    await assert.rejects(service.query('update public.magazord_media_jobs set duplicate_evidence=$1 where id=$2',[{...target.duplicate_evidence,candidateId:107},target.id]),{code:'23514'});
    await assert.rejects(service.query("update public.magazord_media_jobs set stage='uploaded',media_id=104 where id=$1",[target.id]),{code:'23514'});
    assert.equal((await read(target.id)).stage,'upload_started');
    const invalid=await reserve('upload_started');await assert.rejects(service.query('update public.magazord_media_jobs set duplicate_evidence=$1 where id=$2',[{...target.duplicate_evidence,sha256:'c'.repeat(64)},invalid.id]),{code:'23514'});
  });
  let links=[],posts=0;
  function context(j){return {authorized:true,job:j,base:'https://homologacaosilveiralab.painel.magazord.com.br/api',store,actor,now:()=>Date.now(),remaining:()=>28000,
    cas:async(stage,patch)=>{const entries=Object.entries(patch);const r=await service.query('update public.magazord_media_jobs set '+entries.map(([k],i)=>k+'=$'+(i+1)).join(',')+' where id=$'+(entries.length+1)+' and stage=$'+(entries.length+2)+' and fingerprint=$'+(entries.length+3)+' returning *',[...entries.map(([,v])=>v),j.id,stage,j.fingerprint]);return apiRow(r.rows[0]);},
    remote:async(method,path,body)=>{
      if(path.startsWith('/v2/site/midia?'))return {status:'success',data:{items:[{id:104,tipo:6,tipoMidia:1,mimeType:'image/jpeg'}],total:1}};
      if(method==='GET')return {status:'success',data:links};
      posts++;assert.deepEqual(body,{midiaId:[104]});links=[{midia:104,ordem:0,principal:true,produtoDerivacaoCodigo:j.child_code,loja:7}];throw Error('lost acknowledgement');
    }};}
  await t.test('engine resolution and three independent SQL CAS contenders yield one winner',async()=>{
    const proofContext=context(target);let proof;
    const original=proofContext.cas;proofContext.cas=async(stage,patch)=>{proof=patch;return {...target,...patch};};
    await api.resolveMediaReuse(proofContext);
    const clients=await Promise.all([connect('service_role'),connect('service_role'),connect('service_role')]);
    const results=await Promise.all(clients.map(c=>c.query("update public.magazord_media_jobs set stage='uploaded',media_id=104,reuse_evidence=$1 where id=$2 and stage='upload_started' and fingerprint=$3 returning *",[proof.reuse_evidence,target.id,fp])));
    assert.equal(results.reduce((n,r)=>n+r.rowCount,0),1);target=await read(target.id);assert.equal(target.stage,'uploaded');assert.equal(target.media_id,104);assert.equal(posts,0);
  });
  await t.test('lost association keeps link_started; GET reconciliation alone confirms',async()=>{
    await assert.rejects(api.linkReusedMedia(context(target)));target=await read(target.id);assert.equal(target.stage,'link_started');assert.equal(posts,1);
    await assert.rejects(api.linkReusedMedia(context(target)));assert.equal(posts,1);
    await api.linkReusedMedia(context(target),true);target=await read(target.id);assert.equal(target.stage,'linked');assert.equal(posts,1);assert.ok(target.reuse_evidence.confirmedAt);
  });
  await t.test('proof, historical blockers and identity remain immutable',async()=>{
    await assert.rejects(service.query('update public.magazord_media_jobs set reuse_evidence=null where id=$1',[target.id]),{code:'23514'});
    await assert.rejects(db.query("update public.magazord_media_jobs set fingerprint=repeat('c',64) where id=$1",[target.id]),{code:'23514'});
    await assert.rejects(service.query("update public.magazord_media_jobs set stage='prepared' where id=$1",[historical.id]),{code:'23514'});
assert.equal((await read(historical.id)).stage,'upload_started');
  });
  console.log('Isolated PostgreSQL '+(await db.query('show server_version')).rows[0].server_version+'; loopback only; no remote database.');
 }catch(error){error.message+=' [isolated PostgreSQL: '+logs.slice(-3).join(' ').slice(-600)+']';throw error;}
 finally{for(const client of clients){try{await client.query('rollback');await client.end();}catch{}}
  if(started)await server.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));assert.ok(directory.startsWith(join(tmpdir(),'isbn-media-5963-db-')));await rm(directory,{recursive:true,force:true});}
});
