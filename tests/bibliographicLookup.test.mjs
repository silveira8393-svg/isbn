import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

// Real consolidation/draft helpers, controlled providers; every unexpected network call fails.
const facts = await build({ stdin: { resolveDir: process.cwd(), contents: `export {createTitleEditionPolicy} from './src/utils/titleEditionCompatibility'; export {mergeBookWithDistribuidora} from './src/services/distribuidoraCuritiba'; export {complementWithAmazon} from './src/services/amazonOfficial'; export {complementWithGoogleBooks} from './src/services/googleBooks';`, loader: 'ts' }, bundle: true, write: false, platform: 'node', format: 'cjs', define: {'import.meta.env.DEV':'false'} });
const helpersModule = {exports:{}};
new Function('module','exports', facts.outputFiles[0].text)(helpersModule,helpersModule.exports);
const helpers=helpersModule.exports;
const mocks = [
 [/^react$/, 'module.exports=deps.react'], [/^react\/jsx-runtime$/, 'exports.jsx=exports.jsxs=(type,props)=>({type,props})'],
 [/^lucide-react$/, 'module.exports=new Proxy({},{get:(_,key)=>String(key)})'],
 [/\/contexts\/UserContext$/, 'exports.useUser=()=>deps.context'],
 [/\/hooks\/useOperationAudit$/, 'exports.useOperationAudit=()=>({saveOperation:v=>deps.audit.push(v),pending:[],retry(){}})'],
 [/\/hooks\/useLocalHistory$/, 'exports.useLocalHistory=()=>({history:deps.history,setHistory:v=>deps.history=typeof v==="function"?v(deps.history):v,clearHistory(){}})'],
 [/\/services\/brasilApi$/, 'exports.searchBookByIsbnBrasilApi=(...a)=>deps.call("brasil",a)'],
 [/\/services\/distribuidoraCuritiba$/, 'exports.searchBookByIsbnDistribuidoraCuritiba=(...a)=>deps.call("curitiba",a);exports.mergeBookWithDistribuidora=deps.helpers.mergeBookWithDistribuidora'],
 [/\/services\/googleBooks$/, 'exports.searchGoogleBooks=(...a)=>deps.call("google",a);exports.complementWithGoogleBooks=deps.helpers.complementWithGoogleBooks'],
 [/\/services\/amazonOfficial$/, 'exports.searchAmazonOfficial=(...a)=>deps.call("amazon",a);exports.complementWithAmazon=deps.helpers.complementWithAmazon;exports.complementAmazonImages=(...a)=>deps.images(...a)'],
 [/\/services\/curitibaProductLink$/, 'exports.loadCuritibaProductLink=(...a)=>deps.links(...a);exports.appendCuritibaProductLinks=(book)=>book'],
 [/\/services\/curitibaGallery$/, 'exports.loadCuritibaGallery=(...a)=>deps.gallery(...a);exports.appendCuritibaGallery=(book)=>book;exports.appendCuritibaGalleryToDraft=(draft)=>draft'],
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
 const deps={helpers,context:{currentUser:{...actor},operationEnvironment:'production'},history:[],audit:[],checks:[],calls:[],results:{...empty,...options.results},
  images:async(value)=>value,links:async()=>[],gallery:async()=>[],...options};
 deps.call=(source,args)=>{deps.calls.push({source,args});const value=deps.results[source];return typeof value==='function'?value(...args):Promise.resolve(value);};
 const slots=[];let cursor,tree,effects;
 deps.react={useState(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v];},useRef(v){const i=cursor++;return slots[i]??={current:v};},useEffect(fn,values){const i=cursor++;if(!slots[i]||values.some((v,j)=>v!==slots[i][j])){slots[i]=values;effects.push(fn);}}};
 const m={exports:{}};new Function('deps','module','exports',app.outputFiles[0].text)(deps,m,m.exports);
 const nodes=n=>!n||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(nodes):[n,...nodes(n.props?.children)];
 const render=()=>{cursor=0;effects=[];tree=m.exports.default();effects.forEach(fn=>fn());};
 const find=type=>nodes(tree).find(n=>n.type===type);render();
 return {deps,render,find,all:()=>nodes(tree),search:()=>find('SearchForm').props.onSearch(isbn)};
}

