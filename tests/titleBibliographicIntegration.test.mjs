import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

// Real consolidation/draft helpers, controlled providers; every unexpected network call fails.
const facts = await build({ stdin: { resolveDir: process.cwd(), contents: `export {appendCuritibaGallery,appendCuritibaGalleryToDraft} from './src/services/curitibaGallery'; export {appendCuritibaProductLinks} from './src/services/curitibaProductLink'; export {evaluateCandidateIdentifiers} from './src/utils/titleEditionCompatibility'; export {mergeBookWithDistribuidora} from './src/services/distribuidoraCuritiba'; export {complementWithAmazon} from './src/services/amazonOfficial'; export {complementWithGoogleBooks} from './src/services/googleBooks';`, loader: 'ts' }, bundle: true, write: false, platform: 'node', format: 'cjs', define: {'import.meta.env.DEV':'false'} });
const helpersModule = {exports:{}};
new Function('module','exports', facts.outputFiles[0].text)(helpersModule,helpersModule.exports);
const helpers=helpersModule.exports;
const mocks = [
 [/\/utils\/titleEditionCompatibility$/, 'exports.evaluateCandidateIdentifiers=deps.helpers.evaluateCandidateIdentifiers;exports.createTitleEditionPolicy=()=>{deps.policies++;throw Error("Exclusive title policy must not run")}'],
 [/^react$/, 'module.exports=deps.react'], [/^react\/jsx-runtime$/, 'exports.jsx=exports.jsxs=(type,props)=>({type,props})'],
 [/^lucide-react$/, 'module.exports=new Proxy({},{get:(_,key)=>String(key)})'],
 [/\/contexts\/UserContext$/, 'exports.useUser=()=>deps.context'],
 [/\/hooks\/useOperationAudit$/, 'exports.useOperationAudit=()=>({saveOperation:v=>deps.audit.push(v),pending:[],retry(){}})'],
 [/\/hooks\/useLocalHistory$/, 'exports.useLocalHistory=()=>({history:deps.history,setHistory:v=>deps.history=typeof v==="function"?v(deps.history):v,clearHistory(){}})'],
 [/\/services\/brasilApi$/, 'exports.searchBookByIsbnBrasilApi=(...a)=>deps.call("brasil",a)'],
 [/\/services\/distribuidoraCuritiba$/, 'exports.searchBookByIsbnDistribuidoraCuritiba=(...a)=>deps.call("curitiba",a);exports.mergeBookWithDistribuidora=deps.helpers.mergeBookWithDistribuidora'],
 [/\/services\/googleBooks$/, 'exports.searchGoogleBooks=(...a)=>deps.call("google",a);exports.complementWithGoogleBooks=deps.helpers.complementWithGoogleBooks'],
 [/\/services\/amazonOfficial$/, 'exports.searchAmazonOfficial=(...a)=>deps.call("amazon",a);exports.complementWithAmazon=deps.helpers.complementWithAmazon;exports.complementAmazonImages=(...a)=>deps.images(...a)'],
 [/\/services\/curitibaProductLink$/, 'exports.loadCuritibaProductLink=(...a)=>deps.links(...a);exports.appendCuritibaProductLinks=deps.helpers.appendCuritibaProductLinks'],
 [/\/services\/curitibaGallery$/, 'exports.loadCuritibaGallery=(...a)=>deps.gallery(...a);exports.appendCuritibaGallery=deps.helpers.appendCuritibaGallery;exports.appendCuritibaGalleryToDraft=deps.helpers.appendCuritibaGalleryToDraft'],
 [/\/services\/magazordMockService$/, 'exports.magazordMockService={getSimulationConfig:()=>({mode:"auto"}),checkProductByEan:async(...a)=>{deps.checks.push(a);return {exists:false,matches:[]}}}'],
 [/\/lib\/supabase$/, 'exports.supabase={}'],
];
for(const name of ['Header','SearchForm','TitleSearch','BookDetailsCard','SearchHistoryGroup','CameraScannerModal','MagazordStatusCard','ProductRegistrationForm','OwnerDashboard','SettingsView']) mocks.push([new RegExp('(?:^|/)'+name+'$'),'module.exports='+JSON.stringify(name)]);
const app=await build({entryPoints:['src/App.tsx'],bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',define:{'import.meta.env.DEV':'false'},plugins:[{name:'offline-characterization',setup(b){
 b.onResolve({filter:/.*/},args=>{const m=mocks.find(([p])=>p.test(args.path));return m?{path:args.path,namespace:'fixture',pluginData:m[1]}:undefined;});
 b.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:args.pluginData}));
}}]});
const isbn='9788535914849';
const actor={id:'synthetic-user',storeId:'synthetic-store',role:'operator',active:true,name:'Fixture'};
const book=(id,extra={})=>({id,title:'Title',isbn13:isbn,...extra});
const empty={brasil:{book:null,diagnostic:{status:404}},curitiba:{book:null,diagnostic:{status:200,state:'not_found'}},amazon:{book:null,status:'not_found'},google:{book:null,status:'not_found',diagnostic:{code:'no_results',httpStatus:200}}};
function deferred(){let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};}
const tick=()=>new Promise(done=>setImmediate(done));
function mount(t, options={}){
 t.mock.method(globalThis,'fetch',()=>assert.fail('Unexpected external request'));
 const deps={helpers,context:{currentUser:{...actor},operationEnvironment:'production'},history:[],audit:[],checks:[],calls:[],policies:0,results:{...empty,...options.results},
  images:async(value)=>value,links:async()=>[],gallery:async()=>[],...options};
 deps.call=(source,args)=>{deps.calls.push({source,args});const value=deps.results[source];return typeof value==='function'?value(...args):Promise.resolve(value);};
 const slots=[],cleanups=[];let cursor,tree,effects;
 deps.react={useState(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v];},useRef(v){const i=cursor++;return slots[i]??={current:v};},useEffect(fn,values){const i=cursor++;if(!slots[i]||values.some((v,j)=>v!==slots[i][j])){slots[i]=values;effects.push(()=>{cleanups[i]?.();cleanups[i]=fn();});}}};
 const m={exports:{}};new Function('deps','module','exports',app.outputFiles[0].text)(deps,m,m.exports);
 const nodes=n=>!n||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(nodes):[n,...nodes(n.props?.children)];
 const render=()=>{cursor=0;effects=[];tree=m.exports.default();effects.forEach(fn=>fn());};
 const find=type=>nodes(tree).find(n=>n.type===type);render();
 return {deps,render,find,all:()=>nodes(tree),unmount:()=>cleanups.forEach(fn=>fn?.()),search:()=>find('SearchForm').props.onSearch(isbn),
 confirm:value=>{const toggle=nodes(tree).find(n=>n.type==='button'&&n.props.children==='Por t\u00edtulo');toggle.props.onClick();render();return find('TitleSearch').props.onConfirm(value);}};
}


