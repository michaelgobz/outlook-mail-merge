/* global document, FileReader, Office, require */

"use strict";

const { parseCsv, renderTemplate, isValidEmail, plainTextToHtml } = require("./mailMerge");

const elements = {
  file: document.getElementById("csv-file"),
  status: document.getElementById("status"),
  summary: document.getElementById("data-summary"),
  errors: document.getElementById("row-errors"),
  controls: document.getElementById("merge-controls"),
  previewPanel: document.getElementById("preview-panel"),
  emailColumn: document.getElementById("email-column"),
  subject: document.getElementById("subject-template"),
  body: document.getElementById("body-template"),
  attachmentFiles: document.getElementById("attachment-files"),
  attachmentAssignments: document.getElementById("attachment-assignments"),
  position: document.getElementById("record-position"),
  previous: document.getElementById("previous-record"),
  next: document.getElementById("next-record"),
  previewEmail: document.getElementById("preview-email"),
  previewSubject: document.getElementById("preview-subject"),
  previewBody: document.getElementById("preview-body"),
  warning: document.getElementById("preview-warning"),
  confirmation: document.getElementById("confirm-current-send"),
  sendMessage: document.getElementById("send-message"),
};

let headers = [];
let records = [];
let currentRecordIndex = 0;
let attachmentFiles = [];
let attachmentAssignments = [];
let outlookComposeAvailable = false;
let sendingMessage = false;

function clearChildren(element) {
  while (element.firstChild) {
    element.removeChild(element.firstChild);
  }
}

function setStatus(message, kind) {
  elements.status.textContent = message;
  elements.status.className = kind ? `status ${kind}` : "status";
}

function selectedRecord() {
  return records[currentRecordIndex];
}

function emailFor(record) {
  return record && elements.emailColumn.value ? record[elements.emailColumn.value] || "" : "";
}

function findEmailHeader(csvHeaders) {
  return csvHeaders.find((header) => {
    const normalized = header.toLocaleLowerCase().replace(/[\s_-]+/g, "");
    return normalized === "email" || normalized === "emailaddress";
  });
}

function updateEmailColumnOptions() {
  while (elements.emailColumn.firstChild) {
    elements.emailColumn.removeChild(elements.emailColumn.firstChild);
  }
  headers.forEach((header) => {
    const option = document.createElement("option");
    option.value = header;
    option.textContent = header;
    elements.emailColumn.appendChild(option);
  });

  const emailHeader = findEmailHeader(headers);
  if (emailHeader) {
    elements.emailColumn.value = emailHeader;
  }
}

function updateSummary() {
  const validCount = records.filter((record) => isValidEmail(emailFor(record))).length;
  const invalidCount = records.length - validCount;
  elements.summary.hidden = records.length === 0;
  elements.summary.textContent =
    `${records.length} recipient row${records.length === 1 ? "" : "s"}; ` +
    `${validCount} valid email${validCount === 1 ? "" : "s"}; ` +
    `${invalidCount} invalid or missing.`;

  clearChildren(elements.errors);
  records.forEach((record, index) => {
    const email = emailFor(record);
    if (!isValidEmail(email) && elements.errors.childElementCount < 20) {
      const error = document.createElement("li");
      error.textContent = `Row ${index + 2}: invalid or missing email address (${email || "blank"}).`;
      elements.errors.appendChild(error);
    }
  });
  elements.errors.hidden = elements.errors.childElementCount === 0;
}

function renderAttachmentAssignments() {
  clearChildren(elements.attachmentAssignments);
  const assignment = attachmentAssignments[currentRecordIndex];
  if (!attachmentFiles.length || !assignment) {
    const empty = document.createElement("p");
    empty.className = "help";
    empty.textContent = "No files selected. Attachments are optional.";
    elements.attachmentAssignments.appendChild(empty);
    return;
  }

  const heading = document.createElement("p");
  heading.className = "help";
  heading.textContent = `Select files for ${emailFor(selectedRecord()) || "this recipient"}:`;
  elements.attachmentAssignments.appendChild(heading);

  attachmentFiles.forEach((file, fileIndex) => {
    const label = document.createElement("label");
    label.className = "attachment-choice";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = assignment.has(fileIndex);
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) {
        assignment.add(fileIndex);
      } else {
        assignment.delete(fileIndex);
      }
      updatePreview();
    });
    const name = document.createElement("span");
    name.textContent = `${file.name} (${formatBytes(file.size)})`;
    label.appendChild(checkbox);
    label.appendChild(name);
    elements.attachmentAssignments.appendChild(label);
  });
}