test('characterization: Amazon/Google start before Brasil; Curitiba waits for Brasil, not Amazon; complements start once before Amazon finishes',async t=>{
 const brasil=deferred(),amazon=deferred(),gallery=deferred();const events=[];
 const v=mount(t,{results:{...empty,brasil:()=>brasil.promise,amazon:()=>amazon.promise,curitiba:{book:book('c'),diagnostic:{status:200,state:'success'},gallery:{product:'LV1',index:'https://example.invalid/index/'}}},gallery:()=>{events.push('gallery');return gallery.promise;},links:async()=>{events.push('links');return [];},images:async b=>{events.push('images');return b;}});
 const work=v.search();v.render();assert.equal(v.find('SearchForm').props.isLoading,true);
 assert.deepEqual(v.deps.calls.map(c=>c.source),['amazon','google','brasil']);
 const duplicate=v.search();await duplicate;assert.equal(v.deps.calls.length,3);
 brasil.resolve(empty.brasil);await tick();assert.deepEqual(v.deps.calls.map(c=>c.source),['amazon','google','brasil','curitiba']);assert.deepEqual(events,['gallery','links']);
 amazon.resolve(empty.amazon);await work;v.render();assert.deepEqual(events,['gallery','links','images']);
 assert.equal(v.deps.history.length,1);assert.equal(v.deps.audit.length,1);assert.equal(v.deps.checks.length,1);
 assert.equal(v.find('Header').props.activeTab,'consultar');gallery.resolve([]);await tick();
});

