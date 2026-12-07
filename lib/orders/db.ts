import "server-only";
import { spawn } from "node:child_process";
import { localPrototypeEnvironment } from "./environment";
import type { Receipt, ReceiptLine } from "./rules";

const literal = (value: string) => "'" + value.replaceAll("'", "''") + "'";
const json = (value: unknown) => `convert_from(decode('${Buffer.from(JSON.stringify(value)).toString("base64")}', 'base64'), 'UTF8')::jsonb`;

async function query<T>(sql: string, staffRead = false): Promise<T> {
  const env = localPrototypeEnvironment(process.env);
  if (!env) throw new Error("Prototype database is disabled.");
  return new Promise((resolve, reject) => {
    const child = spawn(env.psql, ["-X", "-qAt", "-w", "-v", "ON_ERROR_STOP=1",
      "-h", env.socket, "-p", env.port,
      ...(staffRead ? ["-U", "prototype_staff_app"] : ["-U", "prototype_app"]), "-d", "tlc_prototype"], {
      env: { NODE_ENV: process.env.NODE_ENV, PATH: process.env.PATH, PGCONNECT_TIMEOUT: "3", PGOPTIONS: "-c statement_timeout=5000" },
      stdio: ["pipe","pipe","pipe"], timeout: 9000
    });
    let output = "";
    let issue = "";
    child.stdout.on("data", (data) => { output += data; });
    child.stderr.on("data", (data) => { issue += data; });
    child.once("error", reject);
    child.stdin.on("error", reject);
    child.once("close", (code) => {
      if (code !== 0) {
        reject(new Error(issue.includes("Prototype request conflict") ? "This submission key was already used." :
          "The test order database is unavailable."));
        return;
      }
      try { resolve(JSON.parse(output) as T); } catch { reject(new Error("Invalid prototype database result.")); }
    });
    child.stdin.end(sql);
  });
}

function ownerQuery<T>(member: string, select: string) {
  return query<T>(`begin read only;
set local role authenticated;
set local request.jwt.claim.sub = ${literal(member)};
${select}
commit;`);
}

export function orderByKey(member: string, key: string) {
  return ownerQuery<{id: string; hash: string} | null>(member,
    `select coalesce((select json_build_object('id',id,'hash',request_hash)
     from public.prototype_orders where request_key = ${literal(key)}::uuid), 'null'::json);`);
}

export function recordOrder(member: string, key: string, hash: string, lines: ReceiptLine[]) {
  return query<string>(`select to_json(prototype_private.record_order(
    ${literal(member)}::uuid, ${literal(key)}::uuid, ${literal(hash)}, ${json(lines)}));`);
}

export function getOrders(member: string, id?: string) {
  const byId = id ? `where o.id = ${literal(id)}::uuid` : "";
  return ownerQuery<Receipt[]>(member, `
    select coalesce(json_agg(row), '[]'::json) from (
      select o.id, o.created_at "createdAt", o.total_minor "totalMinor", o.currency,
        (select json_agg(json_build_object('productId',l.product_id,'variantId',l.variant_id,'title',l.title,
          'label',l.variant_label,'quantity',l.quantity,'unitMinor',l.unit_minor) order by l.line_number)
         from public.prototype_order_lines l where l.order_id = o.id) lines
      from public.prototype_orders o ${byId} order by o.created_at desc limit 50
    ) row;`);
}

type StaffOperation = "permissions" | "orders.list" | "orders.detail" | "activity.list";

export function readPrototypeStaff<T>(actor: string, operation: StaffOperation, reference?: string, offset = 0) {
  return query<T | null>(`select coalesce(prototype_private.staff_read(
    ${literal(actor)}::uuid, ${literal(operation)}, ${reference ? literal(reference) : "null"}::uuid,
    ${literal(String(offset))}::integer), 'null'::jsonb);`, true);
}

export function recordDeliveryOrder(member: string, key: string, hash: string, lines: ReceiptLine[],
  destination: { destination: string; policy: string; feeMinor: number }) {
  return query<string>(`select to_json(prototype_private.record_delivery(
    ${literal(member)}::uuid, ${literal(key)}::uuid, ${literal(hash)}, ${json(lines)},
    ${literal(destination.destination)}, ${literal(destination.policy)}, ${Number(destination.feeMinor)}));`);
}

export function getOwnerDelivery<T>(actor: string, reference: string) {
  return query<T | null>(`select coalesce(prototype_private.owner_delivery(
    ${literal(actor)}::uuid, ${literal(reference)}::uuid), 'null'::jsonb);`);
}

export function staffDelivery<T>(actor: string, operation: "permissions" | "list" | "detail" | "advance" | "retry",
  options: { id?: string; offset?: number; attempt?: string; expected?: string; next?: string } = {}) {
  const nullable = (value?: string) => value === undefined ? "null" : literal(value);
  return query<T | null>(`select coalesce(prototype_private.staff_delivery(
    ${literal(actor)}::uuid, ${literal(operation)}, ${nullable(options.id)}::uuid, ${Number(options.offset ?? 0)},
    ${nullable(options.attempt)}::uuid, ${nullable(options.expected)}, ${nullable(options.next)}), 'null'::jsonb);`, true);
}
