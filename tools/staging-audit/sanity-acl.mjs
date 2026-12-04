import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { getCliClient } = createRequire(require.resolve("sanity/package.json"))("@sanity/cli");
const client = getCliClient({ apiVersion: "2026-06-15" });
const { projectId, dataset } = client.config();
assert.equal(projectId, "rlq7se1n");
assert.equal(dataset, "staging");
assert.ok(client.config().token, "Authenticated Sanity CLI session required");
const rows = await client.datasets.list();
const matches = rows.filter(({ name }) => name === dataset);
assert.equal(matches.length, 1);
console.log(JSON.stringify({ projectId, dataset, aclMode: matches[0].aclMode }));