test('characterization: real priorities, units, content, source links, gallery order and NOVO/USADO draft survive',async t=>{
 const cover='https://example.invalid/base.jpg',inside='https://example.invalid/inside.jpg',extra='https://example.invalid/amazon.jpg';
 const google=book('g',{publisher:'Google',pageCount:400,googleBooksReference:{volumeId:'vol',isbn,contentReviewRequired:true,coverUrl:'https://books.google.com/books/content?id=vol'},sourceLinks:[{source:'google_books',kind:'info',isbn,url:'https://books.google.com/books?id=vol'}]});
 const v=mount(t,{results:{brasil:{book:book('b',{authors:['Base author'],publisher:'Base',year:2020,language:'pt',synopsis:'Base synopsis',coverUrl:cover}),diagnostic:{status:200}},curitiba:{book:book('c',{publisher:'Curitiba',edition:'2',format:'Capa dura',weight:.76,weightUnit:'kg',width:13.5,height:20.8,depth:2.01,dimensionsUnit:'cm',additionalImages:[inside],synopsis:'Other'}),diagnostic:{status:200,state:'success'}},amazon:{status:'success',book:book('a',{publisher:'Amazon',edition:'3',pageCount:464,synopsis:'DO NOT IMPORT',additionalImages:[inside,extra]})},google:{status:'success',book:google,diagnostic:{code:'exact_isbn',httpStatus:200}}}});
 await v.search();v.render();const found=v.find('BookDetailsCard').props.book;
 assert.equal(found.publisher,'Base');assert.equal(found.edition,'2');assert.equal(found.pageCount,464);assert.equal(found.synopsis,'Base synopsis');assert.equal(found.coverUrl,cover);assert.deepEqual(found.additionalImages,[inside,extra]);assert.equal(found.sourceLinks.length,1);
 for(const condition of ['novo','usado']){v.find('MagazordStatusCard').props.onOpenRegistration(condition);v.render();const d=v.find('ProductRegistrationForm').props.draft;assert.equal(d.weight,760);assert.equal(d.depth,2.01);assert.equal(d.language,'Português');assert.equal(d.format,'CD — Capa Dura');assert.equal(d.isbn13,isbn);assert.equal(d.ean,condition==='usado'?'':isbn);assert.equal(d.synopsis,'Base synopsis');v.find('Header').props.onTabChange('consultar');v.render();}
 assert.equal(v.deps.audit.length,1);assert.equal(v.deps.history.length,1);
});
for(const failed of ['brasil','curitiba','amazon','google','all'])test('characterization: source failure '+failed+' preserves available data and one history/audit/check',async t=>{
 const results={brasil:{book:book('b'),diagnostic:{status:200}},curitiba:empty.curitiba,amazon:empty.amazon,google:empty.google};
 for(const source of failed==='all'?Object.keys(results):[failed])results[source]=source==='brasil'?()=>Promise.reject(Error('synthetic')):source==='curitiba'?()=>Promise.reject(Error('synthetic')):source==='amazon'?{status:'unavailable',book:null}:{status:'unavailable',book:null,diagnostic:{code:'upstream_http',httpStatus:503}};
 const v=mount(t,{results});await v.search();v.render();assert.equal(v.deps.calls.length,4);assert.equal(v.deps.history.length,1);assert.equal(v.deps.audit.length,1);assert.equal(v.deps.checks.length,1);
 v.find('Header').props.onTabChange('cadastro');v.render();assert.equal(v.find('ProductRegistrationForm').props.draft.title,failed==='brasil'||failed==='all'?'':'Title');
});
for(const changed of ['user','store','role','environment'])test('characterization: late supplementary responses after '+changed+' change never supply that actor data',async t=>{
 const wait=deferred();let images=0;
 const v=mount(t,{results:{...empty,brasil:{book:book('b'),diagnostic:{status:200}},amazon:()=>wait.promise},images:async b=>{images++;return b;}});
 const work=v.search();await tick();
 if(changed==='environment')v.deps.context.operationEnvironment='development';else v.deps.context.currentUser={...v.deps.context.currentUser,[changed==='user'?'id':changed==='store'?'storeId':'role']:changed==='role'?'developer':'other'};
 v.render();wait.resolve({status:'success',book:book('a',{publisher:'Must not cross identity'})});await work;v.render();assert.equal(images,0);assert.equal(v.find('BookDetailsCard').props.book.publisher,undefined);
});
test('characterization: a title without ISBN stays direct, creates one history, and never queries ISBN or simulator',t=>{
 const v=mount(t);v.all().find(n=>n.type==='button'&&n.props.children==='Por t\u00edtulo').props.onClick();v.render();const chosen=book('title',{publisher:'Chosen',isbn13:undefined});
 v.find('TitleSearch').props.onConfirm(chosen);v.render();assert.equal(v.deps.calls.length,0);assert.equal(v.deps.audit.length,0);assert.equal(v.deps.checks.length,0);assert.equal(v.deps.history.length,1);assert.equal(v.find('Header').props.activeTab,'cadastro');assert.equal(v.find('ProductRegistrationForm').props.draft.publisher,'Chosen');
});

