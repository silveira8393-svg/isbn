// Offline native-codec regression. Optional argv[2] is an operator photo, read only and never saved in this repo.
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {build} from 'esbuild';
const require=createRequire(import.meta.url);
let playwright;try{playwright=require('playwright');}catch{playwright=require(join(homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));}
const operatorPath=process.argv[2],operator=operatorPath?await readFile(operatorPath):undefined,before=operatorPath?await stat(operatorPath):undefined;
const hash=b=>createHash('sha256').update(b).digest('hex');
const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`export {default as React} from 'react';export {createRoot} from 'react-dom/client';export {default as ImagesSection} from './src/components/magazord/ImagesSection';export * from './src/utils/prepareLocalPhoto';export * from './src/utils/localPhotoStructure';export * from './src/utils/localPhotoBrowser';export * from './src/services/localPhotoSession';`},bundle:true,write:false,platform:'browser',format:'iife',globalName:'api',define:{'import.meta.env':'{}','process.env.NODE_ENV':'"production"'},plugins:[{name:'offline-auth',setup(b){b.onLoad({filter:/src[\\/]lib[\\/]supabase\.ts$/},()=>({contents:`export const supabaseUrl='https://offline.invalid';export const supabase={auth:{onAuthStateChange(){return{data:{subscription:{unsubscribe(){}}}};}}};`,loader:'js'}));}}]});
const sb=await build({stdin:{resolveDir:process.cwd(),contents:`export * from './server/magazordMediaImage';`},bundle:true,write:false,platform:'node',format:'esm',packages:'external'});
const backend=await import('data:text/javascript;base64,'+Buffer.from(sb.outputFiles[0].text).toString('base64'));
for(const [name,executablePath] of [['Chrome','C:/Program Files/Google/Chrome/Application/chrome.exe'],['Edge','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe']]){
 const browser=await playwright.chromium.launch({headless:true,executablePath,args:['--disable-background-networking','--disable-component-update','--no-first-run']});
 try{
 const context=await browser.newContext({serviceWorkers:'block'}),unexpected=[];await context.route('**/*',async r=>{if(r.request().url()==='http://127.0.0.1/photo-test')await r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><div id="root"></div>'});else{unexpected.push(r.request().url());await r.abort();}});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1/photo-test');await page.addScriptTag({content:bundle.outputFiles[0].text});
 const result=await page.evaluate(async()=>{
 const ensure=(ok,label)=>{if(!ok)throw Error(label);},cases=[],outputs=[];
 const ascii=(b,p,n)=>String.fromCharCode(...b.subarray(p,p+n));
 const bytes=async blob=>new Uint8Array(await blob.arrayBuffer());
 const nativeEncode=api.photoBrowser.encode;globalThis.encodeCount=0;api.photoBrowser.encode=async(...args)=>{encodeCount++;return nativeEncode(...args);};
 const crc=b=>{let n=0xffffffff;for(const v of b){n^=v;for(let i=0;i<8;i++)n=(n>>>1)^(n&1?0xedb88320:0);}return(n^0xffffffff)>>>0;};
 const concat=(...parts)=>{const b=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const p of parts){b.set(p,at);at+=p.length;}return b;};
 function exif(orientation=1){const b=new Uint8Array(98),v=new DataView(b.buffer);b.set(new TextEncoder().encode('Exif\0\0II'));v.setUint16(8,42,true);v.setUint32(10,8,true);v.setUint16(14,2,true);
 v.setUint16(16,0x112,true);v.setUint16(18,3,true);v.setUint32(20,1,true);v.setUint16(24,orientation,true);
 v.setUint16(28,0x8825,true);v.setUint16(30,4,true);v.setUint32(32,1,true);v.setUint32(36,38,true);
 v.setUint16(44,2,true);v.setUint16(46,1,true);v.setUint16(48,2,true);v.setUint32(50,2,true);b[54]=78;
 v.setUint16(58,2,true);v.setUint16(60,5,true);v.setUint32(62,3,true);v.setUint32(66,68,true);for(let i=0;i<3;i++){v.setUint32(74+8*i,i===0?23:0,true);v.setUint32(78+8*i,1,true);}return b;}
 function jpegSegment(marker,payload){const b=new Uint8Array(payload.length+4);b[0]=255;b[1]=marker;new DataView(b.buffer).setUint16(2,payload.length+2);b.set(payload,4);return b;}
 const xmp=new TextEncoder().encode('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta xmlns:x="adobe:ns:meta/" xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="23,0N"/>');
 const withJpegMetadata=(b,orientation=1)=>concat(b.subarray(0,2),jpegSegment(225,exif(orientation)),jpegSegment(225,xmp),b.subarray(2));
 function pngChunk(type,payload){const b=new Uint8Array(payload.length+12),v=new DataView(b.buffer);v.setUint32(0,payload.length);b.set(new TextEncoder().encode(type),4);b.set(payload,8);v.setUint32(b.length-4,crc(b.subarray(4,b.length-4)));return b;}
 function riffChunk(type,payload){const b=new Uint8Array(8+payload.length+payload.length%2);b.set(new TextEncoder().encode(type));new DataView(b.buffer).setUint32(4,payload.length,true);b.set(payload,8);return b;}
 function webpMetadata(b){const out=concat(b,riffChunk('EXIF',exif()),riffChunk('XMP ',new TextEncoder().encode('<xmp GPSLatitude="23,0N"/>')));new DataView(out.buffer).setUint32(4,out.length-8,true);if(ascii(out,12,4)==='VP8X')out[20]|=12;return out;}
 function hasColorProfile(b,format){const v=new DataView(b.buffer,b.byteOffset,b.length);let p=format==='jpg'?2:12;while(p+4<b.length){if(format==='jpg'){const m=b[p+1],n=v.getUint16(p+2);if(m===226&&ascii(b,p+4,12)==='ICC_PROFILE\0')return true;if(m===218||m===217)break;p+=2+n;}else{if(p+8>b.length)break;const n=v.getUint32(p+4,true);if(ascii(b,p,4)==='ICCP')return true;p+=8+n+n%2;}}return false;}
 const canvas=new OffscreenCanvas(64,48),ctx=canvas.getContext('2d');ctx.fillStyle='#5b287c';ctx.fillRect(0,0,64,48);ctx.fillStyle='#e2bc48';ctx.fillRect(8,4,40,32);
 let syntheticJpeg;
 async function record(label,photo){const b=await bytes(photo.blob),facts=api.inspectLocalPhoto(b);await api.validatePhotoPng(facts);const bitmap=await createImageBitmap(photo.blob);ensure(bitmap.width===photo.preparedResolution.width&&bitmap.height===photo.preparedResolution.height,label+' native dimensions');bitmap.close();ensure(b.length<=4_000_000&&facts.width*facts.height<=16_000_000,label+' limits');ensure(await api.photoBrowser.hash(b.buffer)===photo.transmittedHash,label+' hash');
 outputs.push({format:photo.format,data:btoa(Array.from(b,c=>String.fromCharCode(c)).join(''))});cases.push({label,size:b.length,format:photo.format,preserved:photo.preserved,processed:photo.processed,metadata:facts.metadata,resolution:photo.preparedResolution});}
 for(const [format,mime]of[['jpg','image/jpeg'],['webp','image/webp'],['png','image/png']]){
 const native=await canvas.convertToBlob({type:mime,quality:0.95}),raw=await bytes(native);ensure(native.type===mime,'native '+format);
 if(format!=='png')ensure(hasColorProfile(raw,format),'native ICC present '+format);
 const count=encodeCount,technical=await api.prepareLocalPhoto(native,{removePersonalMetadata:true});ensure(technical.blob===native&&encodeCount===count,'technical-only input is preserved '+format);await record(format+' native technical metadata preserved',technical);
 const augmented=format==='jpg'?withJpegMetadata(raw):format==='webp'?webpMetadata(raw):concat(raw.subarray(0,33),pngChunk('tEXt',new TextEncoder().encode('Comment\0Personal location')),pngChunk('eXIf',exif().subarray(6)),raw.subarray(33));
 const original=new Blob([augmented],{type:mime});if(format==='jpg')syntheticJpeg=augmented;
 const preserved=await api.prepareLocalPhoto(original);ensure(preserved.blob===original&&preserved.originalHash===preserved.transmittedHash&&preserved.reasons.length===0,'preserve '+format);await record(format+' metadata preserved',preserved);
 const cleaned=await api.prepareLocalPhoto(original,{removePersonalMetadata:true});ensure(cleaned.processed&&cleaned.reasons.includes('metadata'),'privacy processing '+format);ensure(!api.inspectLocalPhoto(await bytes(cleaned.blob)).metadata,'privacy blocks removed '+format);if(format!=='png')ensure(hasColorProfile(await bytes(cleaned.blob),format),'native ICC retained '+format);await record(format+' privacy requested',cleaned);
 }
 for(const mode of ['DOM Canvas','Image decode + DOM Canvas']){const off=globalThis.OffscreenCanvas,bitmap=globalThis.createImageBitmap;globalThis.OffscreenCanvas=undefined;if(mode.startsWith('Image'))globalThis.createImageBitmap=undefined;let photo;try{photo=await api.prepareLocalPhoto(new Blob([syntheticJpeg],{type:'image/jpeg'}),{removePersonalMetadata:true});}finally{globalThis.OffscreenCanvas=off;globalThis.createImageBitmap=bitmap;}ensure(!api.inspectLocalPhoto(await bytes(photo.blob)).metadata,mode+' privacy');await record(mode,photo);}
 async function rejects(blob,label){let rejected=false;try{await api.prepareLocalPhoto(blob);}catch{rejected=true;}ensure(rejected,label);cases.push({label,rejected});}
 await rejects(new Blob([syntheticJpeg.subarray(0,syntheticJpeg.length-2)],{type:'image/jpeg'}),'corrupt JPEG rejected');
 await rejects(new Blob([syntheticJpeg],{type:'image/png'}),'MIME mismatch rejected');
 await rejects(new Blob(['GIF89a'],{type:'image/gif'}),'unsupported GIF rejected');
 const segments=[syntheticJpeg.subarray(0,2)];let left=4_000_001-syntheticJpeg.length;while(left){const size=Math.min(left,65537);ensure(size>=4,'padding');segments.push(jpegSegment(254,new Uint8Array(size-4)));left-=size;}segments.push(syntheticJpeg.subarray(2));
 const oversized=new Blob(segments,{type:'image/jpeg'});ensure(oversized.size===4_000_001,'oversize fixture');const reduced=await api.prepareLocalPhoto(oversized);ensure(reduced.processed&&reduced.reasons.includes('size'),'automatic byte adjustment');await record('byte ceiling adjusted',reduced);
 const large=new OffscreenCanvas(4001,4000);large.getContext('2d').fillRect(0,0,4001,4000);const largeFile=await large.convertToBlob({type:'image/jpeg',quality:0.95});large.width=large.height=1;ensure(largeFile.size<4_000_000,'resolution fixture small bytes');const resized=await api.prepareLocalPhoto(largeFile);ensure(resized.processed&&resized.reasons.includes('resolution'),'automatic pixel adjustment');await record('pixel ceiling adjusted',resized);
 const oriented=await api.prepareLocalPhoto(new Blob([withJpegMetadata(await bytes(await canvas.convertToBlob({type:'image/jpeg'})),6)],{type:'image/jpeg'}));ensure(oriented.preparedResolution.width===48&&oriented.preparedResolution.height===64,'EXIF orientation normalized');await record('orientation normalized',oriented);canvas.width=canvas.height=1;
 globalThis.syntheticInput=Array.from(syntheticJpeg);return{cases,outputs};
 });
 for(const o of result.outputs)backend.validateMediaImage(Buffer.from(o.data,'base64'),o.format);delete result.outputs;
 await page.evaluate(()=>{
 globalThis.photoSession=api.createLocalPhotoSession();globalThis.draft={condition:'usado',additionalImageUrls:[],title:'Offline'};const root=api.createRoot(document.getElementById('root'));
 globalThis.renderSelector=()=>root.render(api.React.createElement(api.ImagesSection,{draft,photoSession,user:{id:'11111111-1111-4111-8111-111111111111',storeId:'22222222-2222-4222-8222-222222222222',active:true,role:'developer'},onChange:changes=>{draft={...draft,...changes};renderSelector();}}));renderSelector();});
 await page.getByLabel('Selecionar fotografias locais').waitFor();assert.equal(await page.getByRole('checkbox').isChecked(),false);await page.getByText('Fotos originais podem conter localização e outros metadados pessoais.').waitFor();
 const selection=operatorPath??{name:'synthetic.jpg',mimeType:'image/jpeg',buffer:Buffer.from(await page.evaluate(()=>syntheticInput))};
 await page.evaluate(()=>{encodeCount=0;});await page.getByLabel('Selecionar fotografias locais').setInputFiles(selection);await page.getByRole('button',{name:'Confirmar fotos selecionadas',exact:true}).waitFor();
 await page.waitForFunction(()=>{const img=document.querySelector('img[alt^="Prévia de"]');return img?.complete&&img.naturalWidth>0;});
 const inspect=()=>page.evaluate(async()=>{const entry=photoSession.get(Object.keys(photoSession.diagnostics())[0]),p=entry.photo;return{size:p.preparedSize,preserved:p.preserved,processed:p.processed,hash:p.originalHash,transmittedHash:p.transmittedHash,encodes:encodeCount,privacy:p.removePersonalMetadata,metadata:api.inspectLocalPhoto(new Uint8Array(await p.blob.arrayBuffer())).metadata,preview:entry.preview.startsWith('blob:'),data:btoa(Array.from(new Uint8Array(await p.blob.arrayBuffer()),c=>String.fromCharCode(c)).join('')),format:p.format};});
 const original=await inspect();assert.equal(original.preserved,true);assert.equal(original.encodes,0);assert.equal(original.hash,original.transmittedHash);assert.equal(original.preview,true);if(operator){assert.equal(original.size,operator.length);assert.equal(original.hash,hash(operator));assert.deepEqual(Buffer.from(original.data,'base64'),operator);}backend.validateMediaImage(Buffer.from(original.data,'base64'),original.format);delete original.data;
 await page.getByRole('button',{name:'Confirmar fotos selecionadas',exact:true}).click();assert.ok(await page.evaluate(()=>draft.mainImageUrl.startsWith('local-photo:v1:')));
 await page.evaluate(()=>{photoSession.clear();draft={...draft,mainImageUrl:undefined,additionalImageUrls:[]};renderSelector();});await page.getByRole('checkbox').check();await page.evaluate(()=>{encodeCount=0;});await page.getByLabel('Selecionar fotografias locais').setInputFiles(selection);await page.getByRole('button',{name:'Confirmar fotos selecionadas',exact:true}).waitFor();await page.waitForFunction(()=>{const img=document.querySelector('img[alt^="Prévia de"]');return img?.complete&&img.naturalWidth>0;});
 const cleaned=await inspect();assert.equal(cleaned.privacy,true);assert.equal(cleaned.metadata,false);assert.equal(cleaned.processed,true);assert.ok(cleaned.encodes>0);backend.validateMediaImage(Buffer.from(cleaned.data,'base64'),cleaned.format);delete cleaned.data;
 const released=await page.evaluate(()=>{const ref=Object.keys(photoSession.diagnostics())[0];photoSession.release(ref);const e=photoSession.get(ref);return{blob:e.photo,preview:e.preview,released:e.diagnostic.released};});assert.deepEqual(released,{blob:undefined,preview:undefined,released:true});assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
 console.log(JSON.stringify({browser:name,version:browser.version(),backend:'all native outputs accepted',cases:result.cases,selection:original,privacySelection:cleaned,release:released,externalRequests:unexpected.length,pageErrors:errors},null,2));
 }finally{await browser.close();}
}
if(operator){assert.deepEqual(await readFile(operatorPath),operator);assert.equal((await stat(operatorPath)).mtimeMs,before.mtimeMs);console.log('Operator original unchanged: '+operator.length+' bytes; SHA-256 '+hash(operator));}
