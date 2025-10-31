// ==== CONFIGURATION ====
const OPENAI_API_KEY = 'INSERT OPENAI API KEY HERE';
const MODEL = 'gpt-3.5-turbo'; 
const SHEET_NAME = 'Investor Data';
const DEBUG_SHEET_NAME = 'Debug Logs';
const SLACK_WEBHOOK_URL = ''; // optional
const MAX_BATCH_SIZE = 25;  // Adjust for speed vs. quota balance

function initializeEmailQueue() {
  const label = getOrCreateLabel('Processed - Investor');

  // Get the Settings sheet or create it if missing
  const settingsSheet = getOrCreateSheet("Settings", ["Setting", "Value"]);

  // Read the start date from B1
  let startDate = settingsSheet.getRange("B2").getValue();

  // If the cell is empty, warn the user
  if (!startDate) {
    throw new Error("⚠️ Please set a start date in the Settings sheet (cell B1). Example: 2025/08/15");
  }

  // If the startDate is a string, parse it into a Date object
  if (typeof startDate === "string") {
    const parts = startDate.split(/[\/\-]/); // supports "YYYY/MM/DD" or "YYYY-MM-DD"
    if (parts.length !== 3) {
      throw new Error("⚠️ Invalid date format in Settings!B1. Use YYYY/MM/DD.");
    }
    startDate = new Date(parts[0], parts[1] - 1, parts[2]);
  }

  // Validate the final result
  if (!(startDate instanceof Date) || isNaN(startDate)) {
    throw new Error("⚠️ Invalid date in Settings!B1. Please use YYYY/MM/DD format.");
  }

  // Format date for Gmail query
  const formattedDate = formatDateForQuery(startDate);

  // Gmail query: fetch only Primary emails after start date, exclude already processed ones
  const query = `category:primary after:${formattedDate} -label:"Processed - Investor"`;
  const threads = GmailApp.search(query);
  const threadIds = threads.map(t => t.getId());

  // Save queue + reset counters
  PropertiesService.getScriptProperties().setProperty('EMAIL_THREAD_QUEUE', JSON.stringify(threadIds));
  PropertiesService.getScriptProperties().setProperty('BACKFILL_MODE', 'true');
  PropertiesService.getScriptProperties().setProperty('EMAIL_PROCESSED_COUNT', '0');

  Logger.log(`✅ Queued ${threadIds.length} threads for backfill after ${formattedDate}`);
}

// Helper function to check if a thread has a specific label
function threadHasLabel(thread, labelName) {
  const labels = thread.getLabels();
  return labels.some(l => l.getName() === labelName);
}


function formatDateForQuery(dateObj) {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, "0");
  const day = String(dateObj.getDate()).padStart(2, "0");
  return `${year}/${month}/${day}`;
}




