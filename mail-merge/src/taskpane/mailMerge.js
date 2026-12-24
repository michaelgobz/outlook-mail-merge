"use strict";

/* global module */

function parseCsv(input) {
  if (typeof input !== "string" || input.trim() === "") {
    throw new Error("The CSV file is empty.");
  }

  // Keep quoted commas and newlines inside their fields while scanning the CSV.
  const text = input.replace(/^\uFEFF/, "");
  const parsedRows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  let afterQuote = false;

  function finishField() {
    row.push(field);
    field = "";
    afterQuote = false;
  }

  function finishRow() {
    finishField();
    parsedRows.push(row);
    row = [];
  }

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];

    if (inQuotes) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
          afterQuote = true;
        }
      } else {
        field += character;
      }
      continue;
    }

    if (afterQuote) {
      if (character === ",") {
        finishField();
      } else if (character === "\n" || character === "\r") {
        if (character === "\r" && text[index + 1] === "\n") {
          index += 1;
        }
        finishRow();
      } else if (character !== " " && character !== "\t") {
        throw new Error("The CSV has unexpected text after a quoted value.");
      }
      continue;
    }

    if (character === ",") {
      finishField();
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[index + 1] === "\n") {
        index += 1;
      }
      finishRow();
    } else if (character === '"') {
      if (field !== "") {
        throw new Error("The CSV contains a quote inside an unquoted value.");
      }
      inQuotes = true;
    } else {
      field += character;
    }
  }

  if (inQuotes) {
    throw new Error("The CSV contains an unclosed quoted value.");
  }
  if (field !== "" || row.length > 0 || parsedRows.length === 0) {
    finishRow();
  }

  const headers = parsedRows.shift().map((header) => header.trim());
  if (headers.length === 0 || headers.some((header) => header === "")) {
    throw new Error("Every CSV column must have a header.");
  }
  const normalizedHeaders = headers.map((header) => header.toLocaleLowerCase());
  if (new Set(normalizedHeaders).size !== normalizedHeaders.length) {
    throw new Error("The CSV contains duplicate column headers.");
  }

  const records = [];
  parsedRows.forEach((values, rowIndex) => {
    if (values.every((value) => value.trim() === "")) {
      return;
    }
    if (values.length > headers.length) {
      throw new Error(`CSV row ${rowIndex + 2} has more values than the header row.`);
    }

    const record = Object.create(null);
    headers.forEach((header, columnIndex) => {
      record[header] = (values[columnIndex] || "").trim();
    });
    records.push(record);
  });

  if (records.length === 0) {
    throw new Error("The CSV has headers but no recipient rows.");
  }

  return { headers, records };
}

function renderTemplate(template, headers, record) {
  const headerByLowercase = new Map(headers.map((header) => [header.toLocaleLowerCase(), header]));
  const missing = new Set();
  const text = template.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (match, token) => {
    const header = headerByLowercase.get(token.trim().toLocaleLowerCase());
    if (!header) {
      missing.add(token.trim());
      return match;
    }
    return record[header] || "";
  });

  return { text, missing: Array.from(missing) };
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function escapeHtml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function plainTextToHtml(value) {
  return `<div>${escapeHtml(value).replace(/\r?\n/g, "<br>")}</div>`;
}

module.exports = { parseCsv, renderTemplate, isValidEmail, plainTextToHtml };
