import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

const built=await build({stdin:{resolveDir:process.cwd(),contents:
 "export * from './shared/googleBooks';export * from './src/utils/imageUrls';export * from './src/utils/draft';export * from './src/utils/registrationSnapshot';export {default as Images} from './src/components/magazord/ImagesSection';"
},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',plugins:[{
 name:'isolated-images',setup(b){
  const mocks=[
   [/^react$/,'exports.useState=(...args)=>deps.react.useState(...args);exports.useRef=(...args)=>deps.react.useRef(...args);exports.useEffect=(...args)=>deps.react.useEffect(...args)'],
   [/^react\/jsx-runtime$/,'exports.jsx=exports.jsxs=(type,props)=>({type,props})'],
   [/^lucide-react$/,'module.exports=new Proxy({},{get:(_,key)=>String(key)})'],
   [/\/lib\/supabase$/,'exports.supabase=deps.storage;exports.supabaseUrl="https://jcxdkrpmrfbrhzwbzhph.supabase.co"'],
  ];
  b.onResolve({filter:/.*/},args=>{
   const entry=mocks.find(([pattern])=>pattern.test(args.path));
   return entry?{path:args.path,namespace:'mock',pluginData:entry[1]}:undefined;
  });
  b.onLoad({filter:/.*/,namespace:'mock'},args=>({contents:args.pluginData}));
 },
}]});
const module={exports:{}},deps={react:{},storage:new Proxy({}, {get(){assert.fail('Storage must not be accessed for external cover selection');}})};
new Function('deps','module','exports',built.outputFiles[0].text)(deps,module,module.exports);
const api=module.exports;
const isbn='9780307950826';
const cover='https://books.google.com/books/content?id=selected_volume&jscmd=viewapi&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api';
const otherCover='https://conteudo.livrariascuritiba.com.br/images/cover.jpg';
const back='https://m.media-amazon.com/images/I/back.jpg';
const book=()=>api.mapGoogleBooksTitleResponse({kind:'books#volumes',totalItems:1,items:[{
 id:'selected_volume',volumeInfo:{title:'Guerra Mundial Z',authors:['Max Brooks'],
 industryIdentifiers:[{type:'ISBN_13',identifier:isbn}],imageLinks:{thumbnail:cover},
 description:'Protected fixture description',
 }}]}).candidates[0].book;
const text=n=>n==null||typeof n==='boolean'?'':typeof n!=='object'?String(n):
 Array.isArray(n)?n.map(text).join(''):text(n.props?.children);
