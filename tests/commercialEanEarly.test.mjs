import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const user={id:'11111111-1111-4111-8111-111111111111',storeId:'22222222-2222-4222-8222-222222222222',active:true,role:'operator'};
const draft={condition:'novo',ean:'9788576767480',isbn13:'',isbn10:''};
function reactHarness(){
 const slots=[];let cursor=0,effects=[];
 const react={useState(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return[slots[i],value=>{slots[i]=typeof value==='function'?value(slots[i]):value;}];},
  useRef(initial){const i=cursor++;return slots[i]??={current:initial};},
  useEffect(fn,ds){const i=cursor++;if(!slots[i]||ds.some((v,n)=>!Object.is(v,slots[i].ds[n]))){slots[i]?.cleanup?.();effects.push(()=>{slots[i]={ds,cleanup:fn()};});}}};
 return{react,start(){cursor=0;effects=[];},effects(){effects.forEach(fn=>fn());},unmount(){for(const slot of slots)slot?.cleanup?.();}};
}
const hookBuild=await build({stdin:{resolveDir:process.cwd(),contents:`export * from './src/hooks/useCommercialEan';`},bundle:true,write:false,platform:'node',format:'cjs',plugins:[{name:'hook-fixture',setup(b){
 b.onResolve({filter:/^react$/},()=>({path:'react',namespace:'mock'}));
 b.onResolve({filter:/\/services\/magazordProducts$/},()=>({path:'lookup',namespace:'mock'}));
 b.onLoad({filter:/.*/,namespace:'mock'},args=>({contents:args.path==='react'?'module.exports=deps.react':'exports.lookupMagazordProducts=(...args)=>deps.lookup(...args)'}));
}}]});
function hook(){
 const hooks=reactHarness(),calls=[],deps={react:hooks.react,lookup:(...args)=>new Promise(resolve=>calls.push({args,resolve}))},module={exports:{}};
 new Function('deps','module','exports',hookBuild.outputFiles[0].text)(deps,module,module.exports);
 let value,currentDraft={...draft},currentUser={...user},enabled=true;
 function render(d=currentDraft,u=currentUser,active=enabled){currentDraft=d;currentUser=u;enabled=active;hooks.start();value=module.exports.useCommercialEan(d,u,enabled);hooks.effects();return value;}
 render();return{calls,render,get value(){return value;},unmount:hooks.unmount};
}
const result=(value=draft.ean,changes={})=>({source:'magazord',query:{kind:'ean',value},status:'not_found',parents:[],truncated:false,match:'bibliographic',...changes});
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('first render blocks before lookup completes, then immediately reports exact EAN/code/name',async()=>{
 const h=hook();assert.equal(h.value.blocked,true);assert.equal(h.calls.length,1);
 assert.deepEqual(h.calls[0].args.slice(0,2),[{kind:'ean',value:draft.ean},user]);assert.equal(h.calls[0].args[3],true);
 h.calls[0].resolve(result(draft.ean,{status:'found',parents:[{children:[{code:'LVP039F1',name:'Livro existente'}]}]}));await settle();
 assert.equal(h.render().blocked,true);assert.match(h.value.message,/9788576767480.*LVP039F1.*Livro existente/);
});
test('EAN changes invalidate synchronously, cancel stale responses and permit only confirmed absence',async()=>{
 const h=hook(),other={...draft,ean:'9788551003664'};
 assert.equal(h.render(other).blocked,true);assert.equal(h.calls[0].args[2].aborted,true);
 h.calls[0].resolve(result());await settle();assert.equal(h.render().blocked,true);
 h.calls[1].resolve(result(other.ean));await settle();assert.equal(h.render().blocked,false);
 assert.equal(h.render(draft).blocked,true);assert.equal(h.calls.length,3);
 h.unmount();assert.equal(h.calls[2].args[2].aborted,true);
});
test('USED never queries; returning to NEW revalidates; invalid/empty EAN and identity changes cannot reuse approval',async()=>{
 const h=hook();h.calls[0].resolve(result());await settle();assert.equal(h.render().blocked,false);
 assert.equal(h.render({...draft,condition:'usado'}).blocked,false);assert.equal(h.calls.length,1);
 assert.equal(h.render(draft).blocked,true);assert.equal(h.calls.length,2);
 h.calls[1].resolve(result());await settle();assert.equal(h.render().blocked,false);
 assert.equal(h.render(draft,{...user,storeId:'other'}).blocked,true);assert.equal(h.calls.length,3);
 assert.equal(h.render(draft,{...user,active:false}).blocked,true);assert.equal(h.calls[2].args[2].aborted,true);
 assert.equal(h.render({...draft,ean:'bad'},user).blocked,true);assert.equal(h.calls.length,3);
 assert.equal(h.render({...draft,ean:''},user).blocked,false);assert.equal(h.calls.length,3);
 assert.equal(h.render({...draft,ean:'',isbn10:'8551003666'},user).blocked,true);assert.equal(h.calls[3].args[0].value,'9788551003664');
});
test('inconclusive results stay blocked with retry; old session response is discarded',async()=>{
 for(const changes of [{status:'unavailable'},{truncated:true},{status:'found',parents:[{children:[{code:'X',name:null}]}]}]){
  const h=hook();h.calls[0].resolve(result(draft.ean,changes));await settle();assert.equal(h.render().blocked,true);assert.match(h.value.message,/Não foi possível/);
  h.value.retry();assert.equal(h.render().blocked,true);assert.equal(h.calls.length,2);
  h.render(draft,{...user,id:'other'});h.calls[1].resolve(result());await settle();assert.equal(h.render().blocked,true);
 }
});
test('preserved operation skips early check and cancels pending lookup without weakening subsequent new checks',()=>{
 const h=hook();assert.equal(h.render(draft,user,false).blocked,false);assert.equal(h.calls[0].args[2].aborted,true);
 assert.equal(h.calls.length,1);assert.equal(h.render(draft,user,true).blocked,true);assert.equal(h.calls.length,2);
});

