import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const chatSource = await readFile(new URL("../SGX FOOTBALL AI/assets/js/ai-chat.js", import.meta.url), "utf8");
const functionSource = await readFile(new URL("../supabase/functions/sgx-chat/index.ts", import.meta.url), "utf8");

test("SGX AI Chat calls the Supabase Edge Function instead of requiring FastAPI", () => {
  assert.match(chatSource, /client\.functions\.invoke\("sgx-chat"/);
  assert.doesNotMatch(chatSource, /SGX_CONFIG\.apiUrl\("chat"\)/);
  assert.doesNotMatch(chatSource, /OPENAI_API_KEY/);
});

test("the SGX chat function verifies confirmed users and keeps OpenAI on the server", () => {
  assert.match(functionSource, /auth\/v1\/user/);
  assert.match(functionSource, /email_confirmed_at/);
  assert.match(functionSource, /api\.openai\.com\/v1\/responses/);
  assert.match(functionSource, /Deno\.env\.get\("OPENAI_API_KEY"\)/);
});

test("the SGX chat function searches for current facts and supplies the user's date context", () => {
  assert.match(chatSource, /timeZone:\s*Intl\.DateTimeFormat\(\)\.resolvedOptions\(\)\.timeZone/);
  assert.match(functionSource, /type:\s*"web_search"/);
  assert.match(functionSource, /User's local date\/time:/);
  assert.match(functionSource, /type === "url_citation"/);
  assert.match(chatSource, /sgx-msg-sources/);
  assert.match(functionSource, /Write an original answer in your own words/);
  assert.match(functionSource, /Answer the exact question first in clear, natural language/);
  assert.doesNotMatch(functionSource, /No live match data is supplied to this chat/);
});
