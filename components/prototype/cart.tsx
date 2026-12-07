"use client";

import Link from "next/link";
import {useRouter} from "next/navigation";
import {useEffect,useState} from "react";
import {reviewPrototypeCart,submitPrototypeOrder} from "@/app/(site)/(member)/merchandise/actions";
import {actionStyle} from "./frame";
import {clearSubmission,readCart,saveCart,submissionKey} from "./storage";
import {maxVariantQuantity,reviewError,usd,type CartLine} from "@/lib/orders/rules";

import { destinations } from "@/lib/delivery/policy";

type ReviewQuote = NonNullable<Awaited<ReturnType<typeof reviewPrototypeCart>>["quote"]>;
type Label = {variantId:string;title:string;label:string};
export function PrototypeCart({member,labels,review,deliveryEnabled=false}: {member:string;labels:Label[];review:boolean;deliveryEnabled?:boolean}) {
  const router = useRouter();
  const [lines,setLines] = useState<CartLine[]>([]);
  const [quote,setQuote] = useState<ReviewQuote>();
  const [destination,setDestination] = useState("");
  const [revision,setRevision] = useState(0);
  const [error,setError] = useState("");
  const [ready,setReady] = useState(false);
  const [saving,setSaving] = useState(false);

  useEffect(()=>{
    let active=true;
    const current=readCart(member);
    setLines(current);
    if (!review || !current.length) setReady(true);
    else void reviewPrototypeCart(current,destination || undefined).then(result=>{
      if (!active) return;
      if (result.quote) setQuote(result.quote);
      else setError(result.error || "Review is unavailable.");
      setReady(true);
    }).catch(()=>{
      if (active) { setError("Review is unavailable."); setReady(true); }
    });
    return ()=>{active=false;};
  },[member,review,destination,revision]);

  function edit(next:CartLine[]) {
    saveCart(member,next);
    clearSubmission(member);
    setLines(next);
  }

  async function submit() {
    if (!quote || saving) return;
    setSaving(true);
    setError("");
    try {
      const result=await submitPrototypeOrder(lines,submissionKey(member,quote.fingerprint),quote.fingerprint,destination || undefined);
      if (!result.id) {
        setError(result.error || "Submission is unavailable.");
        if (result.error === reviewError) setQuote(undefined);
        return;
      }
      saveCart(member,[]);
      clearSubmission(member);
      router.push("/account/test-orders/"+result.id+"?confirmed=1");
    } catch {setError("Submission is unavailable. You can retry this test order.");}
    finally {setSaving(false);}
  }

  return <section className="max-w-3xl py-10">
    <h1 className="mb-6 font-serif text-4xl sm:text-5xl">{review ? "Review test order" : "Test cart"}</h1>
    {!ready && <p role="status">Loading test cart…</p>}
    {error && <p role="alert" className="mb-4 rounded border border-ink/20 bg-paper p-4">{error}</p>}
    {ready && !lines.length && <p>Your test cart is empty. <Link href="/merchandise" className="underline">Browse merchandise</Link></p>}
    {!review && lines.length > 0 && <>
      <ul className="divide-y divide-ink/15 rounded-lg border border-ink/10 bg-paper px-4 sm:px-6">
        {lines.map((line,index)=>{
          const label=labels.find(item=>item.variantId===line.variantId);
          return <li key={index} className="flex flex-wrap items-center gap-4 py-5">
            <div className="min-w-36 flex-1">
              <p className="font-serif text-xl">{label?.title ?? "Unknown product"}</p>
              <p className="text-sm">{label?.label}</p>
            </div>
            <div className="flex items-center gap-2 font-ui text-sm">
              <label htmlFor={`cart-quantity-${index}`}>Quantity</label>
              <select id={`cart-quantity-${index}`} className="min-h-10 rounded border border-ink/25 bg-white px-2" value={line.quantity}
                onChange={event=>edit(lines.map((item,i)=>i===index?{...item,quantity:Number(event.target.value)}:item))}>
                {Array.from({length:maxVariantQuantity},(_,i)=><option key={i+1}>{i+1}</option>)}
              </select>
            </div>
            <button type="button" className="min-h-10 text-sm font-semibold underline" onClick={()=>edit(lines.filter((_,i)=>i!==index))}>Remove</button>
          </li>;
        })}
      </ul>
      <Link className={`${actionStyle} mt-5`} href="/merchandise/review">Review test order</Link>
    </>}
    {review && deliveryEnabled && lines.length > 0 && <div className="mb-5 rounded-lg bg-paper p-4">
      <label className="grid gap-2 font-semibold">Local delivery simulation
        <select className="min-h-11 rounded border border-ink/20 px-3" value={destination} disabled={saving}
          onChange={event=>{setQuote(undefined);setError("");setReady(false);setDestination(event.target.value);}}>
          <option value="">No simulated delivery</option>
          {destinations.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      {quote?.delivery && <p role="status" className="mt-2">Eligible for local simulation.</p>}
    </div>}
    {review && quote && <>
      <ul className="divide-y divide-ink/15 rounded-lg border border-ink/10 bg-paper px-4 sm:px-6">
        {quote.lines.map(line=><li key={line.variantId} className="flex items-baseline justify-between gap-3 py-5">
          <div><p className="font-serif text-xl">{line.title}</p><p className="text-sm">{line.label} × {line.quantity}</p></div>
          <span>{usd(line.quantity*line.unitMinor)}</span>
        </li>)}
        <li className="flex items-baseline justify-between gap-3 py-5 font-semibold"><span>{quote.delivery ? "Merchandise subtotal" : "Test total"}</span><span>{usd(quote.totalMinor)}</span></li>
      </ul>
      {quote.delivery && <div className="grid gap-2 rounded-lg bg-paper p-4">
        <p>Simulated fee {usd(quote.delivery.feeMinor)}</p>
        <p className="font-semibold">Simulated total {usd(quote.totalMinor + quote.delivery.feeMinor)}</p>
      </div>}
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <button className={actionStyle} type="button" disabled={saving} onClick={()=>void submit()}>{saving ? "Submitting…" : "Submit test order"}</button>
        <Link className="underline" href="/merchandise/cart">Edit cart</Link>
      </div>
    </>}
    {review && ready && !quote && lines.length > 0 && <div className="flex gap-4">
      <button className="underline" onClick={()=>{setError("");setReady(false);setRevision(value=>value+1);}}>Review again</button>
      <Link className="underline" href="/merchandise/cart">Return to cart</Link>
    </div>}
  </section>;
}
