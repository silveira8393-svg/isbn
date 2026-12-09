import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { build } from 'esbuild';
import { mediaImages } from './helpers/mediaImages.mjs';
const built=await build({stdin:{resolveDir:process.cwd(),contents:`export * from './src/utils/prepareLocalPhoto';
 export * from './src/utils/localPhotoStructure'; export * from './src/utils/localPhotoBrowser';
 export * from './shared/localPhotoTransport';`},bundle:true,write:false,platform:'browser',format:'esm'});
const api=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const serverBuild=await build({stdin:{resolveDir:process.cwd(),contents:"export * from './server/magazordMediaImage';"},bundle:true,write:false,platform:'node',format:'esm'});
const backend=await import('data:text/javascript;base64,'+Buffer.from(serverBuild.outputFiles[0].text).toString('base64'));
const digest=b=>createHash('sha256').update(b).digest('hex');
const mime={jpg:'image/jpeg',png:'image/png',webp:'image/webp'};
const blob=(bytes=mediaImages.jpg,format='jpg')=>new Blob([bytes],{type:mime[format]});
const crc32=b=>{let n=0xffffffff;for(const v of b){n^=v;for(let i=0;i<8;i++)n=(n>>>1)^(n&1?0xedb88320:0);}return(n^0xffffffff)>>>0;};
function chunk(name,data){const out=Buffer.alloc(data.length+12);out.writeUInt32BE(data.length);out.write(name,4);Buffer.from(data).copy(out,8);out.writeUInt32BE(crc32(out.subarray(4,-4)),out.length-4);return out;}
function png(width,height,{alpha=false,metadata=false}={}){
 const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=alpha?6:0;
 const raw=Buffer.alloc(height*(1+width*(alpha?4:1))); // Transparent RGBA or grayscale, synthetic and valid.
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),...(metadata?[chunk('tEXt',Buffer.from('Comment\0synthetic private metadata'))]:[]),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
function jpeg(width=2,height=2){const b=Buffer.from(mediaImages.jpg);let p=2;
 while(p<b.length){const m=b[p+1],n=b.readUInt16BE(p+2);if([192,193,194].includes(m)){b.writeUInt16BE(height,p+5);b.writeUInt16BE(width,p+7);return b;}p+=2+n;}
 throw Error('fixture frame missing');}
function addExif(original,orientation=1){const tiff=Buffer.alloc(32);tiff.write('Exif\0\0');tiff.write('II',6);tiff.writeUInt16LE(42,8);tiff.writeUInt32LE(8,10);
 tiff.writeUInt16LE(1,14);tiff.writeUInt16LE(0x112,16);tiff.writeUInt16LE(3,18);tiff.writeUInt32LE(1,20);tiff.writeUInt16LE(orientation,24);
 const app=Buffer.alloc(4);app[0]=255;app[1]=225;app.writeUInt16BE(tiff.length+2,2);return Buffer.concat([original.subarray(0,2),app,tiff,original.subarray(2)]);}
function padded(size){const base=Buffer.from(mediaImages.jpg),parts=[base.subarray(0,2)];let left=size-base.length;
 while(left){const n=Math.min(left,65537),part=Buffer.alloc(n);assert.ok(n>=4);part[0]=255;part[1]=254;part.writeUInt16BE(n-2,2);parts.push(part);left-=n;}
 return Buffer.concat([...parts,base.subarray(2)]);}
function fixture({encode,decode,hash}={}){
 const calls=[],images=[];let closes=0;
 const browser={hash:hash||api.photoBrowser.hash,
 decode:decode||(async(original)=>{const facts=api.inspectLocalPhoto(new Uint8Array(await original.arrayBuffer()));
 const swap=facts.orientation>=5;const image={width:swap?facts.height:facts.width,height:swap?facts.width:facts.height,source:{synthetic:true},close(){closes++;}};images.push(image);return image;}),
 encode:async(image,options)=>{calls.push({image,...options});return encode?encode(image,options,calls.length):new Blob([options.mime==='image/png'?png(options.width,options.height,{alpha:true}):jpeg(options.width,options.height)],{type:options.mime});}};
 const prepare=api.createLocalPhotoPreparer(browser);
 return {prepare,preparePrivate:(original,options)=>prepare(original,{...options,removePersonalMetadata:true}),calls,images,closes:()=>closes};
}
async function validResult(result){assert.ok(result.preparedSize<=4_000_000);assert.ok(result.preparedResolution.width*result.preparedResolution.height<=16_000_000);
 const bytes=new Uint8Array(await result.blob.arrayBuffer());assert.equal(result.transmittedHash,digest(bytes));backend.validateMediaImage(bytes,result.format);
 assert.ok(api.parseLocalPhotoReference(result.reference));assert.equal(result.mime,result.blob.type);}

