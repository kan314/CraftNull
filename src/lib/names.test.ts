import { test } from "node:test";
import assert from "node:assert/strict";
import { namesMatch } from "./names";

test("titles and spacing are ignored", () => {
  assert.ok(namesMatch("นาย สมชาย  ใจดี", "สมชาย ใจดี"));
  assert.ok(namesMatch("นางสาวสมหญิง รักงาน", "สมหญิง รักงาน"));
  assert.ok(namesMatch("Mr. John Smith", "john smith"));
});

test("different names do not match", () => {
  assert.ok(!namesMatch("สมชาย ใจดี", "สมศักดิ์ ใจดี"));
  assert.ok(!namesMatch("", ""));
});
