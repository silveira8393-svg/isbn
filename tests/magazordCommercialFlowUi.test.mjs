import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const built=await build({stdin:{resolveDir:process.cwd(),contents:`export {default} from './src/components/magazord/MagazordCommercialFlow';export * from './shared/magazordCommercialFlow';`},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',plugins:[{name:'commercial-ui-fixture',setup(b){
 const mocks=[[/^react$/,'module.exports=deps.react'],[/^react\/jsx-runtime$/,'exports.jsx=exports.jsxs=(type,props)=>({type,props})'],
  [/\/services\/operationalMedia$/,'exports.captureMediaSelection=(c,references)=>({version:1,scope:JSON.stringify([c.registrationId,c.childCode,c.user.id,c.user.storeId,c.user.role,c.user.environment??""]),items:references.map((reference,i)=>({id:"image-"+i,kind:"reference",reference}))})'],
  [/\/services\/magazordCommercialFlow$/,'exports.commercialStorageKey=(user,parent,child)=>"isbn-commercial:v1:"+user.id+":"+user.storeId+":"+JSON.stringify([parent,child]);exports.commercialPorts=options=>{deps.portOptions=options;return {dispose(){}}};exports.createCommercialCoordinator=options=>deps.coordinator(options)']];
 b.onResolve({filter:/.*/},args=>{const mock=mocks.find(([p])=>p.test(args.path));if(mock)return{path:args.path,namespace:'mock',pluginData:mock[1]};});
 b.onLoad({filter:/.*/,namespace:'mock'},args=>({contents:args.pluginData}));
}}]});
const user={id:'11111111-1111-4111-8111-111111111111',storeId:'22222222-2222-4222-8222-222222222222',active:true,role:'operator',environment:'development'};
const draft={parentCode:'FLOW',childCode:'FLOWF1',title:'Livro',condition:'novo',ean:'',isbn13:'',isbn10:'',price:'49,90',quantity:1,authors:['Autor'],
 magazordCategoryId:10,magazordCategoryStoreId:user.storeId,brand:'',fiscalOrigin:'0 - Nacional',unit:'UN',ncm:'49019900',synopsis:'Texto',mainImageUrl:'https://fixture.invalid/a.jpg',additionalImageUrls:[]};