for(const format of ['jpg','png','webp'])test(format+' preserved byte for byte with real hashing and server-compatible structure (decoder mocked)',async()=>{
 const f=fixture(),original=blob(mediaImages[format],format),result=await f.prepare(original);
 assert.equal(result.blob,original);assert.deepEqual(new Uint8Array(await result.blob.arrayBuffer()),mediaImages[format]);assert.equal(result.preserved,true);
 assert.equal(result.originalHash,digest(mediaImages[format]));assert.equal(result.originalHash,result.transmittedHash);assert.equal(result.processed,false);
 assert.equal(f.calls.length,0);assert.equal(f.closes(),1);await validResult(result);
});
test('exactly 4,000,000 bytes does not trigger a size reduction (synthetic metadata requires processing)',async()=>{
 const f=fixture(),result=await f.preparePrivate(blob(padded(4_000_000)));assert.equal(result.originalSize,4_000_000);
 assert.equal(result.reasons.includes('size'),false);assert.equal(result.reasons.includes('metadata'),true);await validResult(result);
});
test('file above byte ceiling is processed once a suitable output is reached',async()=>{
 const f=fixture(),input=padded(4_000_001),result=await f.preparePrivate(blob(input));assert.ok(result.reasons.includes('size'));
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].quality,0.95);assert.equal(result.originalHash,digest(input));assert.notEqual(result.originalHash,result.transmittedHash);await validResult(result);
});
for(const label of ['resolution above ceiling','small compressed file with excessive resolution'])test(label,async()=>{
 const input=png(4001,4000);assert.ok(input.length<4_000_000);const f=fixture(),result=await f.preparePrivate(blob(input,'png'));
 assert.deepEqual(result.originalResolution,{width:4001,height:4000});assert.ok(result.reasons.includes('resolution'));await validResult(result);
 assert.ok(Math.abs(result.preparedResolution.width/result.preparedResolution.height-4001/4000)<0.001);
});
for(const [name,input] of [ ['empty',blob(new Uint8Array())], ['corrupted',blob(mediaImages.jpg.slice(0,-2))],
 ['unsupported',new Blob(['GIF89a'],{type:'image/gif'})],['MIME mismatch',blob(mediaImages.jpg,'png')]])test('rejects '+name,async()=>{
 const f=fixture();await assert.rejects(f.preparePrivate(input));assert.equal(f.calls.length,0);assert.equal(f.closes(),0);
});
test('preserves aspect and never upscales during adaptive size attempts',async()=>{
 const f=fixture({encode:(_,o,n)=>n<6?blob(new Uint8Array(4_000_001)):blob(jpeg(o.width,o.height))});
 const result=await f.preparePrivate(blob(addExif(jpeg(2000,1000))));for(const c of f.calls){assert.ok(c.width<=2000&&c.height<=1000);assert.ok(Math.abs(c.width/c.height-2)<0.01);assert.equal(c.image,f.images[0]);}
 await validResult(result);assert.equal(f.closes(),1);
});
test('small valid photographs have no arbitrary resolution change',async()=>{const f=fixture(),input=blob(jpeg(30,20)),result=await f.prepare(input);
 assert.equal(result.blob,input);assert.deepEqual(result.preparedResolution,{width:30,height:20});assert.equal(f.calls.length,0);});
for(const orientation of [2,3,4,5,6,7,8])test('EXIF '+orientation+' uses the natively oriented source, without a second transform (mock contract)',async()=>{
 const f=fixture(),result=await f.preparePrivate(blob(addExif(jpeg(3,2),orientation)));
 assert.deepEqual(result.preparedResolution,orientation>=5?{width:2,height:3}:{width:3,height:2});assert.ok(result.reasons.includes('orientation'));
 assert.equal(f.calls[0].image,f.images[0]);assert.equal(api.inspectLocalPhoto(new Uint8Array(await result.blob.arrayBuffer())).metadata,false);await validResult(result);
});
test('requested privacy removal requires processing and checks the emitted container',async()=>{
 const f=fixture(),result=await f.preparePrivate(blob(addExif(mediaImages.jpg,1)));assert.ok(result.reasons.includes('metadata'));assert.equal(result.processed,true);await validResult(result);
});
test('PNG textual personal metadata is not passed through',async()=>{const f=fixture(),input=blob(png(2,2,{metadata:true}),'png'),result=await f.preparePrivate(input);
 assert.notEqual(result.blob,input);assert.equal(api.inspectLocalPhoto(new Uint8Array(await result.blob.arrayBuffer())).metadata,false);await validResult(result);});
