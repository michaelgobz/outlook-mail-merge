"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  parseCsv,
  renderTemplate,
  isValidEmail,
  plainTextToHtml,
} = require("../src/taskpane/mailMerge");

test("parses BOM, quoted commas, escaped quotes, and embedded newlines", () => {
  const parsed = parseCsv(
    '\uFEFFName,Email,Note\r\n"Ada Lovelace",ada@example.com,"Said ""hello"",\r\nthen left"\r\n'
  );

  assert.deepEqual(parsed.headers, ["Name", "Email", "Note"]);
  assert.equal(parsed.records.length, 1);
  assert.equal(parsed.records[0].Name, "Ada Lovelace");
  assert.equal(parsed.records[0].Note, 'Said "hello",\r\nthen left');
});

test("rejects malformed, duplicate, or empty CSV columns", () => {
  assert.throws(() => parseCsv('Name,Email\nAda,"ada@example.com'), /unclosed quoted/);
  assert.throws(() => parseCsv("Name,name\nAda,ada"), /duplicate column headers/);
  assert.throws(() => parseCsv("Name,,Email\nAda,,ada@example.com"), /Every CSV column/);
});

test("rejects rows with extra values and CSVs without recipient records", () => {
  assert.throws(() => parseCsv("Name,Email\nAda,ada@example.com,extra"), /more values/);
  assert.throws(() => parseCsv("Name,Email\n\n"), /no recipient rows/);
});

test("renders placeholders case-insensitively and reports missing columns", () => {
  const result = renderTemplate("Hi {{ firstname }}, {{Company}}", ["FirstName"], {
    FirstName: "Ada",
  });

  assert.equal(result.text, "Hi Ada, {{Company}}");
  assert.deepEqual(result.missing, ["Company"]);
});

test("validates email addresses and escapes generated HTML", () => {
  assert.equal(isValidEmail("ada@example.com"), true);
  assert.equal(isValidEmail("not-an-email"), false);
  assert.equal(plainTextToHtml("<script>\n&"), "<div>&lt;script&gt;<br>&amp;</div>");
});
