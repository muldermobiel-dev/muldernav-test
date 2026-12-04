const {test,before,after}=require('node:test');const assert=require('node:assert/strict');
const {spawn,spawnSync}=require('node:child_process');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
const PHP=process.env.MULDERNAV_PHP_BIN||'php',phpArgs=process.env.MULDERNAV_PHP_INI?['-c',process.env.MULDERNAV_PHP_INI]:[],available=spawnSync(PHP,[...phpArgs,'-v']).status===0;
let directory,server,base,setupCookie,csrf,adminCookie;const key='muldernav-test-installation-key-123456',password='Test-password-2026';
before(async()=>{
 if(!available)return;directory=fs.mkdtempSync(path.join(os.tmpdir(),'muldernav-http-'));const built=spawnSync(process.execPath,['scripts/prepare-hosting.js',directory],{encoding:'utf8'});assert.equal(built.status,0,built.stderr);
 const port=34000+Math.floor(Math.random()*8000);base='http://127.0.0.1:'+port;
 fs.writeFileSync(path.join(directory,'private/config.php'),'<?php return '+`['origin'=>'${base}','database'=>['dsn'=>'sqlite:${directory}/private/test.sqlite'],'cache_directory'=>'${directory}/private/cache','install_key'=>'${key}','development'=>true,'valhalla_url'=>'https://router.invalid'];`);
 server=spawn(PHP,[...phpArgs,'-S','127.0.0.1:'+port,'-t',path.join(directory,'public_html'),path.resolve('tests/php-http-router.php')],{stdio:['ignore','ignore','pipe']});
 for(let i=0;i<80;i++){try{const response=await fetch(base+'/install.php');if(response.ok){setupCookie=response.headers.get('set-cookie').split(';')[0];const html=await response.text();csrf=html.match(/name="csrf" value="([a-f0-9]+)"/)[1];return;}}catch{}await new Promise(r=>setTimeout(r,50));}assert.fail('PHP test server did not start.');
});
after(()=>{server?.kill();if(directory)fs.rmSync(directory,{recursive:true,force:true});});
async function api(route,body,cookie=adminCookie,headers={}){const response=await fetch(base+'/api/index.php?route='+encodeURIComponent(route),{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')};}
test('PHP installer protects first administrator creation and disables further setup',{skip:!available},async()=>{
 const bad=await fetch(base+'/install.php',{method:'POST',headers:{Cookie:setupCookie,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({csrf:'invalid',install_key:key,name:'Admin',email:'admin@example.test',password})});assert.match(await bad.text(),/installatiepagina opnieuw/);
 const response=await fetch(base+'/install.php',{method:'POST',headers:{Cookie:setupCookie,'Content-Type':'application/x-www-form-urlencoded',Origin:base},body:new URLSearchParams({csrf,install_key:key,name:'Admin',email:'admin@example.test',password})});assert.match(await response.text(),/Installatie afgerond/);
 const health=await api('health');assert.equal(health.status,200);assert.equal(health.data.runtime,'php');assert.equal(health.data.database,true);
 const login=await api('login',{email:'admin@example.test',password});assert.equal(login.status,200);assert.equal(login.data.role,'admin');assert.ok(login.cookie.includes('HttpOnly'));assert.ok(login.cookie.includes('SameSite=Strict'));adminCookie=login.cookie.split(';')[0];
 await new Promise(resolve=>setTimeout(resolve,2100));const page=await fetch(base+'/install.php');const token=(await page.text()).match(/name="csrf" value="([a-f0-9]+)"/)[1];const repeat=await fetch(base+'/install.php',{method:'POST',headers:{Cookie:page.headers.get('set-cookie').split(';')[0],'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({csrf:token,install_key:key,name:'Other',email:'other@example.test',password})});assert.match(await repeat.text(),/installatie is al afgerond/);
});
test('PHP front controller preserves sessions and account-owned receipts without URL rewriting',{skip:!available},async()=>{
 assert.equal((await api('me')).data.email,'admin@example.test');const id='33333333-3333-4333-8333-333333333333';
 const body={id,date:'2026-12-04',amountCents:1234,vendor:'Tankstation',category:'fuel',receipt:'data:image/png;base64,AAAA'};assert.equal((await api('mobility/expense',body)).status,200);assert.equal((await api('mobility/expense',body)).status,200);assert.equal((await api('mobility/expenses')).data.length,1);
 const other=await api('register',{name:'Other',email:'other@example.test',password});assert.equal(other.status,200);const cookie=other.cookie.split(';')[0];assert.deepEqual((await api('mobility/expenses',undefined,cookie)).data,[]);
 const cross=await fetch(base+'/api/index.php?route=mobility%2Fexpense&id='+id,{headers:{Cookie:cookie}});assert.equal(cross.status,404);
 assert.equal((await api('mobility/profile',{settings:{activeVehicleId:'truck',vehicles:[{id:'truck',type:'truck',name:'Truck',mass:40,height:4,avoid:['ferry']}]}})).status,200);assert.equal((await api('mobility/profile')).data.settings.vehicles[0].type,'truck');
 const denied=await api('mobility/profile',{settings:{theme:'mint'}},adminCookie,{Origin:'https://other.example'});assert.equal(denied.status,403);
 const migration=await api('migration-export',{target:base,password});assert.equal(migration.status,200);assert.equal(migration.data.state.users.length,2);assert.deepEqual(migration.data.state.sessions,[]);
 const index=await fetch(base+'/');assert.match(await index.text(),/hosting-runtime\.js/);
});
