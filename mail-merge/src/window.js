/* global console, module, require */

const fs = require("fs");

function openFSUploadDialog() {
  console.log("Opening file upload dialog...");
  return "/path/to/selected/file.xlsx";
}

function uploadExcelFile(filePath) {
  if (fs.existsSync(filePath)) {
    console.log(`Uploading Excel file from: ${filePath}`);
  } else {
    console.log("File does not exist.");
  }
}

module.exports = { openFSUploadDialog, uploadExcelFile };