const text=n=>n==null||typeof n==='boolean'?'':typeof n!=='object'?String(n):Array.isArray(n)?n.map(text).join(''):text(n.props?.children);
const nodes=n=>!n||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(nodes):[n,...nodes(n.props?.children)];
function mount({storage=new Map(),result,hold=false}={}){
 let cursor=0,effects=[],tree,props,options,release,clearPhoto,done=0,started=0;const slots=[],calls=[];
 const deps={react:{useState(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return[slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v;}];},
  useRef(initial){const i=cursor++;return slots[i]??={current:initial};},useEffect(fn,ds){const i=cursor++;if(!slots[i]||ds.some((d,n)=>d!==slots[i].ds[n])){slots[i]?.cleanup?.();effects.push(()=>{slots[i]={ds,cleanup:fn()};});}}},
 coordinator(value){options=value;return{images(){},async execute(mode){calls.push(mode);
  value.save(value.session);value.session.registrationAttempted=true;value.save(value.session);
  if(hold)await new Promise(resolve=>release=resolve);
  const r=result || {steps:Object.fromEntries(module.exports.COMMERCIAL_STEPS.map(step=>[step,'confirmed'])),associated:1,total:1,complete:true};
  value.onProgress(r);return r;
 }}}};
 const module={exports:{}},sessionStorage={getItem:key=>storage.get(key)||null,setItem:(key,v)=>storage.set(key,v),removeItem:key=>storage.delete(key)};
 new Function('deps','module','exports','sessionStorage',built.outputFiles[0].text)(deps,module,module.exports,sessionStorage);
 props={draft:{...draft},user:{...user},imagesReady:true,photoSession:{version:()=>0,get:()=>({photo:{}}),subscribe:fn=>{clearPhoto=fn;return()=>{};}},onBusy(){},onStarted(){started++;},onDone(){done++;}};
 function render(updates={}){props={...props,...updates};cursor=0;effects=[];tree=module.exports.default(props);effects.forEach(fn=>fn());return tree;}
 render();
 return{render,props,storage,calls,api:module.exports,button:label=>nodes(tree).find(n=>n.type==='button'&&text(n)===label),all:()=>nodes(tree),text:()=>text(tree),
  fill(label,value){nodes(tree).find(n=>n.type==='input'&&n.props['aria-label']===label).props.onChange({target:{value}});},release(){release();},clearPhoto(){clearPhoto();},
  done:()=>done,started:()=>started,options:()=>options};
}
const configure=h=>{h.fill('ID da Marca Magazord','20');h.fill('ID da loja/canal Magazord','1');h.render();};
test('single explicit command, no mount writes, frozen revision, real count and aggregate completion gate',async()=>{
 const h=mount();assert.equal(h.calls.length,0);configure(h);
 await h.button('Cadastrar na Magazord').props.onClick();h.render();
 assert.deepEqual(h.calls,['run']);assert.equal(h.storage.size,1);assert.match(h.text(),/Imagens associadas: 1\/1/);
 assert.ok(h.button('Cadastrar outro livro'));h.button('Cadastrar outro livro').props.onClick();assert.equal(h.done(),1);
 assert.equal(h.all().some(n=>typeof n.type==='string'&&['MagazordPrice','MagazordMedia','MagazordAuthor','MagazordSeo'].includes(n.type)),false);
});
test('double click is locked synchronously, and session/store changes suppress previous completion',async()=>{
 const h=mount({hold:true});configure(h);const command=h.button('Cadastrar na Magazord').props.onClick;
 const first=command();await command();assert.equal(h.calls.length,1);
 h.render({user:{...user,storeId:'other'}});h.release();await first;h.render();assert.equal(h.button('Cadastrar outro livro'),undefined);assert.equal(h.done(),0);
});
test('partial/uncertain/intervention states never unlock conclusion, even with an incorrect complete observation',async()=>{
 for(const status of ['waiting','running','failed','uncertain','intervention','not_applicable']){
  const steps=Object.fromEntries(['preflight','registration','characteristics','price','stock','media','seo'].map(step=>[step,step==='stock'?status:'confirmed']));
  const h=mount({result:{steps,associated:1,total:1,complete:true}});configure(h);await h.button('Cadastrar na Magazord').props.onClick();h.render();assert.equal(h.button('Cadastrar outro livro'),undefined,status);
 }
});
test('reload uses the same frozen identifiers, no automatic execution and separate consult/resume controls',async()=>{
 const steps=Object.fromEntries(['preflight','registration','characteristics','price','stock','media','seo'].map(step=>[step,step==='stock'?'uncertain':'waiting']));
 const h=mount({result:{steps,associated:0,total:1,complete:false}});configure(h);await h.button('Cadastrar na Magazord').props.onClick();h.render();
 const saved=JSON.parse([...h.storage.values()][0]);const again=mount({storage:h.storage});again.render();
 assert.equal(again.calls.length,0);assert.ok(again.started()>0);assert.ok(again.button('Retomar cadastro preservado'));assert.ok(again.button('Consultar estado'));
 await again.button('Consultar estado').props.onClick();assert.equal(again.options().session.review.id,saved.review.id);assert.deepEqual(again.options().session.review.input,saved.review.input);
});
test('corrupt preserved state, missing prepared images and photo/auth invalidation cannot create another operation',async()=>{
 const key='isbn-commercial:v1:'+user.id+':'+user.storeId+':'+JSON.stringify([draft.parentCode,draft.childCode]);
 const corrupt=mount({storage:new Map([[key,'invalid']])});configure(corrupt);assert.equal(corrupt.button('Cadastrar na Magazord').props.disabled,true);assert.equal(corrupt.calls.length,0);
 const missing=mount();configure(missing);missing.render({imagesReady:false});assert.equal(missing.button('Cadastrar na Magazord').props.disabled,true);
 const cleared=mount();configure(cleared);cleared.clearPhoto();cleared.render();assert.equal(cleared.button('Cadastrar na Magazord').props.disabled,true);assert.equal(cleared.calls.length,0);
});