test('transparency is preserved by choosing PNG/WebP and never requesting JPEG',async()=>{
 const f=fixture(),result=await f.preparePrivate(blob(png(2,2,{alpha:true,metadata:true}),'png'));
 assert.equal(result.format,'png');assert.ok(f.calls.every(c=>c.mime!=='image/jpeg'));assert.equal(api.inspectLocalPhoto(new Uint8Array(await result.blob.arrayBuffer())).alpha,true);await validResult(result);
});
test('unsupported codec fallback cannot disguise MIME or bytes',async()=>{
 const f=fixture({encode:(_,o)=>new Blob([mediaImages.jpg],{type:o.mime})});await assert.rejects(f.preparePrivate(blob(png(2,2,{alpha:true,metadata:true}),'png')),/Não foi possível preparar/);assert.equal(f.closes(),1);
});
test('encoder metadata is not accepted as successfully removed',async()=>{
 const f=fixture({encode:()=>blob(addExif(mediaImages.jpg))});await assert.rejects(f.preparePrivate(blob(addExif(mediaImages.jpg))),/Não foi possível preparar/);assert.equal(f.closes(),1);
});
test('cancellation during decode discards a late bitmap and closes it',async()=>{
 let release,closed=0;const controller=new AbortController(),f=fixture({decode:()=>new Promise(resolve=>{release=()=>resolve({width:2,height:2,source:{},close(){closed++;}});})});
 const pending=f.preparePrivate(blob(),{signal:controller.signal});while(!release)await new Promise(resolve=>setTimeout(resolve,1));controller.abort();release();
 await assert.rejects(pending,{name:'AbortError'});assert.equal(closed,1);assert.equal(f.calls.length,0);
});
test('cancellation during encoding discards its late Blob and releases decoded source',async()=>{
 let release;const controller=new AbortController(),f=fixture({encode:()=>new Promise(resolve=>{release=()=>resolve(blob());})});
 const pending=f.preparePrivate(blob(addExif(mediaImages.jpg)),{signal:controller.signal});while(!release)await new Promise(resolve=>setTimeout(resolve,1));controller.abort();release();
 await assert.rejects(pending,{name:'AbortError'});assert.equal(f.closes(),1);
});
test('pre-cancelled input performs no decoding or hashing',async()=>{let hashes=0;const controller=new AbortController();controller.abort();const f=fixture({hash:()=>{hashes++;}});
 await assert.rejects(f.preparePrivate(blob(),{signal:controller.signal}),{name:'AbortError'});assert.equal(hashes,0);});
test('decode failure has a clear error and does not call the encoder',async()=>{const f=fixture({decode:async()=>{throw Error('synthetic decoder failure');}});
 await assert.rejects(f.preparePrivate(blob()),/decodificar/);assert.equal(f.calls.length,0);});
test('wrong orientation dimensions are rejected and resources closed',async()=>{let closed=0;const f=fixture({decode:async()=>({width:99,height:2,source:{},close(){closed++;}})});
 await assert.rejects(f.preparePrivate(blob()),/orientação/);assert.equal(closed,1);});
test('impossible size fails without aggressive compression or endless attempts',async()=>{const f=fixture({encode:()=>blob(new Uint8Array(4_000_001))});
 await assert.rejects(f.preparePrivate(blob(addExif(mediaImages.jpg))),/Não foi possível preparar/);assert.ok(f.calls.length<=84);assert.ok(f.calls.every(c=>c.quality===undefined||c.quality>=0.88));assert.equal(f.closes(),1);});
test('one preparer never decodes two high-resolution sources simultaneously',async()=>{
 let release;const f=fixture({decode:()=>new Promise(resolve=>{release=()=>resolve({width:2,height:2,source:{},close(){}});})});
 const pending=f.preparePrivate(blob());while(!release)await new Promise(resolve=>setTimeout(resolve,1));await assert.rejects(f.preparePrivate(blob()),/Outra fotografia/);release();await pending;
});
test('PNG CRC and compressed raster errors are refused before decode',async()=>{
 const input=Buffer.from(mediaImages.png);input[input.length-1]^=1;const f=fixture();await assert.rejects(f.preparePrivate(blob(input,'png')));assert.equal(f.images.length,0);
 const header=Buffer.from(mediaImages.png).subarray(8,33);const invalid=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),header,chunk('IDAT',Buffer.from('not deflate')),chunk('IEND',Buffer.alloc(0))]);
 await assert.rejects(f.preparePrivate(blob(invalid,'png')));assert.equal(f.images.length,0);
});
test('prepared result is frozen for a future upload manager, without recompression',async()=>{const f=fixture(),result=await f.preparePrivate(blob());
 assert.ok(Object.isFrozen(result)&&Object.isFrozen(result.preparedResolution)&&Object.isFrozen(result.reasons));const first=result.blob;await first.arrayBuffer();await first.arrayBuffer();assert.equal(f.calls.length,0);});


