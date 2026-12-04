"use client";

import Link from "next/link";
import {useRouter} from "next/navigation";
import {useEffect,useState} from "react";
import {reviewPrototypeCart,submitPrototypeOrder} from "@/app/(site)/(member)/merchandise/actions";
import {actionStyle} from "./frame";
import {clearSubmission,readCart,saveCart,submissionKey} from "./storage";
import {maxVariantQuantity,reviewError,usd,type CartLine,type OrderQuote} from "@/lib/orders/rules";

type Label = {variantId:string;title:string;label:string};
export function PrototypeCart({member,labels,review}: {member:string;labels:Label[];review:boolean}) {
  const router = useRouter();
  const [lines,setLines] = useState<CartLine[]>([]);
  const [quote,setQuote] = useState<OrderQuote>();
  const [error,setError] = useState("");
  const [ready,setReady] = useState(false);
  const [saving,setSaving] = useState(false);

  useEffect(()=>{
    let active=true;
    const current=readCart(member);
    setLines(current);
    if (!review || !current.length) setReady(true);
    else void reviewPrototypeCart(current).then(result=>{
      if (!active) return;
      if (result.quote) setQuote(result.quote);
      else setError(result.error || "Review is unavailable.");
      setReady(true);
    }).catch(()=>{
      if (active) { setError("Review is unavailable."); setReady(true); }
    });
    return ()=>{active=false;};
  },[member,review]);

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
      const result=await submitPrototypeOrder(lines,submissionKey(member,quote.fingerprint),quote.fingerprint);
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
    {review && quote && <>
      <ul className="divide-y divide-ink/15 rounded-lg border border-ink/10 bg-paper px-4 sm:px-6">
        {quote.lines.map(line=><li key={line.variantId} className="flex items-baseline justify-between gap-3 py-5">
          <div><p className="font-serif text-xl">{line.title}</p><p className="text-sm">{line.label} × {line.quantity}</p></div>
          <span>{usd(line.quantity*line.unitMinor)}</span>
        </li>)}
        <li className="flex items-baseline justify-between gap-3 py-5 font-semibold"><span>Test total</span><span>{usd(quote.totalMinor)}</span></li>
      </ul>
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <button className={actionStyle} type="button" disabled={saving} onClick={()=>void submit()}>{saving ? "Submitting…" : "Submit test order"}</button>
        <Link className="underline" href="/merchandise/cart">Edit cart</Link>
      </div>
    </>}
    {review && ready && !quote && lines.length > 0 && <Link className="underline" href="/merchandise/cart">Return to cart</Link>}
  </section>;
}