const coreBundle=await build({entryPoints:['src/services/bibliographicLookup.ts'],bundle:true,write:false,platform:'node',format:'cjs',plugins:[{name:'offline-core',setup(b){
 b.onResolve({filter:/.*/},args=>{const m=mocks.find(([p])=>p.test(args.path));return m?{path:args.path,namespace:'fixture',pluginData:m[1]}:undefined;});
 b.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:args.pluginData}));
}}]});
function core(results,options={},query=isbn){
 const calls=[],deps={helpers,call:async(source)=>{calls.push(source);const r=results[source];return typeof r==='function'?r():r;}};
 const m={exports:{}};new Function('deps','module','exports',coreBundle.outputFiles[0].text)(deps,m,m.exports);
 return {calls,run:()=>m.exports.lookupBibliography(query,actor,{signal:new AbortController().signal,sameActor:()=>true,isCurrent:()=>true,onSourceState(){},onCuritibaResult(){},complementImages:async b=>b,...options})};
}
for(const failed of ['brasil','curitiba','amazon','google'])test('core: failure of '+failed+' keeps other source facts and source statuses without duplicate calls',async t=>{
 t.mock.method(globalThis,'fetch',()=>assert.fail('No external requests'));
 const results={brasil:{book:book('b',{publisher:'Base'}),diagnostic:{status:200}},curitiba:{book:book('c',{edition:'2'}),diagnostic:{status:200,state:'success'}},amazon:{book:book('a',{pageCount:464}),status:'success'},google:{book:book('g',{language:'por',googleBooksReference:{volumeId:'v',isbn}}),status:'success',diagnostic:{code:'exact_isbn'}}};
 results[failed]=failed==='brasil'?()=>Promise.reject(Error('offline')):failed==='curitiba'?()=>Promise.reject(Error('offline')):failed==='amazon'?{status:'unavailable',book:null}:{status:'unavailable',book:null,diagnostic:{code:'upstream_http',httpStatus:503}};
 const c=core(results),r=await c.run();assert.deepEqual(c.calls,['amazon','google','brasil','curitiba']);assert.ok(r.enrichedBook);
 assert.equal(r[{brasil:'brasilFailure',curitiba:'curitibaFailure',amazon:'amazonFailure',google:'googleBooksFailure'}[failed]],true);
 if(failed!=='brasil')assert.equal(r.enrichedBook.publisher,'Base');if(failed!=='curitiba')assert.equal(r.enrichedBook.edition,'2');if(failed!=='amazon')assert.equal(r.enrichedBook.pageCount,464);
});
test('core: diagnostics omit upstream messages and URLs; descriptors and individual results are preserved',async()=>{
 const gallery={product:'LV1',index:'https://example.invalid/index/'};const results={...empty,brasil:{...empty.brasil,diagnostic:{status:503,endpoint:'sensitive',apiErrorMessage:'sensitive'}},curitiba:{...empty.curitiba,gallery,diagnostic:{status:503,state:'unavailable',errorMessage:'sensitive',responseTimeMs:3}}};
 const r=await core(results).run();assert.equal(JSON.stringify(r).includes('sensitive'),false);assert.deepEqual(r.distribuidoraResult.gallery,gallery);assert.equal(r.result.book,null);assert.equal(r.technicalFailure,true);
});
test('core: invalidated generation during image completion returns null and exposes no operational effects',async()=>{
 const gate=deferred();let current=true;const c=core({...empty,brasil:{book:book('b'),diagnostic:{status:200}}},{isCurrent:()=>current,complementImages:()=>gate.promise});
 const work=c.run();await tick();current=false;gate.resolve(book('late'));assert.equal(await work,null);assert.equal(c.calls.length,4);
});
test('core: ambiguous Amazon retains review evidence and never invokes image completion',async()=>{
 let images=0;const candidates=[{asin:'SYNTHETIC1'}];const r=await core({...empty,amazon:{status:'ambiguous',book:null,candidates}},{complementImages:async b=>{images++;return b;}}).run();assert.equal(images,0);assert.deepEqual(r.amazonResult.candidates,candidates);assert.equal(r.enrichedBook,null);
});