test('native bitmap adapter requests EXIF orientation and exposes its release (API mocked)',async()=>{
 const saved=globalThis.createImageBitmap;let closed=0;
 globalThis.createImageBitmap=async(original,options)=>{assert.equal(original.type,'image/jpeg');assert.equal(options.imageOrientation,'from-image');return {width:2,height:2,close(){closed++;}};};
 try{const image=await api.photoBrowser.decode(blob());assert.equal(image.width,2);image.close();assert.equal(closed,1);}finally{globalThis.createImageBitmap=saved;}
});
test('native canvas adapter draws original source, uses chosen quality and frees canvas (API mocked)',async()=>{
 const saved=globalThis.OffscreenCanvas;let canvas;const source={original:true};
 globalThis.OffscreenCanvas=class {constructor(width,height){this.width=width;this.height=height;canvas=this;}
 getContext(){return {clearRect(){},drawImage(image,x,y,w,h){assert.equal(image,source);assert.deepEqual([x,y,w,h],[0,0,300,200]);}};}
 async convertToBlob(options){assert.deepEqual(options,{type:'image/jpeg',quality:0.95});return blob();}};
 try{await api.photoBrowser.encode({source,width:600,height:400,close(){}},{width:300,height:200,mime:'image/jpeg',quality:0.95});assert.equal(canvas.width,1);assert.equal(canvas.height,1);}
 finally{globalThis.OffscreenCanvas=saved;}
});
test('native canvas is freed on encoder failure (API mocked)',async()=>{
 const saved=globalThis.OffscreenCanvas;let canvas;
 globalThis.OffscreenCanvas=class {constructor(){canvas=this;}getContext(){return {clearRect(){},drawImage(){}};}async convertToBlob(){throw Error('synthetic failure');}};
 try{await assert.rejects(api.photoBrowser.encode({source:{},width:2,height:2,close(){}},{width:2,height:2,mime:'image/jpeg'}));assert.equal(canvas.width,1);assert.equal(canvas.height,1);}
 finally{globalThis.OffscreenCanvas=saved;}
});
for(const fail of [false,true])test('Image fallback revokes Object URL on '+(fail?'decode failure':'release')+' (API mocked)',async()=>{
 const saved={bitmap:globalThis.createImageBitmap,Image:globalThis.Image,create:URL.createObjectURL,revoke:URL.revokeObjectURL};let revocations=0,image;
 globalThis.createImageBitmap=undefined;globalThis.Image=class {constructor(){image=this;}naturalWidth=2;naturalHeight=2;src='';async decode(){if(fail)throw Error('synthetic decode failure');}};
 URL.createObjectURL=()=> 'blob:synthetic-local';URL.revokeObjectURL=url=>{assert.equal(url,'blob:synthetic-local');revocations++;};
 try{if(fail)await assert.rejects(api.photoBrowser.decode(blob()));else{const result=await api.photoBrowser.decode(blob());assert.equal(revocations,0);result.close();}
 assert.equal(image.src,'');assert.equal(revocations,1);}finally{globalThis.createImageBitmap=saved.bitmap;globalThis.Image=saved.Image;URL.createObjectURL=saved.create;URL.revokeObjectURL=saved.revoke;}
});
test('DOM canvas fallback supports null toBlob and resets size (API mocked)',async()=>{
 const saved={offscreen:globalThis.OffscreenCanvas,document:globalThis.document};let canvas;
 globalThis.OffscreenCanvas=undefined;globalThis.document={createElement(tag){assert.equal(tag,'canvas');canvas={getContext(){return{clearRect(){},drawImage(){}};},toBlob(callback,mime,quality){assert.equal(mime,'image/png');callback(null);}};return canvas;}};
 try{assert.equal(await api.photoBrowser.encode({source:{},width:2,height:2,close(){}},{width:2,height:2,mime:'image/png'}),null);assert.equal(canvas.width,1);assert.equal(canvas.height,1);}
 finally{globalThis.OffscreenCanvas=saved.offscreen;globalThis.document=saved.document;}
});
test('WebP processor uses an actually supported JPEG fallback for opaque source (codec mocks)',async()=>{
 // Original WebP fixture is opaque. Add a valid XMP chunk to require privacy handling.
 const original=Buffer.from(mediaImages.webp),xmp=Buffer.from('synthetic metadata');const extra=Buffer.alloc(8+xmp.length+xmp.length%2);extra.write('XMP ');extra.writeUInt32LE(xmp.length,4);xmp.copy(extra,8);
 const input=Buffer.concat([original,extra]);input.writeUInt32LE(input.length-8,4);
 const f=fixture({encode:(_,o)=>o.mime==='image/webp'?new Blob([png(o.width,o.height)],{type:'image/png'}):blob(jpeg(o.width,o.height))});
 const result=await f.preparePrivate(blob(input,'webp'));assert.equal(result.format,'jpg');assert.ok(f.calls.some(c=>c.mime==='image/webp'));await validResult(result);
});
test('input with malformed EXIF is refused without guessing orientation',async()=>{
 const input=addExif(mediaImages.jpg);input[12]=0;const f=fixture();await assert.rejects(f.preparePrivate(blob(input)));assert.equal(f.images.length,0);
});
test('output must match encoded dimensions and not merely its declared MIME',async()=>{
 const f=fixture({encode:()=>blob(jpeg(99,99))});await assert.rejects(f.preparePrivate(blob(addExif(mediaImages.jpg))),/Não foi possível preparar/);assert.equal(f.closes(),1);
});

