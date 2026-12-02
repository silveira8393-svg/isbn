import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,pilots,bibliographicApi as api} from './helpers/magazordCharacteristicsFixture.mjs';
export const full=api.captureBibliographicDraft({title:pilots[0].title,authors:[pilots[0].author],
  publisher:'BERTRAND',year:'2026',language:'Português',pageCount:160,format:'Capa dura',
  isbn13:pilots[0].child,ean:pilots[0].child,edition:'1ª edição',condition:'novo'});

test('all nine IDs map to reviewed RegistrationDraft values, with no null/empty fields',()=>{
  assert.deepEqual(api.bibliographicPayload(full.bibliographic_values),{caracteristicas:[
    {caracteristica:5,valor:'DANIEL WALLACE'},{caracteristica:6,valor:'BERTRAND'},{caracteristica:7,valor:'2026'},
    {caracteristica:8,valor:'Português'},{caracteristica:9,valor:'160'},{caracteristica:10,valor:'Capa dura'},
    {caracteristica:11,valor:'9788528617931'},{caracteristica:12,valor:'9788528617931'},{caracteristica:13,valor:'1ª edição'}]});
  api.assertBibliographicValues(full.bibliographic_values,'novo');
});
test('missing optional fields are omitted; used keeps ISBN and never includes commercial EAN13',()=>{
  const used=api.captureBibliographicDraft({title:'Livro',authors:['Autor'],condition:'usado',isbn13:pilots[0].child,ean:pilots[0].child});
  assert.deepEqual(Object.keys(used.bibliographic_values),['5','11']);
  assert.equal(used.bibliographic_values['11'],pilots[0].child);
  api.assertBibliographicValues(used.bibliographic_values,'usado');
  api.assertBibliographicValues({'6':'Editora'},'novo');
});
for(const [id,value] of [['7','20x6'],['7','0'],['9','0'],['9','1.5'],['9','100001'],['11','9788528617932'],
  ['12','9788528617932'],['6',null],['13',''],['8','Português\nsecret'],['99','out of scope']])
  test('invalid or non-textual field '+id+' '+JSON.stringify(value)+' cannot be persisted',()=>{
    assert.throws(()=>api.assertBibliographicValues({...full.bibliographic_values,[id]:value},'novo'));
  });
test('one joint PUT uses only immutable snapshot; complete GET pair confirms every field',async()=>{
  const f=fixture(undefined,{bibliography:full});
  const prepared=await f.act('prepare');assert.equal(prepared.body.putPayload.caracteristicas.length,9);
  const result=await f.act('send');
  assert.equal(result.body.outcome,'accepted_value_confirmed');
  assert.equal(result.body.diagnostic.parent.fields.length,9);assert.equal(result.body.journalRecorded,true);
  await f.act('send');await f.act('status');assert.equal(f.puts,1);
  assert.equal(f.calls.filter(call=>call.method==='PUT').length,1);
});
for(const id of [5,6,7,8,9,10,11,12,13])
  test('a divergent GET value for ID '+id+' prevents joint confirmation',async()=>{
    const f=fixture(undefined,{bibliography:full,current:{parent:'match',child:'wrong_'+id}});
    assert.equal((await f.act('send')).body.outcome,'accepted_pending_get');assert.equal(f.puts,1);
  });
for(const patch of [{6:{nome:'Marca'}},{7:{tipo:1}},{8:{ativo:false}},{9:{categorias:[99]}},{13:{codigo:99}}])
  test('catalog incompatibility blocks before reservation '+JSON.stringify(patch),async()=>{
    const f=fixture(undefined,{bibliography:full,catalogFieldsPatch:patch});
    const response=await f.act('send');assert.equal(response.http,409);assert.equal(f.puts,0);assert.equal(f.job,undefined);
    assert.match(response.body.code,/bibliographic_(catalog|category)_invalid/);
  });
test('all nine catalog IDs are validated even if a value is omitted',async()=>{
  const bibliography={...full,bibliographic_values:{'5':full.author,'11':full.isbn}};
  const f=fixture(undefined,{bibliography,catalogFieldsPatch:{12:{ativo:false}}});
  assert.equal((await f.act('send')).body.code,'bibliographic_catalog_invalid_12');
  assert.equal(f.puts,0);
});
for(const preflight of [{parent:'match',child:'empty'},{parent:'empty',child:'match'}])
  test('existing characteristics block destructive replacement '+JSON.stringify(preflight),async()=>{
    const f=fixture(undefined,{bibliography:full,preflight});
    assert.equal((await f.act('send')).body.code,'existing_characteristics_require_preservation_review');
    assert.equal(f.puts,0);
  });
