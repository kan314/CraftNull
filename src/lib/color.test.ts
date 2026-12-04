import { test } from "node:test";
import assert from "node:assert/strict";
import { readableTextOn } from "./color";

test("dark brand colors get white text, light ones get dark text", () => {
  assert.equal(readableTextOn("#1D4ED8"), "#FFFFFF");
  assert.equal(readableTextOn("#FDE047"), "#0F172A");
  assert.equal(readableTextOn("#FFFFFF"), "#0F172A");
  assert.equal(readableTextOn("#000000"), "#FFFFFF");
});
