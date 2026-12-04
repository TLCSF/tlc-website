import assert from "node:assert/strict";
import test from "node:test";
import { fixtures, hasPrivateAnonymousEvidence, sanityProbe } from "./sanity-privacy.mjs";

const stub = (value, status = 200) => async () => Response.json(value, { status });

test("authorization errors remain distinct from successful empty results", async () => {
  for (const status of [401, 403]) {
    const deny = stub({ error: { description: "Insufficient permissions" } }, status);
    assert.equal((await sanityProbe(deny, "query")).outcome, "authorization_denied");
    assert.equal((await sanityProbe(deny, "doc", "fixture-token")).outcome,
      status === 401 ? "invalid_credentials" : "viewer_permission_denied");
  }
  assert.equal((await sanityProbe(stub({}, 403), "doc")).outcome, "provider_failure");
});

test("Sanity distinguishes successful access, provider errors and transport failures", async () => {
  assert.deepEqual(await sanityProbe(stub({ result: [] }), "query"), { outcome: "success", ids: [] });
  assert.deepEqual(await sanityProbe(stub({ documents: [{ _id: "fixture.id" }] }), "doc", "fixture-token"),
    { outcome: "success", ids: ["fixture.id"], permissionOmissions: [], omissionCount: 0 });
  for (const status of [302, 404, 429, 500]) {
    assert.equal((await sanityProbe(stub({}, status), "query")).outcome, "provider_failure");
  }
  assert.equal((await sanityProbe(async () => { throw new Error("timeout"); }, "query")).outcome, "network_failure");
  assert.equal((await sanityProbe(stub({ error: "bad response" }), "query")).outcome, "provider_failure");
  assert.equal((await sanityProbe(stub({}), "query", "")).outcome, "invalid_credentials");
});

test("private ACL, empty query, zero overall count and every permission omission are all required", async () => {
  const acl = { projectId: "rlq7se1n", dataset: "staging", aclMode: "private" };
  const query = await sanityProbe(stub({ result: [] }), "query");
  const count = await sanityProbe(stub({ result: 0 }), "count");
  const omitted = fixtures.map(id => ({ id, reason: "permission" }));
  const doc = await sanityProbe(stub({ documents: [], omitted }), "doc");
  assert.equal(hasPrivateAnonymousEvidence(acl, query, count, doc), true);
  for (const changed of [{ ...acl, aclMode: "public" }, { ...acl, dataset: "production" }, { ...acl, projectId: "other" }]) {
    assert.equal(hasPrivateAnonymousEvidence(changed, query, count, doc), false);
  }
  assert.equal(hasPrivateAnonymousEvidence(acl, query, { ...count, count: 1 }, doc), false);
  for (const variant of [[], omitted.slice(1), omitted.map(x => ({ ...x, reason: "existence" }))]) {
    const response = await sanityProbe(stub({ documents: [], omitted: variant }), "doc");
    assert.equal(hasPrivateAnonymousEvidence(acl, query, count, response), false);
  }
  const malformed = await sanityProbe(stub({ result: "0" }), "count");
  assert.equal(malformed.outcome, "malformed_response");
  assert.equal(hasPrivateAnonymousEvidence(acl, query, malformed, doc), false);
});