function formatBytes(bytes) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function updatePreview() {
  if (!records.length) {
    elements.previewPanel.hidden = true;
    return;
  }

  const record = selectedRecord();
  const email = emailFor(record);
  const subject = renderTemplate(elements.subject.value, headers, record);
  const body = renderTemplate(elements.body.value, headers, record);
  const missing = Array.from(new Set(subject.missing.concat(body.missing)));
  const warnings = [];

  elements.previewPanel.hidden = false;
  elements.position.textContent = `${currentRecordIndex + 1} of ${records.length}`;
  elements.previewEmail.textContent = email || "(no email address)";
  elements.previewSubject.textContent = subject.text;
  elements.previewBody.textContent = body.text;
  elements.previous.disabled = currentRecordIndex === 0;
  elements.next.disabled = currentRecordIndex === records.length - 1;

  if (!isValidEmail(email)) {
    warnings.push("Choose or correct a valid email address column before sending.");
  }
  if (missing.length) {
    warnings.push(`Template columns not found in the CSV: ${missing.join(", ")}.`);
  }
  if (!outlookComposeAvailable) {
    warnings.push(
      "Open a supported Outlook compose window to send through the account Outlook uses for that message."
    );
  }
  elements.warning.textContent = warnings.join(" ");
  elements.warning.hidden = warnings.length === 0;
  renderAttachmentAssignments();
  updateSummary();
  elements.sendMessage.disabled =
    !outlookComposeAvailable ||
    !elements.confirmation.checked ||
    sendingMessage ||
    !isValidEmail(email) ||
    missing.length > 0;
}

function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsText(file);
  });
}

async function loadCsv(file) {
  if (!file || !/\.csv$/i.test(file.name)) {
    throw new Error("Choose a .csv file.");
  }

  const parsed = parseCsv(await readFileAsText(file));
  headers = parsed.headers;
  records = parsed.records;
  currentRecordIndex = 0;
  attachmentAssignments = records.map(() => new Set());
  updateEmailColumnOptions();
  elements.controls.hidden = false;
  elements.previewPanel.hidden = false;
  updatePreview();

  if (!findEmailHeader(headers)) {
    setStatus("CSV loaded. Select the column containing email addresses.", "notice");
  } else {
    setStatus("CSV loaded. Preview each recipient and assign any files before sending.", "success");
  }
}

function loadAttachmentFiles(files) {
  attachmentFiles = Array.from(files);
  attachmentAssignments = records.map(() => new Set());
  renderAttachmentAssignments();
  updatePreview();
  setStatus(
    attachmentFiles.length
      ? `${attachmentFiles.length} file${attachmentFiles.length === 1 ? "" : "s"} ready. Select which files belong to each recipient.`
      : "Files cleared. Attachments are optional.",
    "notice"
  );
}

function callOfficeMethod(invoke) {
  return new Promise((resolve, reject) => {
    invoke((result) => {
      if (result.status === Office.AsyncResultStatus.Succeeded) {
        resolve(result.value);
      } else {
        reject(
          new Error(result.error ? result.error.message : "Outlook could not update the message.")
        );
      }
    });
  });
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const comma = result.indexOf(",");
      if (comma < 0) {
        reject(new Error(`Could not encode ${file.name} for Outlook.`));
        return;
      }
      resolve(result.slice(comma + 1));
    };
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

