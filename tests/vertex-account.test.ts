import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import test from "node:test";
import { createVertexAuth } from "../src/service-worker/vertex-auth";
import { importVertexAccount } from "../src/shared/vertex-account";
import { VERTEX_TOKEN_URL, buildVertexProjectUrl } from "../src/shared/vertex";
import { prepareProviderRequest } from "../src/shared/provider-protocol";
import { readingSettings } from "../src/shared/runtime-policy";
import { mergeSettings } from "../src/shared/schema";

const pair = generateKeyPairSync("rsa", {modulusLength: 2048});
const json = {
  type: "service_account",
  project_id: "paperlens-test",
  client_email: "reader@paperlens-test.iam.gserviceaccount.com",
  token_uri: VERTEX_TOKEN_URL,
  private_key: pair.privateKey.export({type: "pkcs8", format: "pem"}).toString(),
};
const file = (values: object = {}) => new Blob([JSON.stringify({...json, ...values})]);
const reference = {id: crypto.randomUUID(), projectId: json.project_id};

test("Vertex imports only non-extractable RSA signing keys and rejects untrusted JSON without echoing it", async () => {
  const account = await importVertexAccount(file());
  assert.equal(account.key.extractable, false);
  assert.deepEqual(account.key.usages, ["sign"]);
  assert.equal(account.email, json.client_email);
  assert.equal(account.projectId, json.project_id);
  await assert.rejects(crypto.subtle.exportKey("pkcs8", account.key));
  for (const invalid of [
    new Blob(["{secret-invalid-json"]), new Blob(["x".repeat(65537)]), new Blob(["null"]),
    file({type:"authorized_user"}), file({project_id:"demo/../../secret"}),
    file({client_email:"secret@invalid.example"}), file({token_uri:"https://secret.example/token"}),
    file({private_key:"secret-invalid-pem"}), file({private_key:"-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----"}),
  ]) {
    await assert.rejects(importVertexAccount(invalid), (error: Error) => {
      assert.doesNotMatch(error.message, /secret|BEGIN PRIVATE|AAAA/);
      return true;
    });
  }
});

test("Vertex signs a single RS256 grant for simultaneous requests and evicts it on rotation", async t => {
  const account = await importVertexAccount(file());
  const auth = createVertexAuth(async ref => ({...account, ...ref}));
  const submitted: {url: string; init: RequestInit}[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    submitted.push({url, init});
    return Response.json({access_token: "token-" + submitted.length, expires_in: 3600});
  });
  const responses = await Promise.all(Array.from({length:8}, () => auth.authorize(reference)));
  assert.equal(submitted.length, 1);
  assert.ok(responses.every(item => item.accessToken === "token-1" && item.projectId === json.project_id));
  const {url, init} = submitted[0];
  assert.equal(url, "https://oauth2.googleapis.com/token");
  assert.equal(init.method, "POST");
  assert.equal(init.redirect, "error");
  assert.equal(init.credentials, "omit");
  const body = new URLSearchParams(String(init.body));
  assert.equal(body.get("grant_type"), "urn:ietf:params:oauth:grant-type:jwt-bearer");
  const [header, claims, signature] = body.get("assertion")!.split(".");
  assert.deepEqual(JSON.parse(Buffer.from(header, "base64url").toString()), {alg:"RS256",typ:"JWT"});
  const decoded = JSON.parse(Buffer.from(claims, "base64url").toString());
  assert.equal(decoded.iss, json.client_email);
  assert.equal(decoded.aud, VERTEX_TOKEN_URL);
  assert.equal(decoded.scope, "https://www.googleapis.com/auth/cloud-platform");
  assert.equal(decoded.exp - decoded.iat, 3600);
  assert.equal(verify("sha256", Buffer.from(header + "." + claims), pair.publicKey, Buffer.from(signature, "base64url")), true);
  assert.equal((await auth.authorize(reference)).accessToken, "token-1");
  const replaced = {...reference, id:crypto.randomUUID()};
  assert.equal((await auth.authorize(replaced)).accessToken, "token-2");
  auth.clear();
  assert.equal((await auth.authorize(replaced)).accessToken, "token-3");
});

test("Vertex refreshes expiring grants and omits OAuth error details from failures", async t => {
  const account = await importVertexAccount(file());
  const auth = createVertexAuth(async () => account);
  let call = 0;
  t.mock.method(globalThis, "fetch", async () => {
    call++;
    if (call === 1) throw new Error("private server diagnostics");
    if (call === 2) return new Response("private server diagnostics", {status:400});
    if (call === 3) return new Response("private server diagnostics");
    return Response.json({access_token:"token-" + call, expires_in:5});
  });
  for (let i=0; i<3; i++) {
    await assert.rejects(auth.authorize(reference), (error: Error) => {
      assert.match(error.message, /authentication failed/);
      assert.doesNotMatch(error.message, /private server/);
      return true;
    });
  }
  assert.equal((await auth.authorize(reference)).accessToken, "token-4");
  assert.equal((await auth.authorize(reference)).accessToken, "token-5");
});

test("Vertex uses the global project path and Bearer header for JSON, text and SSE with no key fallback", () => {
  for (const stream of [false,true]) {
    for (const outputMode of ["json","text"] as const) {
      const request = {
        provider:"vertex" as const, setting:{model:"gemini-4-neon",apiKey:"old-key",vertexAccount:reference},
        systemPrompt:"system", userPrompt:"article", outputMode, stream,
      };
      assert.throws(() => prepareProviderRequest(request), /authorization/);
      const prepared = prepareProviderRequest(request, {projectId: reference.projectId,accessToken:"test-token"});
      const method = stream ? "streamGenerateContent?alt=sse" : "generateContent";
      assert.equal(prepared.url, "https://aiplatform.googleapis.com/v1/projects/paperlens-test/locations/global/publishers/google/models/gemini-4-neon:" + method);
      assert.equal(new Headers(prepared.init.headers).get("Authorization"), "Bearer test-token");
      assert.doesNotMatch(prepared.url + String(prepared.init.body), /test-token|old-key|private_key/);
      assert.equal(JSON.parse(String(prepared.init.body)).generationConfig.responseMimeType, outputMode === "json" ? "application/json" : undefined);
    }
  }
  assert.throws(() => buildVertexProjectUrl("../another", "gemini-4-neon", true));
});

test("only a Vertex reference survives validation, with no identity or key in reading settings", () => {
  const account = {...reference, ...json};
  const settings = mergeSettings({
    currentProvider:"vertex",
    providerSettings: {vertex: {vertexAccount: account}, gemini: {vertexAccount:account}},
  });
  assert.deepEqual(settings.providerSettings.vertex.vertexAccount, reference);
  assert.equal(settings.providerSettings.gemini.vertexAccount, undefined);
  assert.doesNotMatch(JSON.stringify(settings), /private_key|BEGIN PRIVATE|gserviceaccount/);
  const publicSettings = JSON.stringify(readingSettings(settings));
  assert.doesNotMatch(publicSettings, /vertexAccount|paperlens-test|client_email/);
  assert.equal(publicSettings.includes(reference.id), false);
});
