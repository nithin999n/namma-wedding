import { test } from "node:test";
import assert from "node:assert/strict";
import { maskMobile, mobileSchema, normalizeIndianMobile } from "../src/lib/phone";
import { toCsv } from "../src/lib/csv";
import { showcaseQuery, parseShowcaseFilters } from "../src/lib/validation/showcase";

test("Indian mobile numbers are stored in one format", () => {
  for (const v of ["9876543210", "09876543210", "+91 98765-43210", "919876543210", " 98765 43210 "]) {
    assert.equal(normalizeIndianMobile(v), "+91 98765 43210", v);
  }
});

test("non-mobile numbers are refused", () => {
  for (const v of ["12345", "5876543210", "98765432101", "040 1234 5678", "abc"]) {
    assert.equal(normalizeIndianMobile(v), null, v);
  }
  assert.equal(mobileSchema.safeParse("").success, false);
  assert.equal(mobileSchema.parse("7000000042"), "+91 70000 00042");
});

test("masked number shows only the last four digits", () => {
  assert.equal(maskMobile("+91 98765 43210"), "+91 ••••• •3210");
});

test("CSV quotes cells and neutralises spreadsheet formulas", () => {
  const csv = toCsv(["a", "b"], [["=HYPERLINK(\"x\")", 'He said "hi"'], [null, -5], ["+cmd", "@sum"]]);
  assert.ok(csv.startsWith("﻿"));
  const lines = csv.slice(1).trim().split("\r\n");
  assert.equal(lines[0], '"a","b"');
  assert.equal(lines[1], '"\'=HYPERLINK(""x"")","He said ""hi"""');
  assert.equal(lines[2], '"","\'-5"');
  assert.equal(lines[3], '"\'+cmd","\'@sum"');
});

test("public preview filters", () => {
  assert.deepEqual(parseShowcaseFilters({ lookingFor: "FEMALE", religion: "Hindu", city: "Mysuru", page: "2" }), { lookingFor: "FEMALE", religion: "Hindu", city: "Mysuru", page: 2 });
  assert.deepEqual(parseShowcaseFilters({ lookingFor: "x", religion: "Nope", page: "-3" }), { lookingFor: undefined, religion: undefined, city: undefined, page: 1 });
  assert.equal(showcaseQuery({ lookingFor: "MALE", city: "Hubballi-Dharwad" }), "?lookingFor=MALE&city=Hubballi-Dharwad");
  assert.equal(showcaseQuery({}), "");
});
