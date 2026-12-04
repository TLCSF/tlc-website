import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, devices } from "../tools/staging-audit/node_modules/playwright/index.mjs";
import { openDatabase, openWebsite, profiles, sqlString } from "./assignment11-harness.mjs";

const artifactPath=process.env.TLC_PROTOTYPE_ARTIFACTS || "/tmp/tlc-a11-screenshots";
assert.match(artifactPath,/^\/(private\/)?tmp\/tlc-a11-[a-zA-Z0-9_.-]+$/);
const notebook="tlcStagingFixture.notebook";
const line={productId:notebook,variantId:notebook+":grid",title:"Grid Notebook",label:"Grid",quantity:2,unitMinor:600};
const hash="a".repeat(64);
const dashboard="/account/test-orders";
const denialRoutes=["/merchandise","/merchandise/cart","/merchandise/review",
  "/merchandise/tlc-staging-grid-notebook","/merchandise/image/notebook-cover"];

function assertPrivate(headers){
  const directives=(headers["cache-control"]||"").split(",").map(p=>p.trim());
  assert.ok(directives.includes("private")&&directives.includes("no-store"));
}
const db=await openDatabase();
let website,browser,gated;
try {
  function write(member,key,lines=[line],requestHash=hash,user="prototype_app"){
    return db.sql(`select prototype_private.record_order(${sqlString(member)},${sqlString(key)},
      ${sqlString(requestHash)},${sqlString(JSON.stringify(lines))});`,user);
  }
  function owned(who,query){
    return db.sql(`set role authenticated; set request.jwt.claim.sub=${sqlString(profiles[who].id)};
      ${query}`,"prototype_app");
  }
  const migration=await readFile("supabase/migrations/202612040001_local_prototype_orders.sql","utf8");
  await assert.rejects(db.sql(migration,"postgres","postgres"),/require the provisioned local/);
  const key=randomUUID();
  const [first,second]=await Promise.all([write(profiles.active.id,key),write(profiles.active.id,key)]);
  assert.ok(first && first===second,"Concurrent retries must return one receipt");
  assert.equal(await db.sql("select count(*) from public.prototype_orders"),"1");
  assert.equal(await db.sql("select count(*) from public.prototype_order_lines"),"1");
  assert.equal(await db.sql("select total_minor from public.prototype_orders"),"1200");
  await assert.rejects(write(profiles.active.id,key,[line],"b".repeat(64)),/request conflict/);
  await assert.rejects(write(profiles.active.id,randomUUID(),[line,line]),/duplicate key/);
  assert.equal(await db.sql("select count(*) from public.prototype_orders"),"1");
  assert.equal(await db.sql("select count(*) from public.prototype_order_lines"),"1");
  for(const who of ["pending","suspended"]){
    await assert.rejects(write(profiles[who].id,randomUUID()),/member denied/);
  }
  for(const fields of [{quantity:6},{unitMinor:-1},{productId:"tlcStagingFixture.tote"}]){
    await assert.rejects(write(profiles.active.id,randomUUID(),[{...line,...fields}]),/Invalid prototype line/);
  }
  for(const who of ["other","staff","pending","suspended"]){
    assert.equal(await owned(who,"select count(*) from public.prototype_orders"),"0");
    assert.equal(await owned(who,"select count(*) from public.prototype_order_lines"),"0");
  }
  assert.equal(await owned("active","select count(*) from public.prototype_order_lines"),"1");
  await db.sql(`update public.profiles set approval='suspended' where id=${sqlString(profiles.active.id)}`);
  assert.equal(await owned("active","select count(*) from public.prototype_orders"),"0");
  await assert.rejects(write(profiles.active.id,key),/member denied/);
  await db.sql(`update public.profiles set approval='approved' where id=${sqlString(profiles.active.id)}`);
  await assert.rejects(db.sql("set role anon; select * from public.prototype_orders"),/permission denied/);
  await assert.rejects(owned("active","update public.prototype_order_lines set unit_minor=1"),/permission denied/);
  await assert.rejects(owned("active",`select prototype_private.record_order(${sqlString(profiles.active.id)},${sqlString(randomUUID())},${sqlString(hash)},'[]')`),/permission denied/);
  await db.sql("delete from public.prototype_order_lines; delete from public.prototype_orders");
  console.log("PASS: native PostgreSQL authorization, ownership, replay, concurrent writes, immutable receipts and atomic rollback.");

  if(process.argv.includes("--database-only")){
    await db.file("supabase/rollback/202612040001_local_prototype_orders.sql");
    assert.equal(await db.sql("select to_regclass('public.prototype_orders') is null"),"t");
    console.log("PASS: local prototype migration rollback.");
  }else{
    gated=await openWebsite(db,{VERCEL:"1"});
    assert.equal((await fetch(gated.origin+"/merchandise")).status,404);
    await gated.close();
    gated=undefined;
    website=await openWebsite(db);
    const {origin}=website;
    for(const path of denialRoutes) assert.equal((await fetch(origin+path)).status,404);
    assert.equal((await fetch(origin+dashboard,{redirect:"manual"})).status,307);
    browser=await chromium.launch({channel:"chrome",headless:true});
    await mkdir(artifactPath,{recursive:true,mode:0o700});

    async function login(context,name){
      const page=await context.newPage();
      await page.goto(origin+"/login");
      await page.getByRole("button",{name:"I am 21 or older"}).click();
      await page.getByLabel("Email",{exact:true}).fill(profiles[name].email);
      await page.getByLabel("Password",{exact:true}).fill("fixture-only");
      const [response]=await Promise.all([
        page.waitForResponse(r=>r.url()===origin+"/auth/login"&&r.request().method()==="POST",{timeout:8000}),
        page.getByRole("button",{name:"Log in",exact:true}).click()
      ]);
      const target=new URL(response.headers().location ?? "/",origin);
      assert.equal(target.pathname,"/account",`Synthetic login returned ${response.status()} and ${target.searchParams.get("code") ?? "no code"}`);
      try { await page.waitForURL(u=>u.pathname==="/account",{timeout:8000}); }
      catch { assert.fail(`Synthetic login redirected to ${new URL(page.url()).pathname}; session cookie present: ${(await context.cookies(origin)).some(c=>c.name.startsWith("sb-"))}`); }
      return page;
    }
    function openContext(options){
      return browser.newContext(options).then(async context=>{
        await context.route("**/*",route=>new URL(route.request().url()).origin===origin ? route.continue():route.abort());
        return context;
      });
    }
    let receipt;
    for(const [mode,options,member] of [
      ["desktop",{viewport:{width:1440,height:1000}},"active"],
      ["mobile",devices["iPhone 13"],"legacy"]
    ]){
      const context=await openContext(options);
      try{
        const page=await login(context,member);
        const response=await page.goto(origin+"/merchandise");
        assert.equal(response.status(),200);
        assertPrivate(response.headers());
        assert.equal(await page.getByRole("heading",{name:"Stationery",exact:true}).count(),1);
        assert.equal(await page.getByRole("link",{name:"Stationery",exact:true}).count(),1);
        assert.equal(await page.locator("article").count(),2);
        assert.doesNotMatch(await page.content(),/Hidden Bookmark|TLC-A10-|SANITY_API_READ_TOKEN/);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        await page.locator("article img").first().evaluate(i=>i.decode());
        if(mode==="desktop") await page.screenshot({path:join(artifactPath,"desktop-merchandise.png"),fullPage:true});
        await page.getByRole("link",{name:/Canvas Tote/}).click();
        const unavailable=page.getByRole("button",{name:"Unavailable",exact:true});
        await unavailable.waitFor();
        assert.equal(await unavailable.isEnabled(),false);
        await page.getByLabel("Variant",{exact:true}).selectOption({label:"Blue"});
        assert.equal(await unavailable.isEnabled(),false);
        await page.goto(origin+"/merchandise/tlc-staging-grid-notebook");
        await page.getByRole("button",{name:"Synthetic notebook grid page",exact:true}).click();
        await page.getByRole("img",{name:"Synthetic notebook grid page",exact:true}).waitFor();
        if(mode==="mobile") await page.screenshot({path:join(artifactPath,"mobile-product.png"),fullPage:true});
        await page.getByLabel("Quantity",{exact:true}).selectOption("2");
        await page.getByRole("button",{name:"Add to test cart"}).click();
        await page.getByText("Added to your test cart.").waitFor();
        await page.getByRole("link",{name:"View cart"}).click();
        await page.getByRole("heading",{name:"Test cart",exact:true}).waitFor();
        await page.getByLabel("Quantity",{exact:true}).selectOption("3");
        await page.getByRole("button",{name:"Remove",exact:true}).click();
        await page.getByText("Your test cart is empty.",{exact:false}).waitFor();
        await page.goto(origin+"/merchandise/tlc-staging-grid-notebook");
        await page.getByLabel("Quantity",{exact:true}).selectOption("2");
        await page.getByRole("button",{name:"Add to test cart"}).click();
        await page.getByText("Added to your test cart.").waitFor();
        await page.getByRole("link",{name:"View cart"}).click();
        await page.getByRole("heading",{name:"Test cart",exact:true}).waitFor();
        await page.getByLabel("Quantity",{exact:true}).selectOption("3");
        await page.getByRole("link",{name:"Review test order"}).click();
        try { await page.getByText("$18.00",{exact:true}).first().waitFor({timeout:7000}); }
        catch {
          assert.fail("Prototype review did not show its expected total. " +
            (await page.locator("main").innerText()).replaceAll("\n"," ").slice(0,700));
        }
        await page.getByRole("button",{name:"Submit test order"}).click();
        await page.getByRole("heading",{name:"Test order recorded"}).waitFor();
        assert.match(page.url(),/\/account\/test-orders\/[a-f0-9-]+\?confirmed=1$/);
        const ownPath=new URL(page.url()).pathname;
        const raw=await context.request.get(origin+ownPath,{headers:{RSC:"1"}});
        assert.match(raw.headers()["content-type"],/text\/x-component/);
        assertPrivate(raw.headers());
        assert.doesNotMatch(await raw.text(),/Hidden Bookmark|TLC-A10-|SANITY_API_READ_TOKEN/);
        if(mode==="desktop") receipt=ownPath;
        if(mode==="mobile") await page.screenshot({path:join(artifactPath,"mobile-confirmation.png"),fullPage:true});
        await page.getByRole("link",{name:"View test order history"}).click();
        await page.getByRole("heading",{name:"Test orders",exact:true}).waitFor();
        const orderLink=page.getByRole("link",{name:/Test order [a-f0-9]{8}/});
        await orderLink.waitFor();
        assert.equal(await orderLink.count(),1);
      }finally{await context.close();}
    }

    for(const who of ["pending","other","staff","suspended"]){
      const context=await openContext({});
      try {
        const page=await login(context,who);
        const response=await page.goto(origin+receipt);
        assert.equal(response.status(),404);
        assert.doesNotMatch(await page.content(),/Grid Notebook|\$18\.00/);
        if(["pending","suspended"].includes(who)){
          assert.equal((await page.goto(origin+"/merchandise")).status(),404);
        }else{
          await page.goto(origin+dashboard);
          await page.getByText("No test orders yet.").waitFor();
        }
      }finally{await context.close();}
    }
    assert.equal(await db.sql("select count(*) from public.prototype_orders"),"2");
    console.log("PASS: desktop and mobile synthetic browse, gallery, cart, review, confirmation and private history.");
    console.log("PASS: hosted-mode fail-closed guard, anonymous and pending denial, cross-account/staff denial, and private HTML/RSC.");
    console.log("Screenshots:",artifactPath);
    await db.file("supabase/rollback/202612040001_local_prototype_orders.sql");
    assert.equal(await db.sql("select to_regclass('public.prototype_orders') is null"),"t");
    console.log("PASS: local prototype migration rollback.");
  }
}catch(err){
  if(website?.logs()) console.error(website.logs().slice(-3500));
  throw err;
}finally {
  await browser?.close();
  await gated?.close();
  await website?.close();
  await db.close();
}
