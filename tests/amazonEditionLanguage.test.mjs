import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'ts',contents:`export {searchCatalog} from './server/spapi/catalog'; export {MARKETPLACE} from './server/spapi/core'; export {mapAmazonTitleResponse} from './shared/amazonTitle';`},bundle:true,write:false,platform:'node',format:'esm'});
const api=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const isbn='9788595084766';
for(const [label,languages,expected] of [
 ['published beats original',[{type:'original',value:'english'},{type:'published',value:'portuguese'}],'portuguese'],
 ['published beats untyped',[{value:'english'},{type:'published',value:'portuguese'}],'portuguese'],
 ['original alone is not edition evidence',[{type:'original',value:'english'}],null],
 ['translated alone is not edition evidence',[{type:'translated',value:'spanish'}],null],
 ['untyped existing contract remains available',[{value:'por'}],'por'],
 ['original plus untyped uses untyped',[{type:'original',value:'english'},{value:'por'}],'por'],
 ['empty published is not confirmed',[{type:'published',value:' '},{type:'original',value:'english'}],null],
]) for(const byTitle of [false,true]) test('Amazon edition language: '+label+' / '+(byTitle?'title':'ISBN'),async t=>{
 t.mock.method(globalThis,'fetch',()=>assert.fail('Real network forbidden'));
 let calls=0;const item={asin:'SYNTHETIC1',summaries:[{marketplaceId:api.MARKETPLACE,itemName:'Synthetic edition'}],identifiers:[{marketplaceId:api.MARKETPLACE,identifiers:[{identifierType:'EAN',identifier:isbn}]}],attributes:{language:languages,publisher:[{value:'Synthetic publisher'}]}};
 const before=structuredClone(item);const response=await api.searchCatalog({client:'synthetic',secret:'synthetic'},async(url,init)=>{calls++;assert.equal(init.method,'GET');return Response.json({numberOfResults:1,items:[item]});},isbn,'synthetic',byTitle?'Synthetic edition':undefined);
 assert.equal(response.items[0].language,expected);assert.equal(response.items[0].publisher,'Synthetic publisher');assert.deepEqual(item,before);assert.equal(calls,1);
 if(byTitle){const mapped=api.mapAmazonTitleResponse(response).candidates[0].book;assert.equal(mapped.language,expected==='portuguese'||expected==='por'?'Português':undefined);}
});
