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
