import "server-only";
import { localPrototypeEnvironment } from "@/lib/orders/environment";

export function localDeliveryEnabled() {
  return process.env.TLC_DELIVERY_SIMULATION === "local" && Boolean(localPrototypeEnvironment(process.env));
}