function policyFixture(query = isbn, title = 'Title') {
 const facts = { title, authors: ['Fixture Author'], publisher: 'Fixture Publisher', year: 2019, edition: '1', format: 'Capa dura', language: 'pt', isbn13: query };
 const selected = { source: 'google_books', key: 'selected', book: { id: 'selected', ...facts } };
 const results = {
  brasil: { book: { id: 'brasilapi-' + query, ...facts }, diagnostic: { status: 200 } },
  curitiba: { book: { id: 'curitiba', ...facts }, diagnostic: { status: 200, state: 'success' }, gallery: { product: 'LV1', index: 'https://example.invalid/index/' } },
  amazon: { status: 'success', book: { id: 'amazon-spapi-SYNTHETIC1', ...facts, rawIdentifiers: [{ type: 'ISBN_13', identifier: query }] }, candidates: [{ asin: 'SYNTHETIC1' }] },
  google: { status: 'success', book: { id: 'google-books-volume', ...facts, provider: 'Google Books', googleBooksReference: {
   volumeId: 'volume', isbn: query, descriptionAvailable: false, contentReviewRequired: true, infoLink: 'https://books.google.com/books?id=volume' } }, diagnostic: { code: 'exact_isbn', httpStatus: 200 } },
 };
 return { selected, results, policy: helpers.createTitleEditionPolicy(selected) };
}
const deepFreeze = value => { if (value && typeof value === 'object') { Object.values(value).forEach(deepFreeze); Object.freeze(value); } return value; };
for (const [source, key, outputKey] of [['brasil_api','brasil','result'],['curitiba','curitiba','distribuidoraResult'],['amazon','amazon','amazonResult'],['google_books','google','googleBooksResult']]) test('policy rejects ' + source + ' before data, images, references and associated effects', async()=>{
 const f = policyFixture(); const events = [], evaluated = new Set(); let galleries = 0, images = 0;
 f.results[key].book = { ...f.results[key].book, title: 'REJECTED EDITION', publisher: 'REJECTED PUBLISHER',
  coverUrl: 'https://example.invalid/REJECTED.jpg', additionalImages: ['https://example.invalid/REJECTED-inside.jpg'],
  sourceLinks: [{ source: 'google_books', kind: 'info', isbn, url: 'https://books.google.com/books?id=REJECTED' }] };
 const before = JSON.stringify(f.results); deepFreeze(f.results);
 const c = core(f.results, { sourcePolicy: input => { evaluated.add(input.source); events.push('evaluate:' + input.source); return f.policy(input); },
  onSourceState: (s,state) => { if (state !== 'querying') assert.ok(evaluated.has(s)); },
  onCuritibaResult: result => { assert.ok(evaluated.has('curitiba')); assert.ok(result.book); galleries++; events.push('gallery'); },
  complementImages: async b => { assert.ok(evaluated.has('amazon')); images++; events.push('images'); return b; } });
 const r = await c.run();
 assert.equal(r[outputKey].book, null); assert.equal(r.sourceEvaluations[source].eligibility, 'incompatible');
 assert.ok(!JSON.stringify(r.enrichedBook).includes('REJECTED')); assert.equal(JSON.stringify(f.results), before);
 assert.equal(r.technicalFailure, false, 'rejected identity is distinct from a transport failure');
 if (source === 'curitiba') { assert.equal(galleries,0); assert.equal(r.distribuidoraResult.gallery,undefined); assert.equal(r.distribuidoraResult.diagnostic.status,200); }
 else { assert.equal(galleries,1); assert.ok(events.indexOf('evaluate:curitiba') < events.indexOf('gallery')); }
 if (source === 'amazon') { assert.equal(images,0); assert.equal(r.amazonResult.candidates,undefined); assert.equal(r.amazonResult.status,'success'); }
 else assert.equal(images,1);
 if (source === 'google_books') assert.equal(r.enrichedBook.googleBooksReference,undefined);
});
test('policy restricts publication year/date before merge and image facts cannot reintroduce them', async()=>{
 const f = policyFixture(); f.results.curitiba = empty.curitiba; f.results.google = empty.google;
 for (const source of ['brasil','amazon']) f.results[source].book = { ...f.results[source].book, year: 2020, publishedDate: '2020-01-01', pageCount: 464 };
 const before = JSON.stringify([f.selected,f.results]); deepFreeze(f.selected); deepFreeze(f.results);
 let completed = 0;
 const r = await core(f.results, { sourcePolicy: f.policy, complementImages: async b => {
  completed++; assert.equal(b.year,undefined); assert.equal(b.publishedDate,undefined);
  return { ...b, title: 'Unevaluated title', publisher: 'Unevaluated publisher', year: 2025, publishedDate: '2025-01-01',
   coverUrl: 'https://example.invalid/accepted-cover.jpg' };
 } }).run();
 assert.equal(completed,1); assert.equal(r.enrichedBook.pageCount,464); assert.equal(r.enrichedBook.year,undefined); assert.equal(r.enrichedBook.publishedDate,undefined);
 assert.equal(r.enrichedBook.title,'Title'); assert.equal(r.enrichedBook.publisher,'Fixture Publisher');
 assert.equal(r.enrichedBook.coverUrl,'https://example.invalid/accepted-cover.jpg');
 for (const source of ['brasil_api','amazon']) assert.deepEqual(new Set(r.sourceEvaluations[source].restrictedFields),new Set(['year','publishedDate']));
 assert.equal(JSON.stringify([f.selected,f.results]),before);
});
test('isolated publisher restriction keeps a contextual source and its other fields', async()=>{
 const f = policyFixture(); f.results = { ...empty, brasil: { ...f.results.brasil, book: { ...f.results.brasil.book, publisher: 'Other publisher', pageCount: 464 } } };
 const r = await core(f.results,{sourcePolicy:f.policy}).run();
 assert.equal(r.sourceEvaluations.brasil_api.identityEvidence,'contextual'); assert.equal(r.sourceEvaluations.brasil_api.eligibility,'eligible_with_restrictions');
 assert.equal(r.enrichedBook.pageCount,464); assert.equal(r.enrichedBook.publisher,undefined); assert.equal(f.selected.book.publisher,'Fixture Publisher');
});
test('simulated As Duas Torres 9788595084766 receives admitted contributions from all four sources', async()=>{
 const query = '9788595084766', f = policyFixture(query,'As Duas Torres');
 f.results.brasil.book.pageCount = 464; f.results.brasil.book.coverUrl = 'https://example.invalid/base-cover.jpg'; f.results.curitiba.book.origin = 'Nacional';
 f.results.amazon.book.additionalImages = ['https://example.invalid/amazon-inside.jpg'];
 const before = JSON.stringify([f.selected,f.results]); deepFreeze(f.selected); deepFreeze(f.results);
 let galleries = 0, images = 0;
 const r = await core(f.results,{sourcePolicy:f.policy,onCuritibaResult:()=>galleries++,complementImages:async b=>{images++;return b;}},query).run();
 assert.deepEqual(r.enrichedBook.authors,['Fixture Author']); assert.equal(r.enrichedBook.title,'As Duas Torres');
 assert.equal(r.enrichedBook.isbn13,query); assert.equal(r.enrichedBook.pageCount,464); assert.equal(r.enrichedBook.origin,'Nacional');
 assert.deepEqual(r.enrichedBook.additionalImages,['https://example.invalid/amazon-inside.jpg']); assert.equal(r.enrichedBook.googleBooksReference.volumeId,'volume');
 assert.equal(r.enrichedBook.sourceLinks.length,1); assert.equal(galleries,1); assert.equal(images,1);
 assert.equal(r.sourceEvaluations.brasil_api.identityEvidence,'contextual'); assert.equal(r.sourceEvaluations.curitiba.identityEvidence,'contextual');
 assert.equal(r.sourceEvaluations.amazon.identityEvidence,'independent_isbn'); assert.equal(r.sourceEvaluations.google_books.identityEvidence,'independent_isbn');
 assert.ok(Object.values(r.sourceEvaluations).every(e=>e.eligibleForAutomaticEnrichment)); assert.equal(JSON.stringify([f.selected,f.results]),before);
});
test('policy path discards a generation invalidated before Curitiba responds and starts no associated complements',async()=>{
 const f = policyFixture(), gate = deferred(); let current = true, galleries = 0, images = 0;
 const response = f.results.curitiba; f.results.curitiba = ()=>gate.promise;
 const c = core(f.results,{sourcePolicy:f.policy,isCurrent:()=>current,onCuritibaResult:()=>galleries++,complementImages:async b=>{images++;return b;}});
 const work = c.run(); await tick(); current = false; gate.resolve(response);
 assert.equal(await work,null); assert.equal(galleries,0); assert.equal(images,0);
});
test('policy path discards late Amazon after actor change without new callbacks or image completion',async()=>{
 const f = policyFixture(), gate = deferred(); let same = true, images = 0, sourceStates = 0;
 const response = f.results.amazon; f.results.amazon = ()=>gate.promise;
 const work = core(f.results,{sourcePolicy:f.policy,sameActor:()=>same,onSourceState:()=>sourceStates++,complementImages:async b=>{images++;return b;}}).run();
 await tick(); same = false; const priorStates = sourceStates; gate.resolve(response);
 assert.equal(await work,null); assert.equal(images,0); assert.equal(sourceStates,priorStates);
});
test('policy path discards image completion after generation invalidation',async()=>{
 const f = policyFixture(), gate = deferred(); let current = true, started = false;
 const work = core(f.results,{sourcePolicy:f.policy,isCurrent:()=>current,complementImages:()=>{started=true;return gate.promise;}}).run();
 await tick(); assert.equal(started,true); current=false; gate.resolve(book('late',{title:'Late'})); assert.equal(await work,null);
});
test('all rejected sources preserve rejection diagnostics and leave the selected candidate intact for the caller',async()=>{
 const f = policyFixture(); for (const result of Object.values(f.results)) result.book.title = 'Other edition';
 const before = JSON.stringify(f.selected); let callbacks=0;
 const r = await core(f.results,{sourcePolicy:f.policy,onCuritibaResult:()=>callbacks++,complementImages:async b=>{callbacks++;return b;}}).run();
 assert.equal(r.enrichedBook,null); assert.equal(callbacks,0); assert.equal(Object.keys(r.sourceEvaluations).length,4);
 assert.ok(Object.values(r.sourceEvaluations).every(e=>e.eligibility==='incompatible')); assert.equal(JSON.stringify(f.selected),before);
});
test('policy input and callback projections cannot mutate original provider responses',async()=>{
 const f=policyFixture(); const before=JSON.stringify(f.results); deepFreeze(f.results);
 const r=await core(f.results,{sourcePolicy:input=>{const decision=f.policy(input);if(input.book)input.book.publisher='Mutation on policy copy';return decision;},
  onCuritibaResult:result=>{result.book.publisher='Mutation on callback copy';result.gallery.product='Mutated';result.diagnostic.status=503;}}).run();
 assert.ok(r.enrichedBook); assert.equal(r.distribuidoraResult.diagnostic.status,200); assert.equal(r.distribuidoraResult.gallery.product,'LV1'); assert.equal(JSON.stringify(f.results),before);
});
test('omitted policy and explicit undefined preserve identical direct ISBN outputs and callbacks',async()=>{
 const f=policyFixture(),eventsA=[],eventsB=[];
 const a=await core(f.results,{onCuritibaResult:r=>eventsA.push(r),complementImages:async b=>({...b,year:2025})}).run();
 const b=await core(f.results,{sourcePolicy:undefined,onCuritibaResult:r=>eventsB.push(r),complementImages:async b=>({...b,year:2025})}).run();
 assert.deepEqual(a,b); assert.deepEqual(eventsA,eventsB); assert.equal(a.enrichedBook.year,2025); assert.equal('sourceEvaluations' in a,false);
});

