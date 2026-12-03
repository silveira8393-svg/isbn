// Stage 1 offline visual verification: real App/Header/form, fixture identity, no remote requests.
import {build} from 'esbuild';
import {createServer} from 'node:http';
import {readFile,readdir,mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {homedir} from 'node:os';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
let playwright;try{playwright=require('playwright');}catch{playwright=require(join(homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));}
const user={id:'11111111-1111-4111-8111-111111111111',storeId:'22222222-2222-4222-8222-222222222222',role:'operator',active:true,name:'Marcos — fixture',storeName:'Sebo Livraria Sul — loja de teste'};
const mocks=[
 [/contexts\/UserContext$/,'export const useUser=()=>({currentUser:'+JSON.stringify(user)+',operationEnvironment:"production",canViewProduction:false,canViewSettings:false,isOperator:true,isDeveloper:false});'],
 [/hooks\/useMagazordCategories$/,'export const useMagazordCategories=()=>({loading:false,storeId:"'+user.storeId+'",reload(){},catalog:{categories:[{id:1,nome:"Livros",pai:null,path:"Livros",depth:0}],invalidCount:0}});'],
 [/hooks\/useOperationAudit$/,'export const useOperationAudit=()=>({saveOperation:()=>{throw Error("No audit writes");},pending:[],retry:()=>{},saving:0});'],
 [/hooks\/useLocalHistory$/,'import {useState} from "react";export const useLocalHistory=()=>{const[history,setHistory]=useState([]);return{history,setHistory,clearHistory:()=>setHistory([])}};'],
 [/lib\/supabase$/,'export const supabaseUrl="https://database.invalid";export const supabase={auth:{getSession:async()=>({data:{session:null}})}};'],
 [/(?:^|\/)UserSwitcher$/,'export default ()=> <button type="button" id="btn-user-switcher-toggle">Marcos · fixture</button>;'],
 [/(?:^|\/)(OwnerDashboard|SettingsView|CameraScannerModal)$/,'export default ()=>null;'],
];
const out=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:'import React from "react";import{createRoot}from"react-dom/client";import App from "./src/App";createRoot(document.getElementById("root")).render(<App/>);'},
 bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',define:{'import.meta.env':'{}'},plugins:[{name:'offline-visual',setup(b){
 b.onResolve({filter:/.*/},args=>{const m=mocks.find(([pattern])=>pattern.test(args.path));return m?{path:args.path,namespace:'mock',pluginData:m[1]}:undefined;});
 b.onLoad({filter:/.*/,namespace:'mock'},args=>({contents:args.pluginData,loader:'tsx',resolveDir:process.cwd()}));
 }}]});
