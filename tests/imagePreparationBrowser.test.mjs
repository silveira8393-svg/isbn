import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {homedir} from 'node:os';
const require=createRequire(import.meta.url);
let playwright;try{playwright=require('playwright');}catch{try{playwright=require(join(homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));}catch{}}
test('native Edge preparation decodes and reencodes synthetic images offline', {skip:!playwright,timeout:30000},async()=>{
 const bundle=await build({stdin:{resolveDir:process.cwd(),contents:"export * from './src/utils/prepareLocalPhoto';export * from './src/utils/localPhotoStructure';"},bundle:true,write:false,platform:'browser',format:'iife',globalName:'ImagePreparation'});
 const browser=await playwright.chromium.launch({channel:'msedge',headless:true});
 try{const context=await browser.newContext();let unexpected=0;
  await context.route('**/*',route=>{if(route.request().url()==='http://127.0.0.1/image-test')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Offline image test</title>'});unexpected++;return route.abort();});
  const page=await context.newPage();await page.goto('http://127.0.0.1/image-test');await page.addScriptTag({content:bundle.outputFiles[0].text});
  const results=await page.evaluate(async()=>{const results=[];for(const [width,height] of [[600,900],[1737,2560],[2001,1600],[2000,2000]]){
   const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d');ctx.fillStyle='navy';ctx.fillRect(0,0,width,height);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.98));const photo=await ImagePreparation.prepareLocalPhoto(blob);
   const bitmap=await createImageBitmap(photo.blob),facts=ImagePreparation.inspectLocalPhoto(new Uint8Array(await photo.blob.arrayBuffer()));
   results.push({width:bitmap.width,height:bitmap.height,facts:[facts.width,facts.height],preserved:photo.preserved,sameBlob:photo.blob===blob,sameHash:photo.originalHash===photo.transmittedHash,bytes:photo.preparedSize,procedures:photo.procedures});bitmap.close();canvas.width=canvas.height=1;
  }return results;});
  assert.deepEqual(results.map(r=>[r.width,r.height]),[[600,900],[1357,2000],[2000,1599],[2000,2000]]);
  for(const [i,r] of results.entries()){assert.ok(r.bytes<=4000000);assert.deepEqual(r.facts,[r.width,r.height]);assert.equal(r.preserved,i===0||i===3);assert.equal(r.sameBlob,r.preserved);assert.equal(r.sameHash,r.preserved);if(!r.preserved)assert.ok(r.procedures.includes('resize'));}
  assert.equal(unexpected,0);console.log('Native offline browser: '+JSON.stringify(results));
 }finally{await browser.close();}
});
