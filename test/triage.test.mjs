import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../server.mjs";

async function request(app, body) {
  const response = await fetch(`http://127.0.0.1:${app.address().port}/api/triage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

test("сбой AI возвращает ручной разбор вместо устаревшего черновика", async () => {
  const app = createApp();
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  try {
    const response = await request(app, { text: "Нужна доставка [error]" });
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { status: "manual_review", topic: null, draft: null });
  } finally {
    await new Promise((resolve, reject) => app.close((error) => error ? reject(error) : resolve()));
  }
});

test("таймаут AI возвращает ручной разбор за ограниченное время", async () => {
  const app = createApp();
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  try {
    const startedAt = performance.now();
    const response = await request(app, { text: "Нужна доставка [timeout]" });
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { status: "manual_review", topic: null, draft: null });
    assert.ok(performance.now() - startedAt < 800);
  } finally {
    await new Promise((resolve, reject) => app.close((error) => error ? reject(error) : resolve()));
  }
});

test("некорректный ответ AI возвращает ручной разбор", async () => {
  const app = createApp();
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  try {
    const response = await request(app, { text: "Проверьте стоимость [bad-topic]" });
    assert.deepEqual(response.body, { status: "manual_review", topic: null, draft: null });
  } finally {
    await new Promise((resolve, reject) => app.close((error) => error ? reject(error) : resolve()));
  }
});
