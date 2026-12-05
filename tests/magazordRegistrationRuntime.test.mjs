import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { mkdtemp, writeFile, readFile, readdir, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, dirname, relative, extname } from 'node:path';
import { spawnSync } from 'node:child_process';

// TypeScript emits each module separately. No bundler, loader, extension rewrite or resolver shim.
test('server-side ESM graph resolves and registration/media handlers initialize without bundling', async () => {
  const root=process.cwd(),sources=new Map(),imports=[];
  async function visit(file) {
    if(sources.has(file))return;
    const emitted=ts.transpileModule(await readFile(file,'utf8'),{fileName:file,
      compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
    sources.set(file,emitted);
    const ast=ts.createSourceFile(file,emitted,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS),specifiers=[];
    function scan(node){
      const literal=(ts.isImportDeclaration(node)||ts.isExportDeclaration(node))?node.moduleSpecifier
        :ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword?node.arguments[0]:undefined;
      if(literal&&ts.isStringLiteral(literal)&&literal.text.startsWith('.'))specifiers.push(literal.text);
      ts.forEachChild(node,scan);
    }
    scan(ast);
    for(const specifier of specifiers){
      const target=resolve(dirname(file),specifier),source=target.endsWith('.js')?target.slice(0,-3)+'.ts':target+'.ts';
      assert.ok(relative(root,source)&&!relative(root,source).startsWith('..'),'Import outside workspace');
      imports.push({file:relative(root,file),specifier,source});await visit(source);
    }
  }
  async function entries(dir){const result=[];for(const entry of await readdir(dir,{withFileTypes:true})){
    const file=join(dir,entry.name);if(entry.isDirectory())result.push(...await entries(file));else if(entry.name.endsWith('.ts'))result.push(file);
  }return result;}
  const entrypoints=await entries(join(root,'api'));for(const entry of entrypoints)await visit(entry);
  const directory=await mkdtemp(join(tmpdir(),'isbn-magazord-runtime-'));
  try{
    for(const [source,emitted] of sources){const target=join(directory,relative(root,source).replace(/\.ts$/,'.js'));
      await mkdir(dirname(target),{recursive:true});await writeFile(target,emitted);}
    await writeFile(join(directory,'package.json'),'{"type":"module"}');
    // This module exists even in the failing baseline: the unresolved specifier omits .js.
    assert.ok(sources.has(join(root,'shared','localPhotoTransport.ts')));
    await readFile(join(directory,'shared','localPhotoTransport.js'));
    await writeFile(join(directory,'check.mjs'),`
      import assert from 'node:assert/strict';
      let calls=0;const forbidden=async()=>{calls++;throw Error('Network forbidden in runtime smoke test');};globalThis.fetch=forbidden;
      const {default:registration}=await import('./api/magazord/registration.js');
      const {default:dispatcher}=await import('./api/magazord/price.js');
      assert.equal(typeof registration.fetch,'function');assert.equal(typeof dispatcher.fetch,'function');
      const registrationGet=await registration.fetch(new Request('https://isbn.invalid/api/magazord/registration'));
      const mediaGet=await dispatcher.fetch(new Request('https://isbn.invalid/api/magazord/price?media=1'));
      assert.equal(registrationGet.status,405);assert.equal(mediaGet.status,400);
      const {createMagazordRegistrationFunction}=await import('./server/magazordRegistration.js');
      const {createMagazordMediaFunction}=await import('./server/magazordMedia.js');
      const env={MAGAZORD_BASE_URL:'https://homologacaosilveiralab.painel.magazord.com.br/api',MAGAZORD_API_USER:'fixture',MAGAZORD_API_PASSWORD:'fixture',MAGAZORD_STORE_ID:'22222222-2222-4222-8222-222222222222'};
      const request=url=>new Request(url,{method:'POST',headers:{'content-type':'application/json','x-isbn-store-id':env.MAGAZORD_STORE_ID},body:JSON.stringify({action:'preview'})});
      const registrationPost=await createMagazordRegistrationFunction({env,fetcher:forbidden,logDiagnostic(){}})(request('https://isbn.invalid/api/magazord/registration'));
      const mediaPost=await createMagazordMediaFunction({env,fetcher:forbidden,logger(){}})(request('https://isbn.invalid/api/magazord/price?media=1'));
      assert.equal(registrationPost.status,401);assert.equal(mediaPost.status,401);assert.equal(calls,0);
      console.log(JSON.stringify({runtime:process.version,registrationGet:registrationGet.status,mediaGet:mediaGet.status,registrationPost:registrationPost.status,mediaPost:mediaPost.status,networkCalls:calls}));
    `);
    const result=spawnSync(process.execPath,[join(directory,'check.mjs')],{encoding:'utf8',timeout:15000});
    assert.equal(result.status,0,result.stderr||result.error?.message);
    for(const edge of imports)assert.equal(extname(edge.specifier),'.js',edge.file+': '+edge.specifier);
    console.log(JSON.stringify({entrypoints:entrypoints.length,modules:sources.size,relativeImports:imports.length,unbundled:true}));
    console.log(result.stdout.trim());
  }finally{
    // Delete only the fresh, verified test directory, never a computed workspace directory.
    assert.equal(dirname(resolve(directory)),resolve(tmpdir()));assert.ok(directory.startsWith(join(tmpdir(),'isbn-magazord-runtime-')));
    await rm(directory,{recursive:true,force:true});
  }
});