const query = '9788595084766';
const titleFacts = { title: 'As Duas Torres', authors: ['J. R. R. Tolkien'], publisher: 'HarperCollins Brasil', format: 'Capa dura', isbn13: query };
const titleCandidate = (source = 'amazon', extra = {}) => ({ id: 'selected-' + source, ...titleFacts,
 ...(source === 'amazon' ? { provider: 'Amazon SP-API', amazonTitleReference: { asin: 'SYNTHETIC1', marketplaceId: 'A2Q3Y263D00KWC', coverUrl: 'https://example.invalid/reference-only.jpg' } }
  : source === 'curitiba' ? { provider: 'Distribuidora Curitiba', reference: 'LV1', curitibaTitleReference: { productId: 'LV1' } }
  : { provider: 'Google Books', googleBooksReference: { volumeId: 'selected_volume', isbn: query,
    infoLink: 'https://books.google.com/books?id=selected_volume', coverUrl: 'https://books.google.com/books/content?id=selected_volume&img=1', descriptionAvailable: true, contentReviewRequired: true } }), ...extra });
function sourceResults() {
 return {
  brasil: { book: { id: 'brasilapi-' + query, ...titleFacts, title: 'AS DUAS TORRES', format: 'Hardcover', year: 2019, pageCount: 464,
   coverUrl: 'https://example.invalid/base.jpg', synopsis: 'Sinopse sintética da fonte prioritária.' }, diagnostic: { status: 200 } },
  curitiba: { book: { id: 'curitiba-LV1', ...titleFacts, reference: 'LV1', edition: '1', origin: 'Nacional', weight: .76, weightUnit: 'kg' },
   diagnostic: { status: 200, state: 'success' }, gallery: { product: 'LV1', index: 'https://example.invalid/index/' } },
  amazon: { status: 'success', book: { id: 'amazon-spapi-SYNTHETIC1', ...titleFacts, pageCount: 700, language: 'pt',
   rawIdentifiers: [{ type: 'ISBN_13', identifier: query }], additionalImages: ['https://example.invalid/amazon.jpg'] } },
  google: { status: 'success', book: { id: 'google-books-source', ...titleFacts, provider: 'Google Books', pageCount: 900,
   googleBooksReference: { volumeId: 'source', isbn: query, infoLink: 'https://books.google.com/books?id=source', descriptionAvailable: true, contentReviewRequired: true } },
   diagnostic: { code: 'exact_isbn', httpStatus: 200 } },
 };
}
const freeze = value => { if(value && typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value; };
const nodeText = n => typeof n==='string' ? n : Array.isArray(n) ? n.map(nodeText).join(' ') : n?.props ? nodeText(n.props.children) : '';
async function directDraft(t,options){
 const v=mount(t,options);await v.find('SearchForm').props.onSearch(query);await tick();v.render();
 v.find('MagazordStatusCard').props.onOpenRegistration('novo');v.render();return v.find('ProductRegistrationForm').props.draft;
}

for(const source of ['amazon','curitiba','google_books']) test('title integration: valid '+source+' candidate queries canonical ISBN once and enriches the existing form',async t=>{
 const results=sourceResults(),selected=freeze(titleCandidate(source)),before=JSON.stringify([results,selected]);freeze(results);let images=0,galleries=0,links=0;
 const v=mount(t,{results,images:async b=>{images++;return b;},gallery:async()=>{galleries++;return [];},links:async()=>{links++;return [];}});
 const work=v.confirm(selected);v.render();assert.equal(v.find('TitleSearch').props.disabled,true);assert.match(nodeText(v.all()),/Complementando os dados pelo ISBN/);
 await work;v.render();const form=v.find('ProductRegistrationForm'),draft=form.props.draft;
 assert.equal(v.find('Header').props.activeTab,'cadastro');assert.equal(draft.isbn13,query);assert.equal(draft.title,results.brasil.book.title);assert.deepEqual(draft.authors,selected.authors);
 assert.equal(draft.publisher,selected.publisher);assert.equal(draft.pageCount,464);assert.equal(draft.year,'2019');assert.equal(draft.edition,'1');assert.equal(draft.weight,760);
 assert.equal(draft.synopsis,'Sinopse sintética da fonte prioritária.');assert.equal(draft.mainImageUrl,'https://example.invalid/base.jpg');assert.ok(draft.additionalImageUrls.includes('https://example.invalid/amazon.jpg'));
 assert.equal(draft.googleBooksReference.contentReviewRequired,true);assert.equal(draft.googleBooksReference.volumeId,'source');
 assert.deepEqual(v.deps.calls.map(c=>c.source),['amazon','google','brasil','curitiba']);assert.ok(v.deps.calls.every(c=>c.args[0]===query));assert.equal(images,1);assert.equal(galleries,1);assert.equal(links,1);
 assert.equal(v.deps.history.length,1);assert.equal(v.deps.history[0].operationType,'pesquisa_titulo');assert.equal(v.deps.audit.length,1);assert.equal(v.deps.audit[0].operationType,'isbn_search');assert.equal(v.deps.audit[0].metadata.flow,'title_search');assert.equal(v.deps.checks.length,0);
 assert.equal(v.deps.policies,0);assert.equal(v.deps.audit[0].metadata.evaluations,undefined);
 assert.equal(JSON.stringify([results,selected]),before);
});
test('title integration: As Duas Torres incomplete Amazon candidate produces a materially more complete draft',async t=>{
 const selected=titleCandidate();assert.equal(selected.pageCount,undefined);assert.equal(selected.year,undefined);assert.equal(selected.edition,undefined);assert.equal(selected.coverUrl,undefined);
 const v=mount(t,{results:sourceResults()});await v.confirm(selected);v.render();const draft=v.find('ProductRegistrationForm').props.draft;
 assert.equal(draft.pageCount,464);assert.equal(draft.year,'2019');assert.equal(draft.edition,'1');assert.equal(draft.language,'Português');assert.equal(draft.origin,undefined);
 assert.equal(draft.mainImageUrl,'https://example.invalid/base.jpg');assert.ok(draft.additionalImageUrls.includes('https://example.invalid/amazon.jpg'));assert.ok(draft.sourceLinks.some(link=>link.source==='google_books'));
 assert.equal(v.deps.audit[0].metadata.enrichmentOutcome,'enriched');
});
for(const extra of [{isbn13:undefined},{isbn13:'9788595084767'},{isbn13:query,isbn10:'8535914846'}]) test('title integration: missing, invalid or conflicting identifiers preserve the previous partial registration path '+JSON.stringify(extra),async t=>{
 const selected=freeze(titleCandidate('amazon',extra)),v=mount(t);await v.confirm(selected);v.render();
 assert.equal(v.deps.calls.length,0);assert.equal(v.deps.checks.length,0);assert.equal(v.deps.audit.length,0);assert.equal(v.deps.history.length,1);
 assert.deepEqual(v.find('ProductRegistrationForm').props.originalBook,selected);assert.equal(v.find('Header').props.activeTab,'cadastro');
});
test('title integration: ISBN-10 is queried through its ISBN-13 equivalent',async t=>{
 const results=sourceResults();results.curitiba.book.isbn10='8595084769';
 const selected=titleCandidate('amazon',{isbn13:undefined,isbn10:'8595084769'}),v=mount(t,{results});await v.confirm(selected);v.render();
 assert.ok(v.deps.calls.every(c=>c.args[0]===query));assert.equal(v.find('ProductRegistrationForm').props.draft.isbn10,'8595084769');assert.equal(v.deps.history.length,1);
});
for(const [field,value] of [['publisher','Outra Editora'],['year',2020]]) test('unified ISBN priorities ignore candidate disagreement: '+field,async t=>{
 const results=sourceResults();results.brasil.book[field]=value;
 if(field==='year')results.brasil.book.publishedDate='2020-01-01';
 const v=mount(t,{results});await v.confirm(titleCandidate('amazon',{year:2019}));await tick();v.render();
 const expected=await directDraft(t,{results});const actual=v.find('ProductRegistrationForm').props.draft;
 assert.equal(actual[field],expected[field]);assert.equal(actual.pageCount,464);assert.equal(v.deps.policies,0);
 assert.equal(v.find('ProductRegistrationForm').props.originalBook.publishedDate,field==='year'?'2020-01-01':undefined);
});
for(const changed of ['brasil','amazon','curitiba','google']) test('unified ISBN admission has no candidate-based veto: '+changed,async t=>{
 const results=sourceResults();Object.assign(results[changed].book,{title:'Different source title',synopsis:'SYNTHETIC divergent source contribution',additionalImages:['https://example.invalid/divergent-source.jpg']});
 if(changed==='google')results.google.book.googleBooksReference={...results.google.book.googleBooksReference,volumeId:'different_volume',infoLink:'https://books.google.com/books?id=different_volume'};
 let images=0,galleries=0,links=0;const options={results,images:async b=>{images++;return b;},gallery:async()=>{galleries++;return ['https://example.invalid/shared-gallery.jpg'];},links:async()=>{links++;return [];}};
 const v=mount(t,options);await v.confirm(titleCandidate());await tick();v.render();
 assert.equal(images,1);assert.equal(galleries,1);assert.equal(links,1);assert.equal(v.deps.audit.length,1);assert.equal(v.deps.policies,0);
 assert.deepEqual(v.find('ProductRegistrationForm').props.draft,await directDraft(t,options));
});
test('title integration: partial transport failure keeps selected facts and available eligible sources',async t=>{
 const results=sourceResults();results.brasil=()=>Promise.reject(Error('synthetic offline'));
 const v=mount(t,{results});await v.confirm(titleCandidate());v.render();const draft=v.find('ProductRegistrationForm').props.draft;
 assert.equal(draft.publisher,titleFacts.publisher);assert.equal(draft.edition,'1');assert.equal(draft.pageCount,700);assert.equal(v.deps.history.length,1);assert.equal(v.deps.audit.length,1);assert.match(nodeText(v.all()),/parcial/);
});
for(const mode of ['transport failures','no bibliographic results']) test('title integration: '+mode+' preserves the original selected edition as fallback',async t=>{
 const selected=freeze(titleCandidate('google_books',{year:2019,bibliographicWarnings:['Original warning']}));let results;
 if(mode==='transport failures')results={brasil:()=>Promise.reject(Error('offline')),curitiba:()=>Promise.reject(Error('offline')),amazon:{status:'unavailable',book:null},google:{status:'unavailable',book:null,diagnostic:{code:'upstream_http',httpStatus:503}}};
 else results=structuredClone(empty);
 let images=0,gallery=0;const v=mount(t,{results,images:async b=>{images++;return b;},gallery:async()=>{gallery++;return [];}});
 await v.confirm(selected);v.render();assert.deepEqual(v.find('ProductRegistrationForm').props.originalBook,selected);assert.equal(images,1);assert.equal(gallery,0);assert.equal(v.deps.history.length,1);assert.equal(v.deps.audit.length,1);assert.equal(v.deps.audit[0].metadata.enrichmentOutcome,'unavailable');assert.equal(v.find('ProductRegistrationForm').props.draft.mainImageUrl,undefined);
});
test('title integration: duplicate confirmation and concurrent ISBN search do not duplicate queries or effects',async t=>{
 const gate=deferred(),results=sourceResults(),response=results.brasil;results.brasil=()=>gate.promise;
 const v=mount(t,{results}),direct=v.find('SearchForm').props.onSearch,selected=titleCandidate();
 const first=v.confirm(selected);await v.confirm(selected);await direct(isbn);assert.equal(v.deps.calls.length,3);
 gate.resolve(response);await first;v.render();assert.equal(v.deps.calls.length,4);assert.equal(v.deps.history.length,1);assert.equal(v.deps.audit.length,1);assert.equal(v.deps.checks.length,0);
});
for(const method of ['cancel','navigation','unmount']) test('title integration: '+method+' prevents late registration and fallback',async t=>{
 const gate=deferred(),results=sourceResults(),response=results.brasil;results.brasil=()=>gate.promise;
 const v=mount(t,{results});const work=v.confirm(titleCandidate());v.render();
 if(method==='cancel')v.all().find(n=>n.type==='button'&&nodeText(n).includes('Cancelar complementa')).props.onClick();
 else if(method==='navigation')v.find('Header').props.onTabChange('historico');else v.unmount();
 gate.resolve(response);await work;v.render();assert.equal(v.find('ProductRegistrationForm'),undefined);assert.equal(v.deps.history.length,0);assert.equal(v.deps.audit.length,0);assert.equal(v.deps.checks.length,0);
});
for(const changed of ['id','storeId','role','active','environment']) test('title integration: changing '+changed+' invalidates the captured context',async t=>{
 const gate=deferred(),results=sourceResults(),response=results.brasil;results.brasil=()=>gate.promise;
 const v=mount(t,{results});const work=v.confirm(titleCandidate());
 if(changed==='environment')v.deps.context.operationEnvironment='development';else v.deps.context.currentUser={...v.deps.context.currentUser,[changed]:changed==='active'?false:changed==='role'?'admin':'other'};
 v.render();gate.resolve(response);await work;v.render();assert.equal(v.find('ProductRegistrationForm'),undefined);assert.equal(v.deps.history.length,0);assert.equal(v.deps.audit.length,0);
});
test('title integration: cancelled old response cannot overwrite a newer completed operation or its loading state',async t=>{
 const gate=deferred(),results=sourceResults(),response=results.brasil;let first=true;results.brasil=()=>first?gate.promise:Promise.resolve(response);
 const v=mount(t,{results});const old=v.confirm(titleCandidate());v.render();v.all().find(n=>n.type==='button'&&nodeText(n).includes('Cancelar complementa')).props.onClick();first=false;
 response.book.subtitle='New operation';await v.confirm(titleCandidate('amazon',{subtitle:'Candidate ignored'}));v.render();gate.resolve({...response,book:{...response.book,subtitle:'OLD'}});await old;v.render();
 assert.equal(v.find('ProductRegistrationForm').props.draft.subtitle,'New operation');assert.equal(v.deps.history.length,1);assert.equal(v.deps.audit.length,1);
});
test('title integration: late galleries and links preserve manual fields, selected images and unique history/audit',async t=>{
 const gallery=deferred(),links=deferred(),v=mount(t,{results:sourceResults(),gallery:()=>gallery.promise,links:()=>links.promise});
 await v.confirm(titleCandidate());v.render();v.find('ProductRegistrationForm').props.onUpdateDraft({publisher:'Manual publisher',title:'Manual title',mainImageUrl:'https://example.invalid/manual.jpg',additionalImageUrls:[],imageSelectionManual:true});
 gallery.resolve(['https://example.invalid/late-gallery.jpg']);links.resolve([{source:'curitiba',kind:'info',isbn:query,url:'https://www.livrariascuritiba.com.br/as-duas-torres/p'}]);await tick();v.render();
 const draft=v.find('ProductRegistrationForm').props.draft;assert.equal(draft.publisher,'Manual publisher');assert.equal(draft.title,'Manual title');assert.equal(draft.mainImageUrl,'https://example.invalid/manual.jpg');assert.deepEqual(draft.additionalImageUrls,[]);assert.ok(draft.sourceLinks.some(link=>link.source==='curitiba'));
 assert.equal(v.deps.history.length,1);assert.equal(v.deps.audit.length,1);assert.equal(v.deps.checks.length,0);
});
test('title integration: gallery application waits for review and then appends without replacing edited fields',async t=>{
 const gallery=deferred(),v=mount(t,{results:sourceResults(),gallery:()=>gallery.promise});await v.confirm(titleCandidate());v.render();
 v.find('ProductRegistrationForm').props.onReviewStateChange(true);v.find('ProductRegistrationForm').props.onUpdateDraft({publisher:'Edited during review'});
 gallery.resolve(['https://example.invalid/late.jpg','https://example.invalid/base.jpg']);await tick();v.render();assert.ok(!v.find('ProductRegistrationForm').props.draft.additionalImageUrls.includes('https://example.invalid/late.jpg'));
 v.find('ProductRegistrationForm').props.onReviewStateChange(false);v.render();const draft=v.find('ProductRegistrationForm').props.draft;assert.equal(draft.publisher,'Edited during review');assert.ok(draft.additionalImageUrls.includes('https://example.invalid/late.jpg'));assert.equal(draft.additionalImageUrls.filter(u=>u==='https://example.invalid/base.jpg').length,0);
});
test('title integration: selected candidate images cannot override or complement ISBN images',async t=>{
 const selected=titleCandidate('curitiba',{coverUrl:'https://example.invalid/selected.jpg',additionalImages:['https://example.invalid/amazon.jpg']}),v=mount(t,{results:sourceResults()});await v.confirm(selected);v.render();const draft=v.find('ProductRegistrationForm').props.draft;
 assert.equal(draft.mainImageUrl,'https://example.invalid/base.jpg');assert.ok(!JSON.stringify(draft).includes(selected.coverUrl));assert.equal(draft.additionalImageUrls.filter(u=>u==='https://example.invalid/amazon.jpg').length,1);assert.ok(!draft.additionalImageUrls.includes('https://example.invalid/base.jpg'));
});
test('title integration: NOVO/USADO and ordinary navigation preserve the completed draft without another lookup',async t=>{
 const v=mount(t,{results:sourceResults()});await v.confirm(titleCandidate());v.render();assert.equal(v.find('ProductRegistrationForm').props.draft.ean,query);
 v.find('ProductRegistrationForm').props.onUpdateDraft({publisher:'Manual'});v.find('Header').props.onTabChange('consultar');v.render();v.all().find(n=>n.type==='button'&&n.props.children==='Por ISBN').props.onClick();v.render();
 v.find('MagazordStatusCard').props.onOpenRegistration('usado');v.render();let draft=v.find('ProductRegistrationForm').props.draft;assert.equal(draft.ean,'');assert.equal(draft.childCode,'');assert.equal(draft.isbn13,query);assert.equal(draft.publisher,'Manual');
 v.find('Header').props.onTabChange('consultar');v.render();v.find('MagazordStatusCard').props.onOpenRegistration('novo');v.render();draft=v.find('ProductRegistrationForm').props.draft;assert.equal(draft.ean,query);assert.equal(draft.childCode,query);assert.equal(v.deps.calls.length,4);assert.equal(v.deps.checks.length,0);assert.equal(v.deps.history.length,1);assert.equal(v.deps.audit.length,1);
});

test('title integration: old finalizer cannot clear a newer pending operation loading indicator',async t=>{
 const first=deferred(),second=deferred(),results=sourceResults(),response=results.brasil;let count=0;results.brasil=()=>++count===1?first.promise:second.promise;
 const v=mount(t,{results});const old=v.confirm(titleCandidate());v.render();v.all().find(n=>n.type==='button'&&nodeText(n).includes('Cancelar complementa')).props.onClick();
 const newer=v.confirm(titleCandidate('amazon',{subtitle:'Candidate ignored'}));first.resolve(response);await old;v.render();assert.equal(v.find('TitleSearch').props.disabled,true);assert.equal(v.deps.history.length,0);
 second.resolve({...response,book:{...response.book,subtitle:'Newer'}});await newer;v.render();assert.equal(v.find('ProductRegistrationForm').props.draft.subtitle,'Newer');assert.equal(v.deps.history.length,1);assert.equal(v.deps.audit.length,1);
});
test('title integration: gallery from an earlier completed edition cannot append into a newer draft',async t=>{
 const late=deferred();let calls=0;const v=mount(t,{results:sourceResults(),gallery:()=>++calls===1?late.promise:Promise.resolve([])});
 await v.confirm(titleCandidate());v.render();v.find('Header').props.onTabChange('consultar');v.render();await v.confirm(titleCandidate('amazon',{subtitle:'Next edition selection'}));v.render();const before=JSON.stringify(v.find('ProductRegistrationForm').props.draft);
 late.resolve(['https://example.invalid/old-operation.jpg']);await tick();v.render();assert.equal(JSON.stringify(v.find('ProductRegistrationForm').props.draft),before);assert.equal(v.deps.history.length,2);assert.equal(v.deps.audit.length,2);
});
test('title integration: unexpected enrichment exception preserves selected edition and records one completion',async t=>{
 const selected=titleCandidate(),v=mount(t,{results:sourceResults(),images:async()=>{throw Error('synthetic complement failure');}});
 await v.confirm(selected);v.render();assert.deepEqual(v.find('ProductRegistrationForm').props.originalBook,selected);assert.equal(v.deps.history.length,1);assert.equal(v.deps.audit.length,1);assert.equal(v.deps.audit[0].metadata.enrichmentOutcome,'failed');assert.equal(v.deps.checks.length,0);
});


// Representative authored fixtures: audited reasons did not contain the actual provider values.
test('2.5.4 As Duas Torres parity includes bibliography, images and references after late completions',async t=>{
 const results=sourceResults();
 Object.assign(results.brasil.book,{authors:undefined,format:'unknown binding',language:'pt'});
 Object.assign(results.curitiba.book,{isbn10:'8595084769',provenance:{isbn10:'distribuidora_curitiba'},authors:['J R R TOLKIEN'],year:2019,language:'pt',width:13.5,height:20.8,depth:2.01,dimensionsUnit:'cm'});
 Object.assign(results.amazon.book,{title:'O Senhor dos Anéis: As duas torres',authors:['Tolkien, J.R.R.'],language:undefined,weight:170,weightUnit:'g',width:14.2,height:2.8,depth:21.4,dimensionsUnit:'cm'});
 Object.assign(results.google.book,{authors:['J R R TOLKIEN'],year:2019,edition:'1',language:'pt'});
 const selected=titleCandidate('amazon',{title:results.amazon.book.title,authors:results.amazon.book.authors,publisher:undefined,year:2019,edition:'1',language:undefined,weight:170,weightUnit:'g',width:14.2,height:2.8,depth:21.4,dimensionsUnit:'cm'});
 const galleries=[deferred(),deferred()],links=[deferred(),deferred()];let galleryCalls=0,linkCalls=0;
 const options={results,gallery:()=>galleries[galleryCalls++].promise,links:()=>links[linkCalls++].promise};
 const finish=async index=>{galleries[index].resolve(['https://example.invalid/curitiba-parity.jpg']);links[index].resolve([{source:'curitiba',kind:'info',isbn:query,url:'https://www.livrariascuritiba.com.br/as-duas-torres/p'}]);await tick();};
 const direct=mount(t,options);await direct.find('SearchForm').props.onSearch(query);await tick();direct.render();direct.find('MagazordStatusCard').props.onOpenRegistration('novo');await finish(0);direct.render();const expected=direct.find('ProductRegistrationForm').props.draft;
 const byTitle=mount(t,options);await byTitle.confirm(selected);await finish(1);byTitle.render();const actual=byTitle.find('ProductRegistrationForm').props.draft;
 for(const key of ['title','authors','publisher','year','edition','language','format','pageCount','weight','weightUnit','width','height','depth','synopsis','mainImageUrl','additionalImageUrls','sourceLinks','editionReferences','googleBooksReference','amazonCatalogReference']) assert.deepEqual(actual[key],expected[key],key);
 assert.equal(actual.weight,760);assert.equal(actual.height,20.8);assert.equal(actual.depth,2.01);assert.equal(actual.publisher,'HarperCollins Brasil');assert.equal(actual.language,'Português');
 assert.ok(actual.additionalImageUrls.includes('https://example.invalid/curitiba-parity.jpg'));assert.ok(actual.sourceLinks.some(v=>v.source==='curitiba'));assert.ok(actual.sourceLinks.some(v=>v.source==='google_books'));
 assert.equal(galleryCalls,2);assert.equal(linkCalls,2);assert.equal(byTitle.deps.audit.length,1);assert.equal(byTitle.deps.history.length,1);
 assert.equal(byTitle.deps.policies,0);assert.equal(byTitle.deps.audit[0].metadata.evaluations,undefined);
});
test('2.5.4 candidate language cannot restrict the shared ISBN result',async t=>{
 const results=sourceResults();for(const r of Object.values(results))r.book.language='pt';results.brasil.book.provenance={language:'synthetic_explicit'};
 const v=mount(t,{results});await v.confirm(titleCandidate('amazon',{language:'en'}));v.render();
 assert.equal(v.find('ProductRegistrationForm').props.draft.language,'Português');assert.equal(v.find('ProductRegistrationForm').props.draft.pageCount,464);
 assert.equal(v.deps.policies,0);assert.equal(v.deps.audit[0].metadata.evaluations,undefined);
});


test('2.5.4 usable ISBN result never fills remaining gaps or references from the candidate',async t=>{
 const results=sourceResults();for(const r of Object.values(results)){delete r.book.pageCount;delete r.book.edition;}
 const selected=titleCandidate('amazon',{pageCount:999,edition:'99',coverUrl:'https://example.invalid/CANDIDATE-ONLY.jpg',additionalImages:['https://example.invalid/CANDIDATE-extra.jpg'],synopsis:'CANDIDATE-ONLY synopsis'});
 const v=mount(t,{results});await v.confirm(selected);await tick();v.render();const draft=v.find('ProductRegistrationForm').props.draft;
 assert.equal(draft.pageCount,undefined);assert.equal(draft.edition,undefined);assert.ok(!JSON.stringify(draft).includes('CANDIDATE'));
 assert.deepEqual(draft,await directDraft(t,{results}));assert.equal(v.deps.policies,0);assert.equal(v.deps.history.length,1);assert.equal(v.deps.audit.length,1);
});
test('2.5.4 no-ISBN manual registration preserves the selected images and reference',async t=>{
 const selected=titleCandidate('amazon',{isbn13:undefined,coverUrl:'https://example.invalid/selected-cover.jpg',additionalImages:['https://example.invalid/selected-inside.jpg']});
 const v=mount(t);await v.confirm(selected);v.render();const form=v.find('ProductRegistrationForm');assert.deepEqual(form.props.originalBook,selected);
 assert.equal(form.props.draft.mainImageUrl,selected.coverUrl);assert.deepEqual(form.props.draft.additionalImageUrls,selected.additionalImages);assert.ok(form.props.draft.editionReferences.some(r=>r.source==='amazon'));
 assert.equal(v.deps.calls.length,0);assert.equal(v.deps.policies,0);assert.equal(v.deps.history.length,1);assert.equal(v.deps.audit.length,0);
});
test('2.5.4 an ISBN search already in flight prevents a competing title confirmation',async t=>{
 const gate=deferred(),results=sourceResults(),response=results.brasil;results.brasil=()=>gate.promise;
 const v=mount(t,{results});const direct=v.find('SearchForm').props.onSearch(query);await v.confirm(titleCandidate());assert.equal(v.deps.calls.length,3);
 gate.resolve(response);await direct;v.render();assert.equal(v.deps.calls.length,4);assert.equal(v.deps.history.length,1);assert.equal(v.deps.history[0].operationType,'pesquisa_isbn');assert.equal(v.deps.audit.length,1);
});

test('2.5.4 cancellation also suppresses fallback from an unexpected late image failure',async t=>{
 const gate=deferred(),v=mount(t,{results:sourceResults(),images:async()=>{await gate.promise;throw Error('synthetic late failure');}});
 const work=v.confirm(titleCandidate());await tick();v.render();v.all().find(n=>n.type==='button'&&nodeText(n).includes('Cancelar complementa')).props.onClick();gate.resolve();await work;v.render();
 assert.equal(v.find('ProductRegistrationForm'),undefined);assert.equal(v.deps.history.length,0);assert.equal(v.deps.audit.length,0);
});
