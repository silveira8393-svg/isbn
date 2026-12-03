import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

// Real consolidation/draft helpers, controlled providers; every unexpected network call fails.
const facts = await build({ stdin: { resolveDir: process.cwd(), contents: `export {mergeBookWithDistribuidora} from './src/services/distribuidoraCuritiba'; export {complementWithAmazon} from './src/services/amazonOfficial'; export {complementWithGoogleBooks} from './src/services/googleBooks';`, loader: 'ts' }, bundle: true, write: false, platform: 'node', format: 'cjs', define: {'import.meta.env.DEV':'false'} });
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
test('characterization: selecting a title stays direct, creates one history, and never queries ISBN or simulator',t=>{
 const v=mount(t);v.all().find(n=>n.type==='button'&&n.props.children==='Por t\u00edtulo').props.onClick();v.render();const chosen=book('title',{publisher:'Chosen'});
 v.find('TitleSearch').props.onConfirm(chosen);v.render();assert.equal(v.deps.calls.length,0);assert.equal(v.deps.audit.length,0);assert.equal(v.deps.checks.length,0);assert.equal(v.deps.history.length,1);assert.equal(v.find('Header').props.activeTab,'cadastro');assert.equal(v.find('ProductRegistrationForm').props.draft.publisher,'Chosen');
});

const coreBundle=await build({entryPoints:['src/services/bibliographicLookup.ts'],bundle:true,write:false,platform:'node',format:'cjs',plugins:[{name:'offline-core',setup(b){
 b.onResolve({filter:/.*/},args=>{const m=mocks.find(([p])=>p.test(args.path));return m?{path:args.path,namespace:'fixture',pluginData:m[1]}:undefined;});
 b.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:args.pluginData}));
}}]});
function core(results,options={}){
 const calls=[],deps={helpers,call:async(source)=>{calls.push(source);const r=results[source];return typeof r==='function'?r():r;}};
 const m={exports:{}};new Function('deps','module','exports',coreBundle.outputFiles[0].text)(deps,m,m.exports);
 return {calls,run:()=>m.exports.lookupBibliography(isbn,actor,{signal:new AbortController().signal,sameActor:()=>true,isCurrent:()=>true,onSourceState(){},onCuritibaResult(){},complementImages:async b=>b,...options})};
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