const nodes=n=>!n||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(nodes):[n,...nodes(n.props?.children)];
function mount(initial){
 const slots=[];let cursor=0,draft=initial,tree,changes=0;
 Object.assign(deps.react,{
  useState(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;
   return[slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v;}];},
  useRef(initial){const i=cursor++;return slots[i]??={current:initial};},
  useEffect(){cursor++;},
 });
 function render(){cursor=0;tree=api.Images({draft,onChange:update=>{changes++;draft={...draft,...update};}});}
 render();
 return{render,get draft(){return draft;},get changes(){return changes;},all:()=>nodes(tree),text:()=>text(tree),
  replace(next){draft=next;render();},
  click(label){const button=nodes(tree).find(n=>n.type==='button'&&text(n)===label);
   assert.ok(button,'Button exists: '+label);assert.ok(!button.props.disabled,'Button enabled: '+label);
   button.props.onClick();render();},
 };
}
test('candidate is preserved but not automatically included; protected prose stays out',()=>{
 const original=book(),draft=api.createRegistrationDraft(original,'usado');
 assert.deepEqual(draft.googleBooksReference,original.googleBooksReference);
 assert.notEqual(draft.googleBooksReference,original.googleBooksReference);
 assert.equal(draft.mainImageUrl,undefined);assert.deepEqual(draft.additionalImageUrls,[]);
 assert.equal(draft.synopsis,'');assert.equal(draft.description,'');assert.equal(draft.ean,'');assert.equal(draft.childCode,'');
 const view=mount(draft);
 assert.equal(view.changes,0);assert.match(view.text(),/uso comercial.*autorização.*direitos/);
 assert.equal(view.all().find(n=>n.type==='img'&&n.props.alt==='Capa candidata da edição no Google Books').props.src,cover);
 assert.doesNotMatch(view.text(),/Protected fixture/);
});
test('explicit principal selection preserves prior image order without duplicates or storage',()=>{
 const draft={...api.createRegistrationDraft(book(),'usado'),mainImageUrl:otherCover,additionalImageUrls:[back,otherCover]};
 const view=mount(draft);view.click('Usar capa Google Books como principal');
 assert.equal(view.draft.mainImageUrl,cover);
 assert.deepEqual(view.draft.additionalImageUrls,[otherCover,back]);
 assert.equal(view.draft.imageSelectionManual,true);
 assert.equal(view.draft.isbn13,isbn);assert.equal(view.draft.ean,'');
 assert.equal(view.all().find(n=>n.type==='button'&&text(n)==='Adicionar capa Google Books às imagens').props.disabled,true);
 assert.equal(view.changes,1);
});
test('explicit additional selection appends, then principal promotion keeps all other images in order',()=>{
 const view=mount({...api.createRegistrationDraft(book()),mainImageUrl:otherCover,additionalImageUrls:[back]});
 view.click('Adicionar capa Google Books às imagens');
 assert.equal(view.draft.mainImageUrl,otherCover);assert.deepEqual(view.draft.additionalImageUrls,[back,cover]);
 view.click('Usar capa Google Books como principal');
 assert.deepEqual(view.draft.additionalImageUrls,[otherCover,back]);assert.equal(view.draft.mainImageUrl,cover);
});
test('additional action requires an existing principal so a later snapshot cannot silently promote it',()=>{
 const view=mount(api.createRegistrationDraft(book()));
 assert.equal(view.all().find(n=>n.type==='button'&&text(n)==='Adicionar capa Google Books às imagens').props.disabled,true);
 assert.equal(view.draft.mainImageUrl,undefined);assert.deepEqual(view.draft.additionalImageUrls,[]);
});
test('variants of the same Google cover cannot be duplicated or reorder unrelated references',()=>{
 const variant=cover.replace('zoom=1','zoom=2');
 assert.deepEqual(api.imageReferences([otherCover,cover,variant,back,cover]),[otherCover,cover,back]);
 const view=mount({...api.createRegistrationDraft(book()),mainImageUrl:otherCover,additionalImageUrls:[variant,back]});
 assert.equal(view.all().find(n=>n.type==='button'&&text(n)==='Adicionar capa Google Books às imagens').props.disabled,true);
 view.click('Usar capa Google Books como principal');
 assert.deepEqual(view.draft.additionalImageUrls,[otherCover,back]);
});
test('wrong volume, edited ISBN and invalid cover never expose a selectable candidate',()=>{
 const draft=api.createRegistrationDraft(book());
 for(const patch of [
  {isbn13:'9788550303628'},
  {isbn10:'8550303623'},
  {googleBooksReference:{...draft.googleBooksReference,volumeId:'other_volume'}},
  {googleBooksReference:{...draft.googleBooksReference,coverUrl:'https://evil.invalid/cover.jpg'}},
 ]){
  const view=mount({...draft,...patch});
  assert.equal(view.all().some(n=>n.props?.['aria-label']==='Capa candidata do Google Books'),false);
  assert.equal(view.changes,0);
 }
});
test('changing edition replaces the candidate and click selects only the current volume',()=>{
 const view=mount(api.createRegistrationDraft(book()));
 const next=api.createRegistrationDraft({...book(),googleBooksReference:{
  ...book().googleBooksReference,volumeId:'next_volume',coverUrl:cover.replace('selected_volume','next_volume')}});
 view.replace(next);view.click('Usar capa Google Books como principal');
 assert.equal(view.draft.mainImageUrl,cover.replace('selected_volume','next_volume'));
 assert.deepEqual(view.draft.additionalImageUrls,[]);
});
test('selected URL survives snapshot roundtrip; reference-only cover does not leak into snapshot',()=>{
 const draft=api.createRegistrationDraft(book());
 const empty=api.createRegistrationSnapshot(draft,'2026-12-03T12:00:00Z');
 assert.equal(empty.fields.mainImageUrl,undefined);assert.equal(empty.fields.googleBooksReference,undefined);
 const selected={...draft,mainImageUrl:otherCover,additionalImageUrls:[cover,back]};
 const snapshot=api.createRegistrationSnapshot(selected,'2026-12-03T12:00:00Z');
 assert.deepEqual(snapshot.fields.additionalImageUrls,[cover,back]);
 assert.deepEqual(api.readRegistrationSnapshot(snapshot),snapshot);
 assert.ok(!JSON.stringify(snapshot).includes('Protected fixture'));
 assert.equal(api.validateRegistrationDraft(selected).errors.additionalImageUrls,undefined);
 assert.equal(api.validateRegistrationDraft({...draft,mainImageUrl:cover}).errors.mainImageUrl,undefined);
});
test('manual URL input accepts only the bounded Google Books parameter exception',()=>{
 const view=mount(api.createRegistrationDraft({id:'manual',title:'Manual'}));
 view.click('Adicionar URL');
 const input=view.all().find(n=>n.type==='input'&&n.props.type==='url');
 input.props.onChange({target:{value:cover}});view.render();view.click('Adicionar');
 assert.equal(view.draft.mainImageUrl,cover);
 assert.equal(api.isRegistrationImageReference('https://evil.invalid/image.jpg?token=secret'),false);
 assert.equal(api.isRegistrationImageReference(otherCover),true);
 const privateImage='https://jcxdkrpmrfbrhzwbzhph.supabase.co/storage/v1/object/authenticated/isbn-registration-images/store/user/hash.jpg';
 assert.equal(api.isRegistrationImageReference(privateImage),true);
});
test('Google Books legitimate query parameters and volume binding are preserved exactly',()=>{
 for(const url of [cover,cover.replace('books.google.com','books.google.com.br'),cover+'&w=800&h=1000&imgtk=synthetic_token-01',
  'https://books.google.com/books/content?id=selected_volume&jscmd=viewapi']){
  assert.equal(api.googleBooksCoverUrl(url,'selected_volume'),url);
  assert.equal(api.isRegistrationImageReference(url),true);
 }
 assert.equal(api.googleBooksCoverUrl(cover.replace('https:','http:'),'selected_volume'),cover);
 assert.equal(api.googleBooksCoverUrl(cover,'other_volume'),undefined);
});
for(const url of [
 cover.replace('https:','ftp:'),cover.replace('books.google.com','books.google.com.evil.invalid'),
 cover.replace('books.google.com','other.books.google.com'),cover.replace('/books/content','/books'),
 cover+'&id=another',cover+'&token=secret',cover+'&redirect=https://evil.invalid',cover+'&callback=evil',
 cover+'&img=2',cover.replace('img=1','img=2'),cover+'&w=-1',cover+'#fragment',
 cover.replace('books.google.com','user:password@books.google.com'),
 cover.replace('books.google.com','books.google.com:8443'),
 cover.replace('id=selected_volume','id='),cover.replace('jscmd=viewapi','jscmd=download'),
 'https://books.google.com/books/content?id=selected_volume',
])
 test('invalid Google Books cover is rejected: '+url.replace('user:password@',''),()=>{
  assert.equal(api.googleBooksCoverUrl(url),undefined);
  assert.equal(api.isRegistrationImageReference(url),false);
  const draft=api.createRegistrationDraft(book());draft.mainImageUrl=url;
  assert.ok(api.validateRegistrationDraft(draft).errors.mainImageUrl);
  assert.equal(api.createRegistrationSnapshot(draft,'2026-12-03T12:00:00Z').fields.mainImageUrl,undefined);
 });
