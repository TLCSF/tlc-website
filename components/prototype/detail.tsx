"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { actionStyle } from "./frame";
import { usd, maxVariantQuantity, maxOrderQuantity, type CartLine } from "@/lib/orders/rules";
import { readCart, saveCart } from "./storage";

type Offer = {id: string; label: string; available: boolean; price?: {amountMinor: number}};

export function PrototypeDetail({ member, productId, images, offers }: {
  member: string; productId: string; images: {url:string;alt:string}[]; offers: Offer[];
}) {
  const [photo,setPhoto] = useState(0);
  const [variant,setVariant] = useState(offers[0]?.id ?? "");
  const [quantity,setQuantity] = useState(1);
  const [message,setMessage] = useState("");
  const option = offers.find(item => item.id === variant);
  const canAdd = Boolean(option?.available && option.price);
  function add() {
    if (!canAdd) return;
    const current = readCart(member);
    const previous = current.find(item => item.variantId === variant)?.quantity ?? 0;
    const total = current.reduce((sum,item)=>sum+item.quantity,0);
    if (previous + quantity > maxVariantQuantity || total + quantity > maxOrderQuantity) {
      setMessage("Quantity limit reached. Edit your cart to continue.");
      return;
    }
    const item: CartLine = {productId, variantId: variant, quantity: previous + quantity};
    saveCart(member,[...current.filter(line=>line.variantId!==variant), item]);
    setMessage("Added to your test cart.");
  }
  return (
    <div className="grid gap-7 sm:gap-10 lg:grid-cols-2">
      <section aria-label="Product gallery">
        <div className="relative aspect-[4/3] overflow-hidden rounded-lg border border-ink/10 bg-paper">
          <Image src={images[photo].url} alt={images[photo].alt} unoptimized fill className="object-contain" />
        </div>
        {images.length > 1 && <div className="mt-3 flex gap-2">
          {images.map((image,i) => <button key={image.url} type="button" aria-pressed={i===photo} aria-label={image.alt} onClick={()=>setPhoto(i)}
            className="relative h-16 w-20 overflow-hidden rounded border border-ink/30 aria-pressed:border-2 aria-pressed:border-moss">
            <Image src={image.url} alt="" unoptimized fill className="object-contain" />
          </button>)}
        </div>}
      </section>
      <section aria-label="Product options" className="rounded-lg border border-ink/10 bg-paper p-5 sm:p-7">
        <p className="mb-5 font-serif text-3xl">{option?.price ? usd(option.price.amountMinor) : ""}</p>
        <label htmlFor="prototype-variant" className="block font-ui text-sm font-semibold">Variant</label>
        <select id="prototype-variant" value={variant} onChange={event=>setVariant(event.target.value)} className="mt-2 min-h-11 w-full rounded border border-ink/25 bg-white px-3">
          {offers.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
        <label htmlFor="prototype-quantity" className="mt-4 block font-ui text-sm font-semibold">Quantity</label>
        <select id="prototype-quantity" value={quantity} disabled={!canAdd} onChange={event=>setQuantity(Number(event.target.value))} className="mt-2 min-h-11 w-full rounded border border-ink/25 bg-white px-3 disabled:opacity-60">
          {Array.from({length:maxVariantQuantity},(_,i)=><option key={i+1}>{i+1}</option>)}
        </select>
        <div className="mt-5 flex flex-wrap items-center gap-4">
          <button className={actionStyle} type="button" disabled={!canAdd} onClick={add}>{canAdd ? "Add to test cart" : "Unavailable"}</button>
          <Link href="/merchandise/cart" className="font-ui font-semibold underline">View cart</Link>
        </div>
        <p role="status" className="mt-3 font-ui text-sm">{message}</p>
      </section>
    </div>
  );
}
