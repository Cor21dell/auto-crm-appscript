# Investor Outreach CRM (Google Apps Script)

This repository contains the Google Apps Script code for an internal investor-outreach CRM intended for early-stage startups. It automates the flow from **Gmail → structured CRM data in Google Sheets → analytics dashboards**, so the team can track cold outreach, follow-ups, and investor meetings without manual data entry.

> ⚠️ This repo is designed for **demo / portfolio** use. Do **not** commit real API keys, email addresses, or confidential investor data.

---

## Features

- **Automated email ingestion**
  - Scans investor-related emails in Gmail using labels (e.g. `Investor - To Process`).
  - Supports both **historical backfill** and **real-time** processing.

- **AI-powered parsing (optional)**
  - Uses the OpenAI API to extract structured fields from emails, such as:
    - Firm name, contact name, role  
    - Email / website (if present)  
    - Location (if mentioned)  
    - Interest level (interested / declined / follow-up needed / unclear)  
    - Stage (cold, responded, call scheduled, passed, etc.)  
    - Meeting date/time (if mentioned)  
  - Only stores data that is explicitly mentioned in the email.  
  - Uses `"Not provided"` for missing fields.

- **Structured CRM in Google Sheets**
  - Writes parsed data into a dedicated **Investor Data** sheet.
  - Tracks thread IDs and labels to avoid duplicates.
  - Easy to filter and export for fundraising updates.

- **Backfill + Real-Time Pipeline**
  - Backfill queue to process historical emails in controlled batches.
  - Time-driven trigger for continuous updates as new emails arrive.
  - Separation of backfill queue length from real-time batch size to avoid slowing daily use.

- **Dashboards & Analytics**
  - Basic funnel metrics: contacted, responded, call scheduled, passed, etc.
  - Firm-level frequency and follow-up cadence metrics.
  - Built directly on top of Google Sheets.

---

## Tech Stack

- **Google Apps Script (V8 runtime)**
  - `GmailApp` / Gmail API  
  - `SpreadsheetApp`  
  - `PropertiesService`
- **Google Sheets** for CRM storage + dashboards  
- **OpenAI API** (optional) for parsing & classification  
- **clasp** (`@google/clasp`) for local development + version control  
- **Git + GitHub** for source control and portfolio  

---