const formBuild=await build({stdin:{resolveDir:process.cwd(),contents:`export {default as Form} from './src/components/magazord/ProductRegistrationForm';export {createRegistrationDraft} from './src/utils/draft';export * from './src/services/registrationSession';`},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',plugins:[{name:'form-fixture',setup(b){
 const mocks=[[/^react$/,'module.exports=deps.react'],[/^react\/jsx-runtime$/,'exports.jsx=exports.jsxs=(type,props)=>({type,props})'],[/^lucide-react$/,'module.exports=new Proxy({},{get:(_,key)=>String(key)})'],
 [/\/hooks\/useCommercialEan$/,'exports.useCommercialEan=()=>deps.gate'],[/\/hooks\/useMagazordCategories$/,'exports.useMagazordCategories=()=>({})'],[/\/hooks\/useLocalPhotoSession$/,'exports.useLocalPhotoSession=()=>({})'],
 [/\/services\/magazordMockService$/,'exports.magazordMockService={}'],[/(?:RegistrationImage|EditionReferenceLinks)$/,'module.exports="Reference"']];
 b.onResolve({filter:/.*/},args=>{const mock=mocks.find(([p])=>p.test(args.path));if(mock)return{path:args.path,namespace:'mock',pluginData:mock[1]};if(/^\.\/[A-Z][^/]*$/.test(args.path))return{path:args.path,namespace:'mock',pluginData:`module.exports=${JSON.stringify(args.path.slice(2))}`};});
 b.onLoad({filter:/.*/,namespace:'mock'},args=>({contents:args.pluginData}));
}}]});
const nodes=n=>!n||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(nodes):[n,...nodes(n.props?.children)];
test('form blocks review handlers and image controls while pending/conflicting, preserving correction fields and USED',()=>{
 const hooks=reactHarness(),deps={react:hooks.react,gate:{blocked:true,pending:true,message:'Consultando EAN',retry(){}}},module={exports:{}};
 new Function('deps','module','exports',formBuild.outputFiles[0].text)(deps,module,module.exports);
 const book={id:'manual-entry',title:''},d=module.exports.createRegistrationDraft(book,'novo');let reviewed=false;
 const props={draft:d,originalBook:book,onUpdateDraft(){},onBackToSearch(){},onSuccessRegistration(){},onProcessNextBook(){},imageUser:user,onReviewStateChange:v=>{reviewed=v;}};
 function render(){hooks.start();const tree=module.exports.Form(props);hooks.effects();return nodes(tree);}
 let tree=render();const buttons=()=>tree.filter(n=>n.type==='button'&&n.props.onClick&&String(n.props.id).includes('submit-magazord'));
 const images=tree.find(n=>n.type==='fieldset');assert.equal(images.props.disabled,true);
 let prevented=0;images.props.onDropCapture({preventDefault(){prevented++;},stopPropagation(){prevented++;}});assert.equal(prevented,2);
 assert.ok(tree.some(n=>n.type==='ProductIdentitySection'));
 assert.ok(tree.some(n=>n.props?.role==='status'));
 assert.equal(buttons()[0].props.disabled,true);buttons()[0].props.onClick();assert.equal(reviewed,false);
 deps.gate={...deps.gate,pending:false,message:'EAN já cadastrado'};tree=render();assert.equal(buttons()[0].props.disabled,true);
 deps.gate={...deps.gate,blocked:false,message:''};props.draft={...d,condition:'usado'};tree=render();assert.equal(buttons()[0].props.disabled,false);assert.equal(tree.find(n=>n.type==='fieldset').props.disabled,false);
 props.draft={...d,title:'Livro',parentCode:'FLOW',childCode:'FLOWF1',price:'49,90',quantity:1,category:'Livros',categorySource:'magazord',
  magazordCategoryId:10,magazordCategoryStoreId:user.storeId,mainImageUrl:'https://fixture.invalid/a.jpg'};
 tree=render();buttons()[0].props.onClick();tree=render();
 assert.equal(reviewed,true);assert.ok(tree.some(n=>n.type==='MagazordCommercialFlow'));
 assert.equal(tree.some(n=>n.type==='MagazordRealRegistration'),false);
 assert.equal(tree.some(n=>n.props?.id==='btn-confirm-magazord-registration'),false,'Operational review cannot bypass aggregate completion through the simulator');
});
test('preserved operation loader retains existing identity/schema guards and never changes session data',t=>{
 const module={exports:{}},deps={react:reactHarness().react};new Function('deps','module','exports',formBuild.outputFiles[0].text)(deps,module,module.exports);
 const old=globalThis.sessionStorage,values=new Map();globalThis.sessionStorage={getItem:key=>values.get(key)};
 t.after(()=>{if(old===undefined)delete globalThis.sessionStorage;else globalThis.sessionStorage=old;});
 const identity=`${user.id}:${user.storeId}`,codes={parentCode:'LVP039',childCode:'LVP039F1'},key=module.exports.registrationStorageKey(identity,codes);
 const saved={id:'preserved',identity,input:{...codes,title:'Livro',condition:'novo',categoryId:1,categoryStoreId:user.storeId,brandId:1,channelId:1,fiscalOrigin:0,unit:'UN',ncm:'49019900',description:'',ean:draft.ean}};
 values.set(key,JSON.stringify(saved));assert.deepEqual(module.exports.loadPreservedRegistration(key,identity),saved);
 assert.equal(module.exports.loadPreservedRegistration(key,'other'),null);assert.equal(values.get(key),JSON.stringify(saved));
 values.set(key,JSON.stringify({...saved,input:{}}));assert.equal(module.exports.loadPreservedRegistration(key,identity),null);
});

