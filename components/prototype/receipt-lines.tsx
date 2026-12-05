import { usd } from "@/lib/orders/rules";

type Line = { key: string; title: string; label: string; quantity: number; unitMinor: number };

export function ReceiptLines({ lines, totalMinor }: { lines: Line[]; totalMinor: number }) {
  return <ul className="max-w-3xl divide-y divide-ink/15 rounded-lg border border-ink/10 bg-paper px-5">
    {lines.map(line => <li key={line.key} className="flex flex-wrap justify-between gap-3 py-5">
      <div>
        <p className="font-serif text-xl">{line.title}</p>
        <p className="text-sm">{line.label} × {line.quantity} · {usd(line.unitMinor)} each</p>
      </div>
      <span>{usd(line.quantity * line.unitMinor)}</span>
    </li>)}
    <li className="flex justify-between py-5 font-semibold"><span>Test total</span><span>{usd(totalMinor)}</span></li>
  </ul>;
}