async function sendCurrentMessage() {
  const record = selectedRecord();
  const email = emailFor(record);
  const subject = renderTemplate(elements.subject.value, headers, record).text;
  const body = renderTemplate(elements.body.value, headers, record).text;
  const selectedFileIndexes = Array.from(attachmentAssignments[currentRecordIndex] || []);
  const selectedFiles = selectedFileIndexes.map((fileIndex) => attachmentFiles[fileIndex]);
  const totalBytes = selectedFiles.reduce((total, file) => total + file.size, 0);

  if (totalBytes > 20 * 1024 * 1024) {
    setStatus(
      "The selected files exceed 20 MB for this message. Remove files and try again.",
      "error"
    );
    return;
  }

  const item = Office.context.mailbox.item;
  if (
    !item ||
    !item.to ||
    typeof item.to.setAsync !== "function" ||
    typeof item.addFileAttachmentFromBase64Async !== "function"
  ) {
    setStatus(
      "This Outlook window cannot send through Office.js. Open a supported Outlook compose window and try again.",
      "error"
    );
    return;
  }

  sendingMessage = true;
  elements.sendMessage.disabled = true;
  setStatus("Preparing this message in Outlook. Keep the compose window open.", "notice");

  try {
    await callOfficeMethod((callback) => item.to.setAsync([email], callback));
    await callOfficeMethod((callback) => item.subject.setAsync(subject, callback));
    await callOfficeMethod((callback) =>
      item.body.setAsync(
        plainTextToHtml(body),
        { coercionType: Office.CoercionType.Html },
        callback
      )
    );

    for (const file of selectedFiles) {
      const base64 = await readFileAsBase64(file);
      await callOfficeMethod((callback) =>
        item.addFileAttachmentFromBase64Async(base64, file.name, { isInline: false }, callback)
      );
    }
  } catch (error) {
    sendingMessage = false;
    elements.sendMessage.disabled = false;
    updatePreview();
    setStatus(
      `Outlook could not finish preparing this message: ${error.message} Close this compose window and start again with a blank message before retrying.`,
      "error"
    );
    return;
  }

  setStatus("Sending through the account Outlook uses for this message.", "notice");

  // Office.js sends through the current compose item and may close the task pane on success.
  item.sendAsync((result) => {
    sendingMessage = false;
    updatePreview();
    if (result.status === Office.AsyncResultStatus.Succeeded) {
      setStatus("Outlook accepted the message for sending.", "success");
      return;
    }

    const error = result.error ? result.error.message : "Outlook could not send this message.";
    setStatus(`${error} Close this compose window before trying again.`, "error");
  });
}

elements.file.addEventListener("change", async (event) => {
  try {
    await loadCsv(event.target.files[0]);
  } catch (error) {
    records = [];
    headers = [];
    elements.controls.hidden = true;
    elements.previewPanel.hidden = true;
    elements.summary.hidden = true;
    elements.errors.hidden = true;
    setStatus(error.message, "error");
  }
});

elements.attachmentFiles.addEventListener("change", (event) => {
  loadAttachmentFiles(event.target.files);
});
elements.emailColumn.addEventListener("change", updatePreview);
elements.subject.addEventListener("input", updatePreview);
elements.body.addEventListener("input", updatePreview);
elements.confirmation.addEventListener("change", updatePreview);
elements.previous.addEventListener("click", () => {
  currentRecordIndex = Math.max(0, currentRecordIndex - 1);
  updatePreview();
});
elements.next.addEventListener("click", () => {
  currentRecordIndex = Math.min(records.length - 1, currentRecordIndex + 1);
  updatePreview();
});
elements.sendMessage.addEventListener("click", sendCurrentMessage);

if (typeof Office !== "undefined" && Office.onReady) {
  Office.onReady((info) => {
    const item = Office.context && Office.context.mailbox ? Office.context.mailbox.item : null;
    outlookComposeAvailable =
      info.host === Office.HostType.Outlook &&
      !!item &&
      !!item.to &&
      typeof item.to.setAsync === "function" &&
      typeof item.sendAsync === "function" &&
      typeof item.addFileAttachmentFromBase64Async === "function";
    if (outlookComposeAvailable) {
      setStatus(
        "Outlook compose is ready. Messages will be sent through the account Outlook uses for each message.",
        "notice"
      );
    } else {
      setStatus(
        "Open a supported Outlook compose window to send messages through Outlook.",
        "notice"
      );
    }
    updatePreview();
  });
} else {
  setStatus("Preview is available here; sending requires Outlook.", "notice");
}