function processInvestorEmails() {
  const label = getOrCreateLabel('Processed - Investor');
  const sheet = getOrCreateSheet(SHEET_NAME, [
    "Name", "Email", "Location",
    "Firm", "Firm Website",
    "Stage", "Check Size", "Thesis",
    "Meeting Request", "Interest Level",
    "Email Date", "Email Snippet"
  ]);
  const debugSheet = getOrCreateSheet(DEBUG_SHEET_NAME);

  let queue = JSON.parse(PropertiesService.getScriptProperties().getProperty('EMAIL_THREAD_QUEUE') || "[]");
  const backfillMode = PropertiesService.getScriptProperties().getProperty('BACKFILL_MODE') === 'true';
  let processedCount = 0;

  while (backfillMode && queue.length > 0 && processedCount < MAX_BATCH_SIZE) {
    const threadId = queue.shift();
    const thread = GmailApp.getThreadById(threadId);
    if (!thread) continue;

    const messages = thread.getMessages();
    for (const message of messages) {
      try {
        // SKIP if this thread was already processed
        if (threadHasLabel(thread, 'Processed - Investor')) continue;

        const body = message.getPlainBody().trim();
        const emailDate = message.getDate();
        const promptText = `Email received on: ${emailDate}\n\n${body}`;
        const snippet = body.slice(0, 150).replace(/\n/g, ' ');
        const jsonResponse = callOpenAI(promptText);

        debugSheet.appendRow([
          new Date(),
          message.getSubject(),
          JSON.stringify(jsonResponse, null, 2)
        ]);

        if (jsonResponse.investor_related === true && Array.isArray(jsonResponse.investors)) {
          for (const inv of jsonResponse.investors) {
            const contact = inv.contact || {};
            const firm = inv.firm || {};
            const investment = inv.investment || {};

            sheet.appendRow([
              contact.name || "Not provided",
              contact.email || "Not provided",
              contact.location || "Not provided",
              firm.name || "Not provided",
              firm.website || "Not provided",
              investment.stage || "Not provided",
              investment.check_size || "Not provided",
              investment.thesis || "Not provided",
              inv.meeting_request || "Not provided",
              inv.interest_level || "Not provided",
              inv.email_date || emailDate.toISOString().split("T")[0],
              snippet
            ]);
          }
        }

        message.markRead();
        thread.addLabel(label);
      } catch (error) {
        logError(debugSheet, message.getSubject(), error);
      }
    }
    processedCount++;
  }

  PropertiesService.getScriptProperties().setProperty('EMAIL_THREAD_QUEUE', JSON.stringify(queue));

  // Reschedule if needed
  if (backfillMode && queue.length > 0) {
    ScriptApp.newTrigger('processInvestorEmails')
      .timeBased()
      .after(2000) // run again after 2 seconds
      .create();
  } else {
    PropertiesService.getScriptProperties().setProperty('BACKFILL_MODE', 'false');
  }
}

function processNewEmails() {
  const label = getOrCreateLabel('Processed - Investor');
  const threads = GmailApp.search('category:primary is:unread', 0, 5); // latest 5 unread emails
  if (threads.length === 0) return;

  for (const thread of threads) {
    if (threadHasLabel(thread, 'Processed - Investor')) continue;

    const messages = thread.getMessages();
    for (const message of messages) {
      try {
        const body = message.getPlainBody().trim();
        const emailDate = message.getDate();
        const promptText = `Email received on: ${emailDate}\n\n${body}`;
        const snippet = body.slice(0, 150).replace(/\n/g, ' ');
        const jsonResponse = callOpenAI(promptText);

        if (jsonResponse.investor_related === true && Array.isArray(jsonResponse.investors)) {
          const sheet = getOrCreateSheet(SHEET_NAME);
          for (const inv of jsonResponse.investors) {
            const contact = inv.contact || {};
            const firm = inv.firm || {};
            const investment = inv.investment || {};

            sheet.appendRow([
              contact.name || "Not provided",
              contact.email || "Not provided",
              contact.location || "Not provided",
              firm.name || "Not provided",
              firm.website || "Not provided",
              investment.stage || "Not provided",
              investment.check_size || "Not provided",
              investment.thesis || "Not provided",
              inv.meeting_request || "Not provided",
              inv.interest_level || "Not provided",
              inv.email_date || emailDate.toISOString().split("T")[0],
              snippet
            ]);
          }
        }
        message.markRead();
        thread.addLabel(label);
      } catch (error) {
        const debugSheet = getOrCreateSheet(DEBUG_SHEET_NAME);
        logError(debugSheet, message.getSubject(), error);
      }
    }
  }
}

