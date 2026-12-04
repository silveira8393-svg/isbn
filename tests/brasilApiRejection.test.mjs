import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const bundle = await build({entryPoints:['src/services/brasilApi.ts'], bundle:true, write:false, platform:'node', format:'esm'});
const { searchBookByIsbnBrasilApi } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
for (const [label, status, body, rejected] of [
  ['specific rejection',400,JSON.stringify({message:'ISBN inválido',type:'bad_request',name:'BadRequestError'}),true],
  ['message alone suffices',400,JSON.stringify({message:'ISBN inválido'}),true],
  ['other message',400,JSON.stringify({message:'Outro erro'}),false],
  ['missing body',400,'',false],
  ['unreadable body',400,'{broken',false],
  ['null body',400,'null',false],
  ['missing message',400,'{}',false],
  ['different status',422,JSON.stringify({message:'ISBN inválido'}),false],
]) test('BrasilAPI rejection: '+label,async t=>{
  let calls=0;
  t.mock.method(globalThis,'fetch',async url=>{
    calls++; assert.equal(url,'https://brasilapi.com.br/api/isbn/v1/9798276439839');
    return new Response(body,{status});
  });
  const result=await searchBookByIsbnBrasilApi('9798276439839');
  assert.equal(calls,1); assert.equal(result.book,null);
  assert.equal(result.diagnostic.status,status);
  assert.equal(result.diagnostic.apiErrorMessage,`Erro inesperado na API: HTTP Status ${status}`);
  assert.equal(result.diagnostic.isbnRejected,rejected?true:undefined);
  assert.equal(result.diagnostic.authorsCount,0); assert.equal(result.diagnostic.categoriesCount,0);
});
test('BrasilAPI rejection: body read failure retains HTTP 400',async t=>{
  t.mock.method(globalThis,'fetch',async()=>({ok:false,status:400,json:async()=>{throw Error('unreadable');}}));
  const result=await searchBookByIsbnBrasilApi('9798276439839');
  assert.equal(result.diagnostic.status,400); assert.equal(result.diagnostic.isbnRejected,undefined);
  assert.equal(result.diagnostic.apiErrorMessage,'Erro inesperado na API: HTTP Status 400');
});
