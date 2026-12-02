import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

const built=await build({entryPoints:['src/components/magazord/MagazordAuthor.tsx'],
  bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',plugins:[{
    name:'offline-author-ui',setup(b){
      b.onResolve({filter:/^react$/},()=>({path:'react',namespace:'mock'}));
      b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'module.exports=deps.react'}));
      b.onResolve({filter:new RegExp('^react/jsx-runtime$')},()=>({path:'jsx',namespace:'jsx'}));
      b.onLoad({filter:/.*/,namespace:'jsx'},()=>({contents:'exports.jsx=exports.jsxs=(type,props)=>({type,props})'}));
      b.onResolve({filter:new RegExp('services/magazordCharacteristics$')},()=>({path:'service',namespace:'service'}));
      b.onLoad({filter:/.*/,namespace:'service'},()=>({contents:'exports.requestMagazordAuthor=(...args)=>deps.request(...args)'}));
    }
  }]});
function harness(request,parent='LVP023'){
  const slots=[],confirmations=[];let cursor=0,tree,approved=true;
  const deps={request,react:{
    useState(initial){const i=cursor++;if(!(i in slots))slots[i]=initial;return [slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v;}];},
    useRef(initial){const i=cursor++;return slots[i]??={current:initial};},
  }};
  const module={exports:{}};
  new Function('deps','module','exports','window',built.outputFiles[0].text)(
    deps,module,module.exports,{confirm(text){confirmations.push(text);return approved;}});
  const props={registrationId:'33333333-3333-4333-8333-333333333333',parentCode:parent,childCode:'9788528617931',
    user:{active:true},initialBibliography:{title:'STAR WARS - LIVRO DOS SITH - BERTRAND',isbn:'9788528617931',author:'DANIEL WALLACE'}};
  const nodes=n=>!n||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(nodes):[n,...nodes(n.props?.children)];
  const render=()=>{cursor=0;tree=module.exports.default(props);};
  render();
  return {render,confirmations,approve(value){approved=value;},
    button:text=>nodes(tree).find(n=>n.type==='button'&&String(n.props.children).includes(text)),
    async click(text){this.button(text).props.onClick();await new Promise(setImmediate);render();}};
}
test('operator confirms bibliography and separately confirms the one send; double click cannot repeat it',async()=>{
  const calls=[];
  const h=harness(async(action,id,user,parent,child,options)=>{
    calls.push({action,options});
    if(action==='capture')return {status:'captured',...options.bibliography};
    if(action==='prepare')return {status:'prepared',author:'DANIEL WALLACE',fingerprint:'a'.repeat(64)};
    throw new Error('Comunicação interrompida. Não reenvie.');
  });
  h.approve(false);await h.click('Preservar bibliografia');assert.equal(calls.length,0);
  h.approve(true);await h.click('Preservar bibliografia');
  assert.equal(calls[0].options.bibliography.author,'DANIEL WALLACE');
  await h.click('Validar característica');
  h.approve(false);await h.click('Gravar características');assert.equal(calls.filter(c=>c.action==='send').length,0);
  h.approve(true);
  const send=h.button('Gravar características').props.onClick;send();send();await new Promise(setImmediate);h.render();
  assert.equal(calls.filter(c=>c.action==='send').length,1);
  assert.equal(calls.at(-1).options.fingerprint,'a'.repeat(64));
  assert.equal(calls.at(-1).options.expectedAuthor,'DANIEL WALLACE');
  assert.equal(calls.at(-1).options.bibliography,undefined);
  assert.equal(h.button('Gravar características').props.disabled,true);
});
test('historical products have no capture or send controls',()=>{
  for(const parent of ['LVP021','LVP022','LVP025','LVP026']){
    const h=harness(()=>assert.fail('No historical operation allowed'),parent);
    assert.equal(h.button('Gravar características'),undefined);
    assert.equal(h.button('Preservar bibliografia'),undefined);
  }
});