test('browser service requests exact mode with session/store and blocks malformed names, unavailable HTTP and wrong EAN',async()=>{
 const built=await build({stdin:{resolveDir:process.cwd(),contents:`export * from './src/services/magazordProducts';`},bundle:true,write:false,platform:'node',format:'cjs',plugins:[{name:'session-fixture',setup(b){
  b.onResolve({filter:/\/lib\/supabase$/},()=>({path:'session',namespace:'mock'}));
  b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:`exports.supabase={auth:{getSession:async()=>({data:{session:{user:{id:'${user.id}'},access_token:'fixture'}}})}};`}));
 }}]});
 for(const [reply,status,expected] of [[result(),200,'not_found'],[result(),503,'unavailable'],[result('9788551003664'),200,'unavailable'],
  [result(draft.ean,{status:'found',parents:[{code:'P',active:false,children:[{code:'F',active:false,name:42}]}]}),200,'unavailable']]){
  const module={exports:{}};let calls=0;
  new Function('module','exports','fetch',built.outputFiles[0].text)(module,module.exports,async(url,init)=>{
   calls++;const query=new URL(url,'https://isbn.invalid').searchParams;assert.equal(query.get('exactEan'),'1');assert.equal(query.get('value'),draft.ean);
   assert.equal(init.headers['x-isbn-store-id'],user.storeId);assert.equal(init.headers.Authorization,'Bearer fixture');assert.equal(init.cache,'no-store');
   return Response.json(reply,{status});
  });
  assert.equal((await module.exports.lookupMagazordProducts({kind:'ean',value:draft.ean},user,undefined,true)).status,expected);assert.equal(calls,1);
 }
});