function callOpenAI(promptText) {
  const payload = {
    model: MODEL,
    messages: [
      {
        role: "system",
        content: "You are a precise JSON extraction engine."
      },
      {
        role: "user",
        content: `
Read the following email and return ONLY raw JSON (no explanation, no markdown) in this format:

{
  "investor_related": true or false,
  "investors": [
    {
      "contact": {
        "name": "",
        "email": "",
        "location": ""
      },
      "firm": {
        "name": "",
        "website": ""
      },
      "investment": {
        "stage": "",
        "check_size": "",
        "thesis": ""
      },
      "meeting_request": "Yes" or "No" or "Not provided",
      "interest_level": "Interested" | "Follow-up needed" | "Deferred" | "Declined" | "Prospective" | "Not provided",
      "email_date": ""
    }
  ]
}

If no investor context exists, return: { "investor_related": false }
Use "Not provided" for any missing field.

EMAIL:
${promptText}`
      }
    ],
    temperature: 0.2
  };

  const options = {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: `Bearer ${OPENAI_API_KEY}` },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  };

  const response = UrlFetchApp.fetch('https://api.openai.com/v1/chat/completions', options);
  const responseData = JSON.parse(response.getContentText());

  // NEW: Check for API-level errors
  if (responseData.error) {
    throw new Error(`OpenAI API Error: ${responseData.error.message}`);
  }

  const aiText = responseData.choices?.[0]?.message?.content;

  // NEW: Log unexpected empty responses
  if (!aiText) {
    throw new Error(`Empty AI response:\n${JSON.stringify(responseData, null, 2)}`);
  }

  try {
    return JSON.parse(aiText.trim());
  } catch (e) {
    throw new Error(`❌ Failed to parse AI response:\n${aiText}`);
  }
}


// === Utility Helpers ===
function getOrCreateSheet(name, headers = []) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);

  if (headers.length > 0) {
    const firstRow = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
    if (firstRow.join("") === "" || !arraysEqual(firstRow, headers)) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      formatInvestorHeaderRow(sheet, headers.length);
    }
  }
  return sheet;
}

function formatInvestorHeaderRow(sheet, numCols) {
  const headerRange = sheet.getRange(1, 1, 1, numCols);
  headerRange.setFontWeight("bold");
  headerRange.setBackground("#d9eaf7");
  headerRange.setWrap(true);
  sheet.setFrozenRows(1);
}

function arraysEqual(a, b) {
  return a.length === b.length && a.every((val, i) => val === b[i]);
}

function getOrCreateLabel(name) {
  const label = GmailApp.getUserLabelByName(name);
  return label || GmailApp.createLabel(name);
}

function logError(sheet, subject, error) {
  sheet.appendRow([new Date(), subject, error.message || String(error)]);
}

function clearSheet() {
  const mainSheetName = 'Investor Data';
  const debugSheetName = 'Debug Logs';
  const labelName = 'Processed - Investor';

  // === 1. Clear main sheet (but keep headers)
  const mainSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(mainSheetName);
  if (mainSheet) {
    const lastRow = mainSheet.getLastRow();
    if (lastRow > 1) {
      mainSheet.deleteRows(2, lastRow - 1);
    }
    Logger.log(`✅ Cleared main sheet: ${mainSheetName}`);
  }

  // === 2. Clear debug logs sheet (but keep headers if they exist)
  const debugSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(debugSheetName);
  if (debugSheet) {
    const lastRow = debugSheet.getLastRow();
    if (lastRow > 1) {
      debugSheet.deleteRows(2, lastRow - 1);
    }
    Logger.log(`✅ Cleared debug sheet: ${debugSheetName}`);
  }

  // === 3. Remove "Processed - Investor" label from all Gmail threads
  const label = GmailApp.getUserLabelByName(labelName);
  if (label) {
    const threads = label.getThreads();
    Logger.log(`🔄 Found ${threads.length} labeled threads. Removing labels...`);
    for (let i = 0; i < threads.length; i++) {
      threads[i].removeLabel(label);
    }
    Logger.log(`✅ Removed label "${labelName}" from all emails.`);
  } else {
    Logger.log(`⚠️ Label "${labelName}" not found. Nothing to unlabel.`);
  }

  // === 4. Reset stored properties so the backfill can rerun fresh
  PropertiesService.getScriptProperties().deleteProperty('EMAIL_THREAD_QUEUE');
  PropertiesService.getScriptProperties().deleteProperty('EMAIL_PROCESSED_COUNT');
  PropertiesService.getScriptProperties().deleteProperty('BACKFILL_MODE');

  Logger.log("🎯 System fully reset. Ready for fresh backfill.");
}
