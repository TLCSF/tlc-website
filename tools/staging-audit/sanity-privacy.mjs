const api = "https://rlq7se1n.api.sanity.io/v2026-06-15";
export const fixtures = [
  "tlcStagingFixture.notebook", "tlcStagingFixture.tote", "tlcStagingFixture.hidden"
];

export function isVerifiedPrivateAcl(meta) {
  return meta?.projectId === "rlq7se1n" && meta?.dataset === "staging" && meta?.aclMode === "private";
}

export function hasPrivateAnonymousEvidence(acl, query, count, doc) {
  return isVerifiedPrivateAcl(acl) && query.outcome === "success" && query.ids.length === 0 &&
    count.outcome === "success" && count.count === 0 &&
    doc.outcome === "success" && doc.ids.length === 0 &&
    doc.omissionCount === fixtures.length &&
    JSON.stringify(doc.permissionOmissions) === JSON.stringify([...fixtures].sort());
}

export async function sanityProbe(request, kind, token) {
  const url = new URL(kind === "doc" ? `${api}/data/doc/staging/${fixtures.join(",")}` :
    `${api}/data/query/staging`);
  if (kind === "count") url.searchParams.set("query", "count(*)");
  if (kind === "query") {
    url.searchParams.set("query", `*[_id in ${JSON.stringify(fixtures)}]{_id}`);
  }
  if (token !== undefined && (typeof token !== "string" || !token || /\s/.test(token))) {
    return { outcome: "invalid_credentials" };
  }
  let response;
  try {
    response = await request(url, token ? { headers: { Authorization: `Bearer ${token}` } } : {});
  } catch {
    return { outcome: "network_failure" };
  }
  let payload;
  try {
    if (!response.headers.get("content-type")?.includes("application/json")) return { outcome: "provider_failure" };
    payload = await response.json();
  } catch {
    return { outcome: response.status === 200 ? "malformed_response" : "provider_failure" };
  }
  if ([401, 403].includes(response.status)) {
    const error = payload?.error;
    const detail = typeof error === "string" ? error :
      [error?.type, error?.description, error?.message, payload?.message].join(" ");
    if (/unauthori[sz]ed|forbidden|permission|authenticat|access denied|invalid token/i.test(detail)) {
      if (!token) return { outcome: "authorization_denied" };
      return { outcome: response.status === 401 || /invalid token/i.test(detail)
        ? "invalid_credentials" : "viewer_permission_denied" };
    }
    return { outcome: "provider_failure" };
  }
  if (response.status !== 200 || payload?.error) return { outcome: "provider_failure" };
  if (kind === "count") {
    if (!Number.isSafeInteger(payload?.result) || payload.result < 0) return { outcome: "malformed_response" };
    return { outcome: "success", count: payload.result };
  }
  const rows = kind === "doc" ? payload?.documents : payload?.result;
  if (!Array.isArray(rows) || rows.some((row) => typeof row?._id !== "string")) {
    return { outcome: "malformed_response" };
  }
  const result = { outcome: "success", ids: rows.map(({ _id }) => _id).sort() };
  if (kind !== "doc") return result;
  const omitted = payload.omitted ?? [];
  if (!Array.isArray(omitted) || omitted.some((entry) => typeof entry?.id !== "string" ||
    !["permission", "existence"].includes(entry.reason))) return { outcome: "malformed_response" };
  return { ...result, permissionOmissions: omitted.filter(({ reason }) => reason === "permission")
    .map(({ id }) => id).sort(), omissionCount: omitted.length };
}
