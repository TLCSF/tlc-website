export function localPrototypeEnvironment(env: NodeJS.ProcessEnv) {
  if (env.TLC_ORDER_PROTOTYPE !== "local" || env.VERCEL || env.VERCEL_ENV || env.VERCEL_URL ||
    !/^http:\/\/(127\.0\.0\.1|localhost):[1-9][0-9]{0,4}$/.test(env.NEXT_PUBLIC_SUPABASE_URL ?? "")) {
    return null;
  }
  const socket = env.TLC_PROTOTYPE_PG_SOCKET;
  const port = env.TLC_PROTOTYPE_PG_PORT;
  const psql = env.TLC_PROTOTYPE_PSQL;
  if (!socket || !/^\/(private\/)?tmp\/tlc-a11-[a-zA-Z0-9_.-]+\/socket$/.test(socket) ||
    !port || !/^[1-9][0-9]{3,4}$/.test(port) || Number(port) > 65535 ||
    !psql || !/^\/[a-zA-Z0-9_./@-]+\/psql$/.test(psql)) return null;
  return { socket, port, psql };
}

export function isPrototypeIdentity(id: string, email: string) {
  const names = ["pending", "active", "legacy", "other", "staff", "suspended"];
  const position = names.findIndex(name => email === `tlc-staging-a07-${name}@example.invalid`);
  return position >= 0 && id === "00000000-0000-4000-8000-00000000000" + (position + 1);
}