const assets='dist/qa-stage1/assets',style=await readFile(join(assets,(await readdir(assets)).find(n=>n.endsWith('.css'))));
const logo=await readFile('public/brand/livraria-sul.svg');
const server=createServer((req,res)=>{
 if(req.url==='/app.js'){res.setHeader('content-type','text/javascript');res.end(out.outputFiles[0].text);}
 else if(req.url==='/style.css'){res.setHeader('content-type','text/css');res.end(style);}
 else if(req.url==='/brand/livraria-sul.svg'){res.setHeader('content-type','image/svg+xml');res.end(logo);}
 else if(req.url==='/cover.svg'){res.setHeader('content-type','image/svg+xml');res.end('<svg xmlns="http://www.w3.org/2000/svg" width="180" height="240"><rect width="180" height="240" fill="#1565d8"/></svg>');}
 else if(req.url==='/'){res.setHeader('content-type','text/html');res.end('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><div id="root"></div><script src="/app.js"></script></html>');}
 else {res.statusCode=404;res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;const errors=[],blocked=[],results=[];
try{
 browser=await playwright.chromium.launch({channel:'msedge',headless:true});
 const context=await browser.newContext();
 await context.route('**/*',route=>{
  const url=route.request().url();
  if(url.startsWith('http://127.0.0.1:'))return route.continue();
  blocked.push(url);
  return route.abort();
 });
 const page=await context.newPage();page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
 await mkdir('dist/qa-stage1/screenshots',{recursive:true});
 const nav=name=>page.getByRole('button',{name,exact:true}).filter({visible:true});
 for(const width of [390,768,1024,1440])for(const condition of ['novo','usado']){
  await page.setViewportSize({width,height:960});
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.getByRole('region',{name:'Simulação, homologação e produção',exact:true}).waitFor();
  assert.match(await page.locator('[data-operation-context="production"]').innerText(),/Não habilitada por este fluxo/);
  assert.match(await page.getByRole('region',{name:'Loja operacional',exact:true}).innerText(),/Sebo Livraria Sul/);
  await nav('Cadastro').click();
  await page.getByRole('button',{name:'Iniciar cadastro manual',exact:true}).click();
  const field=name=>page.locator('[data-registration-field="'+name+'"]');
  await field('title').fill('Título manual preservado');
  await field('isbn13').fill('9780307950826');
  if(condition==='usado')await page.getByRole('button',{name:'USADO (SEBO)',exact:true}).click();
  await field('childCode').fill('EXEMPLAR-LOCAL');
  await page.getByRole('button',{name:'Adicionar URL',exact:true}).click();
  await page.getByPlaceholder('Cole o link da imagem (ex: https://.../capa.jpg)').fill('http://127.0.0.1:'+server.address().port+'/cover.svg');
  await page.locator('#registration-images').getByRole('button',{name:'Adicionar',exact:true}).click();
  await page.getByAltText('Capa principal',{exact:true}).waitFor();
  await nav('Consultar').click();await nav('Cadastro').click();
  assert.equal(await field('title').inputValue(),'Título manual preservado');
  assert.equal(await field('childCode').inputValue(),'EXEMPLAR-LOCAL');
  assert.equal(await field('ean').inputValue(),condition==='usado'?'':'9780307950826');
  assert.equal(await field('isbn13').inputValue(),'9780307950826');
  assert.equal(await page.getByAltText('Capa principal',{exact:true}).getAttribute('src'),'http://127.0.0.1:'+server.address().port+'/cover.svg');
  const layout=await page.evaluate(()=>{
   const main=document.querySelector('.isbn-workspace'),form=document.querySelector('[data-registration-form]');
   return{width:innerWidth,docWidth:document.documentElement.scrollWidth,
    background:getComputedStyle(document.querySelector('.isbn-app-shell')).backgroundColor,
    vertical:getComputedStyle(document.querySelector('.isbn-registration-column')).flexDirection,
    nestedScroll:[main,form,...form.querySelectorAll('div,section')].filter(el=>
     ['auto','scroll'].includes(getComputedStyle(el).overflowY)&&el.scrollHeight>el.clientHeight+2).map(el=>el.className),
    active:document.querySelectorAll('[aria-current="page"]').length};
  });
  assert.ok(layout.docWidth<=width+1,JSON.stringify(layout));
  assert.equal(layout.background,'rgb(247, 249, 252)');assert.equal(layout.vertical,'column');
  assert.equal(layout.nestedScroll.length,0,JSON.stringify(layout));assert.equal(layout.active,2);
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:'dist/qa-stage1/screenshots/cadastro-'+width+'-'+condition+'.png',fullPage:true});
  if(condition==='usado')await page.screenshot({path:'dist/qa-stage1/screenshots/topo-'+width+'.png'});
  results.push({...layout,condition});
 }
 assert.deepEqual(errors,[]);
 assert.ok(blocked.every(url=>url.startsWith('https://fonts.googleapis.com/')),
  'No API or Storage request should be attempted');
 console.log(JSON.stringify({viewports:results,pageErrors:errors,externalRequestsBlocked:blocked.length,writes:0,
  screenshots:'dist/qa-stage1/screenshots',checks:['environment labels','navigation','used draft retained','no commercial EAN','no horizontal overflow','single form scroll','vertical fields']}));
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
