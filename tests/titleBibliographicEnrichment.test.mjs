import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const b=await build({stdin:{resolveDir:process.cwd(),loader:'ts',contents:`export * from './src/utils/titleBibliographicEnrichment';export {createTitleEditionPolicy} from './src/utils/titleEditionCompatibility';`},bundle:true,write:false,platform:'node',format:'esm'});
const api=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
const selected={id:'selected',isbn13:'9788595084766',title:'As Duas Torres',authors:['Tolkien, J.R.R.'],format:'Capa dura',edition:'1',year:2019,language:'en',weight:170,weightUnit:'g',width:14.2,height:2.8,depth:21.4,dimensionsUnit:'cm'};
test('candidate cannot override consolidated physical values, units or provenance',()=>{
 const admitted={...selected,id:'admitted',weight:.76,weightUnit:'kg',width:13.5,height:20.8,depth:2.01,provenance:{weight:'distribuidora_curitiba',height:'distribuidora_curitiba'}};
 const result=api.complementSelectedTitle(selected,admitted);assert.equal(result.weight,.76);assert.equal(result.weightUnit,'kg');assert.equal(result.height,20.8);assert.equal(result.provenance.height,'distribuidora_curitiba');
});
test('candidate fills remaining valid gaps with its own provenance',()=>{
 const result=api.complementSelectedTitle({...selected,pageCount:464,provenance:{pageCount:'selected_fixture'}},{id:'admitted',title:'AS DUAS TORRES',isbn13:selected.isbn13});assert.equal(result.pageCount,464);assert.equal(result.provenance.pageCount,'selected_fixture');assert.equal(result.title,'AS DUAS TORRES');
});
test('candidate never restores restricted language or coupled publication year/date',()=>{
 const policy=api.createTitleEditionPolicy(api.titleEditionCandidate(selected));const decision=policy({source:'amazon',queriedIsbn:selected.isbn13,book:{...selected,language:'pt',year:2020,publishedDate:'2020-01-01',rawIdentifiers:[{type:'ISBN_13',identifier:selected.isbn13}]}});
 const result=api.complementSelectedTitle({...selected,publishedDate:'2019-01-01'},{id:'admitted',isbn13:selected.isbn13,title:selected.title},{amazon:decision});assert.equal(result.language,undefined);assert.equal(result.year,undefined);assert.equal(result.publishedDate,undefined);
});
test('candidate does not restore its own unrecognized format, edition or language',()=>{
 const result=api.complementSelectedTitle({...selected,format:'Unknown binding',edition:'Unknown edition',language:'Unknown language'},{id:'admitted',title:selected.title,isbn13:selected.isbn13});assert.equal(result.format,undefined);assert.equal(result.edition,undefined);assert.equal(result.language,undefined);
});
test('mixed physical unit fallback cannot relabel consolidated dimensions',()=>{
 const result=api.complementSelectedTitle({...selected,dimensionsUnit:'in'},{id:'admitted',title:selected.title,width:13.5,dimensionsUnit:'cm'});assert.equal(result.width,13.5);assert.equal(result.height,undefined);assert.equal(result.dimensionsUnit,'cm');
});
test('no eligible contributions preserve candidate and existing warnings without mutation',()=>{
 const candidate=api.captureTitleEdition({...selected,bibliographicWarnings:['Review synthetic values']});assert.deepEqual(api.complementSelectedTitle(candidate,null),candidate);
});

test('candidate placeholders and malformed dates cannot fill gaps',()=>{
 const result=api.complementSelectedTitle({...selected,publisher:'Não informado',publishedDate:'not-a-date'},{id:'admitted',title:selected.title,isbn13:selected.isbn13});assert.equal(result.publisher,undefined);assert.equal(result.publishedDate,undefined);
});

test('units of copied candidate measurements replace units attached to empty consolidated fields',()=>{
 const result=api.complementSelectedTitle({...selected,weight:.76,weightUnit:'kg',width:8,dimensionsUnit:'in'},{id:'admitted',title:selected.title,weightUnit:'g',dimensionsUnit:'cm'});assert.equal(result.weight,.76);assert.equal(result.weightUnit,'kg');assert.equal(result.width,8);assert.equal(result.dimensionsUnit,'in');
});