for(const [name,input] of [['EXIF',blob(addExif(mediaImages.jpg))],['PNG text',blob(png(2,2,{metadata:true}),'png')]])test(name+' alone preserves the original by default',async()=>{
 const f=fixture(),result=await f.prepare(input);assert.equal(result.blob,input);assert.equal(result.preserved,true);assert.equal(result.processed,false);
 assert.equal(result.removePersonalMetadata,false);assert.deepEqual(result.reasons,[]);assert.equal(result.originalHash,result.transmittedHash);assert.equal(f.calls.length,0);await validResult(result);
});
test('metadata on a structurally valid processed output is only rejected when privacy removal was requested',async()=>{
 const f=fixture({encode:()=>blob(addExif(mediaImages.jpg))}),result=await f.prepare(blob(padded(4_000_001)));
 assert.equal(result.processed,true);assert.equal(result.removePersonalMetadata,false);assert.equal(api.inspectLocalPhoto(new Uint8Array(await result.blob.arrayBuffer())).metadata,true);await validResult(result);
});
test('requested removal preserves a metadata-free original without encoding',async()=>{
 const f=fixture(),input=blob(),result=await f.preparePrivate(input);assert.equal(result.blob,input);assert.equal(result.removePersonalMetadata,true);assert.equal(f.calls.length,0);
});

for(const [w,h] of [[2000,2000],[2000,1],[1,2000]])test('exact compatible side limits '+w+'x'+h+' preserve bytes',async()=>{
 const input=blob(jpeg(w,h)),f=fixture(),result=await f.prepare(input);assert.equal(result.blob,input);assert.equal(result.preserved,true);assert.equal(f.calls.length,0);});
for(const [w,h,expected] of [[1737,2560,{width:1357,height:2000}],[2001,1600,{width:2000,height:1599}],[1600,2001,{width:1599,height:2000}]])test('proportional adequacy '+w+'x'+h,async()=>{
 const f=fixture(),result=await f.prepare(blob(jpeg(w,h)));assert.deepEqual(result.preparedResolution,expected);assert.equal(result.processed,true);assert.ok(result.procedures.includes('resize'));await validResult(result);});
for(const size of [4000000,4000001])test('exact byte boundary '+size,async()=>{const input=blob(padded(size)),f=fixture(),result=await f.prepare(input);
 assert.equal(result.preserved,size===4000000);assert.ok(result.preparedSize<=4000000);assert.equal(f.calls.length===0,size===4000000);if(size>4000000)assert.ok(result.procedures.includes('compression'));});
test('source decompression bound is enforced before native decode',async()=>{let calls=0;const f=fixture({decode:async()=>{calls++;throw Error('Must not decode');}});
 await assert.rejects(f.prepare(blob(jpeg(10000,10000))),/limite seguro de decodificação/);assert.equal(calls,0);});

test('review reports metadata actually removed by resize even without an explicit privacy request',async()=>{const f=fixture(),result=await f.prepare(blob(addExif(jpeg(1737,2560),1)));assert.ok(result.procedures.includes('resize'));assert.ok(result.procedures.includes('metadata'));assert.equal(api.inspectLocalPhoto(new Uint8Array(await result.blob.arrayBuffer())).metadata,false);});
