import assert from "node:assert/strict";
import { spawn, execFileSync, execFile } from "node:child_process";
import { once } from "node:events";
import { chmod, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { promisify } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";

const run = promisify(execFile);
const names = ["pending","active","legacy","other","staff","suspended"];
const roles = ["member_pending","member_active","member_active","member_active","staff","staff"];
const approvals = ["pending","approved","approved","approved","approved","suspended"];
const waivers = ["not_started","completed","legacy_verified","completed","completed","completed"];
export const profiles = Object.fromEntries(names.map((name,index)=>[name,{
  id:"00000000-0000-4000-8000-00000000000"+(index+1), email:`tlc-staging-a07-${name}@example.invalid`,
  role:roles[index], approval:approvals[index], waiver:waivers[index]
}]));
export const sqlString = (value) => "'" + value.replaceAll("'","''") + "'";

export async function openDatabase() {
  const bin = process.env.TLC_PROTOTYPE_PG_BIN;
  const psql = process.env.TLC_PROTOTYPE_PSQL;
  assert.ok(bin && psql,"Set TLC_PROTOTYPE_PG_BIN and TLC_PROTOTYPE_PSQL to local PostgreSQL binaries");
  const dir = await mkdtemp("/tmp/tlc-a11-run.");
  const socket = join(dir,"socket");
  await mkdir(socket,{mode:0o700});
  await chmod(dir,0o700);
  let postgres;
  let stopped;
  const port = "55432";
  const env = {PATH:process.env.PATH,PGCONNECT_TIMEOUT:"3",PGOPTIONS:"-c statement_timeout=9000"};
  const params = (database,user) => ["-X","-qAt","-w","-v","ON_ERROR_STOP=1","-h",socket,"-p",port,"-d",database,"-U",user];
  const sql = async (text,user="postgres",database="tlc_prototype") =>
    (await run(psql,[...params(database,user),"-c",text],{env})).stdout.trim();
  const read = (path) => readFile(path,"utf8");
  const file = async path => sql(await read(path));
  async function close() {
    if (postgres?.exitCode === null) { postgres.kill(); await stopped; }
    await rm(dir,{recursive:true,force:true});
  }
  try {
    execFileSync(join(bin,"initdb"),["-D",join(dir,"data"),"--auth=trust","--username=postgres","--no-locale","--encoding=UTF8"],
      {env,stdio:"pipe"});
    postgres = spawn(join(bin,"postgres"),["-D",join(dir,"data"),"-c","listen_addresses=",
      "-c","unix_socket_directories="+socket,"-c","unix_socket_permissions=0700","-p",port],
      {env,stdio:["ignore","ignore","pipe"]});
    stopped = once(postgres,"exit");
    let startError="";
    postgres.stderr.on("data",value=>{startError+=value});
    for(let n=0;;n++) {
      try { await sql("select 1","postgres","postgres");break; }
      catch { assert.ok(n<80 && postgres.exitCode===null,"Local PostgreSQL did not start: "+startError);await sleep(100); }
    }
    await sql("create database tlc_prototype","postgres","postgres");
    await sql(`create role anon nologin;
      create role authenticated nologin;
      create role service_role nologin bypassrls;
      create role prototype_app login noinherit;
      grant authenticated to prototype_app;
      create schema auth;
      create table auth.users(id uuid primary key,email text not null unique);
      create function auth.uid() returns uuid language sql stable as
        $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon, authenticated, service_role;
      alter database tlc_prototype set tlc.prototype_local = 'enabled';`);
    await file("supabase/schema.sql");
    await file("supabase/migrations/202608210001_add_legacy_verified_waiver.sql");
    await file("supabase/migrations/202612030001_harden_profile_access.sql");
    await file("supabase/staging/grants.sql");
    await file("supabase/tests/profile_access.sql");
    await file("supabase/migrations/202612040001_local_prototype_orders.sql");
    for (const p of Object.values(profiles)) {
      await sql(`insert into auth.users values (${sqlString(p.id)},${sqlString(p.email)});
        update public.profiles set role=${sqlString(p.role)},approval=${sqlString(p.approval)},
          waiver=${sqlString(p.waiver)} where id=${sqlString(p.id)};`);
    }
    return {sql,file,close,environment:{TLC_ORDER_PROTOTYPE:"local",TLC_PROTOTYPE_PG_SOCKET:socket,
      TLC_PROTOTYPE_PG_PORT:port,TLC_PROTOTYPE_PSQL:psql}};
  } catch (err) { await close(); throw err; }
}

const json=(res,status,data)=>{
  res.writeHead(status,{"Content-Type":"application/json"});
  res.end(JSON.stringify(data));
};
const jwtPart=data=>Buffer.from(JSON.stringify(data)).toString("base64url");
const now=()=>Math.floor(Date.now()/1000);
const user=(p)=>({id:p.id,email:p.email,aud:"authenticated",role:"authenticated",
  app_metadata:{},user_metadata:{},created_at:"2026-01-01T00:00:00Z"});
const session=p=>({access_token:[
  jwtPart({alg:"HS256",typ:"JWT"}),jwtPart({sub:p.id,exp:now()+3600,role:"authenticated"}),"local-fixture"
].join("."),refresh_token:p.id,expires_in:3600,expires_at:now()+3600,token_type:"bearer",user:user(p)});

async function listen(server) {
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  return server.address().port;
}

export async function openWebsite(db, overrides={}) {
  const auth=createServer(async (req,res)=>{
    const url=new URL(req.url,"http://127.0.0.1");
    try {
      if(url.pathname==="/auth/v1/logout") return res.writeHead(204).end();
      if(url.pathname==="/auth/v1/token" && req.method==="POST") {
        let content="";
        for await(const part of req) content+=part;
        const data=JSON.parse(content);
        const p=Object.values(profiles).find(x=>url.searchParams.get("grant_type")==="refresh_token" ?
          x.id===data.refresh_token : x.email===data.email && data.password==="fixture-only");
        return p?json(res,200,session(p)):json(res,400,{message:"Invalid login credentials"});
      }
      const part=req.headers.authorization?.split(".")[1];
      const id=part?JSON.parse(Buffer.from(part,"base64url")).sub:undefined;
      const p=Object.values(profiles).find(profile=>profile.id===id);
      if(!p) return json(res,401,{message:"Fixture session required"});
      if(url.pathname==="/auth/v1/user") return json(res,200,user(p));
      if(url.pathname==="/rest/v1/profiles" && url.searchParams.get("id")===`eq.${p.id}`) {
        const row=await db.sql(`select row_to_json(p) from (
          select id,email,role,approval,waiver from public.profiles where id=${sqlString(p.id)}
        ) p;`);
        return json(res,200,row?[JSON.parse(row)]:[]);
      }
      if(url.pathname==="/rest/v1/rpc/can_lookup_members"){
        return json(res,200,p.role==="staff"&&p.approval==="approved");
      }
      return json(res,404,{message:"Unexpected local fixture request"});
    } catch { return json(res,500,{message:"Local fixture failure"}); }
  });
  const authPort=await listen(auth);
  const probe=createServer();
  const port=await listen(probe);
  await new Promise(resolve=>probe.close(resolve));
  const origin=`http://localhost:${port}`;
  const next=spawn(process.execPath,["node_modules/next/dist/bin/next","start","--hostname","localhost","--port",String(port)],{
    env:{PATH:process.env.PATH,NEXT_TELEMETRY_DISABLED:"1",MENU_OPEN_FOR_CLIENT_REVIEW:"false",
      NEXT_PUBLIC_SUPABASE_URL:`http://127.0.0.1:${authPort}`,NEXT_PUBLIC_SUPABASE_ANON_KEY:"synthetic-key",
      ...db.environment,...overrides},
    stdio:["ignore","pipe","pipe"]
  });
  let logs="";
  next.stdout.resume();
  next.stderr.on("data",value=>{logs+=value});
  const stopped=once(next,"exit");
  async function close(){
    if(next.exitCode===null){next.kill();await stopped;}
    await new Promise(resolve=>auth.close(resolve));
  }
  try {
    for(let n=0;!await fetch(origin).then(r=>r.ok).catch(()=>false);n++){
      assert.ok(n<100 && next.exitCode===null,"Local Next.js did not start: "+logs);
      await sleep(100);
    }
    return {origin,close,logs:()=>logs};
  }catch(e){await close();throw e;}
}