const rejectionText='A BrasilAPI não aceitou o ISBN pesquisado. Os dados disponíveis nas demais fontes foram preservados.';
const renderedText=v=>v.all().filter(n=>n.type==='p'||n.type==='h3').map(n=>n.props.children).filter(v=>typeof v==='string').join('\n');
for(const marked of [true,false])test('BrasilAPI message: '+(marked?'specific rejection':'generic HTTP 400')+' preserves other source and audit status',async t=>{
 const results={...empty,brasil:{book:null,diagnostic:{status:400,...(marked?{isbnRejected:true}:{}),apiErrorMessage:'do not expose'}},curitiba:{book:book('c',{publisher:'Preserved',synopsis:'Synthetic synopsis'}),diagnostic:{status:200,state:'success'}}};
 const v=mount(t,{results});await v.search();v.render();
 assert.equal(v.find('BookDetailsCard').props.book.publisher,'Preserved');assert.equal(v.find('BookDetailsCard').props.book.synopsis,'Synthetic synopsis');
 const text=renderedText(v);assert.ok(text.includes('Consulta bibliográfica parcial'));assert.ok(!text.includes('do not expose'));
 assert.ok(text.includes(marked?rejectionText:'Falha na consulta bibliográfica: BrasilAPI (HTTP 400). Isso não confirma que a obra inexiste. Os dados disponíveis foram preservados; complete os campos ausentes no cadastro.'));
 assert.equal(v.deps.audit.length,1);assert.equal(v.deps.history.length,1);
 assert.ok(JSON.stringify(v.deps.audit).includes('400'));
 const c=await core(results).run();assert.deepEqual(c.result.diagnostic,marked?{status:400,isbnRejected:true}:{status:400});assert.equal(c.brasilFailure,true);assert.equal(c.technicalFailure,true);
});
test('BrasilAPI message: no other data makes no recovery claim',async t=>{
 const v=mount(t,{results:{...empty,brasil:{book:null,diagnostic:{status:400,isbnRejected:true}}}});await v.search();v.render();
 const text=renderedText(v);assert.ok(text.includes('A BrasilAPI não aceitou o ISBN pesquisado. Nenhuma das demais fontes retornou dados bibliográficos.'));
 assert.ok(!text.includes('Os dados disponíveis nas demais fontes foram preservados.'));assert.ok(text.includes('Você pode continuar com cadastro manual'));
});
test('BrasilAPI message: simultaneous source failures retain original messages',async t=>{
 const v=mount(t,{results:{...empty,brasil:{book:null,diagnostic:{status:400,isbnRejected:true}},curitiba:{book:null,diagnostic:{status:503,state:'unavailable'}},amazon:{book:null,status:'unavailable'},google:{book:null,status:'unavailable',diagnostic:{code:'upstream_http',httpStatus:429}}}});
 await v.search();v.render();const text=renderedText(v);
 assert.ok(text.includes('Distribuidora Curitiba (HTTP 503); Amazon SP-API (indisponível); Google Books (indisponível)'));assert.ok(text.includes('Isso não confirma que a obra inexiste.'));
});
test('BrasilAPI diagnostic: non-400 cannot propagate rejection marker',async()=>{
 const r=await core({...empty,brasil:{book:null,diagnostic:{status:503,isbnRejected:true}}}).run();assert.deepEqual(r.result.diagnostic,{status:503});
});
for(const available of [true,false])test('BrasilAPI message: title path '+(available?'preserves ISBN data':'preserves candidate fallback'),async t=>{
 const v=mount(t,{results:{...empty,brasil:{book:null,diagnostic:{status:400,isbnRejected:true}},curitiba:available?{book:book('c',{publisher:'ISBN result'}),diagnostic:{status:200,state:'success'}}:empty.curitiba}});
 v.all().find(n=>n.type==='button'&&n.props.children==='Por título').props.onClick();v.render();
 await v.find('TitleSearch').props.onConfirm(book('candidate',{publisher:'Candidate'}));v.render();
 assert.equal(v.find('ProductRegistrationForm').props.draft.publisher,available?'ISBN result':'Candidate');
 const text=renderedText(v);assert.ok(text.includes(available?rejectionText:'Nenhuma das demais fontes retornou dados bibliográficos.'));
 if(!available)assert.ok(text.includes('Os dados da edição selecionada foram preservados para revisão manual.'));
 assert.equal(v.deps.audit.length,1);assert.equal(v.deps.audit[0].metadata.sources.brasil_api.status,400);assert.equal(v.deps.audit[0].metadata.flow,'title_search');assert.equal(v.deps.checks.length,0);
});
