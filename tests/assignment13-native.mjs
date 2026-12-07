import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, devices } from "../tools/staging-audit/node_modules/playwright/index.mjs";

const toolkit = process.env.TLC_NATIVE_TOOLKIT;
assert.ok(toolkit && resolve(toolkit) === toolkit);
const { openDatabase, openWebsite, profiles, sqlString, fixturePassword } =
  await import(pathToFileURL(join(toolkit, "native-harness.mjs")).href);
const db = await openDatabase();
let browser, site, hosted;
const artifact = "/tmp/tlc-a13-simulation";
const route = "/admin/test-deliveries";
const review = "/merchandise/review";
const migration = "supabase/migrations/202612060001_local_delivery_simulation.sql";
const rollback = "supabase/rollback/202612060001_local_delivery_simulation.sql";
const owner = profiles.active.id;
const staff = profiles.staff.id;
const lines = [{ productId: "tlcStagingFixture.notebook", variantId: "tlcStagingFixture.notebook:grid",
  title: "Grid Notebook", label: "Grid", quantity: 2, unitMinor: 600 }];
const read = value => JSON.parse(value);
const sql = value => value === undefined ? "null" : sqlString(value);
const record = (key, who=owner, dest="demo-retry", fee=300) => db.sql(
  `select prototype_private.record_delivery('${who}','${key}','${"a".repeat(64)}',
    ${sql(JSON.stringify(lines))}::jsonb,${sql(dest)},'fictional-v1',${fee})`, "prototype_app");
const ownerView = (who,id) => db.sql(`select coalesce(prototype_private.owner_delivery('${who}','${id}'),'null'::jsonb)`, "prototype_app").then(read);
const staffCall = (op, id, key, expected, next, actor=staff) => db.sql(
  `select coalesce(prototype_private.staff_delivery('${actor}',${sql(op)},${sql(id)}::uuid,0,
    ${sql(key)}::uuid,${sql(expected)},${sql(next)}),'null'::jsonb)`, "prototype_staff_app").then(read);
const grants = (permission,actor=staff) => db.sql(`insert into prototype_private.delivery_grants values('${actor}',${sql(permission)})`);
const count = table => db.sql("select count(*) from " + table);

