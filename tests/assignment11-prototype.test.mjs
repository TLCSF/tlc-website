import assert from "node:assert/strict";
import test from "node:test";
import { localPrototypeEnvironment, isPrototypeIdentity } from "../lib/orders/environment.ts";
import { fixtureCatalog, notebookId, toteId } from "../lib/orders/fixtures.ts";
import { parseCart, quoteCart } from "../lib/orders/quote.ts";

const line = {productId:notebookId, variantId:notebookId+":grid", quantity:2};
const local = {
  TLC_ORDER_PROTOTYPE:"local", NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:4000",
  TLC_PROTOTYPE_PG_SOCKET:"/tmp/tlc-a11-test/socket", TLC_PROTOTYPE_PG_PORT:"50432",
  TLC_PROTOTYPE_PSQL:"/opt/homebrew/opt/libpq/bin/psql"
};

test("local environment and synthetic UUID/email pair are required",()=>{
  assert.ok(localPrototypeEnvironment(local));
  for (const bad of [
    {TLC_ORDER_PROTOTYPE:undefined},{VERCEL:"1"},{VERCEL_URL:"example.com"},{VERCEL_ENV:"preview"},
    {NEXT_PUBLIC_SUPABASE_URL:"https://aqjtkfailcpopclublje.supabase.co"},
    {NEXT_PUBLIC_SUPABASE_URL:"http://localhost:4000/path"},
    {TLC_PROTOTYPE_PG_SOCKET:"host=.supabase.co"}, {TLC_PROTOTYPE_PG_PORT:"99999"}
  ]) assert.equal(localPrototypeEnvironment({...local,...bad}),null);
  assert.ok(isPrototypeIdentity("00000000-0000-4000-8000-000000000002","tlc-staging-a07-active@example.invalid"));
  assert.equal(isPrototypeIdentity("00000000-0000-4000-8000-000000000005","tlc-staging-a07-active@example.invalid"),false);
});

test("quote uses stable identity, currency and server price",()=>{
  const quote=quoteCart(parseCart([line]));
  assert.equal(quote.totalMinor,1200);
  assert.equal(quote.currency,"USD");
  assert.equal(quote.lines[0].unitMinor,600);
  const changed=fixtureCatalog();
  changed[0].offers[0].price.amountMinor=725;
  const updated=quoteCart(parseCart([line]),changed);
  assert.equal(updated.totalMinor,1450);
  assert.notEqual(updated.fingerprint,quote.fingerprint);
  changed[0].offers[0].available=false;
  assert.throws(()=>quoteCart(parseCart([line]),changed),/changed/);
});

test("reject forged price, invalid quantities, duplicates, hidden and mismatched variants",()=>{
  for (const quantity of [-1,0,6,1.1,"2",null]) assert.throws(()=>parseCart([{...line,quantity}]));
  assert.throws(()=>parseCart([{...line,price:0}]));
  assert.throws(()=>parseCart([line,line]));
  assert.throws(()=>parseCart([{...line,productId:"tlcStagingFixture.hidden"}]));
  assert.throws(()=>quoteCart(parseCart([{...line,variantId:toteId+":blue"}])));
  assert.throws(()=>quoteCart(parseCart([{...line,productId:toteId,variantId:toteId+":blue"}])));
  assert.throws(()=>parseCart([0,1,2].map(i=>({...line,variantId:notebookId+":"+i,quantity:4}))),/ten units/);
});