for(const ids of [[5],[5,6,7,8,9,10,11,12],[5,6,7,8,9,10,11,12,12],[5,6,7,8,9,10,11,12,99]])
  test('201 with incomplete, duplicate or unknown updated IDs never confirms '+JSON.stringify(ids),async()=>{
    const f=fixture(undefined,{bibliography:full,putBody:{status:'success',data:{caracteristicasAtualizadas:ids,erros:[]}}});
    assert.equal((await f.act('send')).body.outcome,'indeterminate');await f.act('send');assert.equal(f.puts,1);
  });
test('used flow sends eight fields in one PUT and no commercial writes',async()=>{
  const bibliography={...full,condition:'usado',bibliographic_values:{...full.bibliographic_values}};
  delete bibliography.bibliographic_values['12'];
  const f=fixture(undefined,{bibliography,childPatch:{ean:''}});
  assert.equal((await f.act('send')).body.outcome,'accepted_value_confirmed');
  assert.equal(f.calls.find(call=>call.method==='PUT').value.caracteristicas.length,8);
  assert.ok(f.calls.every(call=>!['PATCH'].includes(call.method)));
});
for(const parent of ['LVP021','LVP022','LVP025','LVP026'])
  test(parent+' stays permanently blocked for capture, prepare, send and status',async()=>{
    const f=fixture({...pilots[0],parent},{bibliography:full});
    for(const action of ['capture','prepare','send','status'])assert.equal((await f.act(action)).body.code,'historical_author_blocked');
    assert.equal(f.puts,0);assert.ok(f.calls.every(call=>call.method==='GET'));
  });
test('joint route preserves environment and store restrictions',async()=>{
  for(const config of [{env:{VERCEL_ENV:'production'}},{env:{MAGAZORD_STORE_ID:crypto.randomUUID()}},
    {env:{VERCEL_GIT_COMMIT_REF:'main'}},{env:{MAGAZORD_BASE_URL:'https://production.invalid/api'}}]){
    const f=fixture(undefined,{bibliography:full,...config});
    assert.equal((await f.act('send')).http,403);assert.equal(f.puts,0);
  }
});

test('invalid supplied ISBN remains visible for review and cannot silently become an absent value',()=>{
  const seed=api.captureBibliographicDraft({title:'Livro',authors:['Autor'],condition:'novo',isbn13:'9788528617932'});
  assert.equal(seed.bibliographic_values['11'],'9788528617932');
  assert.throws(()=>api.assertBibliographicValues(seed.bibliographic_values,seed.condition),/invalid_11/);
});
test('concurrent joint sends consume the shared author reservation only once',async()=>{
  const f=fixture(undefined,{bibliography:full});
  const results=await Promise.all([f.act('send'),f.act('send')]);
  assert.equal(f.puts,1);assert.ok(results.some(result=>result.http===409));
});
test('browser cannot inject fields at send or replace the immutable joint snapshot',async()=>{
  const f=fixture(undefined,{bibliography:full});
  const original=f.request('send'),body=await original.json();
  body.bibliographic_values={'6':'WRONG'};
  assert.equal((await f.handler(new Request(f.request('send'),{body:JSON.stringify(body)}))).status,400);
  const capture=await f.request('capture').json();capture.bibliography.bibliographic_values['6']='WRONG';
  assert.equal((await f.handler(new Request(f.request('capture'),{body:JSON.stringify(capture)}))).status,409);
  assert.equal(f.puts,0);
});
test('tampering any expanded persisted field or condition fails before PUT',async()=>{
  for(const metadataPatch of [
    {bibliographic_values:{...full.bibliographic_values,'6':'WRONG'}},
    {condition:'usado'},{condition:null},{actor_id:crypto.randomUUID()}]){
    const f=fixture(undefined,{bibliography:full,metadataPatch});
    assert.ok((await f.act('send')).http>=400);assert.equal(f.puts,0);
  }
});