try {
  await db.file("supabase/migrations/202612040002_local_staff_operations.sql");
  await assert.rejects(db.sql(await readFile(migration,"utf8"),"postgres","postgres"), /provisioned local/);
  await db.file(migration);
  for (const name of ["deliveries","delivery_events","delivery_grants","delivery_access"]) {
    await assert.rejects(db.sql("set role authenticated; select * from prototype_private."+name), /permission denied/);
  }
  assert.equal((await db.restCall("rpc/staff_delivery","staff",{method:"POST",body:"{}"})).status,404);
  assert.equal((await db.restCall("rpc/owner_delivery","active",{method:"POST",body:"{}"})).status,404);

  // A failing event insert must roll the receipt and its delivery back together.
  await db.sql(`create function prototype_private.break_delivery_event() returns trigger language plpgsql
    as $$ begin raise exception 'Disposable event failure'; end $$;
    create trigger break_event before insert on prototype_private.delivery_events for each row
    execute function prototype_private.break_delivery_event()`);
  await assert.rejects(record(randomUUID()), /Disposable event failure/);
  assert.equal(await count("public.prototype_orders"),"0");
  assert.equal(await count("prototype_private.deliveries"),"0");
  await db.sql("drop trigger break_event on prototype_private.delivery_events; drop function prototype_private.break_delivery_event()");
  await assert.rejects(record(randomUUID(),owner,"demo-closed"), /Invalid delivery quote/);
  await assert.rejects(record(randomUUID(),owner,"demo-a",1), /Invalid delivery quote/);
  await assert.rejects(record(randomUUID(),profiles.pending.id), /member denied/);
  const key=randomUUID();
  const [first,replayed] = await Promise.all([record(key),record(key)]);
  assert.equal(first,replayed);
  assert.equal(await count("public.prototype_orders"),"1");
  assert.equal(await count("prototype_private.delivery_events"),"1");
  assert.equal(await db.sql("select total_minor from public.prototype_orders"),"1200");
  await assert.rejects(db.sql("update prototype_private.deliveries set fee_minor=301"), /immutable/);
  await assert.rejects(db.sql("delete from prototype_private.delivery_events"), /immutable/);
  assert.equal((await ownerView(owner,first)).feeMinor,300);
  for (const who of ["staff","other","pending","suspended"]) assert.equal(await ownerView(profiles[who].id,first),null);
  const ownerRows = await db.restCall("prototype_orders?select=id","active");
  assert.deepEqual(await ownerRows.json(),[{id:first}]);
  assert.deepEqual(await (await db.restCall("prototype_orders?select=id","staff")).json(),[]);
  console.log("PASS: transaction atomicity, parallel receipt replay, owner isolation, PostgREST grants, immutable merchandise total and fee/event guards");

  assert.equal(await staffCall("list"),null);
  await grants("test_deliveries.read");
  assert.equal((await staffCall("list")).length,1);
  assert.equal(await staffCall("advance",first,randomUUID(),"queued","failed"),null);
  await db.sql("delete from prototype_private.delivery_grants");
  await grants("test_deliveries.simulate");
  assert.equal(await staffCall("list"),null);
  assert.equal(await staffCall("advance",first,randomUUID(),"queued","in_progress"),null);
  await grants("test_deliveries.simulate",profiles.suspended.id);
  assert.equal(await staffCall("advance",first,randomUUID(),"queued","failed",profiles.suspended.id),null);
  const attempt=randomUUID();
  const concurrent=await Promise.all([staffCall("advance",first,attempt,"queued","failed"),
    staffCall("advance",first,attempt,"queued","failed")]);
  assert.deepEqual(concurrent,[{status:"failed"},{status:"failed"}]);
  assert.equal(await staffCall("retry",first,attempt,"failed","in_progress"),null);
  assert.equal(await count("prototype_private.delivery_events"),"2");
  await grants("test_deliveries.read");

  await db.sql(`create function prototype_private.break_delivery_audit() returns trigger language plpgsql
    as $$ begin raise exception 'Disposable audit failure'; end $$;
    create trigger break_audit before insert on prototype_private.delivery_access for each row
    execute function prototype_private.break_delivery_audit()`);
  await assert.rejects(staffCall("detail",first), /Disposable audit failure/);
  await assert.rejects(staffCall("retry",first,randomUUID(),"failed","in_progress"), /Disposable audit failure/);
  assert.equal((await ownerView(owner,first)).status,"failed");
  assert.equal(await count("prototype_private.delivery_events"),"2");
  await db.sql("drop trigger break_audit on prototype_private.delivery_access; drop function prototype_private.break_delivery_audit()");
  assert.deepEqual(await staffCall("retry",first,randomUUID(),"failed","in_progress"),{status:"in_progress"});
  const competing = await Promise.all([
    staffCall("advance",first,randomUUID(),"in_progress","completed"),
    staffCall("advance",first,randomUUID(),"in_progress","completed")
  ]);
  assert.equal(competing.filter(result=>result?.status === "completed").length,1);
  assert.equal(competing.filter(result=>result === null).length,1);
  assert.equal(await staffCall("advance",first,randomUUID(),"completed","completed"),null);
  console.log("PASS: independent grants, suspended denial, legal transitions, concurrent attempt deduplication, and audited fail-closed reads/writes");

  hosted=await openWebsite(db,{VERCEL:"1",TLC_DELIVERY_SIMULATION:"local"});
  assert.equal((await fetch(hosted.origin+route)).status,404);
  assert.equal((await fetch(hosted.origin+route+"/"+first)).status,404);
  await hosted.close();
  hosted=undefined;
  site=await openWebsite(db,{TLC_DELIVERY_SIMULATION:"local"});
  browser=await chromium.launch({channel:"chrome",headless:true});
  await mkdir(artifact,{recursive:true,mode:0o700});
  const origin=site.origin;
  async function login(role,options) {
    const context=await browser.newContext(options);
    await context.route("**/*",r=>new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
    const page=await context.newPage();
    await page.goto(origin+"/login");
    await page.getByRole("button",{name:"I am 21 or older"}).click();
    await page.getByLabel("Email",{exact:true}).fill(profiles[role].email);
    await page.getByLabel("Password",{exact:true}).fill(fixturePassword);
    await Promise.all([page.waitForURL(u=>u.pathname==="/account"),page.getByRole("button",{name:"Log in",exact:true}).click()]);
    return {context,page};
  }
  async function cache(context,path,marker){
    for(const headers of [{},{RSC:"1"}]){
      const res=await context.request.get(origin+path,{headers});
      assert.equal(res.status(),200);
      assert.match(res.headers()["cache-control"],/private.*no-store/);
      assert.ok((await res.text()).includes(marker));
    }
  }

  const desktop=await login("active",{viewport:{width:1440,height:900}});
  await desktop.page.goto(origin+"/merchandise/tlc-staging-grid-notebook");
  await desktop.page.getByRole("button",{name:/Add to/}).click();
  await desktop.page.goto(origin+review);
  const selector=desktop.page.getByRole("combobox",{name:"Local delivery simulation"});
  await selector.selectOption("demo-closed");
  await desktop.page.getByText("Delivery is unavailable for this test destination.",{exact:true}).waitFor();
  await selector.selectOption("demo-retry");
  await desktop.page.getByText("Simulated fee $3.00",{exact:true}).waitFor();
  await desktop.page.screenshot({path:join(artifact,"desktop-review.png"),fullPage:false});
  await desktop.page.getByRole("button",{name:"Submit test order"}).click();
  await desktop.page.waitForURL(u=>u.pathname.startsWith("/account/test-orders/"));
  const createdPath=new URL(desktop.page.url()).pathname;
  const created=createdPath.split("/").at(-1);
  await cache(desktop.context,createdPath,"Queued for simulation");
  assert.equal((await desktop.context.request.get(origin+route)).status(),404);

  const mobileOwner=await login("active",devices["iPhone 13"]);
  await mobileOwner.page.goto(origin+createdPath);
  await mobileOwner.page.getByRole("heading",{name:"Local delivery simulation"}).waitFor();
  assert.ok(await mobileOwner.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await mobileOwner.page.screenshot({path:join(artifact,"mobile-owner-receipt.png"),fullPage:false});
  await mobileOwner.context.close();

  const desktopStaff=await login("staff",{viewport:{width:1440,height:900}});
  await desktopStaff.page.goto(origin+route);
  await desktopStaff.page.getByRole("link",{name:"Open test delivery "+created}).waitFor();
  await desktopStaff.page.screenshot({path:join(artifact,"desktop-staff-list.png"),fullPage:false});
  await desktopStaff.context.close();

  const mobile=await login("staff",devices["iPhone 13"]);
  await mobile.page.goto(origin+route);
  await mobile.page.getByRole("textbox",{name:"Exact synthetic reference"}).fill(created);
  await mobile.page.getByRole("button",{name:"Find delivery"}).click();
  await mobile.page.getByRole("link",{name:"Open test delivery "+created}).click();
  await cache(mobile.context,route+"/"+created,"Queued for simulation");
  await mobile.page.getByRole("button",{name:"Advance simulation"}).click();
  await mobile.page.getByRole("button",{name:"Retry simulation"}).waitFor();
  assert.ok(await mobile.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await mobile.page.screenshot({path:join(artifact,"mobile-staff-delivery.png"),fullPage:false});
  await db.sql(`delete from prototype_private.delivery_grants where actor='${staff}' and permission='test_deliveries.simulate'`);
  await mobile.page.getByRole("button",{name:"Retry simulation"}).click();
  await mobile.page.getByRole("alert").waitFor();
  assert.equal((await ownerView(owner,created)).status,"failed");
  await db.sql(`delete from prototype_private.delivery_grants where actor='${staff}'`);
  assert.equal((await mobile.context.request.get(origin+route)).status(),404);
  await desktop.context.close();
  await mobile.context.close();
  console.log("PASS: desktop review and receipt, unavailable destination, mobile staff timeline, same-session revocation, private HTML/RSC");

  const receipts=await count("public.prototype_orders");
  await db.file(rollback);
  assert.equal(await db.sql("select to_regclass('prototype_private.deliveries') is null"),"t");
  assert.equal(await count("public.prototype_orders"),receipts);
  assert.equal(await db.sql(`select total_minor from public.prototype_orders where id='${first}'`),"1200");
  console.log("PASS: delivery rollback preserves existing owner receipts");
} finally {
  await browser?.close();
  await site?.close();
  await hosted?.close();
  await db.close();
}
