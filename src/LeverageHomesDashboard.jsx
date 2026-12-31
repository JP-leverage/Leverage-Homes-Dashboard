import React, { useState, useMemo, useEffect, useRef } from "react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, LabelList, ReferenceLine, ComposedChart, Line,
} from "recharts";

const API_KEY =
  (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_SHEETS_API_KEY) ||
  (typeof window !== "undefined" && window.SHEETS_API_KEY) ||
  "";

const THEMES = {
  light: {
    canvas: "#ECECEA", card: "#FFFFFF", border: "#DBDEDC", ink: "#0F2E4A",
    sub: "#48606D", faint: "#8A97A0", accent: "#157C6E", accentSoft: "#D8EDE8",
    good: "#2FA97E", warn: "#B7791F", bad: "#CE4B5C", track: "#E7EAE9", warnSoft: "#FBF1DC", bar: "#B6CCC8",
    border2: "#C7D2CF", rowHover: "rgba(21,124,110,0.055)", hoverShadow: "0 4px 14px rgba(15,46,74,0.10), 0 2px 6px rgba(15,46,74,0.06)",
    gridLine: "rgba(15,46,74,0.045)", zebra: "rgba(15,46,74,0.045)",
    shadow: "0 1px 3px rgba(15,46,74,0.07), 0 1px 2px rgba(15,46,74,0.04)",
    grad: "linear-gradient(120deg, rgba(21,124,110,0.08), rgba(15,46,74,0.02))",
    chart: ["#157C6E", "#2FA97E", "#5EC9B0", "#0F2E4A", "#6E8A98", "#A7D9CD", "#B7791F"],
  },
  dark: {
    canvas: "#0A1F31", card: "#102539", border: "#21394F", ink: "#E7F0F2",
    sub: "#9BB4C0", faint: "#617C8A", accent: "#2BC0A4", accentSoft: "#123430",
    good: "#33C892", warn: "#E0A63E", bad: "#F2607F", track: "#152A3C", warnSoft: "#2A2214", bar: "#2B4257",
    border2: "#2E4A66", rowHover: "rgba(43,192,164,0.09)", hoverShadow: "0 0 0 1px rgba(43,192,164,0.22)",
    gridLine: "rgba(255,255,255,0.028)", zebra: "rgba(255,255,255,0.04)",
    shadow: "none",
    grad: "linear-gradient(120deg, rgba(43,192,164,0.10), rgba(10,31,49,0))",
    chart: ["#2BC0A4", "#5AD9C0", "#8FE7D2", "#7FA8C9", "#9BB4C0", "#1FA58C", "#E0A63E"],
  },
};
let T = THEMES.light;
// Density presets. Mirrors the `let T` theme pattern: App reassigns `D` from state each render
// before children read it. Comfortable = default; Compact packs more per screen without shrinking print.
const DENSITIES = {
  comfortable: { cardPad: "p-4", gridGap: 16, minBig: 300, min: 248, numBig: "text-[46px]", num: "text-[34px]" },
  compact:     { cardPad: "p-3", gridGap: 10, minBig: 268, min: 214, numBig: "text-[38px]", num: "text-[30px]" },
};
let D = DENSITIES.comfortable;
const FONT = { fontFamily: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" };

/* Speed to Lead — team metric. Elapsed = claim minus start (start = Created Date
 * for New Leads, else Edit Date). Three start-time buckets: primary (weekday
 * 10am–7pm), outwindow (weekday off-hours), weekend (Sat/Sun, wins over time).
 * Priority: ICP >=4 High, 1–3 Low, else premium source (Website/PPL/Direct Mail)
 * High else Low. Headline = average; median kept as secondary. */
const STL_WORKBOOK_ID = "1h8z638faYNIRPm7jwsTqvfEAdYLejsK5O4Irszc18Tk";
const STL_PREMIUM = /website|pay per lead|direct mail/i;
const STL_SCENARIOS = ["New Leads", "Revived Leads", "Cadence Replied", "Revived Opps", "Cadence Opps"];

// Parse "M/D/YYYY h:mm AM/PM" (Coefficient default) keeping time-of-day; also ISO + serials.
function parseDateTime(v) {
  if (v == null || v === "") return null;
  if (v instanceof Date) return isNaN(v) ? null : v;
  if (typeof v === "number") return new Date(Date.UTC(1899, 11, 30) + Math.round(v * 86400000));
  const s = String(v).trim(); if (!s) return null;
  let m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:[ ,]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?)?/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    let h = m[4] != null ? +m[4] : 0; const min = m[5] != null ? +m[5] : 0; const sec = m[6] != null ? +m[6] : 0;
    if (m[7]) { const ap = m[7].toUpperCase(); if (ap === "PM" && h < 12) h += 12; if (ap === "AM" && h === 12) h = 0; }
    return new Date(y, +m[1] - 1, +m[2], h, min, sec);
  }
  m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0, m[6] ? +m[6] : 0);
  const d = new Date(s); return isNaN(d) ? null : d;
}
function stlScenario(tab) { const m = String(tab || "").match(/\(([^)]+)\)/); const p = m ? m[1].trim() : ""; return STL_SCENARIOS.find((s) => s.toLowerCase() === p.toLowerCase()) || p || "Other"; }
function stlPriority(icpRaw, source) {
  const icp = Number(icpRaw);
  if (!isNaN(icp) && icp >= 4) return "High";
  if (!isNaN(icp) && icp >= 1 && icp <= 3) return "Low";
  return STL_PREMIUM.test(String(source || "")) ? "High" : "Low"; // icp absent/0 -> source decides
}
function stlStartRaw(row, scenario) { return /new leads/i.test(scenario) ? row.createdTime : row.editDate; }
function stlBucket(startDate) {
  const d = parseDateTime(startDate); if (!d) return null;
  const day = d.getDay(); if (day === 0 || day === 6) return "weekend"; // weekend wins first
  const h = d.getHours(); return (h >= 10 && h < 19) ? "primary" : "outwindow"; // 10am–7pm
}
const mean = (arr) => (arr.length ? arr.reduce((s, n) => s + n, 0) / arr.length : 0);
const plural = (n, word) => `${(n || 0).toLocaleString()} ${word}${n === 1 ? "" : "s"}`; // "1 lead" / "2 leads"
// Adaptive duration format: 42s / 3m 20s / 1h 14m
function fmtDur(sec) {
  if (sec == null || isNaN(sec)) return "—";
  sec = Math.round(sec);
  if (sec < 60) return sec + "s";
  if (sec < 3600) { const m = Math.floor(sec / 60), s = sec % 60; return s ? `${m}m ${s}s` : `${m}m`; }
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60); return m ? `${h}h ${m}m` : `${h}h`;
}

const WORKBOOKS = {
  opportunities: { id: "1UN-p8DcLKpWkqretcUL_SzmTpnDSOWkPqISbEYKduLg", title: "Homes Dashboard Pt 1 (Opportunities)" },
  opportunities_pt2: { id: "151Gp7XvOrUHkbbh485lGyDLdX8DDzfZAkjGZPuutkZk", title: "Homes Dashboard Pt 2 (Opportunities)" },
  pipeline:      { id: "1ui2pXxOFeAu58VYiYOgliF_yBCBq7m0H0Xy8JJnoALM", title: "Homes Dashboard PT1 (Pipeline)" },
  context:       { id: "1LUi9VfpX0T_1bgg40NPvt6ltxNX0ASPmwGiymbDmxa8", title: "Homes Dashboard Pt 1 (Context)" },
  // VP to-do reports (Called Into / Past Due's / Appointment Feedback). Optional: if it can't be read, the to-dos show "not loaded".
  vp_reports:    { id: "1iqTgtK3gn1HunrzuEPyvjBtWKXtjeqHhKIr-P3aAAtQ", title: "Claude Reports (VP To-Dos)", optional: true },
  activities:    { id: "1gfYW52duE4tmNr5b92F2HvanZroMlcaQZ01_5f4bgac", title: "Homes Dashboard Pt 1 (Activities)" },
  marketing:     { id: "1lkftyL4-_kX-hxHXQZ_ylwPlFQg2wYJBXXHE2bzN4wc", title: "Homes Dashboard PT1 (Marketing)" },
  marketing_pt2: { id: "189aqyVy3bg4enmJNDo3UQMcAbTc3R2Xi65d2XIXup6M", title: "Homes Dashboard PT2 (Marketing)" },
  // smrtPhone cadence replies (Cadence Replies All Time). Optional: if it can't be read, the cadence rows stay goal-only.
  marketing_cadences: { id: "1Hl-nzqLS-KYYHV01qSbv_EK9L-9tqQII414_hQmBEGs", title: "Homes Dashboard PT1 (Marketing Cadences)", optional: true },
  // PPL Property Leads (raw SOQL import: Lead_Cost__c, PPL_Refund_Received__c, CreatedDate…). Optional: if it can't be read, PPL spend shows "not loaded".
  marketing_pt3: { id: "1kFOAKgOsIsMuKBgbSju0TQg_aRmU57fTtkNQ8aaQEzM", title: "Homes Dashboard PT3 (Marketing)", optional: true },
  // Google Search Console for lvghomes.com (Coefficient import "GSC: lvghomes.com": Date, Clicks, Impressions, CTR, Position). Optional.
  seo_ppc:       { id: "1TvlM65OpG-mp5d091X_tYpOJawD572hc5aGZ9ynNPmI", title: "SEO/PPC", optional: true },
  marketing_plan: { id: "1_JeJAP8SwJpl-k5AbJpPzKgOVTH2OaMk9EU_5rTLsHo", title: "Marketing Metrics/Planning", optional: true }, // read-only
  // smrtPhone calls of 1+ minute, all sources ("All Talks 1min": Coefficient import on smrtDev__smrtPhone_Log__c). Optional.
  calls:         { id: "1lgYqVk4zk1e7DNBu2Ul3Fxy6t1R9U16zX0khJKz1u68", title: "Homes Dashboard PT1 (Calls)", optional: true },
  // smrtDialer dials by campaign ("smrtDialer Activity": smrtPhone Logs with a smrtDialer Campaign Name, from Dec 1 2026). Optional.
  dialer:        { id: "1c1EignuHtmcdahjvFS7GGZiBflUT-5wmT0_fP1oSQKU", title: "Homes Dashboard PT1 (Dialer)", optional: true },
  // Salesforce email records (EmailMessage, from Dec 1 2026): opens and replies by email type ("Email Messages"). Optional.
  email_tracking: { id: "12_GPlZanAZttl2apAqyOIY6S6I3K1w2qAxhHWwMtRiE", title: "Homes Dashboard PT1 (Email Tracking)", optional: true },
  tasks:         { id: "1Vs-IMKBDW3FilFSM8gQKo1NqSgUqh0aVPhFPb4wGOPE", title: "Homes Dashboard Pt 1 (Tasks)" },
  leads_wb:      { id: "1iS4PLBML63qWqpgWwxRH83jFVw7TJ9SAlHK06JQ2MmI", title: "Homes Dashboard Pt 1 (Leads)" },
  transactions:  { id: "1nMLGx8PSvq1aSx6GAOCtaieNIiSEHHezNS-NxjkEH3w", title: "Homes Dashboard PT1 (Transactions)" },
  speed_to_lead: { id: STL_WORKBOOK_ID, title: "Homes Dashboard PT1 ( Speed To Lead )" },
  dispositions:  { id: "14bZZxtILsNeWzJHgvlgrKj5boyhg5c_3FgSjr_SZ0gQ", title: "Homes Dashboard Pt 1 (Dispositions)" },
  underwriting:  { id: "1vqD9_udBCPu_ObCAmviCiLgmvFslRnuj2VGefVoFWJE", title: "Homes Dashboard PT1 (Underwriting)" },
  uw_audit:      { id: "1J-1wI_8QLKqHPGhtpXypB3GpH-3UytqGncKyrlbZI6I", title: "Underwriting Audit" },
};

const DATASETS = {
  opps_created: {
    workbook: "opportunities",
    require: ["Opportunity ID", "Opportunity Record Type"], exclude: ["Total Net Revenue", "Lead Status"],
    schema: { id: "Opportunity ID", name: "Opportunity Name", owner: "Opportunity Owner",
      recordType: "Opportunity Record Type", icp: "ISA ICP Total Score", createdBy: "Created By" },
    dedupe: (r) => r.id, dateField: "date",
    dateCandidates: ["Created Date", "Create Date", "Date Created", "Opportunity Created Date"], repField: "createdBy",
  },
  opps_closed: {
    workbook: "opportunities",
    require: ["Total Net Revenue", "Close Date"], exclude: [],
    schema: { owner: "Opportunity Owner", name: "Opportunity Name", revenue: "Total Net Revenue",
      acqManager: "Acquisition Manager", acqManager2: "Acquisition Manager 2", followUp: "Follow Up Specialist", closeDate: "Close Date", txType: "Transaction Type" },
    dedupe: (r) => `${r.name}|${r.closeDate}`, dateField: "closeDate",
    repField: "owner", repFields: ["owner", "acqManager", "acqManager2", "followUp"],
  },
  pipeline: {
    workbook: "pipeline",
    require: ["Total Forecasted Revenue", "Opportunity Owner", "Lead Source"], exclude: [], tabInclude: /YTD x Pipeline Forecast/i,
    schema: { id: ["Opportunity ID"], name: "Opportunity Name", stage: "Stage", projected: "Projected Net Revenue", forecast: "Total Forecasted Revenue",
      netRev: "Total Net Revenue", closeDate: "Close Date", owner: "Opportunity Owner", acqManager: "Acquisition Manager",
      acqManager2: "Acquisition Manager 2", followUp: "Follow Up Specialist", source: "Lead Source", detail: ["Lead Source Detail"], txType: "Transaction Type", segment: "Marketing Segmentation" },
    dedupe: (r) => r.name, dateField: "closeDate", repFields: ["owner", "acqManager", "acqManager2", "followUp"],
    // An open back-end flip shows a negative Total Forecasted Revenue in Salesforce (costs posted, sale not yet entered)
    // while Projected Net Revenue holds the expected profit: for OPEN deals, a negative forecast uses Projected Net
    // Revenue instead. Closed deals keep their actual (a real loss stays a loss). forecastRaw keeps the original.
    fixRow: (r) => { const f = Number(r.forecast), pj = Number(r.projected);
      return !/closed/i.test(String(r.stage ?? "")) && isFinite(f) && f < 0 && isFinite(pj) && pj > 0 ? { ...r, forecastRaw: r.forecast, forecast: pj } : r; },
  },
  arip: {
    workbook: "pipeline",
    require: ["out of arip", "Acquisition Manager", "Edit Date"], exclude: [], tabInclude: /Arips to Deal Review/i, tabField: "__tab",
    schema: { name: "Opportunity Name", stage: "Stage", rep: "Acquisition Manager", followUp: "Follow Up Specialist",
      source: "Lead Source", projected: "Projected Net Revenue", newValue: "New Value", outArip: "out of arip", tab: "__tab" },
    dedupe: null, dateField: "date", dateCandidates: ["Edit Date"], repField: "rep",
  },
  arip_out_rev: {
    workbook: "transactions",
    require: ["New Value", "Opportunity Name"], exclude: [], tabInclude: /out of arip/i,
    schema: { id: "Opportunity ID", name: "Opportunity Name", owner: "Opportunity Owner", acqManager: "Acquisition Manager",
      acqManager2: "Acquisition Manager 2", followUp: "Follow Up Specialist", newValue: "New Value", oldValue: "Old Value",
      txType: "Transaction Type", source: "Lead Source", segment: "Marketing Segmentation",
      projNet: ["Projected Net Revenue"] },
    dedupe: null, dateField: "date", dateCandidates: ["Edit Date", "Date", "Created Date"], repFields: ["owner", "acqManager", "acqManager2", "followUp"],
  },
  arip_out: {
    workbook: "pipeline",
    require: ["New Value", "Opportunity ID", "Follow Up Specialist"], exclude: [], tabInclude: /Opps - Out of ARIP/i,
    schema: { id: "Opportunity ID", name: "Opportunity Name", owner: "Opportunity Owner", acqManager: "Acquisition Manager",
      acqManager2: "Acquisition Manager 2", followUp: "Follow Up Specialist", newValue: "New Value", oldValue: "Old Value",
      txType: "Transaction Type", icp: "ISA ICP Total Score", source: "Lead Source", segment: "Marketing Segmentation", projNet: ["Projected Net Revenue"] },
    dedupe: null, dedupeInPeriod: "id", dedupePrefer: (r) => isAripOut(r.newValue), dateField: "date", dateCandidates: ["Edit Date", "Date", "Created Date"], repFields: ["owner", "acqManager", "acqManager2", "followUp"],
  },
  tx_duration: {
    workbook: "transactions",
    require: ["Duration ARIP to Closed", "Transaction Type", "Arip Date"], exclude: [], tabInclude: /Median Duration/i,
    schema: { id: "Opportunity ID", name: "Opportunity Name", txType: "Transaction Type", aripDate: "Arip Date",
      closeDate: "Close Date", duration: "Duration ARIP to Closed", owner: "Opportunity Owner",
      acqManager: "Acquisition Manager", acqManager2: "Acquisition Manager 2", followUp: "Follow Up Specialist",
      dealReviewDate: "Date Moved to Deal Review", preMarketingDate: "Date Moved to Pre Marketing",
      marketingDate: "Date Moved to Marketing", buyerAripDate: "Date Moved to Buyer ARIP", underContractDate: "Under Contract Date",
      recordType: ["Opportunity Record Type", "Record Type"] }, // optional — falls back to a Stage History lookup by Opportunity ID
    dedupe: (r) => r.id, dateField: null, repFields: ["owner", "acqManager", "acqManager2", "followUp"],
  },
  stage_history: {
    // StageName field-history. To keep Coefficient refresh fast, this can be split into two single-filter
    // reports — "…Stage History Entries…" (New Value = a core stage) and "…Stage History Exits…" (Old Value =
    // a core stage). The loader unions any tab whose name contains "Stage History" and dedupes the core→core
    // rows that appear in both. A single full "All Opportunity Stage History" tab also still works unchanged.
    workbook: "transactions",
    require: ["Opportunity ID", "New Value", "Stage", "Edit Date"], exclude: [], tabInclude: /Stage History/i,
    schema: { id: "Opportunity ID", name: "Opportunity Name", recordType: "Opportunity Record Type", txType: "Transaction Type",
      oldValue: "Old Value", newValue: "New Value", stage: "Stage", forecast: "Total Forecasted Revenue",
      owner: "Opportunity Owner", acqManager: "Acquisition Manager", acqManager2: "Acquisition Manager 2", followUp: "Follow Up Specialist" },
    dedupe: (r) => [r.id, r.oldValue, r.newValue, r.date].join("|"), dateField: "date", dateCandidates: ["Edit Date"], repFields: ["owner", "acqManager", "acqManager2", "followUp"],
  },
  contracts_sent: {
    // Tasks workbook — "Contracts Sent x YTD - VPs" tab. Standard Salesforce Activity export
    // (same shape as the Talk Time tabs): one row per "Contract Sent" activity, credited to the
    // Assigned rep (VP), dated by Created Date. VP-only via the KPI's vpOnly gate; a few non-VP
    // strays can appear in Assigned (data hygiene) — see note. To lock rows to VPs only, add a
    // role check in the KPI qualify.
    workbook: "tasks",
    require: ["Assigned", "Subject"], exclude: [], tabInclude: /Contracts Sent/i,
    schema: { id: "Activity ID", account: "Company / Account", name: "Opportunity", subject: "Subject", owner: "Assigned" },
    dedupe: (r) => r.id, dateField: "date", dateCandidates: ["Created Date", "Date", "Start"], repField: "owner",
  },
  // ── VP to-do reports (Claude Reports workbook). Tabs are matched by headers; a Coefficient banner row is skipped.
  vp_callin: {
    workbook: "vp_reports", optional: true,
    require: ["Called In", "Start", "Assigned"], exclude: [],
    schema: { name: "Opportunity Name", subject: "Subject", start: "Start", calledIn: "Called In", calledInTime: "Called In Time",
      outcome: "Appointment Outcome", rep: "Assigned", owner: "Opportunity Owner" },
    dedupe: null, dateField: "date", dateCandidates: ["Start"], repField: "rep",
  },
  vp_pastdue: {
    workbook: "vp_reports", optional: true,
    require: ["Call Back Date & Time", "Stage", "Opportunity Owner"], exclude: [],
    schema: { contact: "Primary Contact", phone: "Best Contact Number", callback: "Call Back Date & Time", apptDate: "Appointment Date",
      stage: "Stage", name: "Opportunity Name", rep: "Opportunity Owner", url: "Record URL", notes: "Acquisition Manager Notes", action: "AM Action" },
    dedupe: null, dateField: "date", dateCandidates: ["Call Back Date & Time"], repField: "rep",
  },
  vp_feedback: {
    workbook: "vp_reports", optional: true,
    require: ["Appointment Feedback", "Opportunity Stage", "Start"], exclude: [],
    schema: { name: "Opportunity Name", subject: "Subject", stage: "Opportunity Stage", feedback: "Appointment Feedback", rep: "Assigned" },
    dedupe: null, dateField: "date", dateCandidates: ["Start"], repField: "rep",
  },
  arip_entered: {
    workbook: "opportunities",
    require: ["New Value", "Opportunity Owner", "Acquisition Manager"], exclude: [], tabInclude: /Opps\s*-\s*ARIP\s*-\s*(YTD|All Time)/i,
    schema: { id: "Opportunity ID", name: "Opportunity Name", owner: "Opportunity Owner", acqManager: "Acquisition Manager",
      acqManager2: "Acquisition Manager 2", followUp: "Follow Up Specialist", newValue: "New Value", oldValue: "Old Value", icp: "ISA ICP Total Score", txType: "Transaction Type",
      source: "Lead Source", detail: ["Lead Source Detail"], },
    dedupe: (r) => `${r.id}|${r.date}`, dedupeInPeriod: "id", dateField: "date", dateCandidates: ["Edit Date"], repFields: ["owner", "acqManager", "acqManager2", "followUp"],
  },
  appt_funnel: {
    workbook: "pipeline",
    require: ["Deals to Arip", "Created By", "Appointment Type"], exclude: [], tabInclude: /Totals Appt To Arip/i,
    schema: { name: "Opportunity Name", rep: "Created By", flag: "Deals to Arip", apptType: "Appointment Type", aripDate: "Arip Date" },
    dedupe: null, dateField: "date", dateCandidates: ["Created Date", "Create Date"], repField: "rep",
  },
  // Appointments SET — volume of appointments created, dated by Created Date.
  // Reads the Segment x Source tab (only appt tab carrying a Start column) so Set and Attended share one source.
  appointments: {
    workbook: "activities",
    require: ["Appointment Outcome", "Start"], exclude: [], tabInclude: /Segment x Source/i,
    schema: { name: "Opportunity Name", subject: "Subject", createdBy: "Created By", rep: "Assigned",
      outcome: "Appointment Outcome", eventType: "Event Type",
      icp: ["ISA ICP Total Score", "Total ICP Score", "ICP Total Score", "Total Tier 1 ICP", "ISA ICP", "ICP Score", "ICP"] },
    dedupe: null, dateField: "date", dateCandidates: ["Created Date", "Create Date"], repField: "createdBy",
  },
  // Appointments ATTENDED / Show Rate — dated by Start (when the appointment actually occurred).
  appointments_attended: {
    workbook: "activities",
    require: ["Appointment Outcome", "Start"], exclude: [], tabInclude: /Segment x Source/i,
    schema: { name: "Opportunity Name", subject: "Subject", createdBy: "Created By", rep: "Assigned",
      outcome: "Appointment Outcome", eventType: "Event Type" },
    dedupe: null, dateField: "date", dateCandidates: ["Start"], repField: "createdBy",
  },
  appts_seg: {
    workbook: "activities",
    require: ["Marketing Segmentation", "Opportunity Lead Source"], exclude: [], tabInclude: /Segment x Source/i,
    schema: { name: "Opportunity Name", subject: "Subject", eventType: "Event Type", createdBy: "Created By",
      outcome: "Appointment Outcome", rep: "Assigned", segment: "Marketing Segmentation", source: "Opportunity Lead Source" },
    dedupe: null, dateField: "date", dateCandidates: ["Created Date", "Create Date"], repField: "createdBy",
  },
  leads: {
    workbook: "marketing",
    require: ["Lead ID", "Lead Source"], exclude: [], tabExclude: /^All leads|Reactivated|Converted/i,
    schema: { leadId: "Lead ID", account: "Company / Account", status: "Lead Status",
      icp: "Total Tier 1 ICP", segment: "Marketing Segmentation", source: "Lead Source", detail: ["Lead Source Detail"],
      oppId: ["oppId", "Converted Opportunity ID", "Converted Opportunity: Opportunity ID"] }, // lead → opp link for cohort attribution
    dedupe: (r) => r.leadId, dateField: "date", dateCandidates: ["Create Date", "Created Date"], repField: null,
  },
  mkt_opps: {
    workbook: "marketing",
    require: ["Opportunity ID", "Lead Source"], exclude: [], tabInclude: /All Opps/i,
    schema: { id: "Opportunity ID", name: "Opportunity Name", source: "Lead Source", detail: ["Lead Source Detail"],
      segment: "Marketing Segmentation", icp: "Total ICP Score", isaIcp: "ISA ICP Total Score" },
    dedupe: (r) => r.id, dateField: "date", dateCandidates: ["Created Date"], repField: null,
  },
  reactivated: {
    workbook: "marketing",
    require: ["Lead ID", "Field / Event"], exclude: [], tabInclude: /Reactivated/i,
    schema: { leadId: "Lead ID", source: "Lead Source", segment: "Marketing Segmentation",
      oldValue: "Old Value", newValue: "New Value" },
    dedupe: (r) => r.leadId, dateField: "date", dateCandidates: ["Edit Date"], repField: null,
  },
  // Reactivations at event grain (one row per status change) — the cost panel counts only Dead → New Lead revives.
  mkt_revives: {
    workbook: "marketing",
    require: ["Lead ID", "Field / Event"], exclude: [], tabInclude: /Reactivated/i,
    schema: { leadId: "Lead ID", source: "Lead Source", oldValue: "Old Value", newValue: "New Value" },
    dedupe: (r) => `${r.leadId}|${r.date}|${r.oldValue}`, dateField: "date", dateCandidates: ["Edit Date"], repField: null,
  },
  // Reactivations by channel, from the "Reactivated Leads All Time" / "Reactivated Opportunity All Time" reports
  // (one row per status / stage change to New). Split SMS vs Call Center by Secondary Lead Attribution — see reactByChannel.
  // Optional: if the tabs are missing, the reactivated sub-rows just show "—".
  react_leads: {
    workbook: "marketing", optional: true,
    require: ["Lead ID", "Secondary Lead Attribution", "Old Value", "New Value"], exclude: ["Field / Event"], tabInclude: /Reactivated/i,
    schema: { leadId: "Lead ID", source: "Lead Source", secondary: "Secondary Lead Attribution", oldValue: "Old Value", newValue: "New Value",
      convOppId: ["Converted Opportunity ID", "ConvertedOpportunityId", "Converted Opportunity: Opportunity ID"] },
    dedupe: (r) => `${r.leadId}|${r.date}|${r.oldValue}`, dateField: "date", dateCandidates: ["Edit Date"], repField: null,
  },
  react_opps: {
    workbook: "marketing", optional: true,
    require: ["Opportunity ID", "Old Value", "New Value"], exclude: [], tabInclude: /Reactivated/i,
    schema: { id: "Opportunity ID", name: "Opportunity Name", source: "Lead Source", secondary: "Secondary Lead Attribution",
      oldValue: "Old Value", newValue: "New Value" },
    dedupe: (r) => `${r.id}|${r.date}|${r.oldValue}`, dateField: "date", dateCandidates: ["Edit Date"], repField: null,
  },
  // Lead → converted opportunity, from a "Converted Leads All Time" tab (Lead ID + Converted Opportunity ID; a raw SOQL
  // import's Id / ConvertedOpportunityId headers work too). Lets reactivated / cadence leads that converted carry revenue.
  // The lead counts ignore any tab with "Converted" in its name, so this tab can't inflate them.
  lead_conversions: {
    workbook: "marketing", optional: true,
    require: [], exclude: [], tabInclude: /Converted Leads/i,
    schema: { leadId: ["Lead ID", "Id"], convOppId: ["Converted Opportunity ID", "ConvertedOpportunityId", "Converted Opportunity: Opportunity ID"] },
    dedupe: (r) => (r.leadId ? String(r.leadId).trim() : null), dateField: null, repField: null,
  },
  // Cadence replies: smrtPhone incoming calls / texts (Task) to the cadence lines in CADENCE_LINES, from the
  // "Cadence Replies All Time" tab. Who/What ID decide the bucket — see cadenceKind. Optional until the tab exists.
  cadence_replies: {
    workbook: "marketing_cadences", optional: true,
    require: [], exclude: [], tabInclude: /Cadence Repl/i,
    schema: { taskId: ["Task ID", "Activity ID", "Id", "ID"], subject: "Subject", callType: ["Call Type", "CallType"],
      to: ["smrtPhone To Number", "To Number", "smrtDev__smrtPhone_To_Number__c"],
      from: ["smrtPhone From Number", "From Number", "smrtDev__smrtPhone_From_Number__c"],
      whoId: ["Who ID", "WhoId", "Name ID", "Lead/Contact ID", "Contact/Lead ID"],
      whatId: ["What ID", "WhatId", "Related To ID", "Related To: ID"], whatName: ["What.Name", "What Name", "Related To"],
      whoName: ["Who.Name", "Who Name"], body: ["Description", "Comments"], owner: ["Owner.Name", "Assigned"],
      recording: ["smrtDev__smrtPhone_Call_Recording__c", "smrtPhone Call Recording", "Call Recording"],
      duration: ["smrtDev__smrtPhone_Call_Duration__c", "smrtPhone Call Duration"],
      disposition: ["smrtDev__smrtPhone_Call_Disposition__c", "smrtPhone Call Status"] },
    dedupe: (r) => (r.taskId ? String(r.taskId).trim() : null), dateField: "date",
    dateCandidates: ["Created Date", "Created Date/Time", "CreatedDate", "Date"], repField: null,
    fixRow: (r) => ({ ...r, sentAt: r.date, date: isoToLocalDate(r.date) }), // raw API CreatedDate is UTC ISO → the local (Eastern) calendar day
  },
  // Seller emails: MassMailer emails logged as Tasks ("Email Sends" tab, Coefficient SOQL, last 90 days; Gia's
  // off-market buyer blasts are left out in the query). See emailChannels for how they split into the three email rows.
  email_sends: {
    workbook: "marketing_cadences", optional: true, require: [], exclude: [], tabInclude: /^Email Sends$/i,
    schema: { id: ["Id"], subject: ["Subject"], whoId: ["WhoId", "Who ID"], whatId: ["WhatId", "What ID"], sender: ["CreatedBy.Name", "Created By"] },
    dedupe: (r) => (r.id ? String(r.id).trim() : null), dateField: "date", dateCandidates: ["CreatedDate", "Created Date"], repField: null,
    fixRow: (r) => ({ ...r, sentAt: r.date, date: isoToLocalDate(r.date) }),
  },
  // ── Cadence texts sent + records available to text (Cadences workbook; see cadenceSends) ──
  // One row per text actually sent (Left Main "Sent SMS", Left_Main__LMR_SmsHistory__c). Headers are the raw API names
  // from the Coefficient SOQL import. CreatedDate is UTC ISO; fixRow keeps it as sentAt and dates the row in Eastern.
  cadence_sent: {
    workbook: "marketing_cadences", optional: true, require: [], exclude: [], tabInclude: /Cadence Texts Sent/i,
    schema: { id: ["Id"], step: ["Name"], templateId: ["Left_Main__SmsTemplate__c"],
      cadence: ["Left_Main__SmsTemplate__r.Left_Main__Folder__c", "Folder", "Cadence"],
      from: ["Left_Main__From__c"], to: ["Left_Main__To__c"],
      leadId: ["Left_Main__Lead__c"], leadName: ["Left_Main__Lead__r.Name"], leadStatus: ["Left_Main__Lead__r.Status"],
      oppId: ["Left_Main__Opportunity__c"], oppName: ["Left_Main__Opportunity__r.Name"], oppStage: ["Left_Main__Opportunity__r.StageName"],
      contactId: ["Left_Main__Contact__c"], how: ["Left_Main__Information__c"],
      oppIcp: ["Left_Main__Opportunity__r.ICP_Total_Score__c"], oppMot: ["Left_Main__Opportunity__r.ICP_Motivation__c"],
      oppTimeline: ["Left_Main__Opportunity__r.ICP_Timeline__c"], oppCondition: ["Left_Main__Opportunity__r.ICP_Condition__c"],
      leadIcp: ["Left_Main__Lead__r.Total_Tier_1_ICP__c"], leadMot: ["Left_Main__Lead__r.ICP_Motivation_New__c"] },
    dedupe: (r) => (r.id ? String(r.id).trim() : null), dateField: "date", dateCandidates: ["CreatedDate", "Created Date"], repField: null,
    fixRow: (r) => ({ ...r, sentAt: r.date, date: isoToLocalDate(r.date) }),
  },
  // The copy: every SMS template those texts used (cadence = the template's Folder).
  cadence_templates: {
    workbook: "marketing_cadences", optional: true, require: [], exclude: [], tabInclude: /Cadence Templates/i,
    schema: { id: ["Id"], name: ["Name"], cadence: ["Left_Main__Folder__c", "Folder"], object: ["Left_Main__Object__c"],
      status: ["Left_Main__Status__c"], body: ["Left_Main__Body__c", "Body"] },
    dedupe: (r) => (r.id ? String(r.id).trim() : null), dateField: null, repField: null,
  },
  // Records available to text = the Salesforce reports "Nurture Lead - SMS Texts" (00OjA000001uGJFUA2) and
  // "Nurture SMS - Opps" (00OjA000001uGKrUAM), imported hourly by Coefficient into the Cadences workbook.
  avail_leads: {
    workbook: "marketing_cadences", optional: true, require: [], exclude: [], tabInclude: /Nurture Lead.*SMS/i,
    schema: { id: ["Lead ID", "Id"], name: ["Company / Account", "Name"], phone: ["Phone"], status: ["Lead Status", "Status"], owner: ["Lead Owner", "Owner.Name"] },
    dedupe: (r) => (r.id ? String(r.id).trim() : null), dateField: null, repField: null,
  },
  avail_opps: {
    workbook: "marketing_cadences", optional: true, require: [], exclude: [], tabInclude: /Nurture SMS.*Opp/i,
    schema: { id: ["Opportunity ID", "Id"], name: ["Opportunity Name", "Name"], stage: ["Stage", "StageName"], owner: ["Opportunity Owner", "Owner.Name"] },
    dedupe: (r) => (r.id ? String(r.id).trim() : null), dateField: null, repField: null,
  },
  // Left Main cadence log: texts each cadence marked Completed, by month of this year (Sent SMS Leads / Sent SMS Opps).
  cadence_log_leads: {
    workbook: "marketing_cadences", optional: true, require: [], exclude: [], tabInclude: /Sent SMS Leads/i,
    schema: { month: ["SendMonth"], cadence: ["CadenceName"], sent: ["SmsSent"] }, dedupe: null, dateField: null, repField: null,
  },
  cadence_log_opps: {
    workbook: "marketing_cadences", optional: true, require: [], exclude: [], tabInclude: /Sent SMS Opps/i,
    schema: { month: ["SendMonth"], cadence: ["CadenceName"], sent: ["SmsSent"] }, dedupe: null, dateField: null, repField: null,
  },
  // PPL spend (Marketing › Channel goals › PPL › PPL spend): Property Leads PPL leads with their Lead Cost, from a
  // Coefficient custom-SOQL import in the PT3 Marketing workbook. Headers are the raw API names (Lead_Cost__c…);
  // Salesforce report labels work too. CreatedDate is UTC ISO → the Eastern calendar day. See pplSpend / PPL_SPEND.
  ppl_spend: {
    workbook: "marketing_pt3", optional: true,
    require: [], exclude: [], tabInclude: /PPL|Property Lead/i,
    schema: { id: ["Id", "Lead ID"], name: ["Name", "Lead Name"], status: ["Status", "Lead Status"], source: ["LeadSource", "Lead Source"],
      detail: ["Lead_Source_Detail__c", "Lead Source Detail"], cost: ["Lead_Cost__c", "Lead Cost"], owner: ["Owner.Name", "Lead Owner"],
      quality: ["PPL_Qualtiy__c", "PPL Quality"], refundRequired: ["PPL_Refund_Required__c", "PPL Refund Required?"],
      refundReason: ["PPL_Refund_Reason__c", "PPL Refund Reason?"], refundSubmitted: ["PPL_Refund_Submitted__c", "PPL Refund Submitted?"],
      refundReceived: ["PPL_Refund_Received__c", "PPL Refund Received?"] },
    dedupe: (r) => (r.id ? String(r.id).trim() : null), dateField: "date",
    dateCandidates: ["CreatedDate", "Created Date", "Create Date"], repField: null,
    fixRow: (r) => ({ ...r, date: isoToLocalDate(r.date) }),
  },
  // Google search (Marketing › Channel goals › SEO › Google search): one row per day of organic Google Search
  // results for lvghomes.com, from Coefficient's Search Console import. Aggregate only — no link to leads. See gscSearch.
  gsc_daily: {
    workbook: "seo_ppc", optional: true,
    require: [], exclude: ["Query"], tabInclude: /^(?!.*quer).*(GSC|Search Console)/i,
    schema: { clicks: "Clicks", impressions: "Impressions", ctr: "CTR", position: ["Position", "Avg Position", "Average Position"] },
    dedupe: (r) => (r.date ? String(r.date).slice(0, 10) : null), dateField: "date", dateCandidates: ["Date"], repField: null,
  },
  // Search Console by day × query × page ("GSC: Queries", Coefficient, SEO/PPC workbook) → non-branded clicks and
  // seller-search CTR for the SEO targets (C13). Search Console hides rare queries, so these totals run below gsc_daily.
  gsc_queries: {
    workbook: "seo_ppc", optional: true, require: ["Query"], exclude: [], tabInclude: /GSC.*quer/i,
    schema: { page: "Page", query: "Query", clicks: "Clicks", impressions: "Impressions" },
    dedupe: (r) => `${r.date}|${r.query}|${r.page}`, dateField: "date", dateCandidates: ["Date"], repField: null,
  },
  // GA4 (Coefficient, SEO/PPC workbook): sessions by day × channel × source / medium × landing page ("GA4: Landing pages")
  // and Google Ads clicks / impressions / cost by day × campaign ("GA4: Google Ads", zero until Ads is linked to GA4).
  ga4_pages: {
    workbook: "seo_ppc", optional: true, require: ["Landing page"], exclude: [], tabInclude: /GA4.*landing/i,
    schema: { channel: "Session default channel group", sourceMedium: "Session source / medium", page: "Landing page",
      sessions: "Sessions", users: "Total users", engaged: "Engaged sessions",
      thankYou: ["Key event count for lh_lead_thank_you"], formSubmit: ["Key event count for form_submit"] },
    dedupe: (r) => `${r.date}|${r.channel}|${r.sourceMedium}|${r.page}`, dateField: "date", dateCandidates: ["Date"], repField: null,
  },
  ga4_ads: {
    workbook: "seo_ppc", optional: true, require: ["Ads clicks"], exclude: [], tabInclude: /GA4.*ads/i,
    schema: { campaign: ["Session Google Ads campaign", "Google Ads campaign"], sessions: "Sessions", clicks: "Ads clicks",
      impressions: "Ads impressions", cost: "Ads cost", thankYou: ["Key event count for lh_lead_thank_you"], formSubmit: ["Key event count for form_submit"] },
    dedupe: (r) => `${r.date}|${r.campaign}`, dateField: "date", dateCandidates: ["Date"], repField: null,
  },
  // Marketing Metrics/Planning (Jared's sheet, read only): one row per channel with monthly Leads Created / Opps Created /
  // Deals Created / Closed Revenue. When it loads, these are the Channel goals (see applyPlanGoals); KPI_Targets_by_Role
  // then only maps each channel to its Lead Source(s). The channel name sits in column A, which has no header.
  mkt_plan: {
    workbook: "marketing_plan", optional: true, require: ["Leads Created", "Closed Revenue"], exclude: [], tabInclude: null,
    schema: { channel: ["__c0"], lead: ["Leading indicator"], targets: ["Number of avaialble records", "Number of available records"], note: ["__c8"], leads: "Leads Created", opps: "Opps Created", arip: "Deals Created", rev: "Closed Revenue" },
    dedupe: null, dateField: null, repField: null,
  },
  // ── Marketing cost attribution — PT2 Marketing workbook (QuickBooks + Rippling imports). See MKT_COST.
  mkt_spend: { // QuickBooks "Vendor Expenses by Month" pivot: Vendor × month columns (+ Total). Kept raw and unpivoted in buildMktCostModel.
    workbook: "marketing_pt2",
    require: ["Vendor"], exclude: ["Vendor Type"], tabInclude: /Marketing Spend COGS/i, tabField: "__tab", passthrough: true,
    schema: {}, dedupe: null, dateField: null, repField: null,
  },
  mkt_vendor_map: { // Vendor → Lead Source(s) + Vendor Type (Software / Service = direct, Data = shared)
    workbook: "marketing_pt2",
    require: ["Vendor"], exclude: [], tabInclude: /Vendor x Lead Source/i,
    schema: { vendor: "Vendor", sources: ["Lead Source(s)", "Lead Source", "Lead Sources"], detail: ["Lead Source Detail"], type: "Vendor Type" },
    dedupe: null, dateField: null, repField: null,
  },
  mkt_roster: { // Rippling roster — only identity + title are read (no DOB / comp / contact fields)
    workbook: "marketing_pt2",
    require: ["Employee - ID", "Title"], exclude: [], tabInclude: /Roster/i, tabExclude: /addition|manual/i,
    schema: { empId: "Employee - ID", name: "Employee", first: "Legal first name", last: "Legal last name", title: "Title", status: "Employment status" },
    dedupe: (r) => r.empId || null, dateField: null, repField: null,
  },
  mkt_roster_add: { // optional hand-kept tab for people not in Rippling (e.g. former callers): Legal first name, Legal last name, Title
    workbook: "marketing_pt2",
    require: ["Legal first name", "Legal last name", "Title"], exclude: [], tabInclude: /Roster.*(addition|manual)/i, optional: true,
    schema: { empId: "Employee - ID", name: "Employee", first: "Legal first name", last: "Legal last name", title: "Title" },
    dedupe: null, dateField: null, repField: null,
  },
  mkt_labor: { // QuickBooks P&L detail of contractor pay; Rippling journal memos carry the payee + pay period
    workbook: "marketing_pt2",
    require: ["Memo/Description", "Amount"], exclude: [], tabInclude: /Contractor Payments/i,
    schema: { account: "Distribution Account", txType: "Transaction Type", postDate: "Date", payee: "Name", memo: "Memo/Description", amount: "Amount" },
    dedupe: null, dateField: null, repField: null,
  },
  leads_claimed: {
    workbook: "leads_wb",
    require: ["Lead ID", "New Value", "Edit Date"], exclude: [], tabInclude: /Leads Claimed/i,
    schema: { leadId: "Lead ID", account: "Company", status: "Lead Status", icp: "Total Tier 1 ICP",
      rep: "New Value", oldValue: "Old Value", claimedAt: "Edit Date" },
    dedupe: (r) => `${String(r.rep).trim()}|${r.leadId}`, dateField: "date", dateCandidates: ["Edit Date"], repField: "rep",
  },
  leads_deaded: {
    workbook: "leads_wb",
    require: ["Lead ID", "Edited By", "Edit Date"], exclude: [], tabInclude: /Leads Deaded/i,
    schema: { leadId: "Lead ID", account: "Company", status: "Lead Status", icp: "Total Tier 1 ICP",
      rep: "Edited By", oldValue: "Old Value", newValue: "New Value" },
    dedupe: (r) => `${String(r.rep).trim()}|${r.leadId}`, dateField: "date", dateCandidates: ["Edit Date"], repField: "rep",
  },
  calls: {
    workbook: "tasks",
    require: ["Assigned", "smrtPhone Call Duration (Minutes)"], exclude: [], tabInclude: /Talk Time/i,
    schema: { account: "Company / Account", subject: "Subject", rep: "Assigned", status: "Status", task: "Task",
      durationMin: "smrtPhone Call Duration (Minutes)", qc: "smrtPhone QC Y/N" },
    dedupe: null, dateField: "date", dateCandidates: ["Date", "Created Date", "Create Date", "Completed Date"], repField: "rep",
  },
  // Avg talk time per INBOUND CHANNEL — "Average Talk Time Per Inbound x YTD" tab in the Speed to Lead
  // workbook. One row per call (task), carrying its duration, the lead's inbound channel (Lead Source),
  // and the call's own Created Date (dated on "Created Date Task" per spec). repField = Assigned rep so the
  // tile still honors Team/Rep scope; the channel split is a custom breakout on the KPI (not rep-based).
  talk_time_channel: {
    workbook: "speed_to_lead",
    require: ["smrtPhone Call Duration (Minutes)", "Lead Source"], exclude: [], tabInclude: /Average Talk Time Per Inbound/i,
    schema: { rep: "Assigned To: Full Name", subject: "Subject", account: "Company",
      durationMin: "smrtPhone Call Duration (Minutes)", source: "Lead Source" },
    dedupe: null, dateField: "date", dateCandidates: ["Created Date Task", "Created Date", "Create Date"], repField: "rep",
  },
  opps_assigned: {
    workbook: "opportunities_pt2",
    require: [], exclude: [], tabInclude: /Opps Assigned x YTD/i, tabField: "__tab",
    schema: { id: "Opportunity ID", name: "Opportunity Name", owner: "Opportunity Owner", createdBy: "Created By", tab: "__tab" },
    dedupe: (r) => (r.id ? `${r.tab}|${r.id}` : null), dateField: "date",
    dateCandidates: ["Created Date", "Create Date"], repField: "rep",
  },
  opps_deaded: {
    workbook: "opportunities_pt2",
    require: [], exclude: [], tabInclude: /Opportunities Deaded x YTD/i, tabField: "__tab",
    schema: { id: "Opportunity ID", name: "Opportunity Name", editedBy: "Edited By", tab: "__tab" },
    dedupe: (r) => (r.id ? `${r.tab}|${r.id}` : null), dateField: "date",
    dateCandidates: ["Edit Date", "Edited Date"], repField: "rep",
  },
  closed_opps: {
    workbook: "opportunities_pt2",
    require: [], exclude: [], tabInclude: /Closed Opps x YTD/i,
    schema: { id: "Opportunity ID", owner: "Opportunity Owner", name: "Opportunity Name",
      revenue: ["Total Forecasted Revenue", "Total Net Revenue", "Net Revenue"], acqManager: "Acquisition Manager",
      acqManager2: "Acquisition Manager 2", followUp: "Follow Up Specialist", listingPartner: "Listing Partner", closeDate: "Close Date", txType: "Transaction Type",
      source: "Lead Source", recordType: "Opportunity Record Type" },
    dedupe: (r) => (r.id != null && r.id !== "" ? String(r.id) : null), dateField: "closeDate",
    repField: "owner", repFields: ["owner", "acqManager", "acqManager2", "followUp"],
  },
  // Optional historical closed deals (e.g. "Closed Opps x All Time") — read only by the marketing cost panel to
  // unlock lifetime / trailing-12 windows; the Sales tab keeps using closed_opps (YTD). Same columns as the YTD tab.
  closed_opps_hist: {
    workbook: "opportunities_pt2",
    require: ["Opportunity ID", "Close Date"], exclude: [], tabInclude: /Closed Opps x (All Time|Last Year|20\d\d)/i,
    schema: { id: "Opportunity ID", name: "Opportunity Name", revenue: ["Total Forecasted Revenue", "Total Net Revenue", "Net Revenue"],
      closeDate: "Close Date", source: "Lead Source", detail: ["Lead Source Detail"], recordType: "Opportunity Record Type" },
    dedupe: (r) => (r.id != null && r.id !== "" ? String(r.id) : null), dateField: "closeDate", repField: null, optional: true,
  },
  listing_pipeline: {
    workbook: "opportunities_pt2",
    require: ["Total Listing Commission Percentage", "Stage", "Opportunity Name"], exclude: [], tabInclude: /Listing Pipeline x YTD/i, tabField: "sourceTab",
    schema: { stage: "Stage", name: "Opportunity Name", forecast: "Total Forecasted Revenue", recordType: "Opportunity Record Type",
      owner: "Opportunity Owner", acqManager: "Acquisition Manager", acqManager2: "Acquisition Manager 2", followUp: "Follow Up Specialist", sourceTab: "sourceTab" },
    dedupe: (r) => r.name, dateField: null, repField: null,
  },
  listing_appts: {
    workbook: "activities",
    require: ["Appointment Outcome", "Event Type"], exclude: [], tabInclude: /Appts YTD x Month/i,
    schema: { subject: "Subject", createdBy: "Created By", rep: "Assigned", outcome: "Appointment Outcome", eventType: "Event Type" },
    dedupe: null, dateField: "date", dateCandidates: ["Created Date", "Create Date"], repField: "rep",
  },
  live_transfers: {
    workbook: "leads_wb",
    require: ["Live Transfer Attempted?"], exclude: [], tabInclude: /Live Transfer/i, companyScope: true,
    schema: { leadId: "Lead ID", attempted: "Live Transfer Attempted?", connected: "Live Transfer Connected?", source: "Lead Source" },
    dedupe: null, dateField: "date", dateCandidates: ["Created Date", "Create Date"], repField: null,
  },
  directory: {
    workbook: "context",
    require: ["REP", "TEAM"], exclude: [],
    schema: { rep: "REP", name: "REP", role: "ROLE", team: "TEAM", department: "Department" },
    dedupe: (r) => r.rep, dateField: null, repField: null,
  },
  // Comp plan rules (Context › Comp_Plans). Row Type: KPI (Key = KPI id, Weight, Cash Weight, Cap) · Tier / Cash Tier
  // (Tier Min, Payout) · Rep (Key = rep name, Note, No Cash). Optional Month ("2026-12" / "Dec 2026": applies from
  // that month until a later Month; blank = every month) and Target (flat monthly). Built-in COMP_MONTHS is the fallback.
  comp_plans: {
    workbook: "context", optional: true,
    require: ["Row Type", "Plan", "Key"], exclude: [],
    schema: { rowType: "Row Type", plan: "Plan", key: "Key", label: "Label", weight: "Weight", cashWeight: "Cash Weight", cap: "Cap",
      tierMin: "Tier Min", payout: "Payout", note: "Note", noCash: "No Cash", month: "Month", target: "Target" },
    dedupe: null, dateField: null, repField: null,
  },
  targets: {
    workbook: "context",
    require: ["KPI", "Target"], exclude: [],
    schema: { kpiId: "KPI", scope: "Scope", scopeValue: "Scope Value", period: "Period", value: "Target", leadSources: "Lead Source(s)",
      leadDetail: ["Lead Source Detail", "Lead Source Detail(s)"] }, // optional: narrows a Channel row to Lead Source + Detail (e.g. Website + SEO)
    dedupe: null, dateField: null, repField: null,
  },
  speed_to_lead: {
    workbook: "speed_to_lead",
    require: ["Speed to Lead Claimed Date & Time", "Lead Source"], exclude: [],
    tabInclude: /Speed to Lead X YTD/i, tabField: "__tab",
    schema: {
      id: ["Lead ID", "Opportunity ID"], name: ["Company / Account", "Company", "Opportunity Name"],
      claimed: "Speed to Lead Claimed Date & Time", editDate: "Edit Date",
      createdTime: "Created time", createdDate: "Create Date",
      icp: ["Total Tier 1 ICP", "Total ICP Score"], source: "Lead Source",
      newValue: "New Value", tab: "__tab",
    },
    dedupe: null, dateField: null, repField: null,
  },
  // Dispositions — campaign-member grain (one row per buyer/prospect per campaign). Stable Salesforce IDs
  // (Opportunity ID, Campaign ID) enable cross-referencing to Opportunities/Transactions without text joins.
  // Aggregate/stage-based, not per-rep, so it's consumed directly by DispositionsView rather than the KPI path.
  dispositions: {
    workbook: "dispositions",
    require: ["Opportunity ID", "Campaign ID", "Campaign Member Status"], exclude: [],
    tabInclude: /Opportunities.*Campaigns/i,
    schema: {
      oid: "Opportunity ID", oppName: "Opportunity Name", stage: "Stage",
      campId: "Campaign ID", campName: "Campaign Name",
      campStatus: "Campaign Status", memberStatus: "Campaign Member Status", member: "Full Name",
      source: "Campaign Member Source", txType: "Transaction Type",
      // cumulative "ever-reached" checkboxes (1/0) — sparse now, backfills over time
      cbInterested: "Interested", cbConfirmed: "Confirmed Walkthrough",
      cbWalkNew: "Walkthrough Attended - New", cbOffer: "Walkthrough Attended - Offer Made",
    },
    dedupe: null, dateField: "date", dateCandidates: ["Member Status Update Date"], repField: null,
  },
  // Underwriting — cycle time. "Time to UW Complete x YTD" tab. One row per underwriting record; carries the
  // appt-set and UW-complete timestamps used for the Appt Set -> UW Complete duration. Date axis = appt set
  // ("Date/Time is Appt Set") — the window shows the deals UW was requested on (so pending/backlog rows, which
  // have no complete date yet, still fall in the window and count correctly).
  uw_cycle: {
    workbook: "underwriting",
    require: ["Opportunity ID", "Date/Time is Appt Set", "Date/Time Underwriting Complete"], exclude: [],
    tabInclude: /Time to UW Complete/i,
    schema: {
      oid: "Opportunity ID", oppName: "Opportunity Name", uwId: "Underwriting ID", uwName: "Underwriting Name",
      uwComplete: "Date/Time Underwriting Complete", offering: "Date Moved to Appt Set Offering",
      apptSet: "Date/Time is Appt Set", underwriter: "Underwriter: Full Name", dd: "Due Diligence Specialist",
    },
    dedupe: (r) => r.uwId || (r.oid ? `${r.oid}|${r.apptSet}` : null),
    dateField: "date", dateCandidates: ["Date/Time is Appt Set"],
    repField: "underwriter", repFields: ["underwriter", "dd"],
  },
  // Sales › Tier One: Call Center / Text Message Campaign leads and opps with their Tier 1 Agent. Coefficient custom SOQL
  // imports "Tier 1 Leads" and "Tier 1 Opps" in the Leads workbook (raw API headers, last 400 days, hourly). Dated in the view.
  tier1_leads: {
    workbook: "leads_wb", optional: true,
    require: ["Id", "LeadSource", "IsConverted"], exclude: [], tabInclude: /tier\s*1\s*leads/i,
    schema: { id: "Id", created: "CreatedDate", source: "LeadSource", status: "Status", converted: "IsConverted", convDate: "ConvertedDate",
      convOpp: "ConvertedOpportunityId", agent: "Tier_1_Agent_lookup__r.Name", owner: "Owner.Name" },
    dedupe: (r) => (r.id ? String(r.id).trim() : null), dateField: null, repField: null,
  },
  tier1_opps: {
    workbook: "leads_wb", optional: true,
    require: ["Id", "StageName", "LeadSource"], exclude: [], tabInclude: /tier\s*1\s*opps/i,
    schema: { id: "Id", name: "Name", created: "CreatedDate", source: "LeadSource", stage: "StageName", apptSet: "Date_Time_Path_is_Appointment_Set__c",
      aripDate: "Arip_Date__c", drDate: "Date_Moved_to_Deal_Review__c", closeDate: "CloseDate", revenue: "Total_Forecasted_Revenue__c",
      agent: "Tier_1_Agent_lookup__r.Name", owner: "Owner.Name" },
    dedupe: (r) => (r.id ? String(r.id).trim() : null), dateField: null, repField: null,
  },
  // Sales › Tier One › Talked to a human: smrtPhone calls of 1+ minute where someone picked up (Task, TaskSubtype = Call,
  // smrtPhone Call Duration >= 60 s, a disposition that isn't No Answer / voicemail / skip / spam / wrong number). Two
  // Coefficient custom SOQL tabs in the Leads workbook, raw API headers: "Tier 1 Talks - Leads" (WhoId = a Tier 1 lead) and
  // "Tier 1 Talks - Opps" (WhatId = the opp a Tier 1 lead converted into). Unioned and deduped by Task Id. Optional.
  t1_talks: {
    workbook: "leads_wb", optional: true,
    require: ["Id", "WhoId", "WhatId", "smrtDev__smrtPhone_Call_Duration__c"], exclude: [], tabInclude: /tier\s*1\s*talks/i,
    schema: { id: "Id", created: "CreatedDate", who: "WhoId", what: "WhatId", dur: "smrtDev__smrtPhone_Call_Duration__c",
      dispo: "smrtDev__smrtPhone_Call_Disposition__c", callType: "CallType", owner: "Owner.Name" },
    dedupe: (r) => (r.id ? String(r.id).trim() : null), dateField: null, repField: null,
  },
  // Marketing › Contact rate by lead source: every smrtPhone call (inbound or outbound) of 1+ minute, any source, from the
  // "All Talks 1min" tab (Calls workbook). CreatedDate is already Eastern local time ("2026-11-30 19:20:14"). Optional.
  // r145: Marketing › Contact after the appointment. Two Salesforce reports imported hourly into the Calls workbook:
  // "Appts for Contact Rate" (Consultation / Contract appointments on opps, Start in the last 180 days, Assigned = VP, opp AM)
  // and "Opp Calls 1min Contact Rate" (calls of 60+ seconds logged on opps, last 180 days, Assigned = who made the call). Optional.
  appt_contact: {
    workbook: "calls", optional: true,
    require: ["Activity ID", "Start", "Assigned", "Acquisition Manager"], exclude: [], tabInclude: /appts for contact/i,
    schema: { id: "Activity ID", opp: "Opportunity ID", name: "Opportunity Name", subject: "Subject", eventType: "Event Type", start: "Start",
      outcome: "Appointment Outcome", vp: "Assigned", createdBy: "Created By", am: "Acquisition Manager", am2: "Acquisition Manager 2" },
    dedupe: (r) => (r.id ? String(r.id).trim() : null), dateField: null, repField: null,
  },
  opp_calls: {
    workbook: "calls", optional: true,
    require: ["Activity ID", "Created Date/Time", "smrtPhone Call Duration"], exclude: [], tabInclude: /opp calls 1min/i,
    schema: { id: "Activity ID", opp: "Opportunity ID", rep: "Assigned", created: "Created Date/Time", callType: "Call Type",
      dur: "smrtPhone Call Duration", status: "smrtPhone Call Status", dispo: "Call Disposition" },
    dedupe: (r) => (r.id ? String(r.id).trim() : null), dateField: null, repField: null,
  },
  // r146: calls of 60+ seconds logged on leads, last 180 days ("Lead Calls 1min Contact Rate" report, Calls workbook, hourly). Optional.
  lead_calls: {
    workbook: "calls", optional: true,
    require: ["Activity ID", "Lead ID", "Created Date/Time", "smrtPhone Call Duration"], exclude: [], tabInclude: /lead calls 1min/i,
    schema: { id: "Activity ID", lead: "Lead ID", rep: "Assigned", created: "Created Date/Time", callType: "Call Type",
      dur: "smrtPhone Call Duration", status: "smrtPhone Call Status", dispo: "Call Disposition" },
    dedupe: (r) => (r.id ? String(r.id).trim() : null), dateField: null, repField: null,
  },
  // r153: incoming texts logged on leads, last 180 days ("Lead Texts In Contact Rate" report, Calls workbook). Optional.
  lead_texts: {
    workbook: "calls", optional: true,
    require: ["Activity ID", "Lead ID"], exclude: [], tabInclude: /lead texts in/i,
    schema: { id: "Activity ID", lead: "Lead ID", created: ["Created Date/Time", "Created Date"], subject: "Subject", body: ["Comments", "Description", "Full Comments"] },
    dedupe: (r) => (r.id ? String(r.id).trim() : null), dateField: null, repField: null,
  },
  all_talks: {
    workbook: "calls", optional: true,
    require: ["Id", "Duration"], exclude: [], tabInclude: /all talks/i,
    schema: { id: "Id", created: "CreatedDate", lead: "Lead", opp: "Opportunity", dur: "Duration", type: "Type", campaign: "Campaign", status: ["Call Status"] },
    dedupe: (r) => (r.id ? String(r.id).trim() : null), dateField: null, repField: null,
  },
  // Marketing › Email KPIs: Salesforce email records (EmailMessage) with open tracking and replies (incoming with ReplyTo). Optional.
  email_msgs: {
    workbook: "email_tracking", optional: true,
    // r142: Coefficient import of the Salesforce report "Emails Sent (Dashboard Feed)" (Public Reports; outgoing only, last
    // 90 days, no buyer blasts), tab "Emails Sent (Dashboard Feed)". Incoming emails are no longer loaded (personal addresses).
    require: ["Subject"], exclude: [], tabInclude: /emails sent|email messages/i,
    schema: { id: ["Email Message ID", "Id"], created: ["Created Date", "CreatedDate"], from: ["From Address", "From"], subject: ["Subject"],
      incoming: ["Is Incoming", "Incoming"], tracked: ["Is Tracked", "IsTracked"], opened: ["IsOpened"], firstOpened: ["First Opened", "FirstOpenedDate"], replyTo: ["ReplyTo"] },
    dedupe: (r) => (r.id ? String(r.id).trim() : null), dateField: null, repField: null,
  },
  // Marketing › Email tab: one row per MassMailer email event (raw API values: processed, delivered, deferred, bounce, dropped,
  // suppressed, failure, open, click, unsubscribe, spamreport). Message = SendGrid message id, so events of one email group.
  mm_events: {
    // Coefficient import of the Salesforce report "Seller Email Events (Dashboard Feed)" (Public Reports; last 90 days,
    // buyer blasts / warm-up / test sends filtered in the report), tab "Seller Email Events" in the Email Tracking workbook.
    workbook: "email_tracking", optional: true,
    require: ["Event"], exclude: [], tabInclude: /seller email events/i,
    schema: { created: ["MassMailer Email Status: Created Date", "Created Date", "CreatedDate"], event: ["Event"],
      template: ["MassMailer Outreach: Template Name", "Template Name", "Template"], from: ["MassMailer Outreach: From Email", "From Email", "From"],
      rec: ["Record Id"], msg: ["Message ID", "Message"], bounceType: ["Bounce Type"] },
    dedupe: null, dateField: null, repField: null,
  },
  // Marketing › smrtDialer campaign activity: one row per smrtDialer call (smrtPhone Log with a campaign name), Dialer workbook. Optional.
  dialer_activity: {
    workbook: "dialer", optional: true,
    require: ["Campaign", "Duration"], exclude: [], tabInclude: /smrtdialer activity/i,
    schema: { created: "CreatedDate", campaign: "Campaign", dur: "Duration" },
    dedupe: null, dateField: null, repField: null,
  },
  // Underwriting — deals that died after ARIP, with the Dead Opportunity Reason. "Dead After ARIP" tab in the Underwriting
  // workbook: Coefficient custom SOQL on Opportunity (StageName = Dead, Arip_Date__c set), raw API headers. Optional.
  dead_after_arip: {
    workbook: "underwriting", optional: true,
    require: [], exclude: [], tabInclude: /dead.*after.*arip/i,
    schema: { id: ["Id", "Opportunity ID"], name: ["Name", "Opportunity Name"], reason: ["Dead_Opportunity_Reason__c", "Dead Opportunity Reason"],
      aripDate: ["Arip_Date__c", "Arip Date"], recordType: ["RecordType.Name", "Opportunity Record Type"], owner: ["Owner.Name", "Opportunity Owner"],
      vp: ["Acquisition_Manager__r.Name", "Vice President"], am: ["Leead_Manager__r.Name", "Acquisition Manager"],
      underwriter: ["Underwriter__r.Name", "Underwriter"], dd: ["Due_Diligence_Specialist__r.Name", "Due Diligence Specialist"] },
    dedupe: (r) => (r.id ? String(r.id).trim() : null), dateField: "date", dateCandidates: ["Last_Deaded_Date__c", "Last Deaded Date"], repField: null,
    fixRow: (r) => ({ ...r, deadAt: r.date, date: isoToLocalDate(r.date) }),
  },
  // Underwriting metrics (Jackson's Dec 22 hand-off): the Underwriting Audit workbook. "Data sheet Leverage Closed Metrics"
  // is the audit's calculation tab (headers on row 4, includes the manual corrections typed into it); "Underwriting
  // As-is Versus Sales prcie" is the uncorrected Salesforce import, used only to spot ARVs that were backed out of the
  // sale price (ARV = sale ÷ 75% but not the Salesforce ARV). No Salesforce ID on either yet: matched to closings by name.
  uw_audit_calc: {
    workbook: "uw_audit", optional: true,
    require: ["Opportunity: Opportunity Name", "Opportunity: Accepted Offer Amount (End Buyer)", "Opportunity: Transaction Type"], exclude: [],
    tabInclude: /Data sheet Leverage Closed Metrics/i,
    schema: { name: "Opportunity: Opportunity Name", sale: "Opportunity: Accepted Offer Amount (End Buyer)", asIs: "As Is Valuation",
      arv: "ARV", rehab: "Underwriter's Rehab Estimate", txType: "Opportunity: Transaction Type" },
    dedupe: null, dateField: null, repField: null,
  },
  uw_audit_sf: {
    workbook: "uw_audit", optional: true,
    require: ["Opportunity: Opportunity Name", "ARV"], exclude: [], tabInclude: /As-is Versus Sales/i,
    schema: { name: "Opportunity: Opportunity Name", arv: "ARV" },
    dedupe: null, dateField: null, repField: null,
  },
  // Underwriting — accuracy (valuation delta). "Closed Deals x YTD Underwriting" tab. One row per closed deal.
  // NOTE: the tab has TWO "As Is Valuation" columns; rowsToObjects de-dups repeats, so the 1st stays "As Is
  // Valuation" (opportunity as-is, source of truth) and the 2nd becomes "As Is Valuation (2)" (underwriting-
  // record as-is, fallback). No date column on the tab -> dated lens is a close-date join done in the view.
  uw_accuracy: {
    workbook: "underwriting",
    require: ["Opportunity ID", "Accepted Offer Amount (End Buyer)", "Opportunity Record Type"], exclude: [],
    tabInclude: /Closed Deals.*Underwriting/i,
    schema: {
      oid: "Opportunity ID", oppName: "Opportunity Name", feName: "Front-End Opportunity: Opportunity Name",
      recordType: "Opportunity Record Type", uwId: "Underwriting ID", uwName: "Underwriting Name",
      underwriter: "Underwriter: Full Name", dd: "Due Diligence Specialist",
      asIs: "As Is Valuation", asIsUw: ["As Is Valuation.1", "As Is Valuation (2)"],
      contractPrice: "Underlying Contract Price (Seller)", endBuyer: "Accepted Offer Amount (End Buyer)", arv: "ARV",
      // Preferred back-end basis: the front-end opp's ARV pulled directly onto the row by the report (no name
      // matching). Null today; lights up automatically if a "Front-End Opportunity: ARV" column is added.
      feArv: ["Front-End Opportunity: ARV", "Front-End Opportunity: After Repair Value", "Front-End ARV"],
      feId: ["Front-End Opportunity: Opportunity ID", "Front-End Opportunity ID"],
    },
    dedupe: (r) => r.oid || r.uwId || null, dateField: null, repField: "underwriter", repFields: ["underwriter", "dd"],
  },
};

const SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets";
const q = (title) => encodeURIComponent("'" + String(title).replace(/'/g, "''") + "'");

// Google allows a set number of Sheets reads per minute. When the dashboard hits that limit (several loads close
// together), wait and try again instead of failing: up to 4 retries, 15 s → 60 s apart, about 2½ minutes in all.
const isQuota = (e) => /quota|rate limit|RESOURCE_EXHAUSTED|too many requests/i.test(String((e && e.message) || e));
let sheetsWaitNote = null; // shown on the loading screen while waiting
async function sheetsJson(url) {
  for (let attempt = 0; ; attempt++) {
    let data;
    try { const r = await fetch(url, { cache: "no-store" }); data = await r.json(); if (r.status === 429 && !data.error) data = { error: { message: "Too many requests (429)" } }; }
    catch (e) { data = { error: { message: String((e && e.message) || e) } }; }
    if (!data.error) { sheetsWaitNote = null; return data; }
    if (!isQuota(data.error.message) || attempt >= 4) throw new Error(data.error.message);
    const wait = 15000 * (attempt + 1);
    sheetsWaitNote = `Google Sheets read limit reached — waiting ${Math.round(wait / 1000)} s, then trying again (${attempt + 1} of 4)`;
    console.warn(`[sheets] ${sheetsWaitNote}`);
    await new Promise((res) => setTimeout(res, wait));
  }
}
async function listTabs(id, key) {
  const url = `${SHEETS_API}/${id}?fields=sheets.properties(title)&key=${key}&_=${Date.now()}`;
  const meta = await sheetsJson(url);
  return (meta.sheets || []).map((s) => s.properties.title);
}
async function batchGet(id, titles, key) {
  const ranges = titles.map((t) => `ranges=${q(t)}`).join("&");
  const url = `${SHEETS_API}/${id}/values:batchGet?${ranges}` +
    `&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING&key=${key}&_=${Date.now()}`;
  const data = await sheetsJson(url);
  const out = {};
  (data.valueRanges || []).forEach((vr, i) => { out[titles[i]] = vr.values || []; });
  return out;
}
// batchGet, but if the one combined request fails (e.g. a very large tab), fetch each tab on its own so one bad or
// oversized tab doesn't take the rest of the workbook down with it. A tab that still fails is skipped with a warning.
async function batchGetSafe(id, titles, key, label) {
  const t0 = Date.now();
  try { const out = await batchGet(id, titles, key); console.info(`[${label}] ${titles.length} tabs in ${Date.now() - t0} ms`); return out; }
  catch (e) { if (isQuota(e)) throw e; // tab by tab would only send more requests against the same limit
    console.warn(`[${label}] combined read failed (${e && e.message}); reading tabs one at a time`); }
  const out = {};
  for (const t of titles) {
    try { Object.assign(out, await batchGet(id, [t], key)); }
    catch (e) { console.warn(`[${label}] tab "${t}" not readable — skipped (${e && e.message})`); out[t] = []; }
  }
  return out;
}
function detectHeaderRow(values, hints) {
  const limit = Math.min(6, values.length);
  let best = 0, bestScore = -1;
  for (let i = 0; i < limit; i++) {
    const row = (values[i] || []).map((c) => String(c).trim());
    const score = hints.filter((h) => row.includes(h)).length;
    if (score > bestScore) { bestScore = score; best = i; }
  }
  return best;
}
function rowsToObjects(values, hints) {
  if (!values.length) return { headers: [], rows: [] };
  const hr = detectHeaderRow(values, hints);
  // De-duplicate repeated header names so two same-named columns don't collide into one key (e.g. the
  // Underwriting "Closed Deals" tab has two "As Is Valuation" columns). The FIRST occurrence keeps its exact
  // name — existing datasets reference the first occurrence, so their mapping is unchanged — and each later
  // duplicate gets a " (2)", " (3)" suffix, letting a schema address the second column explicitly.
  const seenH = {};
  const headers = (values[hr] || []).map((h) => { const t = String(h).trim(); if (!t) return t;
    seenH[t] = (seenH[t] || 0) + 1; return seenH[t] === 1 ? t : `${t} (${seenH[t]})`; });
  return { headers, rows: values.slice(hr + 1)
    .filter((r) => r.some((c) => c !== "" && c != null))
    .map((r) => { const o = {}; headers.forEach((h, i) => { if (h) o[h] = r[i]; }); if (!headers[0] && r[0] != null && r[0] !== "") o.__c0 = r[0]; return o; }) };
}
function tabMatches(headers, ds, title = "") {
  const h = headers || [];
  if (!(ds.require.every((x) => h.includes(x)) && !ds.exclude.some((x) => h.includes(x)))) return false;
  if (ds.tabInclude && !ds.tabInclude.test(title)) return false;
  if (ds.tabExclude && ds.tabExclude.test(title)) return false;
  return true;
}
function makeGoogleClient(key) {
  const cache = {};
  return {
    async loadDataset(ds) {
      const wb = WORKBOOKS[ds.workbook];
      if (!cache[ds.workbook]) {
        let titles = [], raw = {};
        try { titles = await listTabs(wb.id, key); raw = await batchGetSafe(wb.id, titles, key, wb.title); }
        catch (e) { if (!wb.optional) throw e; console.warn(`[${wb.title}] not readable — skipped`, e); titles = []; raw = {}; }
        const parsed = {};
        const hints = Array.from(new Set(Object.values(DATASETS).flatMap((d) =>
          [...d.require, ...Object.values(d.schema).flatMap((h) => (Array.isArray(h) ? h : [h]))])));
        for (const t of titles) parsed[t] = rowsToObjects(raw[t] || [], hints);
        cache[ds.workbook] = parsed;
      }
      let rows = [], claimed = [];
      for (const [title, parsed] of Object.entries(cache[ds.workbook])) {
        if (tabMatches(parsed.headers, ds, title)) {
          const tabRows = ds.tabField ? parsed.rows.map((r) => ({ ...r, [ds.tabField]: title })) : parsed.rows;
          rows = rows.concat(tabRows); claimed.push(title);
        }
      }
      return { rows, claimed };
    },
  };
}
function makeMockClient() {
  const raw = buildSample();
  return { async loadDataset(ds) { return { rows: raw[Object.keys(DATASETS).find((k) => DATASETS[k] === ds)] || [], claimed: ["(sample)"] }; } };
}

const normKey = (s) => String(s).toLowerCase().replace(/\s+/g, " ").trim();
function normalize(rows, ds) {
  return rows.map((row) => {
    let ci = null; // lazily-built case/whitespace-insensitive index of this row's headers (fallback only)
    const get = (h) => {
      if (h in row) return row[h];                       // exact match wins — no behavior change when headers align
      if (!ci) { ci = {}; for (const k in row) ci[normKey(k)] = row[k]; }
      return ci[normKey(h)];                             // tolerate case / stray spacing in the sheet header
    };
    const o = {};
    for (const f in ds.schema) { const h = ds.schema[f];
      o[f] = Array.isArray(h) ? (h.map((k) => get(k)).find((v) => v != null && v !== "")) : get(h); }
    if (ds.dateCandidates) for (const c of ds.dateCandidates) { const v = get(c); if (v != null && v !== "") { o.date = v; break; } }
    return o;
  });
}
function dedupe(rows, keyFn) {
  if (!keyFn) return rows;
  const seen = new Set(); const out = [];
  for (const r of rows) { const k = keyFn(r); if (k == null || !seen.has(k)) { seen.add(k); out.push(r); } }
  return out;
}
async function loadAll(onProgress) {
  const useGoogle = !!API_KEY;
  const client = useGoogle ? makeGoogleClient(API_KEY) : makeMockClient();
  const store = {}, diagnostics = [];
  const keys = Object.keys(DATASETS);
  const total = keys.length;
  const friendly = (ds) => { const t = WORKBOOKS[ds.workbook]?.title || ds.workbook; const m = t.match(/\(([^)]+)\)/); return (m ? m[1] : t).trim(); };
  let done = 0;
  for (const key of keys) {
    const ds = DATASETS[key];
    onProgress && onProgress({ done, total, label: friendly(ds) }); // announce what's about to load
    const { rows, claimed } = await client.loadDataset(ds);
    store[key] = dedupe(ds.passthrough ? rows : normalize(rows, ds), ds.dedupe); // passthrough keeps every column (wide pivots)
    if (ds.fixRow) store[key] = store[key].map(ds.fixRow);
    done++;
    onProgress && onProgress({ done, total, label: friendly(ds) });
    if (useGoogle && !rows.length && !ds.optional)
      diagnostics.push({ dataset: key, note: `no tabs matched [${ds.require.join(", ")}] in ${WORKBOOKS[ds.workbook].title}` });
    else if (useGoogle) console.log(`[${key}] ${store[key].length} rows from tabs:`, claimed);
  }
  if (store.arip) {
    const first2full = {};
    (store.directory || []).forEach((p) => { const f = String(p.rep || "").trim().split(/\s+/)[0].toLowerCase(); if (f && !first2full[f]) first2full[f] = String(p.rep).trim(); });
    store.arip = dedupe(store.arip.map((r) => {
      let rep = String(r.rep || "").trim();
      if (!rep) { const f = String(r.tab || "").split("-").pop().trim().toLowerCase(); rep = first2full[f] || f; }
      return { ...r, rep };
    }), (r) => `${String(r.rep).trim()}|${r.name}|${r.newValue}|${r.date}`);
    if (useGoogle) console.log(`[arip] ${store.arip.length} rows after rep resolution`);
  }
  // Opps Assigned / Deaded live in per-VP tabs ("... x YTD - Joey"); resolve the rep from the tab name.
  ["opps_assigned", "opps_deaded"].forEach((k) => {
    if (!store[k] || !store[k].length) return;
    const first2full = {};
    (store.directory || []).forEach((p) => { const f = String(p.rep || "").trim().split(/\s+/)[0].toLowerCase(); if (f && !first2full[f]) first2full[f] = String(p.rep).trim(); });
    store[k] = store[k].map((r) => {
      const f = String(r.tab || "").split("-").pop().trim().toLowerCase();
      return { ...r, rep: first2full[f] || (f ? f.charAt(0).toUpperCase() + f.slice(1) : "") };
    });
    if (useGoogle) console.log(`[${k}] ${store[k].length} rows`);
  });
  return { store, diagnostics, mode: useGoogle ? "google" : "mock" };
}

function rand(seed) { let a = seed; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const iso = (d) => d.toISOString().slice(0, 10);
const REF = new Date();
const OWNERS = ["Sam Dogbe", "Ray O'Donnell", "Joey Szal", "David Choi"];
const OPEN_STAGES = ["Marketing", "Pre Marketing", "Under Contract", "Arip", "Delayed Marketing", "Signed Listing"];
const RECORD_TYPES = ["Wholesale", "Listing", "Purchase ~ Front-End"];
const MGRS = ["Bhavin Shroff", "Erick Bonilla", "Nick Miller"];

function buildSample() {
  const r = rand(20260715);
  const opps_created = [], opps_closed = [], pipeline = [], appointments = [], leads = [], calls = [];
  const OUTCOMES = ["Appointment Met", "Rescheduled", "No Show", "Cancelled"];
  const EVENTS = ["Virtual Appointment", "In Person Appointment"];
  const SOURCES = ["Call Center", "Text Message Campaign", "Website", "Direct Mail Campaign", "Pay Per Lead", "Referral"];
  const STATUSES = ["New Lead", "Converted", "Dead", "Nurture"];
  for (let i = 0; i < 260; i++) { const cd = new Date(REF); cd.setDate(cd.getDate() - Math.floor(r() * 200));
    opps_created.push({ "Opportunity ID": "006VI" + (100000 + i), "Opportunity Name": `Deal ${i}, Newark, NJ`,
      "Opportunity Owner": OWNERS[Math.floor(r() * 4)], "Opportunity Record Type": RECORD_TYPES[Math.floor(r() * 3)],
      "ISA ICP Total Score": Math.floor(r() * 8), "Created By": MGRS[Math.floor(r() * 3)], "Created Date": iso(cd) }); }
  for (let i = 0; i < 120; i++) { const cd = new Date(REF); cd.setDate(cd.getDate() - Math.floor(r() * 200) + 30);
    opps_closed.push({ "Opportunity Owner": OWNERS[Math.floor(r() * 4)], "Opportunity Name": `${100 + i} Main St, NJ`,
      "Total Net Revenue": Math.round((r() < 0.1 ? -1 : 1) * (3000 + r() * 90000)),
      "Acquisition Manager": MGRS[Math.floor(r() * 3)], "Follow Up Specialist": "Irish Manoguid", "Close Date": iso(cd) }); }
  for (let i = 0; i < 90; i++) { const cd = new Date(REF); cd.setDate(cd.getDate() + Math.floor(r() * 150) - 30);
    const closed = r() < 0.25; const fc = Math.round(2000 + r() * 100000);
    pipeline.push({ "Opportunity Name": `${200 + i} Park Ave, NJ`, Stage: closed ? "Closed in Accounting Recon" : OPEN_STAGES[Math.floor(r() * OPEN_STAGES.length)],
      "Projected Net Revenue": Math.round(fc * (1 + r() * 0.3)), "Total Forecasted Revenue": fc, "Close Date": iso(cd) }); }
  for (let i = 0; i < 80; i++) { const ad = new Date(REF); ad.setDate(ad.getDate() - Math.floor(r() * 120));
    appointments.push({ Subject: "Property Consultation", "Created By": MGRS[Math.floor(r() * 3)], Assigned: OWNERS[Math.floor(r() * 4)],
      "Appointment Outcome": OUTCOMES[Math.floor(r() * 4)], "Created Date": iso(ad), "Event Type": EVENTS[Math.floor(r() * 2)] }); }
  for (let i = 0; i < 220; i++) { const ld = new Date(REF); ld.setDate(ld.getDate() - Math.floor(r() * 180));
    leads.push({ "Lead ID": "00QVI" + (200000 + i), "Company / Account": `${400 + i} Oak St, NJ`, "Lead Status": STATUSES[Math.floor(r() * 4)],
      "Total Tier 1 ICP": Math.floor(r() * 8), "Marketing Segmentation": r() < 0.5 ? "Core" : "Secondary",
      "Lead Source": SOURCES[Math.floor(r() * SOURCES.length)], "Create Date": iso(ld) }); }
  for (let i = 0; i < 300; i++) { const td = new Date(REF); td.setDate(td.getDate() - Math.floor(r() * 120));
    calls.push({ "Company / Account": `${500 + i} Elm St, NJ`, Subject: r() < 0.3 ? "Outgoing Call - Appt Set" : "Outgoing Call",
      Assigned: OWNERS[Math.floor(r() * 4)], Status: "Completed", Task: "True", "Created Date": iso(td) }); }
  // Underwriting samples — cycle time (appt set -> UW complete) and closed-deal accuracy.
  const UWERS = ["Patrick Edrosolo", "Jackson Davis", "Kavi Chikkappa"]; // Kavi is intentionally off-roster
  const DDS = ["Angelo James Enilog", "Andrew Kim Ledesma", "Gabriel De Leon"];
  const uw_cycle = [];
  for (let i = 0; i < 60; i++) {
    const set = new Date(REF); set.setDate(set.getDate() - Math.floor(r() * 120)); set.setHours(9 + Math.floor(r() * 8), Math.floor(r() * 60), 0, 0);
    const comp = new Date(set.getTime() + Math.round((2 + r() * 70) * 3600000)); // 2h .. ~3d later
    const fmt = (d) => `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()} ${((d.getHours() + 11) % 12) + 1}:${String(d.getMinutes()).padStart(2, "0")} ${d.getHours() < 12 ? "AM" : "PM"}`;
    uw_cycle.push({ "Opportunity ID": "006VI" + (300000 + i), "Opportunity Name": `${10 + i} Cycle Ave, NJ`,
      "Underwriting ID": "a1FVI" + (300000 + i), "Underwriting Name": "UW-" + (60000 + i),
      "Date/Time is Appt Set": fmt(set), "Date/Time Underwriting Complete": fmt(comp),
      "Underwriter: Full Name": UWERS[Math.floor(r() * UWERS.length)], "Due Diligence Specialist": r() < 0.6 ? DDS[Math.floor(r() * DDS.length)] : "" }); }
  const uw_accuracy = [];
  const UW_RT = ["Wholesale", "Wholesale", "Wholesale", "Purchase ~ Front-End", "Listing", "Pod", "Co-Wholesale"];
  for (let i = 0; i < 34; i++) {
    const asIs = Math.round((250 + r() * 500)) * 1000;
    const sold = Math.round(asIs * (0.7 + r() * 0.6)); // .7x .. 1.3x of as-is
    const rt = UW_RT[Math.floor(r() * UW_RT.length)];
    uw_accuracy.push({ "Opportunity ID": "006VI" + (400000 + i), "Opportunity Name": `${20 + i} Accuracy Rd, NJ`,
      "Front-End Opportunity: Opportunity Name": "", "Opportunity Record Type": rt,
      "Underwriting ID": "a1FVI" + (400000 + i), "Underwriting Name": "UW-" + (40000 + i),
      "Underwriter: Full Name": r() < 0.65 ? UWERS[Math.floor(r() * UWERS.length)] : "", // ~35% blank, mirrors live
      "Due Diligence Specialist": r() < 0.5 ? DDS[Math.floor(r() * DDS.length)] : "",
      "As Is Valuation": asIs, "As Is Valuation.1": asIs,
      "Underlying Contract Price (Seller)": Math.round(asIs * 0.8),
      "Accepted Offer Amount (End Buyer)": sold, "ARV": Math.round(asIs * 1.25) }); }
  // one front-end + back-end pair so the flip (ARV-of-front-end vs back-end sold) path is exercised
  const feName = "77 Flip Way, East Rutherford, NJ 7073-";
  uw_accuracy.push({ "Opportunity ID": "006VI444001", "Opportunity Name": feName, "Front-End Opportunity: Opportunity Name": "",
    "Opportunity Record Type": "Purchase ~ Front-End", "Underwriting ID": "a1FVI444001", "Underwriting Name": "UW-44001",
    "Underwriter: Full Name": "Jackson Davis", "Due Diligence Specialist": "Angelo James Enilog",
    "As Is Valuation": 480000, "As Is Valuation (2)": 480000, "Underlying Contract Price (Seller)": 400000,
    "Accepted Offer Amount (End Buyer)": 0, "ARV": 700000 });
  uw_accuracy.push({ "Opportunity ID": "006VI444002", "Opportunity Name": "Back-end ~ " + feName, "Front-End Opportunity: Opportunity Name": feName,
    "Opportunity Record Type": "Purchase ~ Back-End", "Underwriting ID": "a1FVI444002", "Underwriting Name": "UW-44002",
    "Underwriter: Full Name": "", "Due Diligence Specialist": "", "As Is Valuation": "", "As Is Valuation.1": "",
    "Front-End Opportunity: ARV": 700000, "Front-End Opportunity: Opportunity ID": "006VI444001",
    "Underlying Contract Price (Seller)": 400000, "Accepted Offer Amount (End Buyer)": 730000, "ARV": "" });
  const directory = [
    ["Bhavin Shroff", "Sr. Acquisition Manager", "Acquisition Managers", "Sales"],
    ["Nick Miller", "Sr. Acquisition Manager", "Acquisition Managers", "Sales"],
    ["Erick Bonilla", "Sr. Acquisition Manager", "Acquisition Managers", "Sales"],
    ["Billy Liapis", "Acquisition Manager", "Acquisition Managers", "Sales"],
    ["Irish Manoguid", "Follow-Up Specialist", "Follow up Specialists", "Sales"],
    ["Oscar Malik", "Follow-Up Specialist", "Follow up Specialists", "Sales"],
    ["Ray O'Donnell", "Vice President", "Vice Presidents", "Sales"],
    ["Joey Szal", "Vice President", "Vice Presidents", "Sales"],
    ["Sam Dogbe", "Vice President", "Vice Presidents", "Sales"],
    ["Brendan Da Silva", "Listing Partner", "Listing Partners", "Sales"],
    ["Brian Clarke", "Listing Partner", "Listing Partners", "Sales"],
    ["Sharif Fouda", "Disposition Manager", "Disposition Managers", "Dispositions"],
    ["Michellade Campugan", "Dispositions Associate", "Dispositions Associates", "Dispositions"],
    ["Renee Bain", "Transactions Coordinator", "Transactions Coordinators", "Transactions"],
    ["Patrick Edrosolo", "Underwriter", "Underwriters", "Underwriting"],
    ["Jackson Davis", "Underwriter", "Underwriters", "Underwriting"],
    ["Angelo James Enilog", "Due Diligence Specialist", "Due Diligence Specialists", "Underwriting"],
    ["Andrew Kim Ledesma", "Due Diligence Specialist", "Due Diligence Specialists", "Underwriting"],
    ["Gabriel De Leon", "Due Diligence Specialist", "Due Diligence Specialists", "Underwriting"],
  ].map(([rep, role, team, department]) => ({ REP: rep, ROLE: role, TEAM: team, Department: department }));
  const targets = [
    { KPI: "closed_revenue", Scope: "Company", "Scope Value": "Leverage Homes", Period: "Monthly", Target: 700000 },
    // Sample-mode channel goal so the PPL row (and its PPL spend subsection) shows without live data.
    { KPI: "channel_leads", Scope: "Channel", "Scope Value": "PPL", Period: "Monthly", Target: 69, "Lead Source(s)": "Pay Per Lead" },
    { KPI: "channel_closed_revenue", Scope: "Channel", "Scope Value": "PPL", Period: "Monthly", Target: 48000, "Lead Source(s)": "Pay Per Lead" },
    { KPI: "deals_closed", Scope: "Company", "Scope Value": "Leverage Homes", Period: "Monthly", Target: 14 },
    { KPI: "pipeline_forecast", Scope: "Company", "Scope Value": "Leverage Homes", Period: "Monthly", Target: 900000 },
    { KPI: "opps_created", Scope: "Company", "Scope Value": "Leverage Homes", Period: "Monthly", Target: 120 },
    { KPI: "appointments", Scope: "Company", "Scope Value": "Leverage Homes", Period: "Monthly", Target: 90 },
    { KPI: "leads", Scope: "Company", "Scope Value": "Leverage Homes", Period: "Monthly", Target: 700 },
    { KPI: "calls", Scope: "Company", "Scope Value": "Leverage Homes", Period: "Monthly", Target: 2500 },
    // Role-keyed targets in the new sheet shape: Scope Value = directory team-label, Period drives scaling.
    { KPI: "appointments", Metric: "Appointments Set", Scope: "Role", "Scope Value": "Acquisition Managers", Period: "Monthly", Target: 80 },
    { KPI: "opps_created", Metric: "Opps Created", Scope: "Role", "Scope Value": "Acquisition Managers", Period: "Monthly", Target: 80 },
    { KPI: "show_rate", Metric: "Show Rate", Scope: "Role", "Scope Value": "Acquisition Managers", Period: "Absolute", Target: 0.65 },
    // Channel goals (Marketing › Channel goals): Scope "Channel", Lead Source(s) in its own column.
    ...[["Call Center", "Call Center", 556, 334, 18, 367000], ["SMS", "Text Message Campaign", 843, 177, 3.3, 14000], ["SEO", "Website", 15, 10, 1, 35000],
      ["PPC", "Website", 15, 10, 1, 35000], ["Instagram", "", 28, null, 1.4, 28000]].flatMap(([ch, ls, l, o, a, rv]) =>
      [["channel_leads", l], ["channel_opps", o], ["channel_arip", a], ["channel_closed_revenue", rv]].filter(([, v]) => v != null)
        .map(([k, v]) => ({ KPI: k, Scope: "Channel", "Scope Value": ch, Period: "Monthly", Target: v, "Lead Source(s)": ls }))),
  ];
  // Marketing cost samples (PT2 Marketing shapes): a vendor×month pivot, the vendor map, a small roster and Rippling memos.
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const mkt_spend = [["Dialer Co", "Software", "Call Center", 9000], ["SMS Co", "Software", "Text Message Campaign", 2600], ["List Data Co", "Data", "Call Center, Text Message Campaign", 1500],
    ["Mail Co", "Service", "Direct Mail Campaign", 5000], ["Lead Vendor Co", "Service", "Pay Per Lead", 4000], ["New Vendor Co", "", "", 700]].map(([v, , , base]) => {
    const row = { Vendor: v, __tab: "Marketing Spend COGS x All Time" };
    for (let k = 0; k < 9; k++) { const d = new Date(REF.getFullYear(), REF.getMonth() - k, 1); row[`${MON[d.getMonth()]} ${d.getFullYear()}`] = Math.round(base * (0.7 + r() * 0.6)); }
    return row; });
  const mkt_vendor_map = [["Dialer Co", "Call Center", "Software"], ["SMS Co", "Text Message Campaign", "Software"], ["List Data Co", "Call Center, Text Message Campaign", "Data"],
    ["Mail Co", "Direct Mail Campaign", "Service"], ["Lead Vendor Co", "Pay Per Lead", "Service"]].map(([v, s, t]) => ({ Vendor: v, "Lead Source(s)": s, "Vendor Type": t }));
  const mkt_roster = [["E1", "Ana Cruz", "Ana", "Cruz", "Call Center Associate, Tier 1"], ["E2", "Ben Reyes", "Ben", "Reyes", "Call Center Associate, Tier 1"],
    ["E3", "Cara Lim", "Cara", "Lim", "Texting Agent, Tier 1"]].map(([id, n, f, l, t]) => ({ "Employee - ID": id, Employee: n, "Legal first name": f, "Legal last name": l, Title: t, "Employment status": "Active" }));
  const mkt_labor = [];
  ["Ana Maria Cruz", "Ben Santos Reyes", "Cara Lim", "Someone Else"].forEach((nm) => { for (let k = 0; k < 16; k++) {
    const st = new Date(REF); st.setDate(1); st.setMonth(st.getMonth() - Math.floor(k / 2)); if (k % 2) st.setDate(16);
    const en = new Date(st); if (k % 2) en.setMonth(en.getMonth() + 1, 0); else en.setDate(15);
    const post = new Date(en); post.setDate(post.getDate() + 3);
    mkt_labor.push({ "Distribution Account": "600100_International Contractor Expense", "Transaction Type": "Journal Entry", Date: iso(post), Amount: 400 + Math.round(r() * 200),
      "Memo/Description": `[Rippling] Contractor Payments - Amount for ${nm}. Payroll run: ${MON[st.getMonth()]} ${String(st.getDate()).padStart(2, "0")} - ${MON[en.getMonth()]} ${String(en.getDate()).padStart(2, "0")}:  Homes - Hourly Int'l Contractors` }); } });
  // VP to-do samples (Claude Reports workbook shape).
  const vpN = ["Ray O'Donnell", "Joey Szal", "Sam Dogbe"], dd = (k) => { const d = new Date(REF); d.setDate(d.getDate() - k); return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()} 2:30 PM`; };
  const vp_callin = Array.from({ length: 30 }, (_, i) => ({ "Subject": "Property Consultation", "Opportunity Name": `${100 + i} Sample St`, "Start": dd(i % 10), "Called In": i % 4 ? "TRUE" : "FALSE", "Called In Time": dd(i % 10), "Appointment Outcome": "Appointment Met", "Assigned": vpN[i % 3], "Opportunity Owner": vpN[i % 3] }));
  const vp_pastdue = Array.from({ length: 5 }, (_, i) => ({ "Primary Contact": `Seller ${i + 1}`, "Best Contact Number": "9735550100", "Call Back Date & Time": dd(i + 1), "Appointment Date": dd(i + 3), "Stage": "Negotiation", "Opportunity Name": `${20 + i} Example Ave`, "Opportunity Owner": vpN[i % 2], "Record URL": "https://example.com/opp", "Acquisition Manager Notes": "Follow up on proposal", "AM Action": "Past Due" }));
  const vp_feedback = Array.from({ length: 12 }, (_, i) => ({ "Opportunity Name": `${300 + i} Demo Rd`, "Subject": "Property Consultation", "Start": dd(i % 6), "Opportunity Stage": "Negotiation", "Appointment Feedback": i % 3 ? "Met seller, sending offer" : "", "Assigned": vpN[i % 3] }));
  // PPL Property Leads sample (raw SOQL headers, UTC CreatedDate) — ~30 leads a month, $125–$375, some refunded.
  const ppl_spend = [];
  for (let m = 0; m < 9; m++) for (let i = 0; i < 26 + Math.floor(r() * 8); i++) {
    const d = new Date(REF); d.setDate(1); d.setMonth(d.getMonth() - m); d.setDate(1 + Math.floor(r() * (m ? 28 : Math.max(1, REF.getDate()))));
    if (d > REF) continue; const rf = r();
    ppl_spend.push({ Id: `00QPPL${m}${String(i).padStart(3, "0")}`, Name: `PPL Seller ${m}-${i}`, Status: "Contact Attempted", LeadSource: "Pay Per Lead", Lead_Source_Detail__c: "Property Leads",
      Lead_Cost__c: 125 + 25 * Math.floor(r() * 11), CreatedDate: d.toISOString().slice(0, 19) + ".000+0000", PPL_Refund_Received__c: rf < 0.1 ? "Yes" : rf < 0.2 ? "No" : "" }); }
  // Search Console sample: impressions climbing over ~10 months, clicks flat-ish.
  const gsc_daily = [];
  for (let i = 300; i >= 2; i--) { const d = new Date(REF); d.setDate(d.getDate() - i); const t = (300 - i) / 300;
    const imp = Math.round(30 + 280 * t * t + r() * 60), clk = Math.max(0, Math.round(2 + 4 * t + (r() - 0.5) * 5));
    gsc_daily.push({ Date: d.toISOString().slice(0, 10), Clicks: clk, Impressions: imp, CTR: imp ? clk / imp : 0, Position: +(6 + r() * 10).toFixed(2) }); }
  return { opps_created, opps_closed, pipeline, appointments, leads, calls, directory, targets, uw_cycle, uw_accuracy, mkt_spend, mkt_vendor_map, mkt_roster, mkt_labor, vp_callin, vp_pastdue, vp_feedback, ppl_spend, gsc_daily };
}

// Derive a role label from the TEAM name. The Context sheet no longer carries a ROLE
// column, so role (used for VP detection, role-aware Show Rate, and the scorecard Role
// column) is inferred from team. If a ROLE value ever comes back, it takes precedence.
function roleFromTeam(team) {
  const s = String(team || "").toLowerCase();
  if (/vice\s*president|\bvp\b/.test(s)) return "Vice President";
  if (/acqu/.test(s)) return "Acquisition Manager";
  if (/follow.?up/.test(s)) return "Follow-Up Specialist";
  if (/listing/.test(s)) return "Listing Partner";
  if (/due\s*dilig/.test(s)) return "Due Diligence Specialist";
  if (/underwrit/.test(s)) return "Underwriter";
  return team ? String(team).trim() : "";
}
function buildDirectory(store) {  const clean = (v) => (typeof v === "string" ? v.trim() : v);
  const people = (store.directory || []).map((p) => { const team = clean(p.team);
    return { ...p, rep: clean(p.rep), name: clean(p.name), role: clean(p.role) || roleFromTeam(team), team, department: clean(p.department), company: clean(p.company) }; });
  const byRep = {}; people.forEach((p) => { if (p.rep) byRep[p.rep] = p; });
  const distinct = (f) => [...new Set(people.map((p) => p[f]).filter(Boolean))].sort();
  const dataReps = [...new Set([...(store.opps_closed || []), ...(store.opps_created || [])].map((r) => r.owner).filter(Boolean))].sort();
  return { people, byRep, options: {
    company: distinct("company"), department: distinct("department"), team: distinct("team"),
    role: distinct("role"), rep: people.length ? distinct("rep") : dataReps } };
}
// A Listing Partner is any directory rep whose (canonical) role or team reads "Listing".
const isLProle = (role, team) => /listing/i.test(String(role || "")) || /listing/i.test(String(team || ""));
function lpNameSet(dir) {
  return (dir.people || []).filter((p) => isLProle(p.role, p.team)).map((p) => String(p.rep).trim());
}
// Tag each appointment row with lpAssigned = its Assigned rep is a Listing Partner.
// Lets the outcome-based appointment metrics pull LP-routed appts out of the AM/FU + VP numbers.
function tagApptRoles(store, dir) {
  const lps = lpNameSet(dir);
  const isLP = (name) => { const n = String(name || "").trim(); return !!n && lps.some((r) => nameMatch(n, r)); };
  ["appointments", "appointments_attended", "appts_seg"].forEach((k) => { (store[k] || []).forEach((r) => { r.lpAssigned = isLP(r.rep); }); });
}
// Synthetic Team option: a role-union of Acquisition Managers + Follow-Up Specialists across every real team.
// It isn't a directory team — repsInScope and orgOptions expand it to "role matches AM or Follow-Up" instead
// of matching p.team, so all rep-scoped KPIs, tables, and the rep dropdown restrict to those two roles.
const TEAM_AMFU = "AMs + Follow-Up Specialists";
const isAmFuRole = (role) => /acqu|follow.?up/i.test(String(role || ""));
const teamMatches = (p, orgTeam) => orgTeam === "All" || (orgTeam === TEAM_AMFU ? isAmFuRole(p.role) : p.team === orgTeam);
function repsInScope(dir, org) {
  const noOrgFilter = org.company === "All" && org.department === "All" && org.team === "All" && org.role === "All" && org.rep === "All";
  if (noOrgFilter) return null;
  if (!dir.people.length) return org.rep !== "All" ? new Set([String(org.rep).trim()]) : null;
  const matched = dir.people.filter((p) =>
    (org.company === "All" || p.company === org.company) && (org.department === "All" || p.department === org.department) &&
    teamMatches(p, org.team) && (org.role === "All" || p.role === org.role) &&
    (org.rep === "All" || p.rep === org.rep));
  return new Set(matched.map((p) => String(p.rep).trim()));
}
// Set of every rep in the Context directory (source of truth). Used to keep
// non-directory names (people who show up only in raw activity data) out of the
// per-rep tables even in the unfiltered "All" view, where repsInScope returns null.
// Returns null if the directory failed to load, so the tables fall back to showing all.
function directorySet(dir) {
  return dir.people && dir.people.length ? new Set(dir.people.map((p) => String(p.rep).trim())) : null;
}
function creditRole(org) {
  const s = `${org.role || ""} ${org.team || ""}`.toLowerCase();
  if (/vice\s*president|\bvp\b/.test(s)) return { field: "owner", label: "Vice President" };
  if (/follow.?up/.test(s)) return { field: "followUp", label: "Follow-Up Specialist" };
  if (/acqu/.test(s)) return { field: "acqManager", label: "Acquisition Manager" };
  if (/listing/.test(s)) return { field: "owner", label: "Listing Partner" };
  return { field: "owner", label: "Owner" };
}
// Listing-Partner helpers. LP identity lives in a tab name ("Listing Pipeline x YTD - Da Silva")
// or the Assigned field on appointments; directory name may be fuller ("Brendan Da Silva"), so match loosely.
const normName = (s) => String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
const nameMatch = (a, b) => { const x = normName(a), y = normName(b); return !!(x && y && (x === y || x.includes(y) || y.includes(x))); };
const tabLP = (t) => { const s = String(t || ""); const i = s.indexOf(" - "); return (i >= 0 ? s.slice(i + 3) : s).trim(); };
// Returns the Listing Partner's rep name if the current scope is exactly one Listing Partner, else null.
function lpScopeName(dir, org) {
  if (org.rep && org.rep !== "All") { const p = dir.byRep && dir.byRep[String(org.rep).trim()];
    if (p && /listing/i.test(String(p.role || ""))) return String(org.rep).trim(); }
  return null;
}
// True when the current scope is a VP (a VP team or a single VP rep). Directory-driven:
// every rep resolved in scope must be a VP. Used to gate VP-only KPIs (e.g. Contracts Sent,
// which is tracked by the Assigned rep = the VP). Falls back to name-based detection if the
// directory hasn't loaded. The unfiltered "All" view is never VP scope.
function isVpScope(dir, org) {
  const isVP = (role) => /vice\s*president|\bvp\b/i.test(String(role || ""));
  const scope = repsInScope(dir, org);
  if (scope && scope.size) return [...scope].every((r) => isVP(dir.byRep[r]?.role));
  return isVP(`${org.role || ""} ${org.team || ""}`); // fallback when directory absent/empty
}
function isAmFuScope(dir, org) {
  const test = (role) => /acqu|follow.?up/i.test(String(role || ""));
  const scope = repsInScope(dir, org);
  if (scope && scope.size) return [...scope].every((r) => test(dir.byRep[r]?.role));
  return test(`${org.role || ""} ${org.team || ""}`);
}

const WEEK_START = 1;
const sod = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const eod = (d) => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const sow = (d) => { const x = sod(d); return addDays(x, -(((x.getDay() - WEEK_START) + 7) % 7)); };
const som = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
const eom = (d) => eod(new Date(d.getFullYear(), d.getMonth() + 1, 0));
const soq = (d) => new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1);
const eoq = (d) => eod(new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3 + 3, 0));
const eoy = (d) => eod(new Date(d.getFullYear(), 11, 31));
const eow = (d) => eod(addDays(sow(d), 6));
const DATE_PRESETS = [["today", "Today"], ["yesterday", "Yesterday"], ["this_week", "This Week"], ["last_week", "Last Week"],
  ["this_month", "This Month"], ["last_month", "Last Month"], ["this_quarter", "This Quarter"], ["last_quarter", "Last Quarter"], ["next_quarter", "Next Quarter"],
  ["this_year", "This Year"], ["full_year", "Full Year"], ["custom", "Custom Range"]];
function resolveRange(preset, custom, now = new Date(), forward = false) {
  switch (preset) {
    case "today": return { start: sod(now), end: eod(now) };
    case "yesterday": { const y = addDays(now, -1); return { start: sod(y), end: eod(y) }; }
    case "this_week": return { start: sow(now), end: forward ? eow(now) : eod(now) };
    case "last_week": { const s = addDays(sow(now), -7); return { start: s, end: eod(addDays(s, 6)) }; }
    case "this_month": return { start: som(now), end: forward ? eom(now) : eod(now) };
    case "last_month": { const s = new Date(now.getFullYear(), now.getMonth() - 1, 1); return { start: s, end: eom(s) }; }
    case "this_quarter": return { start: soq(now), end: forward ? eoq(now) : eod(now) };
    case "last_quarter": { const s = new Date(soq(now)); s.setMonth(s.getMonth() - 3); return { start: s, end: eom(new Date(s.getFullYear(), s.getMonth() + 2, 1)) }; }
    case "next_quarter": { const s = new Date(soq(now)); s.setMonth(s.getMonth() + 3); return { start: s, end: eoq(s) }; }
    case "this_year": return { start: new Date(now.getFullYear(), 0, 1), end: forward ? eoy(now) : eod(now) };
    case "full_year": return { start: new Date(now.getFullYear(), 0, 1), end: eod(new Date(now.getFullYear(), 11, 31)) };
    case "custom": return { start: sod(new Date(custom.start)), end: eod(new Date(custom.end)) };
    default: return { start: som(now), end: eod(now) };
  }
}
const rangeDays = (r) => Math.max(1, Math.round((r.end - r.start) / 86400000) + 1);
// Fraction of calendar months a range covers: full months count as 1 (so a quarter = 3.0, a year = 12.0);
// a partial current month prorates by day. Used to scale monthly targets to the selected period.
function monthsInRange(start, end) {
  const s = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const e = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  let total = 0, y = s.getFullYear(), m = s.getMonth();
  while (y < e.getFullYear() || (y === e.getFullYear() && m <= e.getMonth())) {
    const dim = new Date(y, m + 1, 0).getDate();
    const first = (y === s.getFullYear() && m === s.getMonth()) ? s.getDate() : 1;
    const last = (y === e.getFullYear() && m === e.getMonth()) ? e.getDate() : dim;
    total += (last - first + 1) / dim;
    m++; if (m > 11) { m = 0; y++; }
  }
  return total || 1 / 30.4;
}
// Inclusive Mon–Fri count between two dates (date-only).
function businessDaysBetween(start, end) {
  let s = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const e = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  let n = 0;
  while (s <= e) { const d = s.getDay(); if (d !== 0 && d !== 6) n++; s.setDate(s.getDate() + 1); }
  return n;
}
// Business-day analog of monthsInRange: a full month = 1.0 (so a quarter = 3.0, year = 12.0);
// partial/current periods prorate by business days within the month, and weekends contribute nothing.
function businessMonthsInRange(start, end) {
  const s = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const e = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  let total = 0, y = s.getFullYear(), m = s.getMonth();
  while (y < e.getFullYear() || (y === e.getFullYear() && m <= e.getMonth())) {
    const mStart = new Date(y, m, 1), mEnd = new Date(y, m + 1, 0);
    const from = s > mStart ? s : mStart, to = e < mEnd ? e : mEnd;
    const bizMonth = businessDaysBetween(mStart, mEnd);
    if (bizMonth) total += businessDaysBetween(from, to) / bizMonth;
    m++; if (m > 11) { m = 0; y++; }
  }
  return total;
}
// "2026-12-11T20:31:13.000+0000" (Salesforce API, UTC) → "12/11/2026" in the viewer's time zone, so an evening
// reply isn't dated the next day. Anything else is returned unchanged. Used by datasets with a fixRow hook.
function isoToLocalDate(v) {
  const m = String(v ?? "").trim().match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})$/);
  if (!m) return v;
  let ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  if (m[7] !== "Z") { const sgn = m[7][0] === "-" ? -1 : 1, hh = +m[7].slice(1, 3), mm = +m[7].slice(-2); ms -= sgn * (hh * 60 + mm) * 60000; }
  const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
}
function parseDate(v) {
  if (v == null || v === "") return null;
  if (v instanceof Date) return isNaN(v) ? null : v;
  if (typeof v === "number") return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
  const s = String(v).trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (m) { const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; return new Date(y, +m[1] - 1, +m[2]); }
  const d = new Date(s); return isNaN(d) ? null : d;
}
const monthKey = (v) => { const d = parseDate(v); return d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}` : null; };
// Whole-day gap between two date columns (date-only). null if either side is blank or the gap is negative.
const daysBetween = (from, to) => { const a = parseDate(from), b = parseDate(to); if (!a || !b) return null; const d = Math.round((b - a) / 86400000); return d >= 0 ? d : null; };

function dedupeLatest(rows, keyField, dateField, prefer) {
  const best = {}, keep = [];
  for (const r of rows) {
    const k = String(r[keyField] ?? "").trim();
    if (!k) { keep.push(r); continue; }               // no id → can't dedupe, keep as-is
    const t = +(dateField && parseDate(r[dateField])) || 0;
    const p = prefer ? (prefer(r) ? 1 : 0) : 1;        // prefer qualifying rows (positive stages) over dead-ends
    const cur = best[k];
    if (!cur || p > cur.p || (p === cur.p && t >= cur.t)) best[k] = { r, t, p };
  }
  return keep.concat(Object.values(best).map((x) => x.r));
}
function applyFilters(rows, ds, org, range, dir) {
  const fields = ds.repFields || (ds.repField ? [ds.repField] : null);
  const reps = fields ? repsInScope(dir, org) : null;
  const dateOn = !!(range && ds.dateField && rows.some((r) => r[ds.dateField]));
  const out = rows.filter((row) => {
    if (reps && !fields.some((f) => reps.has(String(row[f] ?? "").trim()))) return false;
    if (dateOn) { const t = parseDate(row[ds.dateField]); if (!t || t < range.start || t > range.end) return false; }
    return true;
  });
  return ds.dedupeInPeriod ? dedupeLatest(out, ds.dedupeInPeriod, ds.dateField, ds.dedupePrefer) : out; // dedupe within the filtered window
}

const num = (v) => Number(v) || 0;
const isQC = (r) => num(r.qc) === 1;
const isYes = (v) => { const s = String(v ?? "").trim().toLowerCase(); return s === "yes" || s === "y" || s === "true" || s === "1" || Number(v) === 1; };
const isOpen = (s) => s && !/closed/i.test(s);
const groupSum = (rows, keyFn, valFn) => { const m = {}; rows.forEach((r) => { const k = keyFn(r); if (k) m[k] = (m[k] || 0) + valFn(r); }); return Object.entries(m).map(([label, value]) => ({ label, value })); };
const txTypeOf = (r) => String(r.txType ?? "").trim();
const ALL_ORG = { company: "All", department: "All", team: "All", role: "All", rep: "All" };
// Single source of truth: which views expose (and therefore apply) Team/Rep filtering.
// Views that don't expose it must not silently honor a stale Team/Rep selection carried over from another view.
const viewUsesRepFilter = (v) => v !== "speedtolead" && v !== "marketing";
// Which directory Department(s) a tab's Team/Rep filter should offer, so each tab lists only its own org's
// teams (the Sales tab shows Sales teams, not Dispositions/Transactions/Underwriting). Views not listed are
// left department-agnostic on purpose — Marketing/Speed-to-Lead don't use the rep filter, and Transactions
// spans Sales-owned deals + Dispositions, so it stays cross-department until its rep model is defined.
const VIEW_DEPARTMENTS = { sales: ["Sales"], underwriting: ["Underwriting"] };
const scopeOrgForView = (org, view) => viewUsesRepFilter(view) ? org : { ...org, team: "All", rep: "All" };
// "Out of ARIP" = an opp whose ARIP New Value advanced to any active downstream stage.
// One source of truth for the three ARIP-out KPIs (Deals Out of ARIP, Pull-Through, Revenue).
const ARIP_OUT_STAGES = ["Deal Review", "Pre Marketing", "Delayed Marketing", "Marketing", "Post Showing", "Buyer ARIP", "Under Contract", "Closed in Accounting Reconciliation", "Closed With Escrow", "Closed Won", "On Market", "Owned", "Rehab In Progress", "Pre Closing", "Investment Committee (IC)", "Investment Committee", "Deals w/ Issues", "Probate"];
const isAripOut = (v) => ARIP_OUT_STAGES.includes(String(v ?? "").trim());
// Stage-transition durations for the Transactions view. Each = day-gap between two date columns on the
// Median Duration tabs (Transactions workbook), computed in-app from the raw stage dates — not the sheet's
// precomputed "Duration ARIP to Closed" — so every transition uses one consistent method. Add a row here to
// track a new transition; no other change is needed (schema fields already carry the dates).
const TX_STAGE_DURATIONS = [
  { id: "arip_close",       label: "ARIP → Close",                from: "aripDate",          to: "closeDate" },
  { id: "dealreview_close", label: "Deal Review → Close",         from: "dealReviewDate",    to: "closeDate" },
  { id: "premkt_close",     label: "Pre-Marketing → Close",       from: "preMarketingDate",  to: "closeDate" },
  { id: "mkt_close",        label: "Marketing → Close",           from: "marketingDate",     to: "closeDate" },
  { id: "buyerarip_close",  label: "Buyer ARIP → Close",          from: "buyerAripDate",     to: "closeDate" },
  { id: "uc_close",         label: "Under Contract → Close",      from: "underContractDate", to: "closeDate" },
  { id: "mkt_buyerarip",    label: "Marketing → Buyer ARIP",      from: "marketingDate",     to: "buyerAripDate" },
  { id: "buyerarip_uc",     label: "Buyer ARIP → Under Contract", from: "buyerAripDate",     to: "underContractDate" },
];
// Time-between-stages columns = Transaction Type; Fix & Flip alone is split into Front-End / Back-End by
// Opportunity Record Type. Record type comes from the duration row when its report carries the column, else from
// Stage History by Opportunity ID; a flip whose record type is neither falls back to the "Back-End ~" name prefix.
const TX_TYPE_ORDER = ["Assignment", "Novation", "Fix & Flip"];
const TX_RT_ORDER = ["Front-End", "Back-End"];
const txRtShort = (rt) => { const t = String(rt ?? "").trim(); if (/front.?end/i.test(t)) return "Front-End"; if (/back.?end/i.test(t)) return "Back-End"; return t; };
// Same skip assumption as the Stage conversion panel: every duration row is a closed deal, so a deal with no
// Under Contract date is assumed to have gone under contract at close, and a deal with no Buyer ARIP date is
// assumed to have passed through Buyer ARIP when it went under contract. Imputed flags count them for the note.
function txImputeStages(r) {
  const uc = r.underContractDate || r.closeDate || null;
  const ba = r.buyerAripDate || uc;
  return { ...r, underContractDate: uc, buyerAripDate: ba,
    __ucImputed: !r.underContractDate && !!uc, __baImputed: !r.buyerAripDate && !!ba };
}
// "Front-End" / "Back-End" for a Fix & Flip row, "" for every other transaction type.
function txFlipEnd(r, rtById) {
  if (!/flip/i.test(String(r.txType || ""))) return "";
  const rt = txRtShort(r.recordType || rtById.get(String(r.id ?? "").trim()) || "");
  if (rt === "Front-End" || rt === "Back-End") return rt;
  return /^\s*back.?end/i.test(String(r.name || "")) ? "Back-End" : "Front-End";
}
function txSegments(rows, rtById) {
  const keyOf = (r) => { const tx = String(r.txType || "").trim(); if (!tx) return null;
    const rt = txFlipEnd(r, rtById); return { key: tx + "|" + rt, tx, rt }; };
  const seg = new Map(); rows.forEach((r) => { const k = keyOf(r); if (k && !seg.has(k.key)) seg.set(k.key, k); });
  const rank = (arr, v) => { const i = arr.indexOf(v); return i === -1 ? 99 : i; };
  const types = [...seg.values()].sort((a, b) => rank(TX_TYPE_ORDER, a.tx) - rank(TX_TYPE_ORDER, b.tx) || a.tx.localeCompare(b.tx)
    || rank(TX_RT_ORDER, a.rt) - rank(TX_RT_ORDER, b.rt) || a.rt.localeCompare(b.rt));
  return { types, keyOf: (r) => (keyOf(r) || {}).key };
}
const txSegHead = (t) => (<><div>{t.tx}</div><div className="text-[9px] normal-case font-normal" style={{ color: T.faint }}>{t.rt || "\u00a0"}</div></>);
// One matrix cell: median days (headline) + average & deal count beneath (renders "—" when empty). Uses module-level theme T.
function txDurCell(c) {
  if (!c || c.median == null) return <span style={{ color: T.faint }}>—</span>;
  return (<><span>{Math.round(c.median)}<span style={{ color: T.faint, fontWeight: 400 }}> d</span></span>
    <div className="text-[9px] leading-none" style={{ color: T.faint }}>avg {Math.round(c.avg)}d · {c.n}</div></>);
}
// ── Stage CONVERSION / PROBABILITY engine (Transactions view) ────────────────────────────────────────
// Source: "All Opportunity Stage History x YTD" (stage_history dataset). Two reports off one engine:
//   A) Resolved close rate — of opps that ENTERED a stage in the selected period, the share that reached a
//      Closed (Won) state, measured over RESOLVED deals only. A deal still at/ahead in the ladder is
//      excluded as in-flight; a deal that reverted below where it entered — or is Dead — is a miss.
//   B) Adjacent advance % — of opps that reached stage A, the share that ever reached the next core stage
//      B (chainable down the funnel).
// STAGE_ORDER is JP's exact stage sequence; positions decide "reverted (miss) vs still-advancing (in-flight)".
// Closed variants collapse to one Won bucket; Dead+Dead With Escrow are the only misses-by-outcome. Deals
// bounce between early stages and can revive (Dead→New), which is why cohorts anchor on first entry and
// outcome is read from the single current-stage column rather than the last transition.
const STAGE_ORDER = ["New", "Short Term Nurture", "Cadence Replied", "Nurture", "Appointment Set",
  "Underwriting Complete", "Appt Set Offering", "Appointment DNH", "Negotiation", "Red Zone",
  "Arip", "Deal Review", "Investment Committee (IC)", "Delayed Marketing", "Renegotiation",
  "Pre Marketing", "Marketing", "Post Showing", "Buyer ARIP", "Under Contract", "Pre Closing"];
const STAGE_POS = STAGE_ORDER.reduce((m, s, i) => { m[s] = i + 1; return m; }, {});
STAGE_POS["Investment Committee"] = STAGE_POS["Investment Committee (IC)"]; // data uses the "(IC)" suffix
STAGE_POS["ARIP"] = STAGE_POS["Arip"];
const WON_STAGES = new Set(["Closed in Accounting Reconciliation", "Closed With Escrow", "Closed Won"]);
const DEAD_STAGES = new Set(["Dead", "Dead With Escrow"]);
// Classify a cohort deal's CURRENT stage relative to the stage it entered.
const stageOutcome = (fromStage, o) => {
  const cur = String(o.cur ?? "").trim();
  if (o.won) return "win";                 // Won only if confirmed in the Closed Opps report
  if (DEAD_STAGES.has(cur)) return "miss";
  if (WON_STAGES.has(cur)) return "exclude"; // in a closed stage but not in the Closed report → pending, not counted
  const fp = STAGE_POS[fromStage], cp = STAGE_POS[cur];
  if (cp == null) return "miss";        // off-ladder end state (flip/listing/etc.) → miss
  return cp < fp ? "miss" : "exclude";  // reverted below entry → miss; at/ahead & still open → in-flight
};
// Report-A from-stages and Report-B adjacent chain (data labels).
const STAGE_CONV_FROM = [
  { id: "arip",       label: "ARIP → Close",          stage: "Arip" },
  { id: "dealreview", label: "Deal Review → Close",    stage: "Deal Review" },
  { id: "premkt",     label: "Pre-Marketing → Close",  stage: "Pre Marketing" },
  { id: "mkt",        label: "Marketing → Close",      stage: "Marketing" },
  { id: "postshow",   label: "Post Showing → Close",   stage: "Post Showing" },
  { id: "buyerarip",  label: "Buyer ARIP → Close",     stage: "Buyer ARIP" },
  { id: "uc",         label: "Under Contract → Close", stage: "Under Contract" },
  { id: "preclose",   label: "Pre Closing → Close",    stage: "Pre Closing" },
];
const STAGE_CONV_CHAIN = ["Arip", "Deal Review", "Pre Marketing", "Marketing", "Post Showing", "Buyer ARIP", "Under Contract", "Pre Closing", "Closed"];
const STAGE_SHORT = { "Arip": "ARIP", "Deal Review": "Deal Review", "Pre Marketing": "Pre-Marketing",
  "Marketing": "Marketing", "Post Showing": "Post Showing", "Buyer ARIP": "Buyer ARIP", "Under Contract": "Under Contract", "Pre Closing": "Pre-Closing", "Closed": "Closed" };
// Front-end purchases legitimately skip Buyer ARIP. The Transactions stage panels expose a toggle to pull
// these out entirely; this is the membership test for that toggle.
const isExcludedRecord = (r) => /front.?end/i.test(String(r.recordType ?? ""));
// Roll transition-level rows up to one record per opp: current stage + first in-window entry date per stage,
// plus owner/VP & AM (constant per opp). Rows arrive already org/rep/dir-gated (range=null); we date-anchor here.
function stageOppAgg(rows, closedSet) {
  const m = new Map();
  for (const r of rows) {
    const id = r.id; if (id == null || id === "") continue;
    let o = m.get(id);
    if (!o) { o = { cur: "", owner: String(r.owner ?? "").trim(), am: String(r.acqManager ?? "").trim(), entered: {} }; m.set(id, o); }
    const st = String(r.stage ?? "").trim(); if (st) o.cur = st;      // current stage (constant per opp)
    if (!o.owner && r.owner) o.owner = String(r.owner).trim();
    if (!o.am && r.acqManager) o.am = String(r.acqManager).trim();
    const nv = String(r.newValue ?? "").trim();
    if (nv) { const t = parseDate(r.date); if (o.entered[nv] === undefined || (t && o.entered[nv] && o.entered[nv] > t)) o.entered[nv] = t || o.entered[nv] || null; }
  }
  // Skip assumption (symmetric): a Won deal that never logged a late stage is assumed to have passed through
  // it — credit the entry so fast closers that skip Under Contract / Buyer ARIP aren't missing from those
  // cohorts or read as leaks. Order matters: fill Under Contract first, then Buyer ARIP can inherit its date.
  m.forEach((o, id) => {
    o.won = closedSet ? closedSet.has(id) : WON_STAGES.has(o.cur); // Won = confirmed in Closed Opps report (fallback: current stage)
    const wonDate = () => { let d; for (const s of WON_STAGES) { const t = o.entered[s]; if (t && (d === undefined || t < d)) d = t; } return d; };
    if (!("Under Contract" in o.entered) && o.won) { const d = wonDate(); if (d !== undefined) o.entered["Under Contract"] = d || null; }
    if (!("Buyer ARIP" in o.entered)) {
      let d = o.entered["Under Contract"];
      if (d === undefined && o.won) d = wonDate();
      if (d !== undefined) o.entered["Buyer ARIP"] = d || null;
    }
  });
  return m;
}
const enteredInRange = (o, stage, range) => {
  if (!(stage in o.entered)) return false;
  if (!range) return true;
  const t = o.entered[stage]; return !!(t && t >= range.start && t <= range.end);
};
const reachedStage = (o, stage) => {
  if (stage === "Closed") return !!o.won;               // reached Closed = CONFIRMED won (in the Closed report)
  if (stage in o.entered) return true;                 // ever entered it
  if (o.won) return true;                              // confirmed closed ⇒ passed every prior gate
  const cp = STAGE_POS[o.cur], sp = STAGE_POS[stage];
  return !!(cp && sp && cp >= sp);                     // current stage at/ahead of it
};
function stageReportA(agg, range) {
  return STAGE_CONV_FROM.map((f) => {
    let win = 0, miss = 0, inflight = 0;
    agg.forEach((o) => { if (!enteredInRange(o, f.stage, range)) return;
      const k = stageOutcome(f.stage, o); if (k === "win") win++; else if (k === "miss") miss++; else inflight++; });
    const resolved = win + miss;
    return { ...f, win, miss, inflight, cohort: win + miss + inflight, rate: resolved ? win / resolved : null };
  }).filter((r) => r.cohort > 0);
}
function stageReportB(agg, range) {
  const steps = [];
  for (let i = 0; i < STAGE_CONV_CHAIN.length - 1; i++) {
    const a = STAGE_CONV_CHAIN[i], b = STAGE_CONV_CHAIN[i + 1];
    let base = 0, adv = 0;
    agg.forEach((o) => { if (!enteredInRange(o, a, range)) return; base++; if (reachedStage(o, b)) adv++; });
    steps.push({ id: a + ">" + b, from: STAGE_SHORT[a] || a, to: STAGE_SHORT[b] || b, base, adv, rate: base ? adv / base : null });
  }
  return steps;
}
// Resolved close rate broken out by VP (Opportunity Owner = the assigner) across every from-stage.
function stageReportByVP(agg, range, dir) {
  const isVP = (name) => /president|vp\b/i.test(dir?.byRep?.[name]?.role || "");
  const names = new Set();
  agg.forEach((o) => { if (o.owner && isVP(o.owner)) names.add(o.owner); });
  return [...names].map((vp) => {
    const cells = {};
    STAGE_CONV_FROM.forEach((f) => {
      let win = 0, miss = 0;
      agg.forEach((o) => { if (o.owner !== vp || !enteredInRange(o, f.stage, range)) return;
        const k = stageOutcome(f.stage, o); if (k === "win") win++; else if (k === "miss") miss++; });
      cells[f.id] = { win, miss, rate: (win + miss) ? win / (win + miss) : null };
    });
    return { vp, cells };
  }).sort((a, b) => a.vp.localeCompare(b.vp));
}
// ICP score × funnel-stage matrix (Marketing view). ISA ICP Total Score lives on opps_created keyed by
// Opportunity ID, NOT on stage_history — so the caller joins it onto each opp in the stage aggregation
// (o.icp) before calling this. Rows = each distinct ISA ICP score present (+ an "Unscored" row for blanks),
// built from the data so it's robust if the score ever runs past 7. Columns = ARIP / Deal Review / Under
// Contract / Closed. Cell = # opps that ENTERED that stage within the period (flow), matching how every
// other stage metric here date-filters; Closed = confirmed won with a close date in the window. `coverage`
// = share of the in-period funnel opps that carry an ICP score, surfaced so sync gaps read as data.
const ICP_FUNNEL_STAGES = [
  { key: "arip",       label: "ARIP",           stage: "Arip" },
  { key: "dealreview", label: "Deal Review",    stage: "Deal Review" },
  { key: "uc",         label: "Under Contract", stage: "Under Contract" },
  { key: "closed",     label: "Closed",         stage: "Closed" },
];
function icpScoreFunnel(agg, range, closeById) {
  const closedInRange = (o, id) => {
    if (!o.won) return false;
    if (!range) return true;
    const c = closeById && closeById.get(id);
    const t = c ? parseDate(c.closeDate) : (o.entered["Under Contract"] || null); // fall back to UC date if no close row
    return !!(t && t >= range.start && t <= range.end);
  };
  const bucket = (icp) => {
    if (icp == null || String(icp).trim() === "") return { k: "__ns", label: "Unscored", sort: 1e6 };
    const n = Number(icp); if (isNaN(n)) return { k: "__ns", label: "Unscored", sort: 1e6 };
    const v = Math.trunc(n); return { k: String(v), label: `ICP ${v}`, sort: v };
  };
  const map = new Map();
  let scoredOpps = 0, totalOpps = 0;
  agg.forEach((o, id) => {
    const hitArip = enteredInRange(o, "Arip", range);
    const hitDR   = enteredInRange(o, "Deal Review", range);
    const hitUC   = enteredInRange(o, "Under Contract", range);
    const hitCl   = closedInRange(o, id);
    if (!(hitArip || hitDR || hitUC || hitCl)) return; // opp didn't touch the funnel in-period
    const b = bucket(o.icp);
    totalOpps++; if (b.k !== "__ns") scoredOpps++;
    let row = map.get(b.k);
    if (!row) { row = { key: b.k, label: b.label, sort: b.sort, arip: 0, dealreview: 0, uc: 0, closed: 0 }; map.set(b.k, row); }
    if (hitArip) row.arip++;
    if (hitDR) row.dealreview++;
    if (hitUC) row.uc++;
    if (hitCl) row.closed++;
  });
  const rows = [...map.values()]
    .map((r) => ({ ...r, total: r.arip + r.dealreview + r.uc + r.closed }))
    .filter((r) => r.total > 0)
    .sort((a, b) => a.sort - b.sort);
  const totals = rows.reduce((t, r) => ({ arip: t.arip + r.arip, dealreview: t.dealreview + r.dealreview, uc: t.uc + r.uc, closed: t.closed + r.closed, total: t.total + r.total }),
    { arip: 0, dealreview: 0, uc: 0, closed: 0, total: 0 });
  return { rows, totals, coverage: totalOpps ? scoredOpps / totalOpps : null };
}
// Stage FLOW for the selected period — movement, not outcomes. Counts stage transitions whose Edit Date
// falls in the window: how many deals ENTERED each core stage, how many LEFT, and of those that left, how
// many Advanced (moved forward or closed), Reverted (slipped to an earlier stage), or went Dead. Because it's
// keyed on the transition date it reads cleanly on any window — including This Month — unlike the cohort
// close rates, which wait on maturity. This is the real-time "what's happening now / where's the leak" view.
function stageFlow(rows, range) {
  const inR = (d) => { if (!range) return true; const t = parseDate(d); return !!(t && t >= range.start && t <= range.end); };
  const CORE = STAGE_CONV_CHAIN.filter((s) => s !== "Closed");
  const stat = {}; CORE.forEach((s) => { stat[s] = { stage: s, label: STAGE_SHORT[s] || s, entered: 0, left: 0, adv: 0, rev: 0, dead: 0 }; });
  for (const r of rows) {
    if (!inR(r.date)) continue;
    const ov = String(r.oldValue ?? "").trim(), nv = String(r.newValue ?? "").trim();
    if (nv && stat[nv]) stat[nv].entered++;
    if (ov && stat[ov]) { const e = stat[ov]; e.left++;
      if (WON_STAGES.has(nv)) e.adv++;
      else if (DEAD_STAGES.has(nv)) e.dead++;
      else { const op = STAGE_POS[ov], np = STAGE_POS[nv];
        if (np != null && op != null && np > op) e.adv++; else e.rev++; } }
  }
  return CORE.map((s) => { const e = stat[s];
    return { ...e, advPct: e.left ? e.adv / e.left : null, revPct: e.left ? e.rev / e.left : null, deadPct: e.left ? e.dead / e.left : null }; });
}
// Appointment outcome semantics (JP spec):
//   attended  = "Appointment Met" ONLY. Anything containing "no show" / "missed" is a miss —
//               including "Attended, No Show", which counts toward the total but not as attended.
//   excluded  = Cancelled / Rescheduled (dropped from the show-rate calc entirely)
//   scheduled (show-rate denominator) = every appt with a Start in window EXCEPT the excluded ones —
//     this INCLUDES blanks, no-shows, and "Attended, No Show", so they count against the rate
const apptExcluded = (o) => /cancel|reschedul/i.test(String(o ?? ""));
// Contract Review appointments count toward the company hero total, but a rep's per-rep bar only keeps them
// when that rep (the Created By) is a VP — a VP's Contract Reviews stay in the VP breakout; everyone else's
// (AM, Follow-Up, Listing Partner, off-roster) are dropped as a transaction step, not setter/closer output.
// Exact subject match — the stray "Contract review reminder - …" is a different subject and is left in.
const isContractReview = (r) => String(r.subject ?? "").trim().toLowerCase() === "contract review";
// "Contract Sent", "Contracts Sent", "Contract Sent - DocuSign" … count; anything mentioning review does not.
const isContractSent = (r) => { const s = String(r.subject ?? "").trim().toLowerCase(); return /^contracts?\s+sent\b/.test(s) && !/review/.test(s); };
const isVpRole = (role) => /vice\s*president|\bvp\b/i.test(String(role || ""));
// In-person / virtual split for the Set / Attended / Show Rate tiles (Event Type, verified live).
const isIpAppt = (r) => /in\s*person/i.test(String(r.eventType ?? ""));
const isVirtualAppt = (r) => /virtual/i.test(String(r.eventType ?? ""));
const showRateOf = (rows) => { const den = rows.filter((x) => !x.lpAssigned && !apptExcluded(x.outcome)); return den.length ? den.filter((x) => apptAttended(x.outcome)).length / den.length : 0; };
const apptAttended = (o) => { const s = String(o ?? "").trim().toLowerCase();
  if (/no show|missed/.test(s)) return false;
  return /appointment met/.test(s) || s === "met"; };
// Normalize a raw Lead Source into one of the three inbound channels for the talk-time tile.
// Directory of raw values seen in the sync: "Direct Mail Campaign", "Pay Per Lead", "Website".
const inboundChannel = (s) => { const x = String(s ?? "").toLowerCase();
  if (/direct\s*mail/.test(x)) return "Direct Mail";
  if (/pay\s*per\s*lead|\bppl\b/.test(x)) return "Pay Per Lead";
  if (/web\s*site|website/.test(x)) return "Website";
  return "Other"; };
const KPIS = {
  closed_revenue: { id: "closed_revenue", label: "Closed Revenue", dataset: "closed_opps", format: "currency", breakoutRep: "acqManager",
    targetKey: "closed_revenue", targetType: "volume", higherIsBetter: true, agg: (rows) => rows.reduce((s, o) => s + num(o.revenue), 0) },
  deals_closed: { id: "deals_closed", label: "Deals Closed", dataset: "closed_opps", format: "number", breakoutRep: "acqManager",
    targetKey: "deals_closed", targetType: "volume", higherIsBetter: true, agg: (rows) => rows.length },
  avg_deal: { id: "avg_deal", label: "Avg Deal Size", dataset: "closed_opps", format: "currency", breakoutRep: "acqManager",
    targetKey: "avg_deal", targetType: "rate", higherIsBetter: true,
    compute: (rows) => rows.length ? rows.reduce((s, o) => s + num(o.revenue), 0) / rows.length : 0 },
  pipeline_forecast: { id: "pipeline_forecast", label: "Pipeline (forecast)", dataset: "pipeline", format: "currency", forwardDate: true,
    targetKey: "pipeline_forecast", targetType: "volume", higherIsBetter: true,
    agg: (rows) => rows.reduce((s, o) => s + num(o.forecast), 0) },
  opps_created: { id: "opps_created", label: "Opps Created", dataset: "opps_created", format: "number", notForVp: true,
    targetKey: "opps_created", targetType: "volume", higherIsBetter: true, agg: (rows) => rows.length },
  appointments: { id: "appointments", label: "Appointments Set", dataset: "appointments", format: "number", crExcludeNonVp: true, notForVp: true,
    targetKey: "appointments", targetType: "volume", higherIsBetter: true, agg: (rows) => rows.length },
  // Avg ICP of appointments SET, averaged over appts that carry an ICP (blank/unsynced rows excluded so
  // they don't drag it to 0). Breaks out per setter (Created By) via the standard rep-breakout path,
  // team-sectioned on the All view. Reads 0 with a "not synced yet" note until the ICP column propagates.
  avg_icp_per_appt: { id: "avg_icp_per_appt", label: "Avg ICP · Appt Set", dataset: "appointments", format: "decimal", higherIsBetter: true,
    compute: (rows) => { const v = rows.filter((r) => r.icp != null && r.icp !== "" && !isNaN(Number(r.icp))).map((r) => Number(r.icp)); return v.length ? mean(v) : 0; },
    subStat: (rows) => { const n = rows.filter((r) => r.icp != null && r.icp !== "" && !isNaN(Number(r.icp))).length; return n ? `${n.toLocaleString()} scored ${n === 1 ? "appt" : "appts"} · avg ICP` : "ICP column not synced yet"; } },
  opps_to_arip: { id: "opps_to_arip", label: "Opps → ARIP", dataset: "arip_entered", format: "number", higherIsBetter: true, breakoutRep: "acqManager", uniqueTotal: true,
    targetKey: "opps_to_arip", targetType: "volume",
    agg: (rows) => rows.length },
  arip_dealreview: { id: "arip_dealreview", label: "Deals Out of ARIP", dataset: "arip_out", format: "number", higherIsBetter: true, breakoutRep: "acqManager", uniqueTotal: true,
    targetKey: "arip_dealreview", targetType: "volume",
    qualify: (r) => isAripOut(r.newValue), agg: (rows) => rows.length },
  arip_pullthrough: { id: "arip_pullthrough", label: "ARIP Pull-Through", dataset: "arip_out", format: "percent", higherIsBetter: true,
    targetKey: "arip_pullthrough", targetType: "rate",
    compute: (rows) => { if (!rows.length) return 0;
      return rows.filter((r) => isAripOut(r.newValue)).length / rows.length; } },
  rev_out_of_arip: { id: "rev_out_of_arip", label: "Revenue Out of ARIP", dataset: "arip_out", format: "currency", higherIsBetter: true,
    targetKey: "rev_out_of_arip", targetType: "revenue", breakoutRep: "acqManager",
    qualify: (r) => isAripOut(r.newValue),
    agg: (rows) => rows.reduce((s, r) => s + num(r.projNet), 0) },
  // Forecasted revenue that MOVED INTO a stage in the window, dated by Edit Date (the stage-change event).
  // Source: Opportunity Stage History (transactions wb) — qualify to the target New Value, then dedupeLatest
  // by Opportunity ID so an opp that re-enters the stage counts once at its latest entry, and sum the opp's
  // current Total Forecasted Revenue. Transactions tab only (txOnly).
  rev_to_buyer_arip: { id: "rev_to_buyer_arip", label: "Forecasted Rev → Buyer ARIP", dataset: "stage_history", format: "currency", higherIsBetter: true, txOnly: true, breakoutRep: "acqManager",
    targetKey: "rev_to_buyer_arip", targetType: "revenue",
    qualify: (r) => String(r.newValue ?? "").trim() === "Buyer ARIP",
    agg: (rows) => dedupeLatest(rows, "id", "date").reduce((s, r) => s + num(r.forecast), 0),
    subStat: (rows) => { const dd = dedupeLatest(rows.filter((r) => String(r.newValue ?? "").trim() === "Buyer ARIP"), "id", "date"); const imp = dd.filter((r) => r.__imputed).length; return `${dd.length.toLocaleString()} ${dd.length === 1 ? "opp" : "opps"} moved in${imp ? ` · ${imp} skipped via UC` : ""}`; } },
  rev_to_under_contract: { id: "rev_to_under_contract", label: "Forecasted Rev → Under Contract", dataset: "stage_history", format: "currency", higherIsBetter: true, txOnly: true, breakoutRep: "acqManager",
    targetKey: "rev_to_under_contract", targetType: "revenue",
    qualify: (r) => String(r.newValue ?? "").trim() === "Under Contract",
    agg: (rows) => dedupeLatest(rows, "id", "date").reduce((s, r) => s + num(r.forecast), 0),
    subStat: (rows) => { const n = dedupeLatest(rows.filter((r) => String(r.newValue ?? "").trim() === "Under Contract"), "id", "date").length; return `${n.toLocaleString()} ${n === 1 ? "opp" : "opps"} moved in · latest entry per opp`; } },
  contracts_sent: { id: "contracts_sent", label: "Contracts Sent", dataset: "contracts_sent", format: "number", higherIsBetter: true, vpOnly: true,
    targetKey: "contracts_sent", targetType: "volume", qualify: (r) => isContractSent(r), agg: (rows) => rows.length },
  appts_attended: { id: "appts_attended", label: "Appts Attended", dataset: "appointments_attended", format: "number", higherIsBetter: true, amFuOnly: true, crExcludeNonVp: true,
    targetKey: "appts_attended", targetType: "volume",
    qualify: (r) => !r.lpAssigned && apptAttended(r.outcome), agg: (rows) => rows.length },
  show_rate: { id: "show_rate", label: "Show Rate", dataset: "appointments_attended", format: "percent", higherIsBetter: true, amFuOnly: true, targetKey: "show_rate", targetType: "rate",
    subStat: () => "Met ÷ scheduled · excl. cancelled&rescheduled & Listing-Partner appts",
    compute: (rows) => { const core = rows.filter((x) => !x.lpAssigned);
      const denom = core.filter((x) => !apptExcluded(x.outcome));
      if (!denom.length) return 0; return denom.filter((x) => apptAttended(x.outcome)).length / denom.length; } },
  // ── In-Person / Virtual splits. Same credit (setter = Created By), dating and exclusions as the blended
  // tile beside them: Set by Created Date, Attended / Show Rate by Start, Listing-Partner-routed appts out.
  ip_appts_set: { id: "ip_appts_set", label: "In-Person Appts Set", dataset: "appointments", format: "number", crExcludeNonVp: true,
    targetKey: "ip_appts_set", targetType: "volume", higherIsBetter: true, qualify: (r) => isIpAppt(r), agg: (rows) => rows.length },
  ip_appts_attended: { id: "ip_appts_attended", label: "In-Person Appts Attended", dataset: "appointments_attended", format: "number", higherIsBetter: true, amFuOnly: true, crExcludeNonVp: true,
    targetKey: "ip_appts_attended", targetType: "volume", qualify: (r) => !r.lpAssigned && isIpAppt(r) && apptAttended(r.outcome), agg: (rows) => rows.length },
  ip_show_rate: { id: "ip_show_rate", label: "In-Person Show Rate", dataset: "appointments_attended", format: "percent", higherIsBetter: true, amFuOnly: true,
    targetKey: "ip_show_rate", targetType: "rate", subStat: () => "In-person met ÷ scheduled · excl. cancelled & rescheduled",
    compute: (rows) => showRateOf(rows.filter(isIpAppt)) },
  virtual_appts_set: { id: "virtual_appts_set", label: "Virtual Appts Set", dataset: "appointments", format: "number", amFuOnly: true, crExcludeNonVp: true,
    targetKey: "virtual_appts_set", targetType: "volume", higherIsBetter: true, qualify: (r) => isVirtualAppt(r), agg: (rows) => rows.length },
  virtual_appts_attended: { id: "virtual_appts_attended", label: "Virtual Appts Attended", dataset: "appointments_attended", format: "number", higherIsBetter: true, amFuOnly: true, crExcludeNonVp: true,
    targetKey: "virtual_appts_attended", targetType: "volume", qualify: (r) => !r.lpAssigned && isVirtualAppt(r) && apptAttended(r.outcome), agg: (rows) => rows.length },
  virtual_show_rate: { id: "virtual_show_rate", label: "Virtual Show Rate", dataset: "appointments_attended", format: "percent", higherIsBetter: true, amFuOnly: true,
    targetKey: "virtual_show_rate", targetType: "rate", subStat: () => "Virtual met ÷ scheduled · excl. cancelled & rescheduled",
    compute: (rows) => showRateOf(rows.filter(isVirtualAppt)) },
  // VP perspective: credited to the VP who ATTENDED (Assigned), not the setter.
  vp_ip_appts_attended: { id: "vp_ip_appts_attended", label: "VP In-Person Attended", dataset: "appointments_attended", format: "number", higherIsBetter: true, vpOnly: true,
    creditField: "rep", vpCreditOnly: true, breakoutRep: "rep", targetKey: "vp_ip_appts_attended", targetType: "volume",
    qualify: (r) => !r.lpAssigned && isIpAppt(r) && !isContractReview(r) && apptAttended(r.outcome), agg: (rows) => rows.length },
  contract_reviews_attended: { id: "contract_reviews_attended", label: "Contract Reviews Attended", dataset: "appointments_attended", format: "number", higherIsBetter: true, vpOnly: true,
    creditField: "rep", vpCreditOnly: true, breakoutRep: "rep", targetKey: "contract_reviews_attended", targetType: "volume",
    subStat: () => "Met · by Start · credited to the assigned VP",
    qualify: (r) => !r.lpAssigned && isContractReview(r) && apptAttended(r.outcome), agg: (rows) => rows.length },
  leads: { id: "leads", label: "Leads", dataset: "leads", format: "number", domain: "marketing",
    targetKey: "leads", targetType: "volume", higherIsBetter: true, agg: (rows) => rows.length },
  leads_call_center: { id: "leads_call_center", label: "Call Center", dataset: "leads", format: "number", domain: "marketing", targetKey: "leads_call_center", targetType: "volume", higherIsBetter: true,
    qualify: (r) => r.source === "Call Center", agg: (rows) => rows.length, reactKey: "cc" },
  leads_texting: { id: "leads_texting", label: "Texting", dataset: "leads", format: "number", domain: "marketing", targetKey: "leads_texting", targetType: "volume", higherIsBetter: true,
    qualify: (r) => r.source === "Text Message Campaign", agg: (rows) => rows.length, reactKey: "sms" },
  leads_website: { id: "leads_website", label: "Website", dataset: "leads", format: "number", domain: "marketing", targetKey: "leads_website", targetType: "volume", higherIsBetter: true,
    qualify: (r) => r.source === "Website", agg: (rows) => rows.length },
  leads_direct_mail: { id: "leads_direct_mail", label: "Direct Mail", dataset: "leads", format: "number", domain: "marketing", targetKey: "leads_direct_mail", targetType: "volume", higherIsBetter: true,
    qualify: (r) => r.source === "Direct Mail Campaign", agg: (rows) => rows.length },
  leads_ppl: { id: "leads_ppl", label: "PPL", dataset: "leads", format: "number", domain: "marketing", targetKey: "leads_ppl", targetType: "volume", higherIsBetter: true,
    qualify: (r) => r.source === "Pay Per Lead", agg: (rows) => rows.length },
  // Revives = Dead → New Lead only (Nurture / Contact Attempted → New Lead are status recycles, not revives) — same rule as blended CPL.
  reactivated_leads: { id: "reactivated_leads", label: "Reactivated Leads", dataset: "mkt_revives", format: "number", domain: "marketing",
    compute: (rows) => new Set(rows.filter((r) => /^dead$/i.test(String(r.oldValue ?? "").trim())).map((r) => r.leadId)).size,
    subStat: () => "Dead → New Lead · unique leads" },
  cadence_replies: { id: "cadence_replies", label: "Cadence Replies", dataset: "cadence_replies", format: "number", domain: "marketing",
    compute: (rows) => cadenceSummary(rows).linked,
    subStat: (rows) => { const c = cadenceSummary(rows); return `${c.leads.all.toLocaleString()} leads · ${c.opps.all.toLocaleString()} opps · ${c.unlinked.toLocaleString()} unlinked`; } },
  mkt_opps_created: { id: "mkt_opps_created", label: "Opps Created (sourced)", dataset: "mkt_opps", format: "number", domain: "marketing",
    agg: (rows) => rows.length },
  avg_lead_icp: { id: "avg_lead_icp", label: "Avg Lead ICP", dataset: "leads", format: "decimal", domain: "marketing",
    targetKey: "avg_lead_icp", targetType: "rate", higherIsBetter: true,
    compute: (rows) => rows.length ? rows.reduce((s, r) => s + num(r.icp), 0) / rows.length : 0 },
  leads_claimed: { id: "leads_claimed", label: "Leads Claimed", dataset: "leads_claimed", format: "number", amFuOnly: true,
    targetKey: "leads_claimed", targetType: "volume", higherIsBetter: true, agg: (rows) => rows.length },
  leads_deaded: { id: "leads_deaded", label: "Leads Deaded", dataset: "leads_deaded", format: "number", amFuOnly: true,
    targetKey: "leads_deaded", targetType: "volume", higherIsBetter: false, agg: (rows) => rows.length },
  calls: { id: "calls", label: "Calls Logged", dataset: "calls", format: "number", amFuOnly: true,
    targetKey: "calls", targetType: "volume", higherIsBetter: true, agg: (rows) => rows.length },
  talk_time: { id: "talk_time", label: "Total Talk Time", dataset: "calls", format: "minutes", amFuOnly: true,
    targetKey: "talk_time", targetType: "volume", higherIsBetter: true, agg: (rows) => rows.reduce((s, r) => s + num(r.durationMin), 0) },
  // Avg talk time PER INBOUND CHANNEL. Headline = avg seconds/call across inbound calls (channel known);
  // the breakout (always shown, not rep-based) is avg per Direct Mail / Pay Per Lead / Website. Honors
  // Team/Rep scope via the dataset's Assigned repField. Dated by the call's Created Date (Created Date Task).
  avg_talk_time_channel: { id: "avg_talk_time_channel", label: "Avg Talk Time · Inbound", dataset: "talk_time_channel", format: "duration", higherIsBetter: true,
    compute: (rows) => { const v = rows.filter((r) => num(r.durationMin) > 0 && inboundChannel(r.source) !== "Other").map((r) => num(r.durationMin)); return v.length ? mean(v) * 60 : 0; },
    customBreakout: (rows) => { const m = {}; rows.forEach((r) => { const n = num(r.durationMin); if (!(n > 0)) return; const c = inboundChannel(r.source); if (c === "Other") return; (m[c] = m[c] || []).push(n); });
      const ORDER = ["Direct Mail", "Pay Per Lead", "Website"];
      return Object.entries(m).map(([label, arr]) => ({ label, value: mean(arr) * 60 })).sort((a, b) => (ORDER.indexOf(a.label) + 1 || 9) - (ORDER.indexOf(b.label) + 1 || 9)); },
    subStat: (rows) => { const n = rows.filter((r) => num(r.durationMin) > 0 && inboundChannel(r.source) !== "Other").length; return n ? `${n.toLocaleString()} inbound ${n === 1 ? "call" : "calls"} · avg per call` : "No inbound calls in scope"; } },
  qcs: { id: "qcs", label: "Total QCs", dataset: "calls", format: "number", amFuOnly: true,
    targetKey: "qcs", targetType: "volume", higherIsBetter: true, qualify: isQC, agg: (rows) => rows.length,
    breakoutBy: (rows) => { const q = rows.filter(isQC); const c = (m) => q.filter((r) => num(r.durationMin) >= m).length; return [{ label: "3+ min", value: c(3) }, { label: "5+ min", value: c(5) }, { label: "10+ min", value: c(10) }]; } },
  opps_assigned: { id: "opps_assigned", label: "Opps Assigned", dataset: "opps_assigned", format: "number", breakoutRep: "createdBy", vpOnly: true,
    targetKey: "opps_assigned", targetType: "volume", higherIsBetter: true, agg: (rows) => rows.length },
  opps_deaded: { id: "opps_deaded", label: "Opps Deaded", dataset: "opps_deaded", format: "number", breakoutRep: "editedBy", vpOnly: true,
    targetKey: "opps_deaded", targetType: "volume", higherIsBetter: false, agg: (rows) => rows.length },
  live_transfers_attempted: { id: "live_transfers_attempted", label: "Live Transfers Attempted", dataset: "live_transfers", format: "number", domain: "marketing",
    targetKey: "live_transfers_attempted", targetType: "volume", higherIsBetter: true, qualify: (r) => { const s = String(r.attempted ?? "").toLowerCase(); return s.includes("attempted") && !s.includes("not attempted"); }, agg: (rows) => rows.length },
  live_transfers_connected: { id: "live_transfers_connected", label: "Live Transfers Connected", dataset: "live_transfers", format: "number", domain: "marketing",
    targetKey: "live_transfers_connected", targetType: "volume", higherIsBetter: true, qualify: (r) => isYes(r.connected), agg: (rows) => rows.length },
};
// Scale a raw target to the selected period. The Targets sheet's Period column is authoritative:
//   "Monthly"  -> scale by business-months in the window (a per-month goal spread across the period)
//   "Absolute" -> never scaled (per-deal $, rates/decimals, segment-mix %, avg scores)
//   "Max"      -> never scaled (a threshold, e.g. Speed to Lead ceiling)
// If a row carries no recognized Period, fall back to the KPI's declared targetType (rate = unscaled).
function targetScaleFactor(period, kpi, range) {
  const p = String(period ?? "").trim().toLowerCase();
  if (p === "absolute" || p === "max") return 1;
  if (p === "monthly") return businessMonthsInRange(range.start, range.end);
  if (p === "daily") return businessDaysBetween(range.start, range.end);
  if (p === "weekly") return businessDaysBetween(range.start, range.end) / 5;
  return kpi.targetType === "rate" ? 1 : businessMonthsInRange(range.start, range.end);
}
// Role targets in the "KPI Targets by Role" sheet are keyed by the directory's team-style labels — plural,
// with the Context typos preserved ("Acquistion Managers", "Follow up Speciliasts", "Vice Presidents",
// "Listing Partners") — NOT the canonical role labels the filters use. So the row's Scope Value and the
// current scope's role are both normalized through roleFromTeam before comparing, and a Team filter implies
// its role. Blank/0 Target rows are skipped (not just the first match), so a more general scope (e.g. Company)
// can still supply a target instead of nulling out at the most specific matching row.
function resolveTarget(kpi, store, org, range, dir) {
  const rows = (store.targets || []).filter((t) => t.kpiId === kpi.targetKey);
  const scaled = (t) => num(t.value) * targetScaleFactor(t.period, kpi, range);
  const isRate = (t) => /absolute|max/i.test(String(t.period || "")) || kpi.targetType === "rate";
  // Single rep → that person's own target only: Rep row, else their role's Per Rep row, else their Role row.
  // Never a Team or Company total (a rep with no personal target shows no target).
  if (org.rep !== "All") {
    const p = dir && dir.byRep ? dir.byRep[String(org.rep).trim()] : null;
    const role = p ? (p.role || roleFromTeam(p.team)) : (org.role !== "All" ? org.role : null);
    const hit = rows.find((t) => t.scope === "Rep" && String(t.scopeValue).trim() === org.rep && num(t.value))
      || (role && rows.find((t) => t.scope === "Per Rep" && roleFromTeam(t.scopeValue) === role && num(t.value)))
      || (role && rows.find((t) => t.scope === "Role" && roleFromTeam(t.scopeValue) === role && num(t.value)));
    return hit ? scaled(hit) : null;
  }
  // An explicit Team row wins.
  if (org.team !== "All") { const t = rows.find((x) => x.scope === "Team" && x.scopeValue === org.team && num(x.value)); if (t) return scaled(t); }
  // Per Rep rows: every person in scope owes their role's target. Volumes add up (target × people);
  // rates stay a rate (people-weighted average of the matching rows).
  const perRep = rows.filter((t) => t.scope === "Per Rep" && num(t.value));
  if (perRep.length && dir && dir.people) {
    const scope = repsInScope(dir, org);
    const people = dir.people.filter((p) => !scope || scope.has(String(p.rep).trim()));
    let sum = 0, n = 0, rate = false;
    perRep.forEach((t) => { const role = roleFromTeam(t.scopeValue);
      const k = people.filter((p) => (p.role || roleFromTeam(p.team)) === role).length; if (!k) return;
      if (isRate(t)) { rate = true; sum += num(t.value) * k; n += k; } else { sum += scaled(t) * k; } });
    if (rate && n) return sum / n;
    if (sum) return sum;
  }
  const roleWanted = org.role !== "All" ? org.role
    : (org.team !== "All" && org.team !== TEAM_AMFU) ? roleFromTeam(org.team) : null; // synthetic AM+FU union has no single role
  const tries = [];
  if (roleWanted) tries.push((t) => t.scope === "Role" && roleFromTeam(t.scopeValue) === roleWanted);
  if (org.department !== "All") tries.push((t) => t.scope === "Department" && t.scopeValue === org.department);
  tries.push((t) => t.scope === "Company" && t.scopeValue === (org.company === "All" ? "Leverage Homes" : org.company));
  for (const pred of tries) { const row = rows.find((t) => pred(t) && num(t.value)); if (row) return scaled(row); }
  return null; // 0 / blank Column F -> treat as "no target set" rather than a $0 target
}
function computeKpi(kpi, store, dir, org, range, targetRange) {
  const ds0 = DATASETS[kpi.dataset];
  const ds = kpi.creditField ? { ...ds0, repField: kpi.creditField, repFields: null } : ds0; // e.g. credit the assigned VP, not the setter
  const peopleFilter = org.department !== "All" || org.team !== "All" || org.role !== "All" || org.rep !== "All";
  if (!(ds.repField || ds.repFields) && peopleFilter && kpi.domain !== "marketing" && !ds.companyScope)
    return { value: null, target: null, progress: null, variance: null, status: "none", rows: [], unattributable: true };
  let filtered = applyFilters(store[kpi.dataset] || [], kpi.rawRows && ds.dedupeInPeriod ? { ...ds, dedupeInPeriod: null } : ds, org, range, dir);
  if (kpi.vpCreditOnly && dir && dir.byRep) filtered = filtered.filter((r) => isVpRole(dir.byRep[String(r[kpi.creditField] ?? "").trim()]?.role)); // only directory VPs
  const value = kpi.compute ? kpi.compute(filtered) : kpi.agg(kpi.qualify ? filtered.filter(kpi.qualify) : filtered);
  const target = kpi.targetKey ? resolveTarget(kpi, store, org, targetRange || range, dir) : null;
  let progress = null, variance = null, status = "none";
  if (target != null && target !== 0) {
    progress = value / target; variance = kpi.higherIsBetter ? value / target - 1 : target / value - 1;
    status = (kpi.higherIsBetter ? progress >= 1 : value <= target) ? "good"
      : (kpi.higherIsBetter ? progress >= 0.70 : value <= target / 0.70) ? "warn" : "bad";
  }
  let subtitle = kpi.subStat ? kpi.subStat(filtered, ds) : null;
  if (kpi.reactKey && (store.react_leads || []).length) { // new leads stay the headline; reactivations shown beside them
    const n = reactByChannel(store, range)[kpi.reactKey].leads;
    subtitle = `new leads · + ${n.toLocaleString()} reactivated`;
  }
  if (kpi.uniqueTotal && ds.dedupeInPeriod) {
    const cnt = (rs) => (kpi.qualify ? rs.filter(kpi.qualify) : rs).length;
    const totalN = cnt(applyFilters(store[kpi.dataset] || [], { ...ds, dedupeInPeriod: null }, org, range, dir));
    const uniqN = cnt(applyFilters(store[kpi.dataset] || [], ds, org, range, dir));
    subtitle = `${uniqN.toLocaleString()} unique · ${totalN.toLocaleString()} total`;
  }
  return { value, target, progress, variance, status, rows: filtered, subtitle, companyWide: !!(ds.companyScope && peopleFilter) };
}
const fmt = (v, f) => { if (v == null || isNaN(v)) return "—";
  if (f === "currency") return (v < 0 ? "-$" : "$") + Math.abs(Math.round(v)).toLocaleString();
  if (f === "percent") return (v * 100).toFixed(1) + "%";
  if (f === "minutes") return Math.round(v).toLocaleString() + " min";
  if (f === "duration") return fmtDur(v);
  if (f === "decimal") return (Math.round(v * 10) / 10).toFixed(1); return Math.round(v).toLocaleString(); };
// Animated count-up for headline numbers. Interpolates the raw value and passes through fmt(), so
// currency/percent/minutes all animate correctly. Respects prefers-reduced-motion and lands exactly
// on the final value (so a PDF captured after load shows the real number).
function useCountUp(value) {
  const [disp, setDisp] = useState(0);
  const prev = React.useRef(null);
  useEffect(() => {
    if (value == null || isNaN(value)) { setDisp(value); prev.current = value; return; }
    const reduce = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const from = (prev.current == null || isNaN(prev.current)) ? 0 : prev.current;
    prev.current = value;
    if (reduce || from === value) { setDisp(value); return; }
    const dur = 600, t0 = (typeof performance !== "undefined" ? performance.now() : Date.now());
    let raf;
    const tick = (t) => { const p = Math.min(1, (t - t0) / dur); const eased = 1 - Math.pow(1 - p, 3);
      setDisp(from + (value - from) * eased); if (p < 1) raf = requestAnimationFrame(tick); else setDisp(value); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return disp;
}
function CountNum({ value, format }) { return <>{fmt(useCountUp(value), format)}</>; }
// Subtle per-column heatmap: shades a cell background with the accent color at an alpha proportional
// to value ÷ column-max (invert for lower-is-better columns). Returns undefined below a floor so
// near-zero cells stay clean. 8-digit hex alpha prints fine.
// Traffic-light bar color by attainment vs target: >=100% green, 70-99% yellow, <70% red.
// For lower-is-better metrics, attainment = target/value (fewer beats the goal). Returns null when no target.
function goalColor(value, target, higherIsBetter) {
  if (target == null || target === 0 || value == null) return null;
  const attain = (higherIsBetter === false) ? (value <= 0 ? 2 : target / value) : (value / target);
  return attain >= 1 ? T.good : attain >= 0.70 ? T.warn : T.bad;
}
function heatBg(v, max, invert) {
  if (v == null || !max || max <= 0) return undefined;
  let r = Math.max(0, Math.min(1, v / max)); if (invert) r = 1 - r;
  const alpha = Math.round(r * 42); if (alpha <= 3) return undefined;
  return { background: `${T.accent}${alpha.toString(16).padStart(2, "0")}` };
}
function breakdown(rows, keyFn) {
  const m = {}; rows.forEach((r) => { const k = String(keyFn(r) ?? "").trim() || "(unset)"; m[k] = (m[k] || 0) + 1; });
  const total = rows.length || 1;
  return { total: rows.length, items: Object.entries(m).map(([label, count]) => ({ label, count, pct: count / total })).sort((a, b) => b.count - a.count) };
}
function Bars({ items, tint }) {
  return (<div className="flex flex-col gap-2">{items.map((o) => (
    <div key={o.label} className="flex items-center gap-3">
      <div className="text-[12px] shrink-0" style={{ width: 160, color: T.sub }}>{o.label}</div>
      <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ background: T.track }}><div style={{ width: `${Math.round(o.pct * 100)}%`, height: "100%", background: tint || T.accent }} /></div>
      <div className="text-[12px] text-right shrink-0" style={{ width: 110, fontVariantNumeric: "tabular-nums", color: T.ink }}>{o.count.toLocaleString()} · {(o.pct * 100).toFixed(1)}%</div>
    </div>))}</div>);
}
const median = (arr) => { const s = arr.filter((n) => n > 0).sort((a, b) => a - b); if (!s.length) return 0; const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
function MoneyBars({ items, tint, fmtVal }) {
  const max = Math.max(1, ...items.map((o) => o.value));
  return (<div className="flex flex-col gap-2">{items.map((o) => (
    <div key={o.label} className="flex items-center gap-3">
      <div className="text-[12px] shrink-0" style={{ width: 150, color: T.sub }}>{o.label}</div>
      <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ background: T.track }}><div style={{ width: `${Math.round((o.value / max) * 100)}%`, height: "100%", background: tint || T.accent }} /></div>
      <div className="text-[12px] text-right shrink-0" style={{ width: 96, fontVariantNumeric: "tabular-nums", color: T.ink }}>{fmtVal ? fmtVal(o.value) : o.value.toLocaleString()}</div>
    </div>))}</div>);
}
function SegPctBars({ data, noun }) {
  return (<>
    <div className="flex flex-col gap-3 pt-1">
      {data.items.map((x, i) => (
        <div key={x.label} className="flex items-center gap-3">
          <div className="text-[14px] shrink-0" style={{ width: 104, color: T.ink }}>{x.label}</div>
          <div className="flex-1 h-3 rounded-full overflow-hidden" style={{ background: T.track }}><div style={{ width: `${Math.round(x.pct * 100)}%`, height: "100%", background: T.chart[i % T.chart.length] }} /></div>
          <div className="text-[15px] font-semibold text-right shrink-0" style={{ width: 108, fontVariantNumeric: "tabular-nums", color: T.ink }}>{(x.pct * 100).toFixed(0)}% <span className="text-[12px] font-normal" style={{ color: T.faint }}>({x.value})</span></div>
        </div>))}
    </div>
    <div className="text-[11px] mt-3" style={{ color: T.faint }}>% across Core / Secondary / Exploratory (segmented {noun} only). <b>{data.blank}</b> of {data.total} {noun} are unsegmented and excluded from the %.</div>
  </>);
}
// Lead-conversion table: one row per key (lead source or segment) with Lead→Opp / Lead→Appt / Lead→ARIP.
// Each ratio cell shows the % (headline) and its numerator count beneath; the Leads column is the shared
// denominator, so every cell is auditable. Bottom row = blended total across the shown keys.
function MktConvTable({ data, labelHead, react }) {
  const rows = data.rows || [];
  const maxOf = (f) => Math.max(0.0001, ...rows.map((r) => r[f] || 0));
  const mOpp = maxOf("toOpp"), mAppt = maxOf("toAppt"), mArip = maxOf("toArip");
  // r154: Opp → ARIP = ARIP opps ÷ opps of that source (for sources like Deals & Dollars / RPEC that start at the opp, not a lead)
  const oa = (r) => (r.opps ? (r.arips || 0) / r.opps : null), mOppArip = Math.max(0.0001, ...rows.map((r) => oa(r) || 0));
  const cell = (ratio, n, max, isTotal) => (
    <td className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums", borderTop: isTotal ? `2px solid ${T.border}` : "none", ...(isTotal || ratio == null ? {} : heatBg(ratio, max, false) || {}) }}>
      {ratio == null ? <span style={{ color: T.faint }}>—</span>
        : <><span style={{ fontWeight: isTotal ? 700 : 600 }}>{(ratio * 100).toFixed(1)}%</span><span className="text-[10px]" style={{ color: T.faint }}> · {n.toLocaleString()}</span></>}
    </td>);
  const Row = (r, isTotal) => (
    <tr key={r.key} style={{ color: T.ink }}>
      <td className="py-2 px-2" style={{ borderBottom: `1px solid ${T.border}`, fontWeight: isTotal ? 700 : 600, whiteSpace: "nowrap", borderTop: isTotal ? `2px solid ${T.border}` : "none" }}>{isTotal ? "All" : r.key}</td>
      <td className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, color: T.sub, fontVariantNumeric: "tabular-nums", fontWeight: isTotal ? 700 : 400, borderTop: isTotal ? `2px solid ${T.border}` : "none" }}>{r.leads.toLocaleString()}</td>
      {cell(r.toOpp, r.opps, mOpp, isTotal)}
      {cell(r.toAppt, r.appts, mAppt, isTotal)}
      {cell(r.toArip, r.arips, mArip, isTotal)}
      {cell(oa(r), r.arips || 0, mOppArip, isTotal)}
    </tr>);
  // Under Text Message Campaign and Call Center: "New" repeats the row; "Reactivated" = leads revived in the period
  // (reactByChannel). Reactivated opps are their own records, not a conversion of those leads, so no % is shown.
  const subCell = (child) => <td className="py-1.5 px-2 text-right text-[12.5px]" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums" }}>{child}</td>;
  const pctN = (ratio, n) => ratio == null ? <span style={{ color: T.faint }}>—</span>
    : <><span>{(ratio * 100).toFixed(1)}%</span><span className="text-[10px]" style={{ color: T.faint }}> · {n.toLocaleString()}</span></>;
  const SubRow = (key, label, hi, leads, oppCell, apptCell, aripCell, oppAripCell) => (
    <tr key={key} style={{ color: T.sub, background: hi ? T.accentSoft : undefined }}>
      <td className="py-1.5 px-2 text-[12.5px]" style={{ borderBottom: `1px solid ${T.border}`, paddingLeft: 26, whiteSpace: "nowrap", color: hi ? T.accent : T.sub, fontWeight: hi ? 600 : 400 }}>↳ {label}</td>
      {subCell(leads == null ? <span style={{ color: T.faint }}>—</span> : leads.toLocaleString())}{subCell(oppCell)}{subCell(apptCell)}{subCell(aripCell)}{subCell(oppAripCell ?? <span style={{ color: T.faint }}>—</span>)}
    </tr>);
  const withSubs = (r) => { const ch = react ? reactChanOfKeys([srcKey(r.key)]) : null;
    if (!ch) return [Row(r, false)];
    const x = react.loaded ? react[ch] : { leads: null, opps: null }, dash = <span style={{ color: T.faint }}>—</span>;
    return [Row(r, false),
      SubRow(r.key + "__new", "New", false, r.leads, pctN(r.toOpp, r.opps), pctN(r.toAppt, r.appts), pctN(r.toArip, r.arips), pctN(oa(r), r.arips || 0)),
      SubRow(r.key + "__react", "Reactivated", true, x.leads,
        x.opps == null ? dash : <span className="text-[11.5px]" style={{ color: T.faint }}>{x.opps.toLocaleString()} opps reactivated</span>, dash, dash)]; };
  return (
    <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
      <table className="w-full text-[13px]" style={{ borderCollapse: "collapse", minWidth: 520 }}>
        <thead><tr style={{ color: T.faint }} className="text-[11px] uppercase tracking-wide">
          <th className="py-2 px-2 text-left" style={{ borderBottom: `1px solid ${T.border}` }}>{labelHead}</th>
          <th className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}` }}>Leads</th>
          <th className="py-2 px-2 text-right whitespace-nowrap" style={{ borderBottom: `1px solid ${T.border}` }}>Lead → Opp</th>
          <th className="py-2 px-2 text-right whitespace-nowrap" style={{ borderBottom: `1px solid ${T.border}` }}>Lead → Appt</th>
          <th className="py-2 px-2 text-right whitespace-nowrap" style={{ borderBottom: `1px solid ${T.border}` }}>Lead → ARIP</th>
          <th className="py-2 px-2 text-right whitespace-nowrap" style={{ borderBottom: `1px solid ${T.border}` }} title="ARIP opps ÷ opps of that source">Opp → ARIP</th>
        </tr></thead>
        <tbody>{rows.length ? rows.flatMap(withSubs) : (
          <tr><td colSpan={6} className="py-4 text-center text-[13px]" style={{ color: T.sub }}>No leads in the selected period.</td></tr>)}
          {rows.length > 0 && Row(data.total, true)}
        </tbody>
      </table>
    </div>);
}
function orgOptions(dir, org, view) {
  const allow = VIEW_DEPARTMENTS[view];
  const people = (allow ? (dir.people || []).filter((p) => allow.includes(p.department)) : (dir.people || []));
  if (!people.length) return allow ? { company: [], department: [], team: [], role: [], rep: [] } : dir.options;
  const uniq = (arr, f) => [...new Set(arr.map(f).filter(Boolean))].sort();
  const match = (p, keys) => keys.every((k) => k === "team" ? teamMatches(p, org.team) : (org[k] === "All" || p[k] === org[k]));
  const teamPool = people.filter((p) => match(p, ["company", "department"]));
  const teams = uniq(teamPool, (p) => p.team);
  return {
    company: uniq(people, (p) => p.company),
    department: uniq(people.filter((p) => match(p, ["company"])), (p) => p.department),
    team: teams,
    role: uniq(people.filter((p) => match(p, ["company", "department", "team"])), (p) => p.role),
    rep: uniq(people.filter((p) => match(p, ["company", "department", "team", "role"])), (p) => p.rep),
  };
}
// Blank-state placeholder for dashboard areas that are scaffolded but not yet wired to data.
function ComingSoon({ title, note }) {
  return (<div className="rounded-2xl flex flex-col items-center justify-center text-center gap-2 p-10" style={{ background: T.card, border: `1px dashed ${T.border}`, minHeight: 240 }}>
    <div className="w-2 h-6 rounded-sm mb-1" style={{ background: T.accent, opacity: 0.5 }} />
    <div className="text-[15px] font-semibold" style={{ color: T.ink }}>{title}</div>
    <div className="text-[12px] max-w-[440px] leading-relaxed" style={{ color: T.faint }}>{note}</div>
  </div>);
}
function ViewToggle({ view, setView }) {
  const tabs = [["sales", "Sales"], ["underwriting", "Underwriting"], ["transactions", "Transactions"], ["marketing", "Marketing"], ["speedtolead", "Speed to Lead"]];
  return (<div className="flex overflow-x-auto rounded-xl p-0.5 mb-4" style={{ background: T.track, border: `1px solid ${T.border}`, scrollbarWidth: "none", WebkitOverflowScrolling: "touch" }}>
    {tabs.map(([v, l]) => (
      <button key={v} onClick={() => setView(v)} className="lh-tab text-[13px] font-medium px-3 sm:px-3.5 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0"
        style={{ background: view === v ? T.accentSoft : "transparent", color: view === v ? T.accent : T.sub, fontWeight: view === v ? 600 : 500, boxShadow: "none" }}>{l}</button>))}
  </div>);
}
function ThemeToggle({ mode, setMode }) {
  const dark = mode === "dark";
  return (<button onClick={() => setMode(dark ? "light" : "dark")} title={dark ? "Switch to light mode" : "Switch to dark mode"}
    className="flex items-center justify-center rounded-md" style={{ width: 30, height: 26, border: `1px solid ${T.border}`, color: T.sub, background: T.card }}>
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {dark
        ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>
        : <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />}
    </svg></button>);
}
function Select({ label, value, onChange, options }) {
  return (<label className="flex flex-col gap-1"><span className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>{label}</span>
    <select value={value} onChange={(e) => onChange(e.target.value)} className="text-sm rounded-md px-2.5 py-1.5 outline-none"
      style={{ background: T.card, border: `1px solid ${T.border}`, color: T.ink }}>
      <option value="All">All</option>{options.map((o) => <option key={o} value={o}>{o}</option>)}</select></label>);
}
function FilterBar({ org, setOrg, date, setDate, dir, view }) {
  const CHAIN = ["company", "team", "rep"];
  const set = (k) => (v) => { const next = { ...org, [k]: v };
    for (let i = CHAIN.indexOf(k) + 1; i < CHAIN.length; i++) next[CHAIN[i]] = "All"; setOrg(next);
    if (k === "team" && v !== "All" && date.preset !== "this_week") setDate({ ...date, preset: "this_week" }); }; // choosing a team opens on This Week
  const opts = orgOptions(dir, org, view);
  const showRepFilters = viewUsesRepFilter(view); // Team/Rep are inert in those views
  const [open, setOpen] = useState(false); // mobile-only: filters collapsed by default to free screen
  const periodLabel = (DATE_PRESETS.find(([v]) => v === date.preset) || [null, date.preset])[1];
  const scopeLabel = !showRepFilters ? "Company" : org.rep !== "All" ? org.rep : org.team !== "All" ? org.team : "All reps";
  return (<div className="rounded-2xl p-3 sm:p-4 mb-4 sm:mb-5" style={{ background: T.card, border: `1px solid ${T.border}`, boxShadow: T.shadow }}>
    <button onClick={() => setOpen((o) => !o)} className="sm:hidden w-full flex items-center justify-between">
      <span className="text-[13px]" style={{ color: T.sub }}>Filters · <span style={{ color: T.ink, fontWeight: 600 }}>{scopeLabel} · {periodLabel}</span></span>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform .2s" }}><path d="M6 9l6 6 6-6" stroke={T.faint} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button>
    <div className={`${open ? "flex" : "hidden"} sm:flex flex-wrap gap-3 items-end mt-3 sm:mt-0`}>
      {showRepFilters && <Select label="Team" value={org.team} onChange={set("team")} options={opts.team} />}
      {showRepFilters && <Select label="Rep" value={org.rep} onChange={set("rep")} options={opts.rep} />}
      {showRepFilters && <div className="w-px self-stretch mx-1 hidden sm:block" style={{ background: T.border }} />}
      <label className="flex flex-col gap-1"><span className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>Period</span>
        <select value={date.preset} onChange={(e) => setDate({ ...date, preset: e.target.value })} className="text-sm rounded-md px-2.5 py-1.5 outline-none"
          style={{ background: T.card, border: `1px solid ${T.border}`, color: T.ink }}>{DATE_PRESETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      {date.preset === "custom" && (<>
        <label className="flex flex-col gap-1"><span className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>From</span>
          <input type="date" value={date.start} onChange={(e) => setDate({ ...date, start: e.target.value })} className="text-sm rounded-md px-2.5 py-1.5 outline-none" style={{ border: `1px solid ${T.border}`, color: T.ink, background: T.card, colorScheme: T === THEMES.dark ? "dark" : "light" }} /></label>
        <label className="flex flex-col gap-1"><span className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>To</span>
          <input type="date" value={date.end} onChange={(e) => setDate({ ...date, end: e.target.value })} className="text-sm rounded-md px-2.5 py-1.5 outline-none" style={{ border: `1px solid ${T.border}`, color: T.ink, background: T.card, colorScheme: T === THEMES.dark ? "dark" : "light" }} /></label></>)}
    </div></div>);
}
// Sparkline — deliberately literal + dramatic. Y is scaled to the data's OWN min..max (not anchored at 0),
// with a little headroom, so real month-to-month swings read at full amplitude instead of a flat squiggle.
// A gradient area sits under a thick line; every data point gets a marker and the latest point is emphasized.
// Rendered with a uniform (meet) viewBox sized to the point count so the markers stay perfectly round.
function Sparkline({ data, color }) {
  const gid = useMemo(() => "spark_" + Math.random().toString(36).slice(2, 9), []);
  if (!data || data.length < 2) return null;
  const c = color || T.accent;
  const vals = data.map((d) => d.value);
  let max = Math.max(...vals), min = Math.min(...vals);
  if (max === min) { max += 1; min -= 1; }                 // dead-flat series → gentle centered line
  const pad = (max - min) * 0.14; max += pad; min -= pad;  // headroom so peaks/troughs don't clip the markers
  const span = max - min;
  const n = data.length, W = Math.max(60, (n - 1) * 22), H = 44, mY = 5;
  const x = (i) => (i / (n - 1)) * W;
  const y = (v) => H - mY - ((v - min) / span) * (H - mY * 2);
  const pts = data.map((d, i) => [x(i), y(d.value)]);
  const line = pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const last = pts[n - 1];
  return (<svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" style={{ width: "100%", height: H, display: "block", overflow: "visible" }}>
    <defs>
      <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={c} stopOpacity="0.36" />
        <stop offset="100%" stopColor={c} stopOpacity="0" />
      </linearGradient>
    </defs>
    <polyline points={`0,${H} ${line} ${W},${H}`} fill={`url(#${gid})`} stroke="none" />
    <polyline points={line} fill="none" stroke={c} strokeWidth="2.4" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    {pts.map((p, i) => i < n - 1 && <circle key={i} cx={p[0]} cy={p[1]} r="1.6" fill={T.card} stroke={c} strokeWidth="1.2" vectorEffect="non-scaling-stroke" />)}
    <circle cx={last[0]} cy={last[1]} r="3.2" fill={c} stroke={T.card} strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
  </svg>);
}
function KpiCard({ kpi, result, breakout, spark, big }) {
  const color = result.status === "good" ? T.good : result.status === "warn" ? T.warn : result.status === "bad" ? T.bad : T.faint;
  const pct = result.progress == null ? null : Math.min(1, Math.max(0, result.progress));
  const sections = breakout && breakout.sections ? breakout.sections : null;
  const items = !sections && breakout && breakout.items ? breakout.items : null;
  const custom = !!(breakout && breakout.custom);
  const bmax = items && items.length ? Math.max(...items.map((b) => b.value)) : 0;
  // one shared bar scale across every section's items, so bars are comparable card-wide
  const smax = sections ? Math.max(1, ...sections.flatMap((s) => s.items.map((b) => b.value))) : 0;
  const showSpark = spark && !custom && !sections;
  const live = !!(DATASETS[kpi.dataset] && DATASETS[kpi.dataset].dateField);
  const lower = kpi.higherIsBetter === false;
  const labelCls = big ? "text-[15px]" : "text-[13px]";
  const numCls = big ? D.numBig : D.num;
  const secBar = (b) => {
    const width = smax ? Math.round((b.value / smax) * 100) : 0;
    const gc = goalColor(b.value, b.target, kpi.higherIsBetter) || T.accent;
    return (<div key={b.label} className="flex items-center gap-2">
      <span className="text-[11px] shrink-0 truncate" style={{ width: 96, color: T.sub }} title={b.label}>{b.label}</span>
      <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background: T.track }}><div style={{ width: `${width}%`, height: "100%", background: gc }} /></div>
      <div className="text-right shrink-0" style={{ width: 74 }}>
        <div className="text-[11px] leading-tight" style={{ fontVariantNumeric: "tabular-nums", color: T.ink }}>{fmt(b.value, kpi.format)}</div>
        {b.target != null && b.target > 0 && <div className="text-[9px] leading-none" style={{ color: T.faint }}>/ {fmt(b.target, kpi.format)}</div>}
      </div>
    </div>);
  };
  return (<div className={`lh-card rounded-2xl ${D.cardPad} flex flex-col gap-3 h-full`} style={{ background: T.card, border: `1px solid ${T.border}`, boxShadow: T.shadow }}>
    <div className="flex items-start justify-between gap-2">
      <div className="flex items-center gap-1.5 min-w-0">
        <span className={`${labelCls} font-medium truncate`} style={{ color: T.sub }}>{kpi.label}</span>
      </div>
      {result.variance != null && <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded shrink-0" style={{ color, background: result.status === "good" ? T.accentSoft : "transparent" }}>{result.variance >= 0 ? "+" : ""}{(result.variance * 100).toFixed(0)}%</span>}</div>
    {result.unattributable
      ? (<><div className={`${numCls} font-bold leading-none tracking-tight`} style={{ color: T.faint }}>n/a</div>
          <span className="text-[11px]" style={{ color: T.faint }}>Not tracked per rep in this data</span></>)
      : (<><div className={`${numCls} font-bold leading-none tracking-tight`} style={{ color: T.ink, fontVariantNumeric: "tabular-nums" }}><CountNum value={result.value} format={kpi.format} /></div>
    {result.subtitle && <span className="text-[12px] font-medium" style={{ color: T.sub, marginTop: -1 }}>{result.subtitle}</span>}
    {result.target != null ? (<div className="flex flex-col gap-1.5">
      <div className="h-1.5 rounded-full overflow-hidden" style={{ background: T.track }}><div className="h-full rounded-full" style={{ width: `${(pct || 0) * 100}%`, background: color }} /></div>
      <span className="text-[11px]" style={{ color: T.faint }}>{result.progress != null ? `${(result.progress * 100).toFixed(0)}% of ` : ""}{fmt(result.target, kpi.format)} target{result.targetFrom === "comp" ? " · comp plan" : ""}</span>
      {result.pace && <span className="text-[11px] font-medium" style={{ color: result.pace.value >= result.pace.target ? T.good : result.pace.value >= result.pace.target * 0.8 ? T.warn : T.bad }}>On pace for {fmt(result.pace.value, kpi.format)} of {fmt(result.pace.target, kpi.format)} this month</span>}</div>)
      : result.companyWide ? <span className="text-[11px]" style={{ color: T.faint }}>Company-wide · no rep split</span>
      : <span className="text-[11px]" style={{ color: T.faint }}>No target set</span>}
    {showSpark && <div className="pt-1"><Sparkline data={spark} color={result.status === "bad" ? T.bad : T.accent} /></div>}
    {sections && sections.length > 0 && (<div className="flex flex-col gap-3 pt-2 mt-1" style={{ borderTop: `1px solid ${T.border}` }}>
      {sections.map((sec) => (
        <div key={sec.label} className="flex flex-col gap-1.5">
          <span className="text-[10px] font-semibold uppercase" style={{ color: T.faint, letterSpacing: "0.06em" }}>{sec.label}</span>
          {sec.items.map(secBar)}
        </div>))}
      {breakout && breakout.overlapNote && <div className="text-[10px] leading-snug" style={{ color: T.faint }}>Each deal is credited to everyone who touched it (owner/VP, AM &amp; follow-up), so sections overlap and don't sum to the headline.</div>}
    </div>)}
    {items && items.length > 0 && (<div className="flex flex-col gap-2 pt-2 mt-1" style={{ borderTop: `1px solid ${T.border}` }}>
      {items.slice(0, 12).map((b) => {
        const hasT = !custom && b.target != null && b.target > 0;
        const barColor = hasT ? goalColor(b.value, b.target, kpi.higherIsBetter) : T.accent;
        const width = hasT ? Math.min(100, Math.round((b.value / b.target) * 100)) : (bmax ? Math.round((b.value / bmax) * 100) : 0);
        return (<div key={b.label} className="flex items-center gap-2">
          <span className="text-[11px] shrink-0 truncate" style={{ width: 84, color: T.sub }} title={b.label}>{b.label}</span>
          <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background: T.track }}><div style={{ width: `${width}%`, height: "100%", background: barColor }} /></div>
          <div className="text-right shrink-0" style={{ width: 74 }}>
            <div className="text-[11px] leading-tight" style={{ fontVariantNumeric: "tabular-nums", color: T.ink }}>{fmt(b.value, kpi.format)}</div>
            {hasT && <div className="text-[9px] leading-none" style={{ color: T.faint }}>/ {fmt(b.target, kpi.format)}</div>}
          </div>
        </div>);
      })}
    </div>)}</>)}</div>);
}
// Marketing › Lead Funnel › Cadence texts: what's available to text, what was sent (and the copy), and who replied.
// ── Copy vs ICP (Marketing › Cadence texts): is it the copy or the record's ICP that gets a reply? ──
// Every lead / opp texted from a reported line in the period. Each reply (Cadence Replies) is credited to the LAST
// cadence text that record got before replying, so a copy gets credit only for replies it actually prompted.
// ICP / motivation / stage are the record's current values from the Cadence Texts Sent tab (opps: ICP Total Score,
// ICP Motivation; leads: Total Tier 1 ICP). Deals to ARIP = texted opps that entered ARIP after their first text.
const ICP_BANDS = ["Unscored (0)", "Low (1–3)", "Mid (4–5)", "High (6+)"];
const icpBand = (v) => { const n = Number(v); return !isFinite(n) || n <= 0 ? ICP_BANDS[0] : n <= 3 ? ICP_BANDS[1] : n <= 5 ? ICP_BANDS[2] : ICP_BANDS[3]; };
function cadenceCopyIcp(store, range) {
  const inR = (d) => { if (!range) return true; const t = parseDate(d); return !!t && t >= range.start && t <= range.end; };
  const tmplById = new Map((store.cadence_templates || []).map((t) => [sfId15(t.id), t]));
  const recs = new Map(); let hasIcp = false;
  (store.cadence_sent || []).forEach((t) => { if (!CADENCE_LINES[digits10(t.from)] || !inR(t.date)) return;
    const ts = Date.parse(t.sentAt); if (!ts) return; const o = sfId15(t.oppId), l = sfId15(t.leadId);
    const kind = o.startsWith("006") ? "opp" : l.startsWith("00Q") ? "lead" : null; if (!kind) return;
    const key = `${kind}:${kind === "opp" ? o : l}`, icpRaw = kind === "opp" ? t.oppIcp : t.leadIcp;
    if (String(icpRaw ?? "").trim() !== "") hasIcp = true;
    if (!recs.has(key)) recs.set(key, { key, kind, id: kind === "opp" ? o : l, name: String((kind === "opp" ? t.oppName : t.leadName) ?? "").trim(),
      stage: String((kind === "opp" ? t.oppStage : t.leadStatus) ?? "").trim(), icp: num(icpRaw), mot: num(kind === "opp" ? t.oppMot : t.leadMot),
      texts: [] });
    const tp = tmplById.get(sfId15(t.templateId)), cad = String(t.cadence ?? "").trim() || "(no cadence)";
    const step = String(t.step ?? "").trim() || (tp ? String(tp.name ?? "") : "");
    recs.get(key).texts.push({ ts, cadence: cad, step, tkey: sfId15(t.templateId) || `${cad}|${step}`, body: tp ? smsText(tp.body) : "", holiday: isHolidayCadence(cad) }); });
  const replies = new Map();
  (store.cadence_replies || []).forEach((r) => { if (!isCadenceReply(r)) return; const { kind, key } = cadenceKind(r); if (!kind) return;
    const ts = Date.parse(r.sentAt) || (parseDate(r.date) || { getTime: () => 0 }).getTime(); if (!ts) return;
    const k = `${kind}:${key}`; if (!replies.has(k)) replies.set(k, []); replies.get(k).push(ts); });
  const ariped = new Map(); (store.arip_entered || []).forEach((r) => { const id = sfId15(r.id), t = parseDate(r.date); if (!id || !t) return;
    if (!ariped.has(id) || t.getTime() > ariped.get(id)) ariped.set(id, t.getTime()); });
  const out = [];
  recs.forEach((rec) => { rec.texts.sort((a, b) => a.ts - b.ts); const first = rec.texts[0].ts, last = rec.texts[rec.texts.length - 1];
    // credit each reply after the first text to the text right before it
    const credited = new Set(); let repliedAt = 0;
    (replies.get(rec.key) || []).forEach((ts) => { if (ts < first) return; let k = -1; rec.texts.forEach((x, i) => { if (x.ts <= ts) k = i; });
      if (k >= 0) { credited.add(k); if (!repliedAt || ts < repliedAt) repliedAt = ts; } });
    const a = rec.kind === "opp" ? ariped.get(rec.id) : null;
    out.push({ ...rec, band: icpBand(rec.icp), count: rec.texts.length, cadences: new Set(rec.texts.map((x) => x.cadence)).size,
      last, first, repliedAt, credited, arip: !!(a && a >= new Date(first).setHours(0, 0, 0, 0)) }); });
  return { loaded: (store.cadence_sent || []).length > 0, hasIcp, records: out };
}
function copyIcpStats(records, hideHoliday) {
  const z = () => ({ n: 0, r: 0, a: 0 }), add = (o, replied, arip) => { o.n++; if (replied) o.r++; if (arip) o.a++; };
  const tm = new Map(), band = new Map(ICP_BANDS.map((b) => [b, z()])), mot = new Map(), cnt = new Map(), all = z();
  records.forEach((rec) => { const texts = rec.texts.map((x, i) => ({ ...x, i })).filter((x) => !hideHoliday || !x.holiday); if (!texts.length) return;
    const replied = texts.some((x) => rec.credited.has(x.i));
    add(all, replied, rec.arip); add(band.get(rec.band), replied, rec.arip);
    const mk = rec.mot > 0 ? `Motivation ${rec.mot}` : "Motivation 0 / blank"; if (!mot.has(mk)) mot.set(mk, z()); add(mot.get(mk), replied, rec.arip);
    const ck = texts.length >= 4 ? "4+ texts" : `${texts.length} text${texts.length > 1 ? "s" : ""}`; if (!cnt.has(ck)) cnt.set(ck, z()); add(cnt.get(ck), replied, rec.arip);
    const seen = new Set(); texts.forEach((x) => { if (seen.has(x.tkey)) { if (rec.credited.has(x.i)) tm.get(x.tkey).cr.add(rec.key); return; } seen.add(x.tkey);
      if (!tm.has(x.tkey)) tm.set(x.tkey, { key: x.tkey, cadence: x.cadence, step: x.step, body: x.body, holiday: x.holiday, recs: new Set(), cr: new Set(), byBand: new Map(ICP_BANDS.map((b) => [b, { n: new Set(), r: new Set() }])) });
      const m = tm.get(x.tkey); m.recs.add(rec.key); m.byBand.get(rec.band).n.add(rec.key); if (rec.credited.has(x.i)) m.cr.add(rec.key); });
    // band-level reply credit per template (after all texts of this record are known)
    texts.forEach((x) => { if (rec.credited.has(x.i)) tm.get(x.tkey).byBand.get(rec.band).r.add(rec.key); }); });
  const rate = (o) => (o.n ? o.r / o.n : null);
  const templates = [...tm.values()].map((m) => ({ key: m.key, cadence: m.cadence, step: m.step, body: m.body, holiday: m.holiday, n: m.recs.size, r: m.cr.size,
    bands: ICP_BANDS.map((b) => ({ band: b, n: m.byBand.get(b).n.size, r: m.byBand.get(b).r.size })) })).sort((a, b) => b.n - a.n);
  const spread = (rows, min) => { const rs = rows.filter((x) => x.n >= min).map((x) => x.r / x.n); return rs.length >= 2 ? [Math.min(...rs), Math.max(...rs), rs.length] : null; };
  const bands = ICP_BANDS.map((b) => ({ label: b, ...band.get(b) }));
  const order = (m, keys) => keys.filter((k) => m.has(k)).map((k) => ({ label: k, ...m.get(k) }));
  return { all, rate, templates, bands, mots: order(mot, ["Motivation 0 / blank", "Motivation 1", "Motivation 2", "Motivation 3", "Motivation 4", "Motivation 5"]),
    counts: order(cnt, ["1 text", "2 texts", "3 texts", "4+ texts"]),
    icpSpread: spread(bands, 30), copySpread: spread(templates, 30) };
}
function CopyIcpPanel({ d, label }) {
  const [hideHoliday, setHideHoliday] = useState(false), [onlyReplied, setOnlyReplied] = useState(false), [showAll, setShowAll] = useState(false), [showAllT, setShowAllT] = useState(false);
  const st = useMemo(() => copyIcpStats(d.records, hideHoliday), [d, hideHoliday]);
  const pc = (r, n) => (n ? `${((r / n) * 100).toFixed(1)}%` : "—"), n0 = (v) => (v == null ? "—" : Math.round(v).toLocaleString());
  const day = (ts) => (ts ? new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "—");
  const allRate = st.all.n ? st.all.r / st.all.n : 0;
  const heat = (r, n) => { if (!n) return {}; const v = r / n, k = allRate ? Math.min(v / (allRate * 2), 1) : 0; return { background: `rgba(43,192,164,${(0.08 + k * 0.45).toFixed(2)})` }; };
  const th = (h, right) => <th className={`py-1.5 px-2 font-semibold ${right ? "text-right" : "text-left"}`} style={{ whiteSpace: "nowrap" }}>{h}</th>;
  const td = { borderBottom: `1px solid ${T.border}` };
  const small = (title, rows) => (<div><div className="text-[12px] font-semibold mb-1.5" style={{ color: T.ink }}>{title}</div>
    <table className="w-full text-[12px]" style={{ borderCollapse: "collapse" }}><thead><tr style={{ color: T.faint, borderBottom: `1px solid ${T.border}` }}>{th("")}{th("Texted", 1)}{th("Replied", 1)}{th("Rate", 1)}{th("ARIP", 1)}</tr></thead>
      <tbody>{rows.map((x) => <tr key={x.label} style={{ color: T.ink }}><td className="py-1.5 px-2" style={td}>{x.label}</td><td className="py-1.5 px-2 text-right" style={td}>{n0(x.n)}</td>
        <td className="py-1.5 px-2 text-right" style={td}>{n0(x.r)}</td><td className="py-1.5 px-2 text-right" style={{ ...td, ...heat(x.r, x.n), fontWeight: 600 }}>{pc(x.r, x.n)}</td><td className="py-1.5 px-2 text-right" style={td}>{n0(x.a)}</td></tr>)}</tbody></table></div>);
  const tShown = showAllT ? st.templates : st.templates.slice(0, 10);
  const recs = d.records.filter((r) => (!onlyReplied || r.repliedAt) && (!hideHoliday || r.texts.some((x) => !x.holiday))).sort((a, b) => (b.repliedAt || 0) - (a.repliedAt || 0) || b.last.ts - a.last.ts);
  const rShown = showAll ? recs : recs.slice(0, 20);
  const sp = (s) => (s ? `${(s[0] * 100).toFixed(1)}% to ${(s[1] * 100).toFixed(1)}%` : "not enough data");
  return (<Panel title={`Copy vs ICP: what gets replies — ${label}`}>
    <div className="flex flex-wrap items-center gap-4 mb-3 text-[12px]" style={{ color: T.sub }}>
      <span><b style={{ color: T.ink }}>{n0(st.all.n)}</b> records texted · <b style={{ color: T.ink }}>{n0(st.all.r)}</b> replied ({pc(st.all.r, st.all.n)}) · <b style={{ color: T.ink }}>{n0(st.all.a)}</b> opps to ARIP after a text</span>
      <label className="flex items-center gap-1.5"><input type="checkbox" checked={hideHoliday} onChange={(e) => setHideHoliday(e.target.checked)} />Hide holiday cadences</label>
    </div>
    {!d.hasIcp ? <div className="text-[12px] mb-3 px-3 py-2 rounded-lg" style={{ background: T.canvas, border: `1px solid ${T.border}`, color: T.sub }}>ICP isn't in the Cadence Texts Sent tab yet, so every record shows as Unscored. Add the ICP columns to that Coefficient query (see the note below) to split by ICP.</div> : null}
    <div className="text-[12px] mb-4 px-3 py-2 rounded-lg" style={{ background: T.canvas, border: `1px solid ${T.border}`, color: T.ink }}>
      Reply rate ranges <b>{sp(st.icpSpread)}</b> across ICP bands and <b>{sp(st.copySpread)}</b> across copy (groups with 30+ records).
      The wider range is the bigger lever. Read the grid below the same way: if a row changes a lot from left to right, ICP matters for that copy; if the columns change a lot from row to row, the copy matters.</div>
    <div className="text-[12px] font-semibold mb-1.5" style={{ color: T.ink }}>Reply rate by copy and ICP</div>
    <div style={{ overflowX: "auto" }}><table className="w-full text-[12px]" style={{ borderCollapse: "collapse" }}>
      <thead><tr style={{ color: T.faint, borderBottom: `1px solid ${T.border}` }}>{th("Copy (cadence · step)")}{th("Texted", 1)}{th("Replied", 1)}{ICP_BANDS.map((b) => th(b, 1))}</tr></thead>
      <tbody>{tShown.map((t) => <tr key={t.key} style={{ color: T.ink, verticalAlign: "top" }}>
        <td className="py-2 px-2" style={{ ...td, minWidth: 260, maxWidth: 420 }}><div style={{ fontWeight: 600 }}>{t.cadence}{t.holiday ? <span className="text-[10px] ml-1.5" style={{ color: T.faint }}>holiday</span> : null}</div>
          {t.step && t.step !== t.cadence ? <div className="text-[10.5px]" style={{ color: T.faint }}>{t.step}</div> : null}
          {t.body ? <div className="text-[11px] mt-0.5" style={{ color: T.sub, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }} title={t.body}>{t.body}</div> : null}</td>
        <td className="py-2 px-2 text-right" style={td}>{n0(t.n)}</td>
        <td className="py-2 px-2 text-right" style={{ ...td, ...heat(t.r, t.n), fontWeight: 600 }}>{n0(t.r)} · {pc(t.r, t.n)}</td>
        {t.bands.map((b) => <td key={b.band} className="py-2 px-2 text-right" style={{ ...td, ...heat(b.r, b.n) }}>{b.n ? <>{pc(b.r, b.n)}<div className="text-[10px]" style={{ color: T.faint }}>{b.r} of {b.n}</div></> : "—"}</td>)}
      </tr>)}</tbody></table></div>
    {st.templates.length > 10 ? <button onClick={() => setShowAllT(!showAllT)} className="text-[12px] mt-2" style={{ color: T.accent }}>{showAllT ? "Show fewer" : `Show all ${st.templates.length} copies`}</button> : null}
    <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mt-5">{small("By ICP total", st.bands)}{small("By ICP motivation", st.mots)}{small("By cadence texts received", st.counts)}</div>
    <div className="flex items-center gap-3 mt-5 mb-1.5"><div className="text-[12px] font-semibold" style={{ color: T.ink }}>Records texted</div>
      <label className="text-[11.5px] flex items-center gap-1.5" style={{ color: T.sub }}><input type="checkbox" checked={onlyReplied} onChange={(e) => setOnlyReplied(e.target.checked)} />Replied only</label></div>
    <div style={{ overflowX: "auto" }}><table className="w-full text-[12px]" style={{ borderCollapse: "collapse" }}>
      <thead><tr style={{ color: T.faint, borderBottom: `1px solid ${T.border}` }}>{th("Record")}{th("Stage / status")}{th("ICP", 1)}{th("Motiv.", 1)}{th("Texts", 1)}{th("Cadences", 1)}{th("Last text")}{th("Replied")}{th("ARIP")}</tr></thead>
      <tbody>{rShown.map((r) => <tr key={r.key} style={{ color: T.ink, verticalAlign: "top" }}>
        <td className="py-1.5 px-2" style={{ ...td, minWidth: 180 }}><a href={`https://login.salesforce.com/${r.id}`} target="_blank" rel="noopener noreferrer" style={{ color: T.ink, textDecoration: "underline", textDecorationColor: T.border }}>{r.name || r.id}</a>
          <div className="text-[10.5px]" style={{ color: T.faint }}>{r.kind === "opp" ? "Opportunity" : "Lead"}</div></td>
        <td className="py-1.5 px-2" style={{ ...td, color: T.sub }}>{r.stage || "—"}</td>
        <td className="py-1.5 px-2 text-right" style={td}>{r.icp ? r.icp : "—"}</td><td className="py-1.5 px-2 text-right" style={td}>{r.mot ? r.mot : "—"}</td>
        <td className="py-1.5 px-2 text-right" style={td}>{r.count}</td><td className="py-1.5 px-2 text-right" style={td}>{r.cadences}</td>
        <td className="py-1.5 px-2" style={{ ...td, minWidth: 200 }}>{r.last.cadence}<div className="text-[10.5px]" style={{ color: T.faint }}>{[r.last.step !== r.last.cadence ? r.last.step : "", day(r.last.ts)].filter(Boolean).join(" · ")}</div></td>
        <td className="py-1.5 px-2" style={{ ...td, whiteSpace: "nowrap", color: r.repliedAt ? T.ink : T.faint }}>{r.repliedAt ? day(r.repliedAt) : "No"}</td>
        <td className="py-1.5 px-2" style={{ ...td, color: r.arip ? T.ink : T.faint }}>{r.kind === "opp" ? (r.arip ? "Yes" : "No") : "—"}</td></tr>)}</tbody></table></div>
    {recs.length > 20 ? <button onClick={() => setShowAll(!showAll)} className="text-[12px] mt-2" style={{ color: T.accent }}>{showAll ? "Show fewer" : `Show all ${recs.length.toLocaleString()}`}</button> : null}
    <div className="text-[11px] mt-3" style={{ color: T.faint }}>Leads and opps texted from the reported cadence lines in the period (Cadence Texts Sent tab, last 90 days). A reply (call or text to a cadence line) is credited to the last cadence text that record got before replying, so each copy only gets credit for replies it prompted. ICP, motivation and stage are each record's current values (opps: ICP Total Score and ICP Motivation; leads: Total Tier 1 ICP). ARIP = texted opps that entered ARIP after their first text in the period. Shading = reply rate against the overall rate.</div>
  </Panel>);
}
// Every cadence reply in the period: who (lead / opp, linked to Salesforce), which line, and what they said or the
// call recording. Texts read from the Task Description; calls from smrtDev__smrtPhone_Call_Recording__c.
function CadenceRepliesList({ c, label }) {
  const [who, setWho] = useState("all"), [hideStop, setHideStop] = useState(false), [showAll, setShowAll] = useState(false), [cad, setCad] = useState("");
  const when = (v) => { const d = v ? new Date(v) : null; return d && !isNaN(d) ? d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—"; };
  const mmss = (sec) => (sec ? `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}` : "");
  const cadKey = (r) => (r.prior ? r.prior.cadence || "(no cadence)" : "(no cadence text found)");
  const cadOpts = [...c.list.reduce((m, r) => m.set(cadKey(r), (m.get(cadKey(r)) || 0) + 1), new Map()).entries()].sort((a, b) => b[1] - a[1]);
  const rows = c.list.filter((r) => (who === "all" || (who === "opp" ? r.kind === "opp" : who === "lead" ? r.kind === "lead" : !r.kind)) && (!hideStop || !r.optOut) && (!cad || cadKey(r) === cad));
  const day = (ts) => new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const shown = showAll ? rows : rows.slice(0, 15), optOuts = c.list.filter((r) => r.optOut).length;
  const cnt = (k) => c.list.filter((r) => (k === "none" ? !r.kind : r.kind === k)).length;
  const pill = (k, l) => <button key={k} onClick={() => setWho(k)} className="text-[11.5px] px-2.5 py-1 rounded-full"
    style={{ background: who === k ? T.accentSoft || T.canvas : "transparent", border: `1px solid ${who === k ? T.accent : T.border}`, color: who === k ? T.ink : T.sub }}>{l}</button>;
  const th = (h) => <th className="py-1.5 px-2 font-semibold text-left" style={{ whiteSpace: "nowrap" }}>{h}</th>;
  return (<Panel title={`What cadence replies said — ${label}`}>
    <div className="flex flex-wrap items-center gap-2 mb-3">
      {pill("all", `All ${c.list.length.toLocaleString()}`)}{pill("lead", `Leads ${cnt("lead")}`)}{pill("opp", `Opps ${cnt("opp")}`)}{cnt("none") ? pill("none", `Not linked ${cnt("none")}`) : null}
      <select value={cad} onChange={(e) => setCad(e.target.value)} className="text-[11.5px] px-2 py-1 rounded-md ml-1" style={{ background: T.canvas, border: `1px solid ${T.border}`, color: T.ink, maxWidth: 260 }}>
        <option value="">Every cadence</option>{cadOpts.map(([k, n]) => <option key={k} value={k}>{k} ({n})</option>)}</select>
      <label className="text-[11.5px] ml-2 flex items-center gap-1.5" style={{ color: T.sub }}><input type="checkbox" checked={hideStop} onChange={(e) => setHideStop(e.target.checked)} />Hide STOP / opt-outs ({optOuts})</label>
    </div>
    {!rows.length ? <div className="text-[13px] py-4 text-center" style={{ color: T.sub }}>No cadence replies in this period.</div> :
    <div style={{ overflowX: "auto" }}><table className="w-full text-[12.5px]" style={{ borderCollapse: "collapse" }}>
      <thead><tr style={{ color: T.faint, borderBottom: `1px solid ${T.border}` }}>{th("When")}{th("Who")}{th("Replying to")}{th("Their reply")}</tr></thead>
      <tbody>{shown.map((r, i) => (<tr key={r.id || i} style={{ borderBottom: `1px solid ${T.border}`, color: T.ink, verticalAlign: "top" }}>
        <td className="py-2 px-2" style={{ whiteSpace: "nowrap", color: T.sub }}>{when(r.when)}</td>
        <td className="py-2 px-2" style={{ minWidth: 170 }}>
          {r.recordId ? <a href={`https://login.salesforce.com/${r.recordId}`} target="_blank" rel="noopener noreferrer" style={{ color: T.ink, textDecoration: "underline", textDecorationColor: T.border }}>{r.name || r.recordId}</a> : <span style={{ color: T.faint }}>{r.name || "Not linked"}</span>}
          <div className="text-[10.5px]" style={{ color: T.faint }}>{r.kind === "opp" ? "Opportunity" : r.kind === "lead" ? "Lead / contact" : "No record"}</div></td>
        <td className="py-2 px-2" style={{ minWidth: 220, maxWidth: 340 }}>
          {r.prior ? <>
            <div style={{ fontWeight: 600 }}>{r.prior.cadence || "(no cadence)"}</div>
            <div className="text-[10.5px]" style={{ color: T.faint }}>{[r.prior.step !== r.prior.cadence ? r.prior.step : "", `sent ${day(r.prior.ts)}`].filter(Boolean).join(" · ")}</div>
            {r.prior.body ? <div className="text-[11.5px] mt-1" style={{ color: T.sub, display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden", whiteSpace: "pre-wrap" }} title={r.prior.body}>{r.prior.body}</div> : null}
          </> : <div className="text-[11px]" style={{ color: T.faint }}>{c.sentLoaded ? "No cadence text to them in the Cadence Texts Sent tab (last 90 days)" : "Cadence Texts Sent tab not loaded"}</div>}
          <div className="text-[10.5px] mt-1" style={{ color: T.faint }}>Replied on: {r.line}</div></td>
        <td className="py-2 px-2" style={{ minWidth: 260 }}>
          {r.via === "call" ? <div>
            <div className="text-[11.5px]" style={{ color: T.sub }}>Call{r.subject ? ` · ${r.subject}` : ""}{r.duration ? ` · ${mmss(r.duration)}` : ""}</div>
            {r.recording ? <div className="flex items-center gap-2 mt-1"><audio controls preload="none" src={r.recording} style={{ height: 30, maxWidth: 260 }} />
              <a href={r.recording} target="_blank" rel="noopener noreferrer" className="text-[11px]" style={{ color: T.sub }}>open</a></div>
              : <div className="text-[11px]" style={{ color: T.faint }}>{c.hasRecordings ? "No recording" : "Recording link not in the Cadence Replies tab yet"}</div>}
          </div> : <div>
            {r.optOut ? <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded mr-1.5" style={{ background: T.warn, color: "#fff" }}>OPT-OUT</span> : null}
            {r.body ? <span style={{ whiteSpace: "pre-wrap", display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden" }} title={r.body}>{r.body}</span>
              : <span className="text-[11px]" style={{ color: T.faint }}>{c.hasBodies ? "(no text)" : "Text not in the Cadence Replies tab yet (add Description)"}</span>}
          </div>}
        </td></tr>))}</tbody></table></div>}
    {rows.length > 15 ? <button onClick={() => setShowAll(!showAll)} className="text-[12px] mt-2" style={{ color: T.accent }}>{showAll ? "Show fewer" : `Show all ${rows.length.toLocaleString()}`}</button> : null}
    <div className="text-[11px] mt-3" style={{ color: T.faint }}>Incoming texts and calls to the reported cadence lines (Cadence Replies tab), newest first. Replying to = the last cadence text that lead / opp (or that phone number) got before replying, from the Cadence Texts Sent tab (last 90 days), with the copy they were sent. Texts show the message (Task Description); calls play the smrtPhone recording. Names open the record in Salesforce. OPT-OUT = a text that is only STOP, unsubscribe, remove me, wrong number and the like.</div>
  </Panel>);
}
function CadenceTextsPanel({ s, label }) {
  const [showAll, setShowAll] = useState(false), [hideHoliday, setHideHoliday] = useState(false);
  const n0 = (v) => (v == null ? "—" : Math.round(v).toLocaleString());
  const pct = (a, b) => (b ? `${((a / b) * 100).toFixed(1)}%` : "—");
  const when = (v) => { const d = v ? new Date(v) : null; return d && !isNaN(d) ? d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—"; };
  const day = (ts) => (ts ? new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "—");
  const tile = (k, v, sub) => (<div className="rounded-xl px-3 py-2.5" style={{ background: T.canvas, border: `1px solid ${T.border}` }}>
    <div className="text-[10.5px] uppercase tracking-wide" style={{ color: T.faint }}>{k}</div>
    <div className="text-[20px] font-semibold" style={{ color: T.ink, fontVariantNumeric: "tabular-nums" }}>{v}</div>
    {sub ? <div className="text-[10.5px]" style={{ color: T.faint }}>{sub}</div> : null}</div>);
  const cads = s.cadences.filter((c) => !hideHoliday || !c.holiday), ct = cads.reduce((a, c) => a + c.texts, 0) || 1;
  const tmpls = s.templates.filter((t) => !hideHoliday || !t.holiday), shown = showAll ? tmpls : tmpls.slice(0, 12);
  const months = s.months, mt = months.reduce((a, m) => Math.max(a, m.leads + m.opps + m.other), 0) || 1;
  const th = (h, right) => <th className={`py-1.5 px-2 font-semibold ${right ? "text-right" : "text-left"}`} style={{ whiteSpace: "nowrap" }}>{h}</th>;
  const td = { borderBottom: `1px solid ${T.border}`, verticalAlign: "top" };
  return (<Panel title={`Cadence texts — ${label}`}>
    <div className="grid gap-2.5 mb-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
      {s.avail.loaded && tile("Leads available", n0(s.avail.leads), `${n0(s.avail.leadBuckets.working)} working · ${n0(s.avail.leadBuckets.dead)} dead · ${n0(s.avail.leadBuckets.converted)} converted`)}
      {s.avail.loaded && tile("Opps available", n0(s.avail.opps), `${n0(s.avail.oppBuckets.open)} open · ${n0(s.avail.oppBuckets.dead)} dead · ${n0(s.avail.oppBuckets.closed)} closed`)}
      {s.loaded && tile("Texts to leads", n0(s.leads.texts), `${n0(s.leads.records)} leads reached`)}
      {s.loaded && tile("Texts to opps", n0(s.opps.texts), `${n0(s.opps.records)} opps reached`)}
      {s.loaded && tile("Replied after a text", pct(s.leads.replied + s.opps.replied, s.leads.records + s.opps.records), `${n0(s.leads.replied + s.opps.replied)} of ${n0(s.leads.records + s.opps.records)} records`)}
      {s.loaded && s.avail.loaded && tile("Available texted", pct(s.avail.texted.leads + s.avail.texted.opps, s.avail.leads + s.avail.opps), `${n0(s.avail.texted.leads)} leads · ${n0(s.avail.texted.opps)} opps got a text this period`)}
    </div>
    {s.loaded && (<>
      <label className="text-[12px] inline-flex items-center gap-1.5 mb-3" style={{ color: T.sub, cursor: "pointer" }}>
        <input type="checkbox" checked={hideHoliday} onChange={(e) => setHideHoliday(e.target.checked)} /> Hide holiday cadences</label>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-4">
        <div><div className="text-[12px] font-semibold mb-2" style={{ color: T.sub }}>Texts sent by cadence</div>
          {cads.length ? <Bars items={cads.map((c) => ({ label: `${c.cadence}${c.holiday ? " (holiday)" : ""}`, count: c.texts, pct: c.texts / ct }))} tint={T.chart[2]} />
            : <div className="text-[13px] py-4 text-center" style={{ color: T.sub }}>No texts in this period.</div>}</div>
        <div><div className="text-[12px] font-semibold mb-2" style={{ color: T.sub }}>Texts sent by month <span style={{ color: T.faint, fontWeight: 400 }}>(leads · opps)</span></div>
          {months.map((m) => { const w = (v) => `${(v / mt) * 100}%`; return (<div key={m.month} className="flex items-center gap-2 mb-1.5 text-[12px]">
            <div style={{ width: 58, color: T.sub, fontVariantNumeric: "tabular-nums" }}>{m.month}</div>
            <div className="flex-1 flex h-3.5 rounded overflow-hidden" style={{ background: T.border }}>
              <div style={{ width: w(m.leads), background: T.chart[0] }} title={`${n0(m.leads)} to leads`} /><div style={{ width: w(m.opps), background: T.chart[3] }} title={`${n0(m.opps)} to opps`} />
              <div style={{ width: w(m.other), background: T.faint }} title={`${n0(m.other)} other`} /></div>
            <div style={{ width: 64, textAlign: "right", color: T.ink, fontVariantNumeric: "tabular-nums" }}>{n0(m.leads + m.opps + m.other)}</div></div>); })}</div>
      </div>
      <div className="text-[12px] font-semibold mb-2" style={{ color: T.sub }}>What was sent</div>
      <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
        <table className="w-full text-[12.5px]" style={{ borderCollapse: "collapse", minWidth: 760 }}>
          <thead><tr className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>{th("Cadence · step")}{th("Message")}{th("Texts", true)}{th("Records", true)}{th("Replied", true)}{th("Last sent", true)}</tr></thead>
          <tbody>{shown.map((t) => (<tr key={t.id} className="lh-row">
            <td className="py-2 px-2" style={{ ...td, whiteSpace: "nowrap" }}><div style={{ color: T.ink, fontWeight: 600 }}>{t.cadence}{t.holiday ? <span style={{ color: T.faint, fontWeight: 400 }}> · holiday</span> : null}</div><div style={{ color: T.faint }}>{t.step}</div></td>
            <td className="py-2 px-2" style={{ ...td, color: T.sub, whiteSpace: "pre-line", maxWidth: 460 }}>{t.body || <span style={{ color: T.faint }}>(copy not loaded: add the Cadence Templates tab)</span>}</td>
            <td className="py-2 px-2 text-right" style={{ ...td, fontVariantNumeric: "tabular-nums" }}>{n0(t.texts)}</td>
            <td className="py-2 px-2 text-right" style={{ ...td, fontVariantNumeric: "tabular-nums" }}>{n0(t.records)}</td>
            <td className="py-2 px-2 text-right" style={{ ...td, fontVariantNumeric: "tabular-nums" }}>{n0(t.replied)}<div className="text-[10.5px]" style={{ color: T.faint }}>{pct(t.replied, t.records)}</div></td>
            <td className="py-2 px-2 text-right" style={{ ...td, whiteSpace: "nowrap", color: T.sub }}>{day(t.last)}</td></tr>))}</tbody>
        </table></div>
      {tmpls.length > 12 && <button onClick={() => setShowAll((v) => !v)} className="text-[12px] mt-2" style={{ color: T.accent, cursor: "pointer" }}>{showAll ? "Show fewer" : `Show all ${tmpls.length} messages`}</button>}
      {s.ytd.loaded && (<>
        <div className="text-[12px] font-semibold mt-5 mb-1" style={{ color: T.sub }}>Since {s.ytd.from} by cadence: marked completed vs actually sent</div>
        <div className="text-[11px] mb-2" style={{ color: T.faint }}>Completed = what the cadence log says it sent (Sent SMS Leads / Opps tabs). Actually sent = Sent SMS records that exist. A big gap means texts the cadence marked done never went out.</div>
        <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
          <table className="w-full text-[12.5px]" style={{ borderCollapse: "collapse", minWidth: 620 }}>
            <thead><tr className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>{th("Cadence")}{th("Completed · leads", true)}{th("Completed · opps", true)}{th("Actually sent", true)}{th("Sent ÷ completed", true)}</tr></thead>
            <tbody>{s.ytd.rows.filter((y) => !hideHoliday || !y.holiday).map((y) => { const r = y.logged ? y.sent / y.logged : null;
              return (<tr key={y.cadence} className="lh-row">
                <td className="py-1.5 px-2" style={td}><span style={{ color: T.ink }}>{y.cadence}</span>{y.holiday ? <span style={{ color: T.faint }}> · holiday</span> : null}</td>
                <td className="py-1.5 px-2 text-right" style={{ ...td, fontVariantNumeric: "tabular-nums" }}>{y.logLeads ? n0(y.logLeads) : "—"}</td>
                <td className="py-1.5 px-2 text-right" style={{ ...td, fontVariantNumeric: "tabular-nums" }}>{y.logOpps ? n0(y.logOpps) : "—"}</td>
                <td className="py-1.5 px-2 text-right" style={{ ...td, fontVariantNumeric: "tabular-nums" }}>{n0(y.sent)}</td>
                <td className="py-1.5 px-2 text-right" style={{ ...td, fontVariantNumeric: "tabular-nums", color: r != null && r < 0.8 ? T.warn : T.ink, fontWeight: r != null && r < 0.8 ? 600 : 400 }}>{r == null ? "—" : `${Math.round(r * 100)}%`}</td></tr>); })}</tbody>
          </table></div>
      </>)}
      <div className="text-[12px] font-semibold mt-5 mb-2" style={{ color: T.sub }}>Latest texts</div>
      <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
        <table className="w-full text-[12.5px]" style={{ borderCollapse: "collapse", minWidth: 680 }}>
          <thead><tr className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>{th("Sent")}{th("Cadence · step")}{th("Sent to")}{th("From")}</tr></thead>
          <tbody>{s.recent.map((r) => (<tr key={r.id} className="lh-row">
            <td className="py-1.5 px-2" style={{ ...td, whiteSpace: "nowrap", color: T.sub }}>{when(r.when)}</td>
            <td className="py-1.5 px-2" style={td}><span style={{ color: T.ink }}>{r.cadence}</span><span style={{ color: T.faint }}> · {r.step}</span></td>
            <td className="py-1.5 px-2" style={td}><span style={{ color: T.ink }}>{r.name || (r.kind === "other" ? "Contact / other" : "—")}</span>{r.kind !== "other" && <span style={{ color: T.faint }}> · {r.kind === "opp" ? "Opp" : "Lead"}{r.status ? `, ${r.status}` : ""}</span>}</td>
            <td className="py-1.5 px-2" style={{ ...td, whiteSpace: "nowrap", color: T.sub }}>{r.line || r.from || "—"}</td></tr>))}</tbody>
        </table></div>
    </>)}
    <div className="text-[11px] mt-3" style={{ color: T.faint }}>
      Available = the Salesforce SMS nurture reports (Nurture Lead - SMS Texts and Nurture SMS - Opps, refreshed hourly), today; working = not Dead or Converted, open = not Dead or closed. Available texted = of those, how many got at least one text in the period. Texts = Left Main Sent SMS in the period sent from Joey's, Ray's, Sam's or the three All Cadence lines (973-846-1719, 201-347-4337, 973-435-8351) (Cadence Texts Sent tab); cadence = the template's folder; copy from the Cadence Templates tab ({"{!Lead.FirstName}"}-style merge fields shown as written). Replied = the lead / opp called or texted a cadence line on or after its first text in the period. {s.other ? <>{n0(s.other)} texts went to contacts or numbers with no lead / opp (mostly appointment reminders) and are counted only in the totals by cadence and month.</> : null}
    </div>
  </Panel>);
}
// Publishes the pinned filter bar's height as --lh-pin, so Marketing table headers can stick right under it
// (it wraps to more lines on narrower screens). Rendered inside that bar.
function PinHeight() {
  const ref = useRef(null);
  useEffect(() => {
    const bar = ref.current && ref.current.parentElement; if (!bar) return undefined;
    const set = () => document.documentElement.style.setProperty("--lh-pin", `${bar.offsetHeight}px`);
    set(); if (typeof ResizeObserver === "undefined") { window.addEventListener("resize", set); return () => window.removeEventListener("resize", set); }
    const ro = new ResizeObserver(set); ro.observe(bar); return () => ro.disconnect();
  }, []);
  return <span ref={ref} style={{ display: "none" }} aria-hidden="true" />;
}
function Panel({ title, children, collapsible }) {
  const [open, setOpen] = useState(true); // default expanded — a PDF export always captures full content
  if (!collapsible) return (<div className="lh-card rounded-2xl p-4" style={{ background: T.card, border: `1px solid ${T.border}`, boxShadow: T.shadow }}>
    <h3 className="text-[13px] font-semibold mb-3" style={{ color: T.sub }}>{title}</h3>{children}</div>);
  return (<div className="lh-card rounded-2xl p-4" style={{ background: T.card, border: `1px solid ${T.border}`, boxShadow: T.shadow }}>
    <button onClick={() => setOpen((o) => !o)} className="w-full flex items-center justify-between" style={{ cursor: "pointer" }}>
      <h3 className="text-[13px] font-semibold" style={{ color: T.sub }}>{title}</h3>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform .2s", flexShrink: 0 }}><path d="M6 9l6 6 6-6" stroke={T.faint} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button>
    {open && <div className="mt-3">{children}</div>}</div>);
}
function dataFreshness(store) {
  const pick = [["opps_created", "Opps"], ["appointments", "Appts"], ["calls", "Calls"], ["leads_claimed", "Leads"], ["arip_entered", "ARIP"], ["opps_closed", "Closed"]];
  const out = [];
  pick.forEach(([k, label]) => {
    const ds = DATASETS[k], rows = store[k] || [];
    if (!ds || !ds.dateField || !rows.length) return;
    let mx = null; rows.forEach((r) => { const d = parseDate(r[ds.dateField]); if (d && (!mx || d > mx)) mx = d; });
    if (mx) out.push({ label, date: mx });
  });
  return out;
}
function Notes({ diagnostics, mode, freshness }) {
  const fmtD = (d) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return (<details className="rounded-2xl p-4 mb-5 mt-8 sm:mt-10" style={{ background: T.warnSoft, border: `1px solid ${T.warn}33` }}>
    <summary className="text-[13px] font-semibold" style={{ color: T.warn, cursor: "pointer", userSelect: "none" }}>Data notes{mode === "google" && diagnostics.length ? ` · ${diagnostics.length}` : ""}</summary>
    <ul className="text-[12px] flex flex-col gap-1 mt-2" style={{ color: T.ink }}>
      <li>Ten workbooks are wired: Opportunities (Pt 1 &amp; 2), Pipeline, Activities (appointments), Marketing (lead volume), Leads (per-rep claims), Tasks (calls), Transactions, Speed to Lead, and Context (directory). Date filtering is active on every dataset that carries a date column.</li>
      {freshness && freshness.length > 0 && <li><b>Data current through:</b> {freshness.map((f) => `${f.label} ${fmtD(f.date)}`).join("  ·  ")}. Workbooks sync on different schedules, so very recent windows (Today/Yesterday) can look sparse for a source that hasn't caught up — e.g. calls typically lag a day or two.</li>}
      {mode === "google" && diagnostics.map((d) => <li key={d.dataset} style={{ color: T.warn }}>⧗ {d.dataset}: {d.note}</li>)}
    </ul></details>);
}

const stlHasTime = (v) => /\d\s*:\s*\d/.test(String(v || "")); // true only if a clock time is present
function stlRows(store, range) {
  // normalize + tag scenario, priority, bucket, elapsed; apply period filter on start.
  const out = []; const noTime = {}; // scenario -> count of rows dropped for a date-only start
  (store.speed_to_lead || []).forEach((r) => {
    const scenario = stlScenario(r.tab);
    const startRaw = stlStartRaw(r, scenario);
    // A date-only start (no clock time) can't be placed in a time-of-day bucket or timed accurately
    // (it would anchor to midnight). Drop it and report the count instead of fabricating an elapsed.
    if (!stlHasTime(startRaw)) { noTime[scenario] = (noTime[scenario] || 0) + 1; return; }
    const start = parseDateTime(startRaw), claim = parseDateTime(r.claimed);
    if (!start || !claim) return;
    const elapsed = (claim - start) / 1000; // seconds
    if (elapsed < 0 || elapsed > 30 * 86400) return; // drop negatives + absurd outliers (>30d)
    if (range && (start < range.start || start > range.end)) return; // period filter on START
    out.push({ scenario, priority: stlPriority(r.icp, r.source), bucket: stlBucket(startRaw),
      source: String(r.source || "").trim() || "(unset)", elapsed });
  });
  out.noTime = noTime; // attached for the view to surface
  return out;
}
function stlAgg(rows) { // pooled avg + median across the given rows
  const v = rows.map((r) => r.elapsed).filter((n) => n >= 0);
  return { n: v.length, avg: v.length ? mean(v) : null, med: v.length ? median(v) : null };
}
function StlHero({ title, caption, rows, big, target }) {
  const a = stlAgg(rows);
  const newLeads = big ? stlAgg(rows.filter((r) => /new leads/i.test(String(r.scenario)))) : null; // "New Leads" scenario only
  const hitGoal = target != null && a.med != null ? a.med <= target : null;
  const groupMed = (key, order) => {
    const m = {}; rows.forEach((r) => { const k = r[key] || "(unset)"; (m[k] = m[k] || []).push(r.elapsed); });
    let items = Object.entries(m).map(([label, arr]) => ({ label, value: median(arr), avg: mean(arr), n: arr.length }));
    if (order) items = items.sort((x, y) => order.indexOf(x.label) - order.indexOf(y.label));
    else items = items.sort((x, y) => y.value - x.value); // longest on top
    return items;
  };
  const scen = groupMed("scenario", null), prio = groupMed("priority", ["High", "Low"]), chan = groupMed("source", null);
  const globalMax = Math.max(1, ...[...scen, ...prio, ...chan].map((i) => i.value)); // one scale across the whole hero
  const THIN = 3; // fewer than this many leads = not enough to trust
  const Row = ({ label, value, avg, n }) => {
    const thin = n < THIN;
    return (<div className="flex items-center gap-3" style={{ opacity: thin ? 0.45 : 1 }}>
      <div className="text-[12px] shrink-0 truncate" style={{ width: big ? 168 : 128, color: T.sub }} title={label}>{label} <span style={{ color: T.faint }}>({plural(n, "lead")})</span></div>
      <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ background: T.track }}><div style={{ width: `${Math.round((value / globalMax) * 100)}%`, height: "100%", background: thin ? T.faint : T.accent }} /></div>
      <div className="text-right shrink-0" style={{ width: 86, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
        <div className="text-[12px]" style={{ fontVariantNumeric: "tabular-nums", color: T.ink }}>{fmtDur(value)}</div>
        <div className="text-[10px] leading-none" style={{ color: T.faint }}>avg {fmtDur(avg)}</div>
      </div>
    </div>);
  };
  const Section = ({ label, items }) => (
    <div><div className="text-[11px] uppercase tracking-wide mb-2" style={{ color: T.faint }}>{label}</div>
      <div className="flex flex-col gap-1.5">{items.map((i) => <Row key={i.label} {...i} />)}</div></div>);
  return (
    <div className="rounded-2xl p-5 flex flex-col gap-3" style={{ background: T.card, border: `1px solid ${T.border}` }}>
      <div className="flex items-center gap-2">
        <span className="text-[13px] font-medium" style={{ color: T.sub }}>{title}</span>
        <span className="text-[8px] font-bold px-1 py-0.5 rounded tracking-wider" style={{ color: T.accent, background: T.accentSoft }}>LIVE</span>
      </div>
      <div className="flex items-end gap-3 flex-wrap">
        <div className="font-bold leading-none tracking-tight" style={{ fontSize: big ? 64 : 34, color: hitGoal == null ? T.ink : hitGoal ? T.good : T.bad, fontVariantNumeric: "tabular-nums" }}>{fmtDur(a.med)}</div>
        {newLeads && newLeads.n > 0 && (<div className="text-[13px] pb-1" style={{ color: T.sub }}>New Leads <span className="font-semibold" style={{ color: T.ink, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>{fmtDur(newLeads.med)}</span> <span style={{ color: T.faint }}>· {plural(newLeads.n, "lead")} · median</span></div>)}
      </div>
      <div className="text-[11px]" style={{ color: T.faint }}>{caption}</div>
      <div className="text-[11px]" style={{ color: T.faint }}>median · avg {fmtDur(a.avg)} · {plural(a.n, "lead")}</div>
      {target != null && (<div className="text-[11px] font-medium" style={{ color: hitGoal ? T.good : T.bad }}>Goal ≤ {fmtDur(target)} · {a.med == null ? "—" : hitGoal ? "on track" : `over by ${fmtDur(a.med - target)}`}</div>)}
      {big && a.n > 0 && (<div className="flex flex-col gap-5 pt-3 mt-1" style={{ borderTop: `1px solid ${T.border}` }}>
        <Section label="By scenario" items={scen} />
        <Section label="By priority" items={prio} />
        <Section label="By channel" items={chan} />
        <div className="text-[10px]" style={{ color: T.faint }}>Bars show median time-to-claim (average beneath each), scaled to one shared axis. Greyed rows have fewer than {THIN} leads — too few to read into.</div>
      </div>)}
    </div>);
}
function SpeedToLeadView({ store, range, dir }) {
  const rows = useMemo(() => stlRows(store, range), [store, range]);
  const stlGoal = useMemo(() => { const t = (store.targets || []).find((x) => x.kpiId === "speed_to_lead" && x.scope === "Company"); const v = t ? num(t.value) : 0; return v > 0 ? v * 60 : null; }, [store]); // sheet value is minutes → seconds
  const b = (name) => rows.filter((r) => r.bucket === name);
  const noTime = rows.noTime || {};
  const noTimeMsg = Object.entries(noTime).filter(([, n]) => n > 0).map(([s, n]) => `${s} (${n})`).join(", ");
  // Avg talk time per inbound channel — company-wide (SToL hides Team/Rep), dated by the call's Created Date.
  const talk = useMemo(() => computeKpi(KPIS.avg_talk_time_channel, store, dir, ALL_ORG, range, range), [store, dir, range]);
  const talkBreak = useMemo(() => { const it = KPIS.avg_talk_time_channel.customBreakout(talk.rows || []).filter((x) => x.value > 0); return it.length ? { items: it, custom: true } : null; }, [talk]);
  return (
    <div className="flex flex-col gap-5">
      {noTimeMsg && (<div className="rounded-2xl p-3 text-[12px]" style={{ background: T.warnSoft, border: `1px solid ${T.warn}33`, color: T.ink }}>
        <b style={{ color: T.warn }}>Excluded — no claim clock:</b> {noTimeMsg}. These scenarios have a date-only start timestamp in the sync (no time of day), so response time can't be measured. Add a time component to that column's Salesforce/Coefficient export to enable them.</div>)}
      <StlHero big target={stlGoal} title="Speed to Lead — Accountable Window" caption="Median time from lead in → claimed · weekdays 10am–7pm, the scored window" rows={b("primary")} />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <StlHero title="Blended" caption="All leads, all windows & channels — context, not scored" rows={rows} />
        <StlHero title="Out of Window" caption="Weekdays outside 10am–7pm — context, not scored" rows={b("outwindow")} />
        <StlHero title="Weekend" caption="Saturday & Sunday — context, not scored" rows={b("weekend")} />
      </div>
      <div>
        <SubHead label="Inbound talk time" note="avg call duration by channel · dated by the call's Created Date · company-wide" />
        <div className="mt-3" style={{ maxWidth: 460 }}>
          <KpiCard kpi={KPIS.avg_talk_time_channel} result={talk} breakout={talkBreak} spark={null} />
        </div>
      </div>
    </div>);
}

const CARD_TIERS = {
  lagging: ["closed_revenue", "deals_closed", "avg_deal", "pipeline_forecast", "arip_dealreview", "rev_out_of_arip"],
  leading: ["opps_to_arip", "opps_created", "leads_claimed", "leads_deaded", "appointments", "appts_attended", "show_rate",
    "ip_appts_set", "ip_appts_attended", "ip_show_rate", "vp_ip_appts_attended", "virtual_appts_set", "virtual_appts_attended", "virtual_show_rate",
    "contracts_sent", "contract_reviews_attended", "opps_deaded", "avg_icp_per_appt", "talk_time", "qcs"],
};
// The two "revenue moved into stage" tiles on the Transactions tab. Rendered in their own strip with the
// record-type toggles (front-end / back-end) that filter only these two, and fed skip-imputed Buyer ARIP rows.
const TX_FLOW_TILES = ["rev_to_buyer_arip", "rev_to_under_contract"];
const isFrontEndRT = (r) => /front.?end/i.test(String(r.recordType ?? ""));
const isBackEndRT = (r) => /back.?end/i.test(String(r.recordType ?? ""));
function CardGrid({ ids, results, breakouts, sparks, big }) {
  const min = big ? D.minBig : D.min;
  return <div className="grid" style={{ gap: D.gridGap, gridTemplateColumns: `repeat(auto-fit, minmax(${min}px, 1fr))` }}>{ids.map((id) => <KpiCard key={id} kpi={KPIS[id]} result={results[id]} breakout={breakouts[id]} spark={sparks[id]} big={big} />)}</div>;
}
// Horizontal carousel of KPI tiles (Marketing › Lead Funnel): one row, scroll-snap, prev/next buttons; prints as a wrapped grid.
function TileCarousel({ ids, results, breakouts, sparks }) {
  const ref = React.useRef(null);
  const [edge, setEdge] = useState({ start: true, end: false });
  const sync = () => { const el = ref.current; if (!el) return; setEdge({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 }); };
  React.useEffect(() => { sync(); const el = ref.current; if (!el) return; el.addEventListener("scroll", sync, { passive: true }); window.addEventListener("resize", sync);
    return () => { el.removeEventListener("scroll", sync); window.removeEventListener("resize", sync); }; }, [ids.length]);
  const go = (dir) => { const el = ref.current; if (el) el.scrollBy({ left: dir * Math.max(D.min + D.gridGap, el.clientWidth - D.min), behavior: "smooth" }); };
  const btn = (dir, off) => (<button onClick={() => go(dir)} disabled={off} aria-label={dir < 0 ? "Previous tiles" : "Next tiles"} className="lh-carousel-btn text-[14px] font-semibold rounded-lg"
    style={{ width: 30, height: 30, background: T.card, color: off ? T.faint : T.ink, border: `1px solid ${T.border}`, opacity: off ? 0.45 : 1, cursor: off ? "default" : "pointer" }}>{dir < 0 ? "‹" : "›"}</button>);
  return (<div className="flex flex-col gap-2">
    <div className="flex items-center justify-between px-1 lh-carousel-btn" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
      <span className="text-[11px]" style={{ color: T.faint }}>{ids.length} tiles · scroll or use the arrows</span>
      <div className="flex gap-1.5" style={{ display: "flex", gap: 6 }}>{btn(-1, edge.start)}{btn(1, edge.end)}</div>
    </div>
    <div ref={ref} className="lh-carousel flex" style={{ display: "flex", gap: D.gridGap, overflowX: "auto", scrollSnapType: "x mandatory", WebkitOverflowScrolling: "touch", paddingBottom: 6, scrollbarWidth: "thin" }}>
      {ids.map((id) => (<div key={id} className="lh-carousel-item" style={{ flex: `0 0 ${D.min + 32}px`, scrollSnapAlign: "start", display: "flex" }}>
        <div style={{ width: "100%" }}><KpiCard kpi={KPIS[id]} result={results[id]} breakout={breakouts[id]} spark={sparks[id]} /></div></div>))}
    </div>
  </div>);
}
// Channel goals table (Marketing › Lead Funnel): goal vs realized vs forecast per channel — see channelGoals().
// PPL spend subsection under the PPL row: a summary sub-row for the selected period (net spend vs the prorated
// budget), and an expandable detail row with this month's "thermometer" and net spend by month. See pplSpend().
function PplThermo({ spent, budget }) {
  const p = budget ? spent / budget : 0, fillP = Math.max(0, Math.min(1, p));
  const col = p > 1 ? T.bad : p >= 0.9 ? T.good : T.accent; // month in progress: teal until it reaches 90% of budget
  const H = 150, top = 8, tube = H - 44, bulbY = H - 20, fillH = tube * fillP;
  return (<svg width="64" height={H} viewBox={`0 0 64 ${H}`} role="img" aria-label={`${Math.round(p * 100)}% of budget spent`}>
    <rect x="22" y={top} width="20" height={tube + 14} rx="10" fill={T.track} stroke={T.border2} />
    <circle cx="32" cy={bulbY} r="16" fill={T.track} stroke={T.border2} />
    <rect x="27" y={top + tube - fillH + 6} width="10" height={fillH + 8} rx="5" fill={col} style={{ transition: "all .6s" }} />
    <circle cx="32" cy={bulbY} r="11" fill={col} />
    {[0, 0.25, 0.5, 0.75, 1].map((t) => (<line key={t} x1="44" x2="50" y1={top + 6 + tube * (1 - t)} y2={top + 6 + tube * (1 - t)} stroke={T.faint} strokeWidth="1" />))}
  </svg>);
}
function PplSpendRows({ ppl, cols }) {
  const [open, setOpen] = useState(true);
  const $ = (v) => fmt(v, "currency"), bd = { borderBottom: `1px solid ${T.border}` }, tn = { fontVariantNumeric: "tabular-nums" };
  if (!ppl || !ppl.loaded) return (<tr style={{ color: T.faint }}><td className="py-1.5 px-2 text-[12.5px]" style={{ ...bd, paddingLeft: 26 }}>↳ PPL spend</td>
    <td colSpan={cols - 1} className="py-1.5 px-2 text-[11.5px]" style={bd}>Not loaded: no PPL Property Leads tab could be read from Homes Dashboard PT3 (Marketing). Share that workbook as Anyone with the link → Viewer.</td></tr>);
  const P = ppl.period, C = ppl.cur, pctOf = (v, g) => (g ? v / g : 0);
  // The budget is meant to be spent: 90–100% green, over red, under amber (a month still in progress: teal).
  const color = (v, g, live) => { const p = pctOf(v, g); return p > 1.0001 ? T.bad : p >= 0.9 ? T.good : live ? T.accent : T.warn; };
  const Bar_ = ({ v, g, w = 160, live }) => (<span className="inline-block align-middle rounded-full overflow-hidden" style={{ width: w, height: 7, background: T.track }}>
    <span className="block h-full rounded-full" style={{ width: `${Math.min(100, pctOf(v, g) * 100)}%`, background: color(v, g, live) }} /></span>);
  const tip = { border: `1px solid ${T.border}`, borderRadius: 10, fontSize: 12, background: T.card, color: T.ink, boxShadow: T.shadow };
  return (<>
    <tr onClick={() => setOpen((o) => !o)} style={{ cursor: "pointer", background: T.accentSoft }}>
      <td className="py-1.5 px-2 text-[12.5px]" style={{ ...bd, paddingLeft: 26, whiteSpace: "nowrap", color: T.accent, fontWeight: 600 }}>
        <span style={{ display: "inline-block", width: 12, transform: open ? "rotate(90deg)" : "none", transition: "transform .15s" }}>›</span> PPL spend
        <div className="text-[10.5px]" style={{ color: T.faint, fontWeight: 400, paddingLeft: 12 }}>All PPL providers · {$(ppl.budget)}/mo budget</div></td>
      <td colSpan={cols - 1} className="py-1.5 px-2 text-[12.5px]" style={{ ...bd, ...tn, color: T.sub }}>
        <div className="flex flex-wrap items-center justify-end gap-x-5 gap-y-1">
          <span><b style={{ color: T.ink }}>{P.n}</b> leads</span>
          <span title="Sum of Lead Cost in Salesforce">Gross {$(P.gross)}</span>
          <span>Refunds <b style={{ color: T.good }}>−{$(P.refunds)}</b> <span style={{ color: T.faint }}>({P.refundN})</span></span>
          <span title="Gross − refunds received, from Salesforce">SF net {$(P.net)}</span>
          <span className="flex items-center gap-2"><Bar_ v={P.paid} g={P.budget} live /><span title="What we paid: QuickBooks vendor spend; months QuickBooks hasn't posted use SF net">Paid <b style={{ color: T.ink }}>{$(P.paid)}</b>{P.paidEst > 0.5 ? <span style={{ color: T.warn }}> ({$(P.paidEst)} est.)</span> : null}<span style={{ color: T.faint }}> / {$(P.budget)}</span>
            <b className="text-[11px]" style={{ color: color(P.paid, P.budget, true) }}> {Math.round(pctOf(P.paid, P.budget) * 100)}%</b></span></span>
          <span style={{ fontWeight: 700, color: P.left < 0 ? T.bad : T.ink }}>{P.left < 0 ? `${$(-P.left)} over` : `${$(P.left)} left`}</span>
        </div></td>
    </tr>
    {open && (<tr><td colSpan={cols} className="px-2 py-3" style={{ ...bd, paddingLeft: 26, background: T.zebra }}>
      <div className="grid gap-4" style={{ gridTemplateColumns: "minmax(250px, 320px) minmax(0, 1fr)" }}>
        <div className="rounded-xl p-3 flex gap-3 items-center" style={{ background: T.card, border: `1px solid ${T.border}` }}>
          <PplThermo spent={C.paid} budget={ppl.budget} />
          <div className="flex flex-col gap-1 text-[12px]" style={{ color: T.sub, ...tn }}>
            <span className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>{C.label}</span>
            <span className="text-[26px] font-bold leading-none tracking-tight" style={{ color: C.left < 0 ? T.bad : T.ink }}>{C.left < 0 ? $(-C.left) : $(C.left)}</span>
            <span style={{ color: C.left < 0 ? T.bad : T.faint }}>{C.left < 0 ? "over budget" : "left to spend"} · {C.daysLeft} day{C.daysLeft === 1 ? "" : "s"} left</span>
            <span className="mt-1">Paid <b style={{ color: T.ink }}>{$(C.paid)}</b> of {$(ppl.budget)} ({Math.round(pctOf(C.paid, ppl.budget) * 100)}%){C.est ? <span style={{ color: T.warn }}> · est. from Salesforce (QuickBooks not posted)</span> : <span style={{ color: T.faint }}> · QuickBooks</span>}</span>
            <span>{C.n} leads · gross {$(C.gross)} · refunds −{$(C.refunds)} ({C.refundN}) · SF net {$(C.net)}</span>
            <span>Pace: <b style={{ color: color(C.pace, ppl.budget) }} title="Green = on track to land at 90–100% of budget">{$(C.pace)}</b> by month-end</span>
            {C.noCost ? <span style={{ color: T.warn }}>{C.noCost} lead{C.noCost === 1 ? "" : "s"} with no Lead Cost</span> : null}
          </div>
        </div>
        <div className="rounded-xl p-3" style={{ background: T.card, border: `1px solid ${T.border}`, minWidth: 0 }}>
          <div className="text-[12px] font-semibold mb-1" style={{ color: T.sub }}>Paid vs gross by month <span className="font-normal" style={{ color: T.faint }}>· bars = paid (QuickBooks; hatched amber = not posted yet, Salesforce net) · grey = gross lead cost · dashed line = {$(ppl.budget)} budget</span></div>
          <div style={{ height: 190 }}><ResponsiveContainer>
            <BarChart data={ppl.months} margin={{ top: 14, right: 8, left: 0, bottom: 0 }} barCategoryGap="22%">
              <CartesianGrid vertical={false} stroke={T.gridLine} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: T.faint }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: T.faint }} axisLine={false} tickLine={false} width={44} tickFormatter={(v) => "$" + (v >= 1000 ? Math.round(v / 100) / 10 + "k" : v)} />
              <Tooltip cursor={{ fill: T.track }} contentStyle={tip} content={({ active, payload }) => { if (!active || !payload || !payload.length) return null; const m = payload[0].payload;
                return (<div style={{ ...tip, padding: "8px 10px" }}><div style={{ fontWeight: 600, marginBottom: 2 }}>{m.label}</div>
                  <div>Paid {$(m.paid)} of {$(m.budget)} ({Math.round(pctOf(m.paid, m.budget) * 100)}%){m.est ? " · est., QuickBooks not posted" : " · QuickBooks"}</div>
                  <div style={{ color: T.sub }}>{m.n} leads · gross {$(m.gross)} · refunds −{$(m.refunds)} ({m.refundN})</div><div style={{ color: T.sub }}>SF net {$(m.net)}{m.est ? "" : ` · gross − paid ${$(m.gross - m.paid)}`}</div></div>); }} />
              <ReferenceLine y={ppl.budget} stroke={T.warn} strokeDasharray="5 4" />
              <Bar dataKey="gross" fill={T.border2} radius={[4, 4, 0, 0]} />
              <Bar dataKey="paidQb" stackId="p" radius={[4, 4, 0, 0]}>{ppl.months.map((m) => <Cell key={m.ym} fill={color(m.paid, m.budget, m.current)} />)}</Bar>
              <Bar dataKey="paidEst" stackId="p" fill={T.warn} fillOpacity={0.45} stroke={T.warn} strokeDasharray="3 2" radius={[4, 4, 0, 0]} />
            </BarChart></ResponsiveContainer></div>
        </div>
      </div>
      {P.providers && P.providers.length ? (<div className="rounded-xl p-3 mt-4" style={{ background: T.card, border: `1px solid ${T.border}`, overflowX: "auto" }}>
        <div className="text-[12px] font-semibold mb-2" style={{ color: T.sub }}>By provider, this period <span className="font-normal" style={{ color: T.faint }}>· paid from QuickBooks; est. = QuickBooks not posted, Salesforce net used</span></div>
        <table className="w-full text-[12.5px]" style={{ ...tn, borderCollapse: "collapse" }}>
          <thead><tr style={{ color: T.faint, textAlign: "right" }}>{["Provider", "Leads", "Gross (lead cost)", "Refunds", "SF net", "Paid", "Paid per lead", "Share of paid"].map((h, i) => (
            <th key={h} className="py-1 px-2 text-[11px] font-semibold uppercase tracking-wide" style={{ textAlign: i ? "right" : "left", borderBottom: `1px solid ${T.border}` }}>{h}</th>))}</tr></thead>
          <tbody>{P.providers.map((r) => (<tr key={r.key} style={{ borderBottom: `1px solid ${T.border}` }}>
            <td className="py-1.5 px-2" style={{ color: T.ink, fontWeight: 600 }}>{r.name}{!r.inQb ? <span className="text-[10.5px] font-normal" style={{ color: T.warn }}> · not in QuickBooks</span> : null}</td>
            <td className="py-1.5 px-2 text-right">{r.n}</td>
            <td className="py-1.5 px-2 text-right">{$(r.gross)}{r.n && r.noCost === r.n ? <span className="text-[10.5px]" style={{ color: T.warn }}> no Lead Cost</span> : null}</td>
            <td className="py-1.5 px-2 text-right" style={{ color: r.refunds ? T.good : T.faint }}>{r.refunds ? `−${$(r.refunds)}` : "—"}{r.refundN ? <span style={{ color: T.faint }}> ({r.refundN})</span> : null}</td>
            <td className="py-1.5 px-2 text-right">{$(r.net)}</td>
            <td className="py-1.5 px-2 text-right" style={{ color: T.ink, fontWeight: 700 }}>{$(r.paid)}{r.paidEst > 0.5 ? <span className="text-[10.5px] font-normal" style={{ color: T.warn }}> est.</span> : null}</td>
            <td className="py-1.5 px-2 text-right">{r.cpl == null ? "—" : $(r.cpl)}</td>
            <td className="py-1.5 px-2 text-right" style={{ color: T.sub }}>{P.paid ? Math.round((r.paid / P.paid) * 100) + "%" : "—"}</td></tr>))}
            <tr style={{ fontWeight: 700, color: T.ink }}><td className="py-1.5 px-2">Total</td><td className="py-1.5 px-2 text-right">{P.n}</td><td className="py-1.5 px-2 text-right">{$(P.gross)}</td>
              <td className="py-1.5 px-2 text-right" style={{ color: T.good }}>−{$(P.refunds)}</td><td className="py-1.5 px-2 text-right">{$(P.net)}</td><td className="py-1.5 px-2 text-right">{$(P.paid)}</td>
              <td className="py-1.5 px-2 text-right">{P.n ? $(P.paid / P.n) : "—"}</td><td className="py-1.5 px-2 text-right">100%</td></tr></tbody>
        </table></div>) : null}
      <div className="text-[11px] mt-2 leading-relaxed" style={{ color: T.faint }}>Every PPL lead (Lead Source = Pay Per Lead), split by provider (Lead Source Detail), from the PPL tab in Homes Dashboard PT3 (Marketing), by Created Date. <b>Gross</b> = sum of Lead Cost. A lead with <b>PPL Refund Received = Yes</b> has its full cost taken back off the month it was created; blank or No keeps the cost. <b>SF net</b> = gross − refunds. <b>Paid</b> = what we actually paid the vendor, from QuickBooks (Homes Dashboard PT2 (Marketing) · "Marketing Spend COGS x All Time", vendors mapped to Pay Per Lead in "Vendor x Lead Source - Context"), prorated by days into the period; it's what's measured against {$(ppl.budget)} a month. A month QuickBooks hasn't posted yet uses SF net and is marked est.{ppl.qb && ppl.qb.loaded ? <> QuickBooks has bills through <b>{ppl.qb.lastLabel}</b>.</> : <> QuickBooks spend didn't load, so every month uses SF net.</>}{ppl.qb && ppl.qb.otherAmt > 0.5 ? <span style={{ color: T.warn }}> {$(ppl.qb.otherAmt)} of PPL spend sits in QuickBooks' "Other" column (months past the report's column limit) and can't be dated: shorten the import's date range.</span> : null} <b>Pace</b> = this month's paid so far ÷ days gone × days in the month.{ppl.noCostRows.length ? <> {ppl.noCostRows.length} lead{ppl.noCostRows.length === 1 ? "" : "s"} in this period {ppl.noCostRows.length === 1 ? "has" : "have"} no Lead Cost and count as $0: {ppl.noCostRows.slice(0, 5).map((r) => String(r.name || r.id).replace(/\s*\(Seller Leads\)/i, "")).join(", ")}.</> : null}</div>
    </td></tr>)}
  </>);
}
// Google search subsection under the SEO row: Search Console clicks / impressions / CTR / position for the period
// (vs the same number of days before), and an expandable detail row with the monthly trend. See gscSearch().
function GscSearchRows({ gsc, cols }) {
  const [open, setOpen] = useState(true);
  const bd = { borderBottom: `1px solid ${T.border}` }, tn = { fontVariantNumeric: "tabular-nums" };
  if (!gsc || !gsc.loaded) return (<tr style={{ color: T.faint }}><td className="py-1.5 px-2 text-[12.5px]" style={{ ...bd, paddingLeft: 26 }}>↳ Google search</td>
    <td colSpan={cols - 1} className="py-1.5 px-2 text-[11.5px]" style={bd}>Not loaded: the "GSC: lvghomes.com" tab in the SEO/PPC workbook couldn't be read. Share that workbook as Anyone with the link → Viewer.</td></tr>);
  const P = gsc.per, Q = gsc.prev, n0 = (v) => (v == null ? "—" : Math.round(v).toLocaleString());
  const pct = (v) => (v == null ? "—" : (v * 100).toFixed(1) + "%"), pos = (v) => (v == null ? "—" : v.toFixed(1));
  // change vs prior period; for position lower is better
  const Delta = ({ v, p, lowerBetter, kind }) => { if (v == null || p == null || !Q) return null;
    const d = kind === "pts" ? (v - p) * 100 : kind === "abs" ? v - p : (p ? (v - p) / p : null); if (d == null || !isFinite(d)) return null;
    const good = lowerBetter ? d < 0 : d > 0, flat = Math.abs(d) < (kind === "rel" ? 0.005 : 0.05);
    const txt = kind === "pts" ? `${d > 0 ? "+" : ""}${d.toFixed(1)} pts` : kind === "abs" ? `${d > 0 ? "+" : ""}${d.toFixed(1)}` : `${d > 0 ? "+" : ""}${Math.round(d * 100)}%`;
    return <span className="text-[10.5px] ml-1" style={{ color: flat ? T.faint : good ? T.good : T.bad }}>{txt}</span>; };
  const tip = { border: `1px solid ${T.border}`, borderRadius: 10, fontSize: 12, background: T.card, color: T.ink, boxShadow: T.shadow };
  const lastLbl = gsc.last.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const Stat = ({ label, v, sub }) => (<div className="flex flex-col"><span className="text-[10.5px] uppercase tracking-wide" style={{ color: T.faint }}>{label}</span>
    <span className="text-[18px] font-bold leading-tight" style={{ color: T.ink, ...tn }}>{v}</span>{sub ? <span className="text-[11px]" style={{ color: T.faint }}>{sub}</span> : null}</div>);
  return (<>
    <tr onClick={() => setOpen((o) => !o)} style={{ cursor: "pointer", background: T.accentSoft }}>
      <td className="py-1.5 px-2 text-[12.5px]" style={{ ...bd, paddingLeft: 26, whiteSpace: "nowrap", color: T.accent, fontWeight: 600 }}>
        <span style={{ display: "inline-block", width: 12, transform: open ? "rotate(90deg)" : "none", transition: "transform .15s" }}>›</span> Google search
        <div className="text-[10.5px]" style={{ color: T.faint, fontWeight: 400, paddingLeft: 12 }}>Search Console · organic · data through {lastLbl}{gsc.shifted ? <span style={{ color: T.warn }}> · nothing yet for this period, showing {gsc.shownLabel}</span> : null}</div></td>
      <td colSpan={cols - 1} className="py-1.5 px-2 text-[12.5px]" style={{ ...bd, ...tn, color: T.sub }}>
        <div className="flex flex-wrap items-center justify-end gap-x-5 gap-y-1">
          <span><b style={{ color: T.ink }}>{n0(P.clicks)}</b> clicks<Delta v={P.clicks} p={Q && Q.clicks} kind="rel" /></span>
          <span><b style={{ color: T.ink }}>{n0(P.imp)}</b> impressions<Delta v={P.imp} p={Q && Q.imp} kind="rel" /></span>
          <span>CTR <b style={{ color: T.ink }}>{pct(P.ctr)}</b><Delta v={P.ctr} p={Q && Q.ctr} kind="pts" /></span>
          <span>Avg position <b style={{ color: T.ink }}>{pos(P.pos)}</b><Delta v={P.pos} p={Q && Q.pos} kind="abs" lowerBetter /></span>
          {Q ? <span className="text-[10.5px]" style={{ color: T.faint }}>vs the {Q.days} days before</span> : null}
        </div></td>
    </tr>
    {open && (<tr><td colSpan={cols} className="px-2 py-3" style={{ ...bd, paddingLeft: 26, background: T.zebra }}>
      <div className="grid gap-4" style={{ gridTemplateColumns: "minmax(220px, 280px) minmax(0, 1fr)" }}>
        <div className="rounded-xl p-3 grid grid-cols-2 gap-3 content-start" style={{ background: T.card, border: `1px solid ${T.border}` }}>
          <Stat label="Clicks" v={n0(P.clicks)} sub={P.days ? `${(P.clicks / P.days).toFixed(1)} a day` : null} />
          <Stat label="Impressions" v={n0(P.imp)} sub={P.days ? `${n0(P.imp / P.days)} a day` : null} />
          <Stat label="CTR" v={pct(P.ctr)} sub="clicks ÷ impressions" />
          <Stat label="Avg position" v={pos(P.pos)} sub="lower is better" />
          <div className="col-span-2 text-[11px]" style={{ color: T.sub }}>{P.best && P.best.clicks ? <>Best day: <b style={{ color: T.ink }}>{P.best.d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}</b> · {P.best.clicks} clicks</> : "No clicks in this period."}</div>
        </div>
        <div className="rounded-xl p-3" style={{ background: T.card, border: `1px solid ${T.border}`, minWidth: 0 }}>
          <div className="text-[12px] font-semibold mb-1" style={{ color: T.sub }}>Google search by month <span className="font-normal" style={{ color: T.faint }}>· bars = clicks (left) · line = impressions (right)</span></div>
          <div style={{ height: 190 }}><ResponsiveContainer>
            <ComposedChart data={gsc.months} margin={{ top: 10, right: 4, left: 0, bottom: 0 }} barCategoryGap="25%">
              <CartesianGrid vertical={false} stroke={T.gridLine} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: T.faint }} axisLine={false} tickLine={false} />
              <YAxis yAxisId="c" tick={{ fontSize: 11, fill: T.faint }} axisLine={false} tickLine={false} width={34} allowDecimals={false} />
              <YAxis yAxisId="i" orientation="right" tick={{ fontSize: 11, fill: T.faint }} axisLine={false} tickLine={false} width={44} tickFormatter={(v) => (v >= 1000 ? Math.round(v / 100) / 10 + "k" : v)} />
              <Tooltip cursor={{ fill: T.track }} content={({ active, payload }) => { if (!active || !payload || !payload.length) return null; const m = payload[0].payload;
                return (<div style={{ ...tip, padding: "8px 10px" }}><div style={{ fontWeight: 600, marginBottom: 2 }}>{m.label}{m.current ? " (so far)" : ""}</div>
                  <div>{n0(m.clicks)} clicks · {n0(m.imp)} impressions</div><div style={{ color: T.sub }}>CTR {pct(m.ctr)} · avg position {pos(m.pos)}</div></div>); }} />
              <Bar yAxisId="c" dataKey="clicks" radius={[4, 4, 0, 0]}>{gsc.months.map((m) => <Cell key={m.ym} fill={m.current ? T.accent : T.border2} />)}</Bar>
              <Line yAxisId="i" type="monotone" dataKey="imp" stroke={T.warn} strokeWidth={2} dot={{ r: 2.5 }} isAnimationActive={false} />
            </ComposedChart></ResponsiveContainer></div>
        </div>
      </div>
      <div className="text-[11px] mt-2 leading-relaxed" style={{ color: T.faint }}>Unpaid Google Search results for lvghomes.com, from the "GSC: lvghomes.com" tab in the SEO/PPC workbook (Coefficient, refreshed daily). Search Console runs about 2 days behind. <b>CTR</b> = clicks ÷ impressions; <b>avg position</b> is weighted by impressions. Changes compare the period with the same number of days just before it. Search Console only has daily totals, so these clicks aren't linked to leads yet; the SEO row above counts leads from Salesforce (Lead Source Detail = SEO).</div>
    </td></tr>)}
  </>);
}
// SEO / PPC targets sub-row (Channel goals › SEO and › PPC): every C13 / C14 metric for the period, against its target,
// with the data source, and "waiting on …" where a source isn't connected yet. See seoPpcTargets().
function TargetRows({ t, kind, cols, gsc }) {
  const [open, setOpen] = useState(true), [showAll, setShowAll] = useState(false);
  const bd = { borderBottom: `1px solid ${T.border}` }, tn = { fontVariantNumeric: "tabular-nums" };
  const n0 = (v) => (v == null ? "—" : (Math.round(v * 10) / 10).toLocaleString(undefined, { maximumFractionDigits: 1 }));
  const pc = (v, d = 1) => (v == null ? "—" : (v * 100).toFixed(d) + "%"), $ = (v) => (v == null ? "—" : "$" + Math.round(v).toLocaleString());
  if (!t) return null;
  const S = t.seo, P = t.ppc;
  // status: good / warn / bad / wait (blocked)
  const col = (st) => (st === "good" ? T.good : st === "bad" ? T.bad : st === "warn" ? T.warn : T.faint);
  const vs = (v, goal, lowerBetter) => (v == null || goal == null ? "wait" : (lowerBetter ? v <= goal : v >= goal) ? "good" : (lowerBetter ? v <= goal * 1.3 : v >= goal * 0.7) ? "warn" : "bad");
  const items = kind === "seo" ? [
    { k: "Non-branded clicks", v: t.qLoaded ? n0(S.nbClicks) : "—", goal: `${n0(S.nbGoal)} (${seoNbLabel(S.tg)})`, st: t.qLoaded ? vs(S.nbClicks, S.nbGoal) : "wait",
      note: t.qLoaded ? `Google searches that don't name Leverage, LVG or the team · ${n0(S.brandClicks)} branded clicks` : "Needs the GSC: Queries tab" },
    { k: "Click rate on seller searches", v: t.qLoaded ? pc(S.sellCtr, 2) : "—", goal: pcT(S.tg.sellerCtr), st: t.qLoaded ? vs(S.sellCtr, S.tg.sellerCtr) : "wait",
      note: t.qLoaded ? `${n0(S.sellClicks)} clicks of ${n0(S.sellImp)} impressions on "sell my house / we buy houses / cash buyers" searches` : "Needs the GSC: Queries tab" },
    { k: "Website to lead (site-wide)", v: t.pLoaded ? pc(S.siteConv, 2) : "—", goal: pcT(S.tg.siteConv), st: t.pLoaded ? vs(S.siteConv, S.tg.siteConv) : "wait",
      note: t.pLoaded ? `${n0(S.webLeads)} Salesforce website leads ÷ ${n0(S.sessions)} GA4 sessions · ${n0(S.organic)} from organic search` : "Needs the GA4: Landing pages tab" },
    { k: "Website to lead (town pages)", v: "—", goal: seoTownLabel(S.tg), st: "wait",
      note: `${n0(S.town)} sessions and ${n0(S.townClicks)} Google clicks to /areas-we-serve pages · waiting on lead tracking: GA4's lead event has fired ${n0(S.leadEvents)} times and Salesforce has no landing page on the lead` },
    { k: "Blog posts", v: S.blogLoaded ? n0(S.posts.length) : "—", goal: `${n0(S.blogGoal)} (${n0(S.tg.blogPostsMo)} / mo)`, st: S.blogLoaded ? vs(S.posts.length, S.blogGoal) : "wait",
      note: S.blogLoaded ? (S.posts.length ? `New /resources posts: ${S.posts.slice(0, 3).map((x) => x.path.replace(/^\/resources\//, "")).join(", ")}${S.posts.length > 3 ? "…" : ""} · dated by first visit`
        : `No new /resources posts this period · last one first seen ${S.lastPost.d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`) : "Needs the GA4 or GSC tabs" },
  ] : [
    { k: "Ad impressions", v: t.adsLinked ? n0(P.imp) : "—", goal: "", st: t.adsLinked ? "good" : "wait", note: t.adsLinked ? "Google Ads via GA4" : "Waiting on Google Ads data: linked to GA4 Dec 15, no ad activity recorded yet" },
    { k: "Ad clicks", v: t.adsLinked ? n0(P.clicks) : "—", goal: "", st: t.adsLinked ? "good" : "wait", note: t.adsLinked ? "Google Ads via GA4" : "Waiting on Google Ads data" },
    { k: "Ad click rate (CTR)", v: t.adsLinked ? pc(P.ctr, 2) : "—", goal: "6%", st: t.adsLinked ? vs(P.ctr, PPC_TARGETS.ctr) : "wait", note: "clicks ÷ impressions" },
    { k: "Landing page conversion", v: P.sessions && P.ppcEver ? pc(P.lpConv) : "—", goal: "25%", st: P.sessions && P.ppcEver ? vs(P.lpConv, PPC_TARGETS.lpConv) : "wait",
      note: `${n0(P.leads)} PPC leads in Salesforce ÷ ${n0(P.sessions)} google / cpc sessions (${n0(P.engaged)} engaged)${P.pages.length ? " · top page " + P.pages[0][0] : ""}${P.ppcEver ? "" : " · waiting on PPC leads: the website Zap doesn't tag PPC yet (Ryan is adding PPC when a lead has a Google Ads click ID)"}` },
    { k: "Ad spend", v: t.adsLinked ? $(P.cost) : "—", goal: `${$(P.budgetGoal)} ($3,000 / mo)`, st: t.adsLinked ? vs(P.cost, P.budgetGoal * 0.9) : "wait", note: t.adsLinked ? "Google Ads cost via GA4" : "Waiting on Google Ads data" },
    { k: "Cost per lead", v: P.cpl != null && t.adsLinked ? $(P.cpl) : "—", goal: "under $300", st: P.cpl != null && t.adsLinked ? vs(P.cpl, PPC_TARGETS.cplMax, true) : "wait", note: "ad spend ÷ PPC leads" },
  ];
  if (kind === "seo") {
    // One scorecard that follows the Google search numbers above (clicks → impressions → CTR → avg position), then the
    // website and content targets. Count goals (non-branded clicks, blog posts) are judged on pace: to-date × full period
    // ÷ days with data, so mid-month isn't read as behind.
    const G = gsc && gsc.loaded ? gsc.per : null, pos = (v) => (v == null ? "—" : v.toFixed(1));
    const paceOf = (v, dDays) => (v == null ? null : (v * t.gDays) / Math.max(1, dDays));
    const nbPace = t.qLoaded ? paceOf(S.nbClicks, t.qDays) : null, blogPace = S.blogLoaded ? paceOf(S.posts.length, t.days) : null;
    const rows = [
      { group: "Clicks", k: "Clicks", v: G ? n0(G.clicks) : "—", st: "info", note: "organic clicks from Google Search (Search Console)" },
      { sub: true, k: "Non-branded clicks", v: t.qLoaded ? n0(S.nbClicks) : "—", goal: n0(S.nbGoal), goalNote: seoNbLabel(S.tg), st: t.qLoaded ? vs(nbPace, S.nbGoal) : "wait",
        pace: nbPace && t.gDays > t.qDays ? `on pace for ${n0(nbPace)}` : null,
        note: t.qLoaded ? `searches that don't name Leverage, LVG or the team · ${n0(S.brandClicks)} branded clicks` : "needs the GSC: Queries tab" },
      { group: "Impressions", k: "Impressions", v: G ? n0(G.imp) : "—", st: "info", note: "times lvghomes.com showed in Google results" },
      { group: "CTR", k: "CTR", v: G ? pc(G.ctr) : "—", st: "info", note: "clicks ÷ impressions" },
      { sub: true, k: "CTR on seller searches", v: t.qLoaded ? pc(S.sellCtr, 2) : "—", goal: pcT(S.tg.sellerCtr), st: t.qLoaded ? vs(S.sellCtr, S.tg.sellerCtr) : "wait",
        note: t.qLoaded ? `${n0(S.sellClicks)} clicks ÷ ${n0(S.sellImp)} impressions on "sell my house / we buy houses / cash buyers" searches` : "needs the GSC: Queries tab" },
      { group: "Avg position", k: "Avg position", v: G ? pos(G.pos) : "—", st: "info", note: "where we rank on average · lower is better · page 1 = 1–10" },
      { group: "Website → lead", k: "Website → lead (site-wide)", v: t.pLoaded ? pc(S.siteConv, 2) : "—", goal: pcT(S.tg.siteConv), st: t.pLoaded ? vs(S.siteConv, S.tg.siteConv) : "wait",
        note: t.pLoaded ? `${n0(S.webLeads)} Salesforce website leads ÷ ${n0(S.sessions)} website visits (GA4) · ${n0(S.organic)} visits from organic search` : "needs the GA4: Landing pages tab" },
      { sub: true, k: "Town pages (/areas-we-serve)", v: "—", goal: pcT(S.tg.townConv), goalNote: S.tg.townBy ? `by ${S.tg.townBy}` : null, st: "wait",
        note: `${n0(S.town)} visits to /areas-we-serve pages · needs leads tied to the page they came from (GA4's new lead event, live Dec 16)` },
      { group: "Content", k: "Blog posts", v: S.blogLoaded ? n0(S.posts.length) : "—", goal: n0(S.blogGoal), goalNote: `${n0(S.tg.blogPostsMo)} / mo`, st: S.blogLoaded ? vs(blogPace, S.blogGoal) : "wait",
        pace: blogPace && t.gDays > t.days ? `on pace for ${n0(blogPace)}` : null,
        note: S.blogLoaded ? (S.posts.length ? `new /resources posts: ${S.posts.slice(0, 3).map((x) => x.path.replace(/^\/resources\//, "")).join(", ")}${S.posts.length > 3 ? "…" : ""}`
          : `no new /resources posts · last one first seen ${S.lastPost ? S.lastPost.d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "—"}`) : "needs the GA4 or GSC tabs" },
    ];
    const pill = { good: ["On pace", T.good], warn: ["Close", T.warn], bad: ["Behind", T.bad], wait: ["Waiting on data", T.faint], info: ["Tracked · no goal", T.faint] };
    const goals = rows.filter((x) => x.st !== "info"), on = goals.filter((x) => x.st === "good").length, wt = goals.filter((x) => x.st === "wait").length;
    const th = "text-[10.5px] uppercase tracking-wide font-semibold", td = "text-[12.5px]", thP = { padding: "8px 14px" }, tdP = { padding: "9px 14px", verticalAlign: "top" };
    return (<>
      <tr onClick={() => setOpen((o) => !o)} style={{ cursor: "pointer", background: T.accentSoft }}>
        <td className="py-1.5 px-2 text-[12.5px]" style={{ ...bd, paddingLeft: 26, whiteSpace: "nowrap", color: T.accent, fontWeight: 600 }}>
          <span style={{ display: "inline-block", width: 12, transform: open ? "rotate(90deg)" : "none", transition: "transform .15s" }}>›</span> SEO targets
          <div className="text-[10.5px]" style={{ color: T.faint, fontWeight: 400, paddingLeft: 12 }}>Marketing Metrics C13 · goals for {t.gLabel}{t.qShifted || t.gShifted ? <div style={{ color: T.warn }}>Nothing yet for this period (Search Console runs ~2 days behind, GA4 ~1): {t.qShifted ? <>Search Console shows {t.qShown}</> : null}{t.qShifted && t.gShifted ? ", " : null}{t.gShifted ? <>GA4 shows {t.gShown}</> : null}</div> : null}</div></td>
        <td colSpan={cols - 1} className="py-1.5 px-2 text-[12.5px] text-right" style={{ ...bd, ...tn, color: T.sub }}>
          <b style={{ color: on === goals.length - wt && on ? T.good : T.ink }}>{on} of {goals.length}</b> goals on pace{wt ? ` · ${wt} waiting on data` : ""}</td>
      </tr>
      {open && (<tr><td colSpan={cols} className="px-2 py-3" style={{ ...bd, paddingLeft: 26, background: T.zebra }}>
        {(() => { const by = (k) => rows.find((x) => x.k === k);
          // One table: every indented line adds up to (or is a slice of) the bold number above it.
          const nb = by("Non-branded clicks"), sc = by("CTR on seller searches"), wl = by("Website → lead (site-wide)"), tp = by("Town pages (/areas-we-serve)"), bp = by("Blog posts");
          const qC = t.qLoaded ? S.qClicks : null, hidden = G && qC != null ? Math.max(0, G.clicks - qC) : null;
          const endLbl = t.gLabel.split("–").pop().trim();
          const Status = ({ x }) => { if (!x) return <span style={{ color: T.faint }}>no goal</span>; const [lbl, c] = pill[x.st];
            return (<span className="text-[11.5px] font-semibold" style={{ color: c, whiteSpace: "nowrap" }}><span style={{ width: 7, height: 7, borderRadius: 9, background: c, display: "inline-block", marginRight: 6 }} />{lbl}</span>); };
          const L = [
            { top: true, k: "Clicks", v: G ? n0(G.clicks) : "—", note: "every click to lvghomes.com from Google Search" },
            { k: "Branded searches", v: t.qLoaded ? n0(S.brandClicks) : "—", note: "the search named Leverage, LVG or the team" },
            { k: "Non-branded searches", gk: "Non-branded clicks", v: nb.v, goal: G ? String(Math.round(S.nbGoal)) : null, x: nb, extra: nb.pace ? nb.pace.replace(/on pace for ([\d.,]+)/, (m, n) => `on pace for ${Math.round(parseFloat(n.replace(/,/g, "")))} by ${endLbl}`) : null, note: "the search didn't name us: these are the ones SEO brings in" },
            { k: "Search words hidden by Google", v: hidden == null ? "—" : n0(hidden), note: "Google keeps rare searches private, so these clicks can't be split into branded or not" },
            { top: true, k: "Impressions", v: G ? n0(G.imp) : "—", note: "times lvghomes.com showed up in Google results" },
            { top: true, k: "CTR (all searches)", v: G ? pc(G.ctr) : "—", note: G ? `${n0(G.clicks)} clicks ÷ ${n0(G.imp)} impressions` : "clicks ÷ impressions" },
            { k: "CTR on seller searches only", gk: "CTR on seller searches", v: sc.v, goal: pcT(S.tg.sellerCtr), x: sc, note: t.qLoaded ? `${n0(S.sellClicks)} ${S.sellClicks === 1 ? "click" : "clicks"} ÷ ${n0(S.sellImp)} impressions on "sell my house / we buy houses / cash buyers" searches` : sc.note },
            { top: true, k: "Avg position", v: G ? pos(G.pos) : "—", note: "where we rank on average · lower is better · page 1 = 1–10" },
            { top: true, k: "Website → lead", gk: "Website → lead (site-wide)", v: wl.v, goal: pcT(S.tg.siteConv), x: wl, note: t.pLoaded ? `${n0(S.webLeads)} Salesforce website leads ÷ ${n0(S.sessions)} website visits (GA4)` : wl.note },
            { k: "Town pages (/areas-we-serve)", gk: "Website → lead (town pages)", v: "—", goal: seoTownLabel(S.tg), x: tp, note: `${n0(S.town)} visits · waiting on leads tied to the page they came from (GA4 lead event, live Dec 16)` },
            { top: true, k: "Blog posts", v: bp.v, goal: S.blogLoaded ? String(Math.round(S.blogGoal)) : null, x: bp, note: bp.note },
          ];
          const thS = { padding: "7px 12px", fontSize: 10.5, textTransform: "uppercase", letterSpacing: ".04em", color: T.faint, fontWeight: 600, borderBottom: `1px solid ${T.border}`, textAlign: "left", whiteSpace: "nowrap" };
          const tdS = (top) => ({ padding: top ? "9px 12px" : "6px 12px", borderBottom: `1px solid ${T.border}`, verticalAlign: "top", fontSize: top ? 13 : 12.5 });
          return (<div className="rounded-xl overflow-x-auto lh-frozen" style={{ background: T.card, border: `1px solid ${T.border}` }}>
            <table className="w-full" style={{ borderCollapse: "collapse", minWidth: 760 }}>
              <thead><tr><th style={thS}>Metric</th><th style={{ ...thS, textAlign: "right" }}>{t.gLabel}</th><th style={{ ...thS, textAlign: "right" }}>Goal</th><th style={thS}>Status</th><th style={thS}>What it means</th></tr></thead>
              <tbody>{(showAll ? L : L.filter((r) => r.x).map((r) => ({ ...r, top: true, k: r.gk || r.k }))).map((r) => (<tr key={r.k} style={{ background: r.top ? T.zebra : "transparent" }}>
                <td style={{ ...tdS(r.top), color: r.top ? T.ink : T.sub, fontWeight: r.top ? 700 : 400, paddingLeft: r.top ? 12 : 30, whiteSpace: "nowrap" }}>{r.top ? "" : "↳ "}{r.k}</td>
                <td style={{ ...tdS(r.top), ...tn, textAlign: "right", color: r.v === "—" ? T.faint : T.ink, fontWeight: r.top ? 700 : 600 }}>{r.v}</td>
                <td style={{ ...tdS(r.top), ...tn, textAlign: "right", color: r.goal ? T.ink : T.faint }}>{r.goal || "—"}</td>
                <td style={tdS(r.top)}><Status x={r.x} />{r.extra ? <div className="text-[10.5px]" style={{ color: T.faint }}>{r.extra}</div> : null}</td>
                <td className="text-[11.5px] leading-snug" style={{ ...tdS(r.top), color: r.x && r.x.st === "wait" ? T.warn : T.faint, fontSize: 11.5 }}>{r.note}</td></tr>))}
                <tr onClick={() => setShowAll((v) => !v)} style={{ cursor: "pointer" }}><td colSpan={5} className="text-[11.5px]" style={{ padding: "8px 12px", color: T.accent, fontWeight: 600, userSelect: "none" }}>
                  <span style={{ display: "inline-block", width: 12, transform: showAll ? "rotate(90deg)" : "none", transition: "transform .15s" }}>›</span>{" "}
                  {showAll ? "Show goals only" : `Show all search details (${L.filter((r) => !r.x).length} tracked metrics with no goal: clicks, impressions, CTR, avg position…)`}</td></tr></tbody></table></div>); })()}
        <div className="text-[11px] mt-2 leading-relaxed" style={{ color: T.faint }}>Indented lines are part of the bold line above them: branded + non-branded + hidden = all clicks. C13 has no target for clicks, impressions, CTR (all searches) or avg position. Goals cover the whole period ({t.gLabel}); count goals (non-branded clicks, blog posts) are judged on pace, so a partial month isn't marked behind. <b>On pace</b> = at or above goal · <b>Close</b> = within 30% · <b>Behind</b> = further off. Sources: Search Console totals and by query ("GSC: lvghomes.com", "GSC: Queries"; data through {t.qLast ? t.qLast.toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "—"}), GA4 visits ("GA4: Landing pages"), and Salesforce website leads ({n0(S.seoTagged)} of {n0(S.webLeads)} this period tagged SEO; new website leads stay untagged until the website Zap sets PPC or SEO).</div>
      </td></tr>)}
    </>);
  }
  const waiting = items.filter((x) => x.st === "wait").length;
  return (<>
    <tr onClick={() => setOpen((o) => !o)} style={{ cursor: "pointer", background: T.accentSoft }}>
      <td className="py-1.5 px-2 text-[12.5px]" style={{ ...bd, paddingLeft: 26, whiteSpace: "nowrap", color: T.accent, fontWeight: 600 }}>
        <span style={{ display: "inline-block", width: 12, transform: open ? "rotate(90deg)" : "none", transition: "transform .15s" }}>›</span> {kind === "seo" ? "SEO targets" : "PPC targets"}
        <div className="text-[10.5px]" style={{ color: T.faint, fontWeight: 400, paddingLeft: 12 }}>Marketing Metrics {kind === "seo" ? "C13" : "C14"} · goals for {t.gLabel}{(kind === "seo" && t.qShifted) || t.gShifted ? <div style={{ color: T.warn }}>Nothing yet for this period (Search Console runs ~2 days behind, GA4 ~1): {kind === "seo" && t.qShifted ? <>Search Console shows {t.qShown}</> : null}{kind === "seo" && t.qShifted && t.gShifted ? ", " : null}{t.gShifted ? <>GA4 shows {t.gShown}</> : null}</div> : null}</div></td>
      <td colSpan={cols - 1} className="py-1.5 px-2 text-[12.5px] text-right" style={{ ...bd, ...tn, color: T.sub }}>
        {items.filter((x) => x.st !== "wait").length} of {items.length} tracked{waiting ? ` · ${waiting} waiting on a data source` : ""}{kind === "ppc" ? ` · launch ${PPC_TARGETS.launch}` : ""}</td>
    </tr>
    {open && (<tr><td colSpan={cols} className="px-2 py-3" style={{ ...bd, paddingLeft: 26, background: T.zebra }}>
      <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))" }}>
        {items.map((x) => (<div key={x.k} className="rounded-xl p-3" style={{ background: T.card, border: `1px solid ${T.border}`, borderLeft: `4px solid ${col(x.st)}` }}>
          <div className="text-[10.5px] uppercase tracking-wide" style={{ color: T.faint }}>{x.k}</div>
          <div className="flex items-baseline gap-2"><span className="text-[19px] font-bold" style={{ color: x.st === "wait" ? T.faint : T.ink, ...tn }}>{x.v}</span>
            {x.goal ? <span className="text-[11.5px]" style={{ color: T.sub }}>goal {x.goal}</span> : null}</div>
          <div className="text-[11px] mt-0.5 leading-snug" style={{ color: x.st === "wait" ? T.warn : T.faint }}>{x.note}</div></div>))}
      </div>
      <div className="text-[11px] mt-2 leading-relaxed" style={{ color: T.faint }}>{kind === "seo"
        ? <>Sources: Search Console by query ("GSC: Queries"; it hides rare searches, so totals run a little below Google search above; data through {t.qLast ? t.qLast.toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "—"}), GA4 sessions ("GA4: Landing pages"), and Salesforce leads with Lead Source Website. Every website lead is tagged SEO today (the Zap hard-codes it): {n0(S.seoTagged)} of {n0(S.webLeads)} this period. Goals cover the whole period, like the rows above; values are to date.</>
        : <>Sources: GA4 google / cpc sessions ("GA4: Landing pages"), Google Ads clicks, impressions and cost through GA4 ("GA4: Google Ads", Google Ads linked Dec 15; no backfill before that), and Salesforce leads with Lead Source Detail PPC. Goals cover the whole period, like the rows above; values are to date.</>}</div>
    </td></tr>)}
  </>);
}
// Email KPIs: industry-standard targets for real estate email (2026 benchmarks: Luxury Presence; Moosend real estate
// 31% open / 2.1% click / 0.36% bounce / 0.15% unsubscribe; GetResponse real estate 42.7% open / 3.5% click / 0.17% unsubscribe;
// Gmail and Yahoo bulk-sender rules: spam complaints under 0.1%, never 0.3%). Opens, clicks, bounces, unsubscribes and spam
// complaints live in SendGrid / MassMailer, not in Salesforce, so those columns wait on that data. Sent, records, emails per
// record and came-back rate are from the Email Sends tab (emailChannels).
const EMAIL_KPI_TARGETS = [["open", "Open rate", "30%+", "real estate 31–43%"], ["click", "Click rate", "2.5%+", "real estate 2.1–3.5%"],
  ["bounce", "Bounce rate", "under 2%", "real estate 0.4–4.9%"], ["unsub", "Unsubscribes", "under 0.5%", "real estate 0.15–0.17%"],
  ["spam", "Spam complaints", "under 0.1%", "Gmail / Yahoo limit 0.3%"]];
// Email opens and replies by email type, from Salesforce email records (EmailMessage). Buyer blasts (dispositions@), internal
// notices ("Opportunity …", weekly digests) and system senders are left out. Open rate counts tracked emails only. Reply =
// an incoming email whose ReplyTo is one of these emails. Salesforce never marks these bounced, so bounces aren't shown.
const EMAIL_TYPES = [["nurture", "Nurture emails (2027 schedule)"], ["seller", "Seller campaigns (MassMailer)"], ["appt", "Appointment confirmations & reminders"], ["rep", "Rep emails to sellers"]];
const emailTypeOf = (r) => { const f = String(r.from ?? "").toLowerCase(), s = String(r.subject ?? "");
  if (/^dispositions@/.test(f) || /\.system$/.test(f)) return null;
  if (/^(opportunity\b|weekly active opps digest)/i.test(s.replace(/^(massmailer email:|email:)\s*/i, ""))) return null;
  if (/cell:\s*\(862\)\s*430-2877/i.test(s)) return "nurture";
  if (/appointment (confirmed|today|tomorrow)|reminder: appointment/i.test(s)) return "appt";
  if (/@a\.lvghomes\.com$/.test(f)) return "seller";
  return /@(lvghomes|leveragecompanies)\.com$/.test(f) ? "rep" : null; };
const yes = (v) => /^(true|1|yes)$/i.test(String(v ?? "").trim());
function emailTracking(store, range) {
  const rows = store.email_msgs || [], byId = new Map(), out = {}; let first = null;
  EMAIL_TYPES.forEach(([k]) => { out[k] = { sent: 0, tracked: 0, opened: 0, replied: 0 }; });
  const inR = (v) => { const t = parseDateTime(v); if (!t) return false; if (!first || t < first) first = t; if (!range) return true; const d = new Date(t.getFullYear(), t.getMonth(), t.getDate()); return d >= range.start && d <= range.end; };
  rows.forEach((r) => { if (yes(r.incoming)) return; const k = emailTypeOf(r); if (!k || !inR(r.created)) return;
    const b = out[k]; b.sent++; if (yes(r.tracked)) { b.tracked++; if (yes(r.opened) || String(r.firstOpened ?? "").trim()) b.opened++; } byId.set(String(r.id ?? "").trim(), k); });
  const seen = new Set(); rows.forEach((r) => { if (!yes(r.incoming)) return; const p = String(r.replyTo ?? "").trim(), k = byId.get(p); if (!k || seen.has(p)) return; seen.add(p); out[k].replied++; });
  return { loaded: rows.length > 0, first, out };
}
function EmailKpis({ email, track }) {
  const th = { padding: "7px 8px", fontSize: 10.5, textTransform: "uppercase", letterSpacing: ".04em", color: T.faint, fontWeight: 600, borderBottom: `1px solid ${T.border}`, textAlign: "right", whiteSpace: "nowrap", verticalAlign: "bottom" };
  const td = { padding: "7px 8px", fontSize: 12.5, borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums", textAlign: "right" };
  const rows = [["Emails (Growth)", email.growth], ["Emails (Life Cycle Opportunities)", email.lco], ["Email (Life Cycle Leads)", email.lcl]];
  return (<div className="mt-5">
    <div className="text-[12px] font-semibold mb-2" style={{ color: T.sub }}>Email KPIs vs industry standard (real estate)</div>
    <div style={{ overflowX: "auto" }}><table className="w-full" style={{ borderCollapse: "collapse", minWidth: 980 }}>
      <thead><tr><th style={{ ...th, textAlign: "left" }}>Campaign</th><th style={th}>Sent</th><th style={th}>Records</th><th style={th}>Emails / record</th><th style={th}>Came back</th>
        {EMAIL_KPI_TARGETS.map(([k, l, goal, bench]) => (<th key={k} style={th}>{l}<div style={{ color: T.bad, fontSize: 11, textTransform: "none", letterSpacing: 0 }}>goal {goal}</div>
          <div style={{ fontWeight: 400, textTransform: "none", letterSpacing: 0 }}>{bench}</div></th>))}</tr></thead>
      <tbody>{rows.map(([l, e]) => (<tr key={l} style={{ color: T.ink }}>
        <td style={{ ...td, textAlign: "left", fontWeight: 600 }}>{l}</td><td style={td}>{(e.sent || 0).toLocaleString()}</td><td style={td}>{(e.records || 0).toLocaleString()}</td>
        <td style={td}>{e.records ? (e.sent / e.records).toFixed(1) : "—"}</td><td style={td}>{e.rate != null ? `${(e.rate * 100).toFixed(1)}%` : "—"}</td>
        {EMAIL_KPI_TARGETS.map(([k]) => <td key={k} style={{ ...td, color: T.faint }} title={k === "open" ? "See open rate by email type below" : "In SendGrid only (Ryan's email dashboard)"}>{k === "open" ? "below" : "SendGrid"}</td>)}</tr>))}</tbody></table></div>
    {track && track.loaded ? (<div className="mt-4" style={{ overflowX: "auto" }}><div className="text-[12px] font-semibold mb-2" style={{ color: T.sub }}>Opens by email type (Salesforce email tracking)</div>
      <table className="w-full" style={{ borderCollapse: "collapse", minWidth: 760 }}>
      <thead><tr><th style={{ ...th, textAlign: "left" }}>Email type</th><th style={th}>Sent</th><th style={th}>Tracked</th><th style={th}>Opened</th>
        <th style={th}>Open rate<div style={{ color: T.bad, fontSize: 11, textTransform: "none", letterSpacing: 0 }}>goal 30%+</div></th></tr></thead>
      <tbody>{EMAIL_TYPES.map(([k, l]) => { const b = track.out[k], or = b.tracked ? b.opened / b.tracked : null, oc = or == null ? T.faint : or >= 0.3 ? T.good : or >= 0.21 ? T.warn : T.bad;
        return (<tr key={k} style={{ color: T.ink }}><td style={{ ...td, textAlign: "left", fontWeight: 600 }}>{l}</td><td style={td}>{b.sent.toLocaleString()}</td><td style={td}>{b.tracked.toLocaleString()}</td>
          <td style={td}>{b.opened.toLocaleString()}</td><td style={{ ...td, fontWeight: 700, color: oc }}>{or == null ? "—" : `${(or * 100).toFixed(1)}%`}</td>
</tr>); })}</tbody></table>
      <div className="text-[11px] mt-1" style={{ color: T.faint }}>From Salesforce email records{track.first ? ` (from ${track.first.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })})` : ""}. Nurture = the 2027 nurture emails (subject ends with the (862) 430-2877 cell); seller campaigns = other MassMailer emails from @a.lvghomes.com; buyer blasts and internal notices are left out. Open rate counts tracked emails only. Clicks, bounces, unsubscribes, spam and delivery by mailbox provider are in SendGrid (Ryan's Leverage Homes seller email nurture dashboard).</div></div>)
      : <div className="text-[11px] mt-2" style={{ color: T.faint }}>Open and reply rates by email type wait on the "Email Messages" tab in Homes Dashboard PT1 (Email Tracking). If it exists, set that sheet to Anyone with the link → Viewer.</div>}
    <div className="text-[11px] mt-2 leading-relaxed" style={{ color: T.faint }}>Goals are 2026 industry standards for real estate email: open rate 30%+ (Apple Mail Privacy Protection inflates opens, so judge clicks and replies first), click rate 2.5%+, bounces under 2%, unsubscribes under 0.5%, spam complaints under 0.1% (Gmail and Yahoo block bulk senders above 0.3%). Open rates come from Salesforce email tracking (table below); clicks, bounces, unsubscribes and spam complaints are in SendGrid (Ryan's email dashboard) and aren't connected to this dashboard yet. Came back = emailed records that later called or texted a cadence line or were reactivated. Nurture emails (LH nurture send schedule 2027) go out in daily batches from Dec 28: 250 a weekday, 600 the week of Jan 11, 1,200 the week of Jan 19, 2,000 the week of Jan 25, 3,000 from Feb 1, each step only if SendGrid shows no Yahoo deferrals.</div>
  </div>);
}
// Marketing › Contact rate by lead source: of the leads created in the period (every Lead Source), the share that has had
// at least one smrtPhone call of 1+ minute where someone answered (Call Status not No Answer / voicemail / skip / spam /
// wrong number, and not blank), on the lead or on the opportunity it converted into — at any time, as on Tier One.
const CONTACT_NOT_TALK = /^(no answer|no answer\/spam|voicemail|voice mail|left voicemail|skip|wrong number)$/i;
// r152 (Dec 31): industry-standard contact rate. Contacted = an answered 1+ minute call (above) OR the lead texted back
// (Incoming Sms in the Cadence Replies tab, not a STOP-type opt-out), within the chosen window of the lead being created.
// A conversation before the lead was created (Call Center / Texting leads are made after the first talk) counts as contacted.
const CONTACT_INBOUND = /^(pay per lead|website|direct mail( campaign)?|referral)$/i;
const CONTACT_BENCH = 0.8; // Property Leads' healthy connection rate is 80–85%; below 70% = investigate
function contactBySource(store, range, winDays = 7) {
  // r144: one computation for every lead source. First answered 1+ minute call per record, from both call feeds:
  // "All Talks 1min" (Calls workbook) and "Tier 1 Talks" (Leads workbook), keyed by 15-char Salesforce ID.
  const first = new Map(), note = (k, t) => { k = sfId15(k); if (k && t && (!first.has(k) || t < first.get(k))) first.set(k, t); };
  const talks = store.all_talks || [], t1 = store.t1_talks || [];
  talks.forEach((c) => { if (!(num(c.dur) >= 60)) return; const st = String(c.status ?? "").trim(); if (!st || CONTACT_NOT_TALK.test(st)) return;
    const t = parseDateTime(c.created); [c.lead, c.opp].forEach((k) => note(k, t)); });
  t1.forEach((c) => { if (!(num(c.dur) >= 60)) return; const st = String(c.dispo ?? "").trim(); if (!st || CONTACT_NOT_TALK.test(st)) return;
    const t = t1Ts(c.created); [c.who, c.what].forEach((k) => note(k, t)); });
  // exact created time / converted opp where the Tier 1 tab has it; otherwise the lead's created day
  // text replies: the lead / opp texted a cadence line (opt-outs like STOP don't count)
  const firstTx = new Map(), noteTx = (k, t) => { k = sfId15(k); if (k && t && (!firstTx.has(k) || t < firstTx.get(k))) firstTx.set(k, t); };
  (store.cadence_replies || []).forEach((r) => { if (!/sms|text/i.test(String(r.subject ?? ""))) return; if (CADENCE_OPT_OUT.test(String(r.body ?? "").trim())) return;
    const raw = String(r.sentAt || r.date || ""), t = /^\d{4}-\d\d-\d\dT/.test(raw) ? new Date(raw.replace(/\+0000$/, "Z")) : parseDateTime(raw); if (!t || isNaN(t)) return; [r.whoId, r.whatId].forEach((k) => noteTx(k, t)); });
  (store.lead_texts || []).forEach((r) => { if (CADENCE_OPT_OUT.test(String(r.body ?? "").trim())) return; noteTx(r.lead, parseDateTime(r.created)); });
  const t1c = new Map(); (store.tier1_leads || []).forEach((r) => { const id = sfId15(r.id); if (id) t1c.set(id, { ts: t1Ts(r.created), opp: sfId15(r.convOpp) }); });
  const l2o = leadOppMap(store), by = new Map(), seen = new Set();
  const blank = (src) => ({ src, leads: 0, talked: 0, sameDay: 0, d7: 0, d30: 0, d30p: 0, before: 0, gaps: [], hit: 0, byCall: 0, byText: 0, inbound: CONTACT_INBOUND.test(src) });
  const tot = blank("All lead sources"), inb = blank("Inbound sources"), outb = blank("Outbound sources"); inb.inbound = true; let tooNew = 0;
  (store.leads || []).forEach((r) => { const id = sfId15(r.leadId); if (!id || seen.has(id)) return;
    const d = parseDate(r.date); if (!d || (range && (d < range.start || d > range.end))) return; seen.add(id);
    const x = t1c.get(id), created = (x && x.ts) || d, o = sfId15(r.oppId) || l2o.get(id) || (x && x.opp) || "";
    if (winDays != null && (Date.now() - created) / 86400000 < winDays) { tooNew++; return; } // hasn't had the full window yet
    const src = srcLabel(r.source), b = by.get(src) || blank(src); by.set(src, b);
    let f = first.get(id) || null; const fo = o && first.get(o); if (fo && (!f || fo < f)) f = fo;
    let tx = firstTx.get(id) || null; const txo = o && firstTx.get(o); if (txo && (!tx || txo < tx)) tx = txo;
    const inWin = (t) => !!t && (t < created || winDays == null || (t - created) / 86400000 <= winDays);
    const cOk = inWin(f), tOk = inWin(tx), hit = cOk || tOk, fc = [f, tx].filter(Boolean).sort((a, z) => a - z)[0] || null;
    [b, tot, CONTACT_INBOUND.test(src) ? inb : outb].forEach((q) => { q.leads++; if (hit) { q.hit++; if (cOk) q.byCall++; else q.byText++; }
      if (!fc) return; q.talked++; const g = (fc - created) / 86400000;
      if (g < 0) q.before++; else { q.gaps.push(g); if (g < 1) q.sameDay++; else if (g <= 7) q.d7++; else if (g <= 30) q.d30++; else q.d30p++; } }); });
  const med = (a) => { if (!a.length) return null; const z = [...a].sort((p, q) => p - q), h = Math.floor(z.length / 2); return z.length % 2 ? z[h] : (z[h - 1] + z[h]) / 2; };
  const rows = [...by.values()].sort((a, b) => b.inbound - a.inbound || b.leads - a.leads); [tot, inb, outb, ...rows].forEach((q) => { q.median = med(q.gaps); });
  return { loaded: talks.length > 0 || t1.length > 0, calls: talks.length + t1.length, texts: firstTx.size, textsLoaded: (store.lead_texts || []).length > 0, tooNew, tot, inb, outb, rows };
}
// r146 (Jared, Dec 31): Marketing › Contact rate by person.
//  VP: opps with an appointment assigned to the VP whose start is in the period (and has passed); talked = that VP had a 1+ minute
//      answered call on the opp at any time in the period (before or after the appointment).
//  AM: leads the AM claimed in the period (Leads Claimed tabs: owner changed to the AM); talked = that AM had a 1+ minute answered
//      call on the lead, or on the opp it converted into, after the claim.
// Calls: "Opp Calls 1min Contact Rate" and "Lead Calls 1min Contact Rate" (Assigned = who made the call).
function postApptContact(store, range) {
  const appts = store.appt_contact || [], oc = store.opp_calls || [], lc = store.lead_calls || [], claims = store.leads_claimed || [];
  const now = new Date(), key = (n) => String(n ?? "").trim().toLowerCase();
  const rs = range ? range.start : new Date(0), re = range ? new Date(range.end.getFullYear(), range.end.getMonth(), range.end.getDate() + 1) : now;
  const byRec = new Map();
  const load = (rows, f) => rows.forEach((c) => { if (!(num(c.dur) >= 60)) return;
    const st = String(c.status ?? "").trim(), dp = String(c.dispo ?? "").trim();
    if (CONTACT_NOT_TALK.test(st) || CONTACT_NOT_TALK.test(dp) || /^(no-answer|busy|failed|missed)$/i.test(st)) return;
    const r = sfId15(c[f]), t = parseDateTime(c.created), who = key(c.rep); if (!r || !t || !who) return;
    if (!byRec.has(r)) byRec.set(r, []); byRec.get(r).push({ who, t }); });
  load(oc, "opp"); load(lc, "lead");
  const blank = (name) => ({ name, n: 0, hit: 0, convos: 0, gaps: [] });
  const tot = { am: blank("All Acquisition Managers"), vp: blank("All VPs") }, am = new Map(), vp = new Map();
  const add = (m, t, name, hit, convos, gap) => { const nm = String(name ?? "").trim() || "(none)", b = m.get(nm) || blank(nm); m.set(nm, b);
    [b, t].forEach((q) => { q.n++; q.convos += convos; if (hit) { q.hit++; if (gap != null) q.gaps.push(gap); } }); };
  // VP: unique VP|opp with an appointment in the period that has passed
  const vpOpps = new Map();
  appts.forEach((r) => { const start = parseDateTime(r.start), o = sfId15(r.opp), v = String(r.vp ?? "").trim(); if (!start || !o || start > now) return;
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate()); if (range && (day < range.start || day > range.end)) return;
    const k = `${key(v)}|${o}`; if (!vpOpps.has(k)) vpOpps.set(k, { v, o }); });
  vpOpps.forEach(({ v, o }) => { const k = key(v); const calls = (byRec.get(o) || []).filter((c) => k && c.who === k && c.t >= rs && c.t < re);
    add(vp, tot.vp, v, calls.length > 0, calls.length, null); });
  // AM: unique AM|lead claimed in the period (earliest claim in the period)
  const l2o = leadOppMap(store), amLeads = new Map();
  claims.forEach((r) => { const t = parseDateTime(r.claimedAt), l = sfId15(r.leadId), a = String(r.rep ?? "").trim(); if (!t || !l || !a || t < rs || t >= re) return;
    const k = `${key(a)}|${l}`, x = amLeads.get(k); if (!x || t < x.t) amLeads.set(k, { a, l, t }); });
  amLeads.forEach(({ a, l, t }) => { const k = key(a), o = l2o.get(l);
    const calls = [...(byRec.get(l) || []), ...(o ? byRec.get(o) || [] : [])].filter((c) => c.who === k && c.t >= t);
    const first = calls.length ? Math.min(...calls.map((c) => c.t - t)) / 3600000 : null;
    add(am, tot.am, a, calls.length > 0, calls.length, first); });
  // David (Dec 30): % of leads created in the period that an Acquisition Manager talked to (1+ min, on the lead or its converted opp)
  // after the lead was created. AMs = everyone who is an opp's Acquisition Manager on an appointment in these reports, minus the VPs (people assigned appointments more often than they are the opp's AM). Not Tier 1 / ISA.
  const asVp = new Map(), asAm = new Map(), bump = (m, k) => k && m.set(k, (m.get(k) || 0) + 1);
  appts.forEach((r) => { bump(asVp, key(r.vp)); bump(asAm, key(r.am)); });
  const amSet = new Set([...asAm.keys()].filter((k) => (asAm.get(k) || 0) >= (asVp.get(k) || 0))); // VP = assigned appointments more often than being the opp's AM
  const t1c = new Map(); (store.tier1_leads || []).forEach((r) => { const id = sfId15(r.id); if (id) t1c.set(id, t1Ts(r.created)); });
  const created = { n: 0, hit: 0, gaps: [], by: new Map() }, seenL = new Set();
  (store.leads || []).forEach((r) => { const l = sfId15(r.leadId); if (!l || seenL.has(l)) return; const d = parseDate(r.date);
    if (!d || (range && (d < range.start || d > range.end))) return; seenL.add(l); created.n++;
    const c0 = t1c.get(l) || d, o = sfId15(r.oppId) || l2o.get(l) || "";
    let first = null; [...(byRec.get(l) || []), ...(o ? byRec.get(o) || [] : [])].forEach((c) => { if (amSet.has(c.who) && c.t >= c0 && (!first || c.t < first.t)) first = c; });
    if (first) { created.hit++; created.gaps.push((first.t - c0) / 3600000); created.by.set(first.who, (created.by.get(first.who) || 0) + 1); } });
  const med = (a) => { if (!a.length) return null; const z = [...a].sort((p, q) => p - q), h = Math.floor(z.length / 2); return z.length % 2 ? z[h] : (z[h - 1] + z[h]) / 2; };
  const fin = (m) => [...m.values()].map((b) => ({ ...b, median: med(b.gaps) })).sort((x, y) => (x.name === "(none)") - (y.name === "(none)") || y.n - x.n);
  tot.am.median = med(tot.am.gaps); tot.vp.median = null;
  const names = new Map(); [...claims.map((r) => r.rep), ...appts.map((r) => r.am)].forEach((n) => { const k = key(n); if (k && !names.has(k)) names.set(k, String(n).trim()); });
  created.median = med(created.gaps); created.rows = [...created.by.entries()].map(([k, v]) => ({ name: names.get(k) || k, n: v })).sort((a, b) => b.n - a.n);
  return { loaded: appts.length > 0 && oc.length > 0, leadsLoaded: lc.length > 0 && claims.length > 0, tot, am: fin(am), vp: fin(vp), created };
}
// Marketing › smrtDialer campaign activity: dials (every smrtDialer call), conversations (1+ minute) and talk time by campaign.
function dialerActivity(store, range) {
  const rows = store.dialer_activity || [], by = new Map(), tot = { dials: 0, convos: 0, secs: 0 }, days = new Set();
  let first = null;
  rows.forEach((r) => { const t = parseDateTime(r.created); if (!t) return; if (!first || t < first) first = t;
    const d = new Date(t.getFullYear(), t.getMonth(), t.getDate()); if (range && (d < range.start || d > range.end)) return;
    const c = String(r.campaign ?? "").trim() || "(no campaign)", b = by.get(c) || { campaign: c, dials: 0, convos: 0, secs: 0 }; by.set(c, b);
    const s = num(r.dur) || 0; b.dials++; b.secs += s; tot.dials++; tot.secs += s; if (s >= 60) { b.convos++; tot.convos++; }
    if (d.getDay() !== 0 && d.getDay() !== 6) days.add(d.getTime()); });
  return { loaded: rows.length > 0, first, tot, days: days.size, rows: [...by.values()].sort((a, b) => b.dials - a.dials) };
}
const CONTACT_GOAL = 0.95; // same 95% human-contact goal as Tier One, applied to every lead source
function ContactRatePanel({ store, range }) {
  const c = useMemo(() => contactBySource(store, range, null), [store, range]);
  const dz = useMemo(() => dialerActivity(store, range), [store, range]);
  const pa = useMemo(() => postApptContact(store, range), [store, range]);
  const [showAll, setShowAll] = useState(false);
  const pct = (a, b) => (b ? `${((a / b) * 100).toFixed(1)}%` : "—");
  const th = { padding: "8px 10px", fontSize: 10.5, textTransform: "uppercase", letterSpacing: ".04em", color: T.faint, fontWeight: 600, borderBottom: `1px solid ${T.border}`, textAlign: "right", whiteSpace: "nowrap" };
  const td = { padding: "8px 10px", fontSize: 12.5, borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums", textAlign: "right" };
  const col = (a, b) => { if (!b) return T.faint; const r = a / b; return r >= CONTACT_GOAL ? T.good : r >= CONTACT_GOAL * 0.7 ? T.warn : T.bad; };
  const bcol = (a, b) => { if (!b) return T.faint; const r = a / b; return r >= CONTACT_BENCH ? T.good : r >= 0.7 ? T.warn : T.bad; };
  const mins = (s) => `${Math.round(s / 60).toLocaleString()} min`;
  const more = (b) => Math.max(0, Math.ceil(CONTACT_GOAL * b.leads) - b.talked);
  const days = (d) => d == null ? "—" : d < 1 ? `${Math.max(1, Math.round(d * 24))} h` : `${d.toFixed(1)} days`;
  const dRows = showAll ? dz.rows : dz.rows.slice(0, 15);
  return (<>
    <Panel title="Lead contact rate by source — industry standard (answered call or text back)">
      {!c.loaded ? <div className="text-[13px]" style={{ color: T.sub }}>Waiting on the "All Talks 1min" tab in Homes Dashboard PT1 (Calls). If it exists, set the sheet to Anyone with the link → Viewer.</div> : (<>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
          {[["Inbound leads · seller reached out", c.inb, "benchmark 80–85%"], ["Outbound leads · created after a first talk", c.outb, "talk before creation counts"], ["All lead sources", c.tot, `${c.tot.leads ? Math.round((c.tot.byText / c.tot.leads) * 100) : 0}% reached by text only`]].map(([l, b, sub]) => (
            <div key={l} className="rounded-2xl p-4" style={{ background: T.card, border: `1px solid ${T.border}` }}>
              <div className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>{l}</div>
              <div className="flex items-baseline gap-2 mt-1"><span className="text-[28px] font-bold leading-tight" style={{ color: bcol(b.hit, b.leads), fontVariantNumeric: "tabular-nums" }}>{pct(b.hit, b.leads)}</span>
                <span className="text-[11px]" style={{ color: T.sub }}>{b.hit.toLocaleString()} of {b.leads.toLocaleString()} · {sub}</span></div></div>))}
        </div>
        <div className="overflow-x-auto lh-frozen"><table className="w-full" style={{ borderCollapse: "collapse", minWidth: 980 }}>
          <thead><tr><th style={{ ...th, textAlign: "left" }}>Lead source</th><th style={th}>Leads created</th><th style={th}>Contacted</th><th style={th}>Contact rate</th>
            <th style={th}>By call</th><th style={th}>By text only</th><th style={th}>Before lead created</th><th style={th}>Within 24 h</th><th style={th}>1–7 days</th><th style={th}>8–30 days</th><th style={th}>30+ days</th><th style={th}>Never</th><th style={th}>Median to first contact</th></tr></thead>
          <tbody>{[c.tot, c.inb, ...c.rows.filter((r) => r.inbound), c.outb, ...c.rows.filter((r) => !r.inbound)].map((b, i) => { const grp = b === c.tot || b === c.inb || b === c.outb;
            return (<tr key={b.src + i} style={{ color: T.ink, fontWeight: grp ? 700 : 400, background: grp ? T.zebra : "transparent" }}>
            <td style={{ ...td, textAlign: "left", paddingLeft: grp ? 10 : 22 }}>{b.src}{b === c.inb ? <span className="text-[10.5px] font-normal" style={{ color: T.faint }}> · PPL, Website, Direct Mail, Referral</span> : null}</td>
            <td style={td}>{b.leads.toLocaleString()}</td><td style={td}>{b.hit.toLocaleString()}</td>
            <td style={{ ...td, fontWeight: 700, color: bcol(b.hit, b.leads) }}>{pct(b.hit, b.leads)}</td>
            <td style={td}>{b.byCall.toLocaleString()}</td><td style={td}>{b.byText.toLocaleString()}</td><td style={td}>{b.before.toLocaleString()}</td>
            <td style={td}>{b.sameDay.toLocaleString()}</td><td style={td}>{b.d7.toLocaleString()}</td><td style={td}>{b.d30.toLocaleString()}</td><td style={td}>{b.d30p.toLocaleString()}</td>
            <td style={td}>{(b.leads - b.talked).toLocaleString()}</td><td style={td}>{days(b.median)}</td></tr>); })}</tbody></table></div>
        <div className="text-[11px] mt-2 leading-relaxed" style={{ color: T.faint }}>Leads created in the period, by Lead Source. <b>Contacted</b> = leads created in the Period that have had, at any time since, an answered smrtPhone call of 1+ minute by anyone (inbound or outbound, smrtDialer included; call status not No Answer, Voicemail, Skip, Spam or Wrong Number) or the lead texted back (a text to a cadence line, STOP-type opt-outs excluded), on the lead or the opportunity it converted into. A conversation before the lead was created counts: Call Center and Texting leads are created after the first talk, so their earlier call is the contact. Colors use the industry benchmark: Property Leads calls 80–85% connection healthy and below 70% a problem (green ≥ 80%, amber ≥ 70%). The time columns split every contacted lead by time from creation to first call or text, whatever the window. Recent leads have had less time to be reached; the time columns show how fast contact happened. Texts: every incoming text logged on the lead ("Lead Texts In Contact Rate" tab{c.textsLoaded ? "" : ", not loaded yet: only texts to cadence lines count until it is"}) and texts to cadence lines on its opportunity. Not counted: email replies (about 19 leads a quarter); spam / duplicate leads are still in the count (about 1.5%).</div></>)}
    </Panel>
    <Panel title="Contact rate by person — AM on claimed leads, VP on assigned opps (1+ minute conversations)">
      {!pa.loaded ? <div className="text-[13px]" style={{ color: T.sub }}>Waiting on the "Appts for Contact Rate", "Opp Calls 1min Contact Rate" and "Lead Calls 1min Contact Rate" tabs in Homes Dashboard PT1 (Calls).</div> : (<>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
          {[["Acquisition Managers · leads claimed", pa.tot.am, "leads claimed", `median ${days(pa.tot.am.median == null ? null : pa.tot.am.median / 24)} from claim to first talk`],
            ["VPs · opps assigned", pa.tot.vp, "opps with an appointment", `${pa.tot.vp.convos.toLocaleString()} 1+ min conversations`]].map(([l, b, unit, extra]) => (
            <div key={l} className="rounded-2xl p-4" style={{ background: T.card, border: `1px solid ${T.border}` }}>
              <div className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>{l}</div>
              <div className="flex items-baseline gap-2 mt-1"><span className="text-[28px] font-bold leading-tight" style={{ color: col(b.hit, b.n), fontVariantNumeric: "tabular-nums" }}>{pct(b.hit, b.n)}</span>
                <span className="text-[11px]" style={{ color: T.sub }}>{b.hit.toLocaleString()} of {b.n.toLocaleString()} {unit} · {extra}</span></div></div>))}
        </div>
        <div className="rounded-2xl p-4 mb-4" style={{ background: T.card, border: `1px solid ${T.border}` }}>
          <div className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>Leads created · talked to by an AM after creation</div>
          <div className="flex items-baseline gap-2 mt-1 flex-wrap"><span className="text-[28px] font-bold leading-tight" style={{ color: col(pa.created.hit, pa.created.n), fontVariantNumeric: "tabular-nums" }}>{pct(pa.created.hit, pa.created.n)}</span>
            <span className="text-[11px]" style={{ color: T.sub }}>{pa.created.hit.toLocaleString()} of {pa.created.n.toLocaleString()} leads created · median {days(pa.created.median == null ? null : pa.created.median / 24)} from creation to first AM talk</span></div>
          {pa.created.rows.length > 0 && <div className="text-[11px] mt-2" style={{ color: T.sub }}>First AM to talk: {pa.created.rows.map((r) => `${r.name} ${r.n.toLocaleString()}`).join(" · ")}</div>}
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {[["Acquisition Manager", "Leads claimed", "Talked after claim", pa.tot.am, pa.am, true], ["VP", "Opps assigned", "Talked in period", pa.tot.vp, pa.vp, false]].map(([l, nLbl, hLbl, t, rows, isAm]) => (
            <div key={l} className="overflow-x-auto lh-frozen"><table className="w-full" style={{ borderCollapse: "collapse", minWidth: 520 }}>
              <thead><tr><th style={{ ...th, textAlign: "left" }}>{l}</th><th style={th}>{nLbl}</th><th style={th}>{hLbl}</th><th style={th}>Contact rate</th><th style={th}>Not talked</th><th style={th}>1+ min convos</th>{isAm && <th style={th}>Median to talk</th>}</tr></thead>
              <tbody>{[t, ...rows].map((b, i) => (<tr key={b.name} style={{ color: T.ink, fontWeight: i === 0 ? 700 : 400, background: i === 0 ? T.zebra : "transparent" }}>
                <td style={{ ...td, textAlign: "left" }}>{b.name}</td><td style={td}>{b.n.toLocaleString()}</td><td style={td}>{b.hit.toLocaleString()}</td>
                <td style={{ ...td, fontWeight: 700, color: col(b.hit, b.n) }}>{pct(b.hit, b.n)}</td><td style={td}>{(b.n - b.hit).toLocaleString()}</td><td style={td}>{b.convos.toLocaleString()}</td>
                {isAm && <td style={td}>{days(b.median == null ? null : b.median / 24)}</td>}</tr>))}</tbody></table></div>))}
        </div>
        {!pa.leadsLoaded && <div className="text-[12px] mt-2" style={{ color: T.warn }}>Lead calls or Leads Claimed not loaded yet: the AM side only counts calls on converted opps.</div>}
        <div className="text-[11px] mt-2" style={{ color: T.faint }}>Leads created: every lead created in the period (any source); talked = an Acquisition Manager (anyone who is an opp's AM on an appointment, not the VPs) had a call of 1 minute or more on the lead, or on the opportunity it converted into, after the lead was created (Call Center and Texting from the exact created time, others from the created day). AM: leads whose owner changed to the AM in the period (Leads Claimed reports, one per AM); talked = that AM had a call of 1 minute or more on the lead, or on the opportunity it converted into, after the claim. VP: opportunities with a Consultation or Contract appointment assigned to the VP whose start is in the period and has passed; talked = that VP had a call of 1 minute or more on the opportunity at any time in the period. Calls count when their smrtPhone status or disposition isn't No Answer, Voicemail, Skip, Spam or Wrong Number. Data: Salesforce reports Appts for Contact Rate, Opp Calls 1min Contact Rate and Lead Calls 1min Contact Rate (last 180 days, hourly).</div></>)}
    </Panel>
    <Panel title="smrtDialer campaign activity">
      {!dz.loaded ? <div className="text-[13px]" style={{ color: T.sub }}>Waiting on the "smrtDialer Activity" tab in Homes Dashboard PT1 (Dialer). If it exists, set the sheet to Anyone with the link → Viewer.</div> : (<>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
          {[["Dials", dz.tot.dials.toLocaleString(), dz.days ? `${Math.round(dz.tot.dials / dz.days).toLocaleString()} a weekday` : ""], ["Conversations (1+ min)", dz.tot.convos.toLocaleString(), pct(dz.tot.convos, dz.tot.dials) + " of dials"],
            ["Talk time", mins(dz.tot.secs), dz.tot.convos ? `${(dz.tot.secs / 60 / Math.max(1, dz.tot.dials)).toFixed(1)} min per dial` : ""], ["Campaigns dialed", dz.rows.length.toLocaleString(), ""]].map(([l, v, sub]) => (
            <div key={l} className="rounded-2xl p-4" style={{ background: T.card, border: `1px solid ${T.border}` }}><div className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>{l}</div>
              <div className="text-[24px] font-bold leading-tight mt-1" style={{ color: T.ink, fontVariantNumeric: "tabular-nums" }}>{v}</div><div className="text-[11px]" style={{ color: T.sub }}>{sub}</div></div>))}</div>
        <div className="overflow-x-auto"><table className="w-full" style={{ borderCollapse: "collapse", minWidth: 620 }}>
          <thead><tr><th style={{ ...th, textAlign: "left" }}>Campaign</th><th style={th}>Dials</th><th style={th}>Conversations 1+ min</th><th style={th}>Conversation rate</th><th style={th}>Talk time</th></tr></thead>
          <tbody>{dRows.map((b) => (<tr key={b.campaign} style={{ color: T.ink }}><td style={{ ...td, textAlign: "left" }}>{b.campaign}</td><td style={td}>{b.dials.toLocaleString()}</td>
            <td style={td}>{b.convos.toLocaleString()}</td><td style={td}>{pct(b.convos, b.dials)}</td><td style={td}>{mins(b.secs)}</td></tr>))}</tbody></table></div>
        {dz.rows.length > 15 && <button onClick={() => setShowAll((v) => !v)} className="text-[12px] mt-2 font-medium" style={{ color: T.accent }}>{showAll ? "Show top 15" : `Show all ${dz.rows.length} campaigns`}</button>}
        <div className="text-[11px] mt-2" style={{ color: T.faint }}>Every smrtPhone call made from a smrtDialer campaign (smrtDialer Campaign Name on the smrtPhone Log), by the day it was made. Conversation = call of 1 minute or more (call length includes ring time). Data starts {dz.first ? dz.first.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "Dec 1, 2026"}.</div></>)}
    </Panel>
  </>);
}
// ── Marketing › Email tab (r141): Ryan's seller email nurture dashboard, rebuilt from MassMailer events ──
// Each email = one SendGrid Message ID; opens / clicks / unsubscribes (no Message ID) join it by Lead / Opp + template. An email counts as sent when it was
// processed, delivered when a delivered event exists (deferrals that later deliver count as delivered), and opened /
// clicked / bounced / unsubscribed when that event exists for it. Rates are per email sent. Internal warm-up and test
// templates are left out. Emails are dated by their first event in the period.
const MM_GROUPS = [["nurtureLeads", "Nurture: Leads", /^lh email nurture \| leads/i], ["nurtureOpps", "Nurture: Opps", /^lh email nurture \| opps/i],
  ["holiday", "Holiday Bonus 2026", /holiday bonus/i], ["contactAttempted", "Contact Attempted drip (leads)", /^contact attempted/i],
  ["followUp", "Contacted Needs Follow Up drip", /^contacted needs follow up/i], ["appt", "Appointment confirmations & reminders", /^appointment (confirmation|reminder)/i],
  ["other", "Other seller emails", /.*/]];
const MM_SKIP = /warmup|\(internal\)|^zz test|test/i;
const mmGroupOf = (t) => { t = String(t ?? "").trim(); if (!t || MM_SKIP.test(t)) return null; const g = MM_GROUPS.find(([, , re]) => re.test(t)); return g ? g[0] : "other"; };
const MM_TARGETS = { delivered: 0.95, open: 0.30, click: 0.025, bounce: 0.02, unsub: 0.005 };
function massMailerEmail(store, range) {
  const rows = store.mm_events || []; if (!rows.length) return { loaded: false };
  // Pass 1: emails = Message IDs (processed / delivered / deferred / bounce carry one). Pass 2: opens, clicks and
  // unsubscribes carry no Message ID: they join the email for the same Lead / Opp + template; those on Campaign
  // sends (record 701…, e.g. Holiday Bonus to leads) or with no match are counted as loose events on their template.
  const msgs = new Map(), byRT = new Map(), loose = []; let first = null;
  const prep = (r) => { const t = parseDateTime(r.created); if (!t) return null; if (!first || t < first) first = t;
    if (/^dispositions@/i.test(String(r.from ?? "").trim())) return null;
    const tpl = String(r.template ?? "").trim(), g = mmGroupOf(tpl); if (!g) return null;
    return { tpl, g, rec: sfId15(r.rec), msg: String(r.msg ?? "").trim(), ev: String(r.event ?? "").trim().toLowerCase(), day: new Date(t.getFullYear(), t.getMonth(), t.getDate()) }; };
  const P = rows.map(prep).filter(Boolean);
  P.forEach((x) => { if (!x.msg) return; const m = msgs.get(x.msg) || { id: x.msg, tpl: x.tpl, g: x.g, rec: x.rec, day: x.day, ev: new Set() };
    if (x.day < m.day) m.day = x.day; m.ev.add(x.ev); msgs.set(x.msg, m);
    if (x.rec && !x.rec.startsWith("701") && !byRT.has(`${x.rec}|${x.tpl}`)) byRT.set(`${x.rec}|${x.tpl}`, m); });
  P.forEach((x) => { if (x.msg) return; const m = x.rec && !x.rec.startsWith("701") ? byRT.get(`${x.rec}|${x.tpl}`) : null;
    if (m) m.ev.add(x.ev); else if (/^(open|click|unsubscribe|spamreport)$/.test(x.ev)) loose.push(x); });
  const inR = (d) => !range || (d >= range.start && d <= range.end);
  const blank = () => ({ sent: 0, delivered: 0, deferred: 0, open: 0, click: 0, bounce: 0, dropped: 0, unsub: 0, spam: 0, people: new Set() });
  const add = (b, m) => { const e = m.ev; b.sent++; if (m.rec && m.rec.startsWith("701")) b.people.add(`mail:${m.id}`); else if (m.rec) b.people.add(m.rec);
    if (e.has("delivered")) b.delivered++; if (e.has("deferred") && !e.has("delivered")) b.deferred++;
    if (e.has("open")) b.open++; if (e.has("click")) b.click++; if (e.has("bounce")) b.bounce++;
    if (e.has("dropped") || e.has("failure")) b.dropped++; if (e.has("unsubscribe")) b.unsub++; if (e.has("spamreport")) b.spam++; };
  const addLoose = (b, x) => { if (x.ev === "open") b.open++; else if (x.ev === "click") b.click++; else if (x.ev === "unsubscribe") b.unsub++; else if (x.ev === "spamreport") b.spam++; };
  const tot = blank(), byG = {}, byT = new Map(), byDay = new Map(), steps = new Map();
  MM_GROUPS.forEach(([k]) => { byG[k] = blank(); });
  const tB = (tpl, g) => { if (!byT.has(tpl)) byT.set(tpl, { tpl, g, ...blank() }); return byT.get(tpl); };
  const dB = (d) => { const k = d.getTime(); if (!byDay.has(k)) byDay.set(k, { day: d, ...blank() }); return byDay.get(k); };
  msgs.forEach((m) => { if (!inR(m.day)) return; if (!m.ev.has("processed") && !m.ev.has("delivered") && !m.ev.has("deferred") && !m.ev.has("bounce")) return;
    add(tot, m); add(byG[m.g], m); add(tB(m.tpl, m.g), m); add(dB(m.day), m);
    if (m.g === "nurtureLeads" || m.g === "nurtureOpps") { const st = (m.tpl.match(/(leads|opps)\s*(\d+)/i) || [])[2]; if (st) { const sk = `${m.g}|${st}`;
      if (!steps.has(sk)) steps.set(sk, { g: m.g, step: +st, people: new Set() }); if (m.rec) steps.get(sk).people.add(m.rec); } } });
  loose.forEach((x) => { if (!inR(x.day)) return; addLoose(tot, x); addLoose(byG[x.g], x); addLoose(tB(x.tpl, x.g), x); addLoose(dB(x.day), x); });
  return { loaded: true, first, tot, byG, byT: [...byT.values()].filter((b) => b.sent).sort((a, b) => b.sent - a.sent), byDay: [...byDay.values()].filter((b) => b.sent).sort((a, b) => b.day - a.day),
    steps: [...steps.values()].sort((a, b) => a.g.localeCompare(b.g) || a.step - b.step) };
}
function EmailTab({ mm, email, track, label }) {
  const th = { padding: "8px 10px", fontSize: 10.5, textTransform: "uppercase", letterSpacing: ".04em", color: T.faint, fontWeight: 600, borderBottom: `1px solid ${T.border}`, textAlign: "right", whiteSpace: "nowrap", verticalAlign: "bottom" };
  const td = { padding: "8px 10px", fontSize: 12.5, borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums", textAlign: "right" };
  const rate = (a, b) => (b ? a / b : null), pc = (v, d = 1) => (v == null ? "—" : `${(v * 100).toFixed(d)}%`);
  const col = (v, goal, lowGood) => { if (v == null) return T.faint; const ok = lowGood ? v <= goal : v >= goal; const near = lowGood ? v <= goal * 1.5 : v >= goal * 0.7; return ok ? T.good : near ? T.warn : T.bad; };
  const cells = (b) => { const d = rate(b.delivered, b.sent), o = rate(b.open, b.sent), c = rate(b.click, b.sent), bo = rate(b.bounce, b.sent), u = rate(b.unsub, b.sent);
    return [<td key="s" style={td}>{b.sent.toLocaleString()}</td>, <td key="p" style={td}>{b.people.size.toLocaleString()}</td>,
      <td key="d" style={{ ...td, fontWeight: 700, color: col(d, MM_TARGETS.delivered) }}>{pc(d)}</td>, <td key="df" style={td}>{b.deferred.toLocaleString()}</td>,
      <td key="o" style={{ ...td, fontWeight: 700, color: col(o, MM_TARGETS.open) }}>{pc(o)}</td>, <td key="c" style={{ ...td, fontWeight: 700, color: col(c, MM_TARGETS.click) }}>{pc(c, 2)}</td>,
      <td key="b" style={{ ...td, fontWeight: 700, color: col(bo, MM_TARGETS.bounce, true) }}>{pc(bo, 2)}</td>, <td key="dr" style={td}>{b.dropped.toLocaleString()}</td>,
      <td key="u" style={{ ...td, color: col(u, MM_TARGETS.unsub, true) }}>{b.unsub.toLocaleString()}</td>]; };
  const head = (first) => (<tr><th style={{ ...th, textAlign: "left" }}>{first}</th><th style={th}>Emails sent</th><th style={th}>People</th>
    <th style={th}>Delivered<div style={{ color: T.bad, fontSize: 11, textTransform: "none", letterSpacing: 0 }}>goal 95%+</div></th><th style={th}>Held (deferred)</th>
    <th style={th}>Opened<div style={{ color: T.bad, fontSize: 11, textTransform: "none", letterSpacing: 0 }}>goal 30%+</div></th>
    <th style={th}>Clicked<div style={{ color: T.bad, fontSize: 11, textTransform: "none", letterSpacing: 0 }}>goal 2.5%+</div></th>
    <th style={th}>Bounced<div style={{ color: T.bad, fontSize: 11, textTransform: "none", letterSpacing: 0 }}>goal under 2%</div></th><th style={th}>Dropped / suppressed</th>
    <th style={th}>Unsubscribed<div style={{ color: T.bad, fontSize: 11, textTransform: "none", letterSpacing: 0 }}>under 0.5%</div></th></tr>);
  if (!mm || !mm.loaded) return (<Panel title="Email"><div className="text-[13px]" style={{ color: T.sub }}>Waiting on the "Seller Email Events" tab in Homes Dashboard PT1 (Email Tracking): a Coefficient import of the Salesforce report Seller Email Events (Dashboard Feed). If it exists, set that sheet to Anyone with the link → Viewer.</div>
    {email && email.loaded && email.growth ? <EmailKpis email={email} track={track} /> : null}</Panel>);
  const T0 = mm.tot, fmtDay = (d) => d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  return (<div className="flex flex-col gap-5">
    <SummaryStrip items={[{ label: "Emails sent", text: T0.sent.toLocaleString() }, { label: "People emailed", text: T0.people.size.toLocaleString() },
      { label: "Delivered", text: pc(rate(T0.delivered, T0.sent)), sub: `${T0.delivered.toLocaleString()} · goal 95%+` }, { label: "Opened", text: pc(rate(T0.open, T0.sent)), sub: `${T0.open.toLocaleString()} · goal 30%+` },
      { label: "Clicked", text: pc(rate(T0.click, T0.sent), 2), sub: `${T0.click.toLocaleString()} · goal 2.5%+` }, { label: "Bounced", text: pc(rate(T0.bounce, T0.sent), 2), sub: `${T0.bounce.toLocaleString()} · goal under 2%` },
      { label: "Unsubscribed", text: T0.unsub.toLocaleString() }, { label: "Held (deferred)", text: T0.deferred.toLocaleString() }]} />
    <Panel title={`Seller emails by campaign — ${label}`}><div style={{ overflowX: "auto" }}><table className="w-full" style={{ borderCollapse: "collapse", minWidth: 1000 }}>
      <thead>{head("Campaign")}</thead>
      <tbody>{MM_GROUPS.filter(([k]) => mm.byG[k].sent).map(([k, l]) => <tr key={k} style={{ color: T.ink }}><td style={{ ...td, textAlign: "left", fontWeight: 600 }}>{l}</td>{cells(mm.byG[k])}</tr>)}
        <tr style={{ color: T.ink, fontWeight: 700, background: T.zebra }}><td style={{ ...td, textAlign: "left" }}>All seller emails</td>{cells(T0)}</tr></tbody></table></div>
      <div className="text-[11px] mt-2 leading-relaxed" style={{ color: T.faint }}>From MassMailer's SendGrid events in Salesforce (MassMailer Email Status). One row per email; buyer blasts (dispositions@), warm-up and test sends are left out. People = different leads and opps emailed; emails sent to a Campaign (Holiday Bonus to leads, one email per lead) count one person per email, so a lead who also got another email can be counted twice in the total. Delivered includes emails held at first (deferred) and delivered on a retry; Held = still deferred, not delivered yet. Opens include Apple Mail privacy pre-loads, so judge clicks and replies first. Goals: 2026 real estate email standards.</div></Panel>
    {mm.steps.length ? (<Panel title={`Where people are in the nurture — ${label}`}><div className="grid grid-cols-1 md:grid-cols-2 gap-5">
      {[["nurtureLeads", "Leads"], ["nurtureOpps", "Opps"]].map(([g, l]) => { const st = mm.steps.filter((x) => x.g === g), mx = Math.max(1, ...st.map((x) => x.people.size));
        return (<div key={g}><div className="text-[12px] font-semibold mb-2" style={{ color: T.sub }}>{l}</div>{st.length ? <Bars items={st.map((x) => ({ label: `Step ${x.step}`, count: x.people.size, pct: x.people.size / mx }))} tint={T.chart[1]} />
          : <div className="text-[12px]" style={{ color: T.faint }}>No {l.toLowerCase()} emailed yet in this period.</div>}</div>); })}</div>
      <div className="text-[11px] mt-2" style={{ color: T.faint }}>People who were sent each nurture step in the period (LH Email Nurture templates; 2027 schedule: one email every 15 days, alternating a nurture email and a closed-deal story).</div></Panel>) : null}
    <Panel title={`Results by email — ${label}`}><div style={{ overflowX: "auto", maxHeight: 520 }}><table className="w-full" style={{ borderCollapse: "collapse", minWidth: 1000 }}>
      <thead>{head("Email (template)")}</thead>
      <tbody>{mm.byT.slice(0, 40).map((b) => <tr key={b.tpl} style={{ color: T.ink }}><td style={{ ...td, textAlign: "left" }}>{b.tpl}</td>{cells(b)}</tr>)}</tbody></table></div></Panel>
    <Panel title={`Sends by day — ${label}`}><div style={{ overflowX: "auto", maxHeight: 420 }}><table className="w-full" style={{ borderCollapse: "collapse", minWidth: 1000 }}>
      <thead>{head("Day")}</thead>
      <tbody>{mm.byDay.map((b) => <tr key={b.day.getTime()} style={{ color: T.ink }}><td style={{ ...td, textAlign: "left" }}>{fmtDay(b.day)}</td>{cells(b)}</tr>)}</tbody></table></div></Panel>
    {email && email.loaded && email.growth ? <Panel title={`Email channel goals and replies — ${label}`}><EmailKpis email={email} track={track} /></Panel> : null}
    <div className="text-[11px]" style={{ color: T.faint }}>Email goals (Emails (Growth), Life Cycle Opportunities, Life Cycle Leads rows and their sent goals) stay in Lead Funnel › Channel goals. Delivery by mailbox provider (Gmail, Yahoo / AOL, Outlook, iCloud) needs each person's email address, which this dashboard doesn't load; it stays in Ryan's Leverage Homes seller email nurture dashboard. MassMailer data from {mm.first ? mm.first.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "Dec 1, 2026"}.</div>
  </div>);
}
function ChannelGoalsPanel({ data, periodLabel, react, cadence, ppl, gsc, sends, seoPpc, email, lt, emailTrack }) {
  if (!data) return (<Panel title="Channel goals · realized vs forecast"><div className="text-[13px]" style={{ color: T.sub }}>No channel goals found — add rows with Scope <b>Channel</b> to Context › KPI_Targets_by_Role (channel_leads / channel_opps / channel_arip / channel_closed_revenue).</div></Panel>);
  const n0 = (v) => (v == null ? "—" : (Math.round(v * 10) / 10).toLocaleString(undefined, { maximumFractionDigits: 1 }));
  const $ = (v) => (v == null ? "—" : fmt(v, "currency"));
  const pct = (v, g) => (g ? Math.round((v / g) * 100) + "%" : null);
  const bd = { borderBottom: `1px solid ${T.border}` }, tn = { fontVariantNumeric: "tabular-nums" };
  const Pair = ({ v, g, money }) => (<span>{money ? $(v) : n0(v)}{g ? <span className="text-[11px]" style={{ color: T.faint }}> / {money ? $(g) : n0(g)}</span> : null}</span>);
  const Pct = ({ v, g }) => { const p = pct(v, g); return p ? <span className="text-[11px] font-semibold" style={{ color: goalColor(v, g, true) }}> {p}</span> : null; };
  // Sent goal for cadence / email rows, big and red so it can't be missed: available records × messages a month (Marketing
  // Metrics/Planning › Leading indicator) × the period's share of a month, rounded up.
  const sentGoalOf = (r, avail) => (r.sentPerMonth && avail ? Math.ceil(avail * r.sentPerMonth * (r.sentScale || 1) - 1e-9) : null);
  // Colored by pace: green when sends are at or ahead of where they should be by today, amber within 70%, red behind.
  const SentGoal = ({ sent, goal, noun, avail, per, elapsed }) => { if (!goal) return null; const v = sent || 0;
    const due = Math.max(1, Math.round(goal * (elapsed == null ? 1 : elapsed))), c = v >= due ? T.good : v >= due * 0.7 ? T.warn : T.bad;
    return (<div className="mt-1.5 rounded-md px-2 py-1" style={{ maxWidth: 300, whiteSpace: "normal", border: `2px solid ${c}` }}>
      <div className="text-[18px] font-bold leading-tight" style={{ color: c, ...tn }}>{pct(v, goal)} <span className="text-[13px]">of {noun} goal sent</span></div>
      <div className="text-[12px] font-semibold" style={{ color: c, ...tn }}>{n0(v)} sent / {n0(goal)} goal · {v >= due ? "on pace" : `behind: should be at ${n0(due)} by today`}</div>
      <div className="text-[10.5px]" style={{ color: T.sub }}>Goal = {per} a month to each of the {n0(avail)} records available, for this period</div></div>); };
  const head = ["Channel", "Leads", "Opps", "Deals to ARIP", "Revenue goal", "Realized revenue", "Open pipeline", "Forecasted revenue"];
  const Row = ({ r, total }) => { const a = r.actual, g = r.goals, untracked = !r.tracked;
    const cell = (child, extra) => <td className="py-2 px-2 text-right" style={{ ...bd, ...tn, ...(extra || {}) }}>{child}</td>;
    return (<tr style={{ color: T.ink, fontWeight: total ? 700 : undefined, background: total ? T.track : undefined }}>
      <td className="py-2 px-2" style={{ ...bd, whiteSpace: "nowrap" }}>
        <div style={{ fontWeight: total ? 700 : 600, color: r.other ? T.sub : T.ink }}>{r.label}</div>
        {!total && <div className="text-[10.5px]" style={{ color: T.faint, maxWidth: 260, whiteSpace: "normal" }}>{untracked ? "no Salesforce Lead Source yet · goal only" : r.sourceLabel}{r.merged ? " · goals combined" : ""}</div>}
      </td>
      {untracked ? (<>{cell(<span style={{ color: T.faint }}>— / {n0(g.leads)}</span>)}{cell(<span style={{ color: T.faint }}>— / {n0(g.opps)}</span>)}{cell(<span style={{ color: T.faint }}>— / {n0(g.arip)}</span>)}
        {cell($(g.rev), { fontWeight: 600 })}{cell(<span style={{ color: T.faint }}>—</span>)}{cell(<span style={{ color: T.faint }}>—</span>)}{cell(<span style={{ color: T.faint }}>—</span>)}</>)
      : (<>{cell(<><Pair v={a.leads} g={g.leads} /><Pct v={a.leads} g={g.leads} /></>)}{cell(<><Pair v={a.opps} g={g.opps} /><Pct v={a.opps} g={g.opps} /></>)}
        {cell(<><Pair v={a.arip} g={g.arip} /><Pct v={a.arip} g={g.arip} /></>)}
        {cell($(g.rev), { fontWeight: 600 })}
        {cell(<>{$(a.closed)}<Pct v={a.closed} g={g.rev} /><div className="text-[10.5px]" style={{ color: T.faint }}>{a.closedN} closed</div></>)}
        {cell(<>{$(a.open)}<div className="text-[10.5px]" style={{ color: T.faint }}>{a.openN} open</div></>, { color: T.sub })}
        {cell(<>{$(a.forecast)}<Pct v={a.forecast} g={g.rev} /></>, { fontWeight: 700 })}</>)}
    </tr>); };
  // Indented sub-rows under Call Center and SMS: "New …" repeats the row's own actuals (the goal % stays on the parent row),
  // "Reactivated …" comes from the reactivation reports (reactByChannel). ARIP and revenue aren't linked to reactivations.
  const Sub = ({ label, v, hi, oppsNote, leadsGoal, oppsGoal }) => { const dash = <span style={{ color: T.faint }}>—</span>;
    const c = (child) => <td className="py-1.5 px-2 text-right text-[12.5px]" style={{ ...bd, ...tn }}>{child}</td>;
    return (<tr style={{ color: T.sub, background: hi ? T.accentSoft : undefined }}>
      <td className="py-1.5 px-2 text-[12.5px]" style={{ ...bd, paddingLeft: 26, whiteSpace: "nowrap", color: hi ? T.accent : T.sub, fontWeight: hi ? 600 : 400 }}>↳ {label}</td>
      {c(v.leads == null ? (leadsGoal ? <span style={{ color: T.faint }}>— / {n0(leadsGoal)}</span> : dash) : leadsGoal ? <><Pair v={v.leads} g={leadsGoal} /><Pct v={v.leads} g={leadsGoal} /></> : n0(v.leads))}
      {c(v.opps == null ? <span style={{ color: T.faint }} title={oppsNote || ""}>{oppsGoal ? `— / ${n0(oppsGoal)}` : "—"}</span> : oppsGoal ? <><Pair v={v.opps} g={oppsGoal} /><Pct v={v.opps} g={oppsGoal} /></> : n0(v.opps))}
      {c(v.arip == null ? dash : n0(v.arip))}
      {c("")}
      {c(v.closed == null ? dash : <>{$(v.closed)}{v.closedN != null && <div className="text-[10px]" style={{ color: T.faint }}>{v.closedN} closed</div>}</>)}
      {c(v.open == null ? dash : <>{$(v.open)}{v.openN != null && <div className="text-[10px]" style={{ color: T.faint }}>{v.openN} open</div>}</>)}
      {c(v.forecast == null ? dash : $(v.forecast))}
    </tr>); };
  const oppsNote = react && !react.oppsAttributed ? (react.oppsLoaded ? "Add Secondary Lead Attribution to the Reactivated Opportunity report to split opps by channel" : "Reactivated Opportunity report not loaded") : "";
  // Cadences Leads / Cadence Opps: no Lead Source, so actuals come from smrtPhone replies to the cadence lines
  // (cadenceReplies): Cadences Leads = unique leads/contacts (Who ID) that called or texted in; Cadence Opps = unique
  // opportunities (What ID), plus those opps that entered ARIP in the period. Sub-rows split by call vs text.
  const CadRow = ({ r, kind }) => { const g = r.goals, c = cadence, faint = (v) => <span style={{ color: T.faint }}>— / {n0(v)}</span>;
    const cell = (child, extra) => <td className="py-2 px-2 text-right" style={{ ...bd, ...tn, ...(extra || {}) }}>{child}</td>;
    const o = kind === "opps" ? c.oppOut : c.leadOut;
    const leadsV = kind === "leads" ? c.leads.all : null, oppsV = kind === "opps" ? c.opps.all : (c.leadConv.loaded ? c.leadConv.all : null), aripV = kind === "opps" ? c.oppArip : (c.leadOppsLinked ? o.arip : null);
    return (<tr style={{ color: T.ink }}>
      <td className="py-2 px-2" style={{ ...bd, whiteSpace: "nowrap" }}>
        <div style={{ fontWeight: 600 }}>{r.label}</div>
        <div className="text-[10.5px]" style={{ color: T.faint, maxWidth: 260, whiteSpace: "normal" }}>{kind === "opps" ? "opportunities that called or texted a cadence line" : "leads & contacts that called or texted a cadence line"}</div>
        {sends && (sends.loaded || sends.avail.loaded) && (() => { const a = kind === "opps" ? sends.avail.opps : sends.avail.leads, x = kind === "opps" ? sends.opps : sends.leads;
          return <div className="text-[10.5px] mt-0.5" style={{ color: T.sub, maxWidth: 280, whiteSpace: "normal" }}>
            {sends.avail.loaded ? <>Available to text: <b>{n0(a)}</b> {kind === "opps" ? "opps" : "leads"} ({n0(kind === "opps" ? sends.avail.oppBuckets.open : sends.avail.leadBuckets.working)} {kind === "opps" ? "open" : "in Working status"}) · </> : null}{sends.loaded ? <>Sent this period: <b>{n0(x.texts)}</b> texts to <b>{n0(x.records)}</b> different {kind === "opps" ? "opps" : "leads"}</> : null}
            {sends.loaded && sends.avail.loaded ? <SentGoal sent={x.texts} goal={sentGoalOf(r, a)} noun="texts" avail={a} per={r.sentPerMonth === 1 ? "1 text" : `${r.sentPerMonth} texts`} elapsed={r.sentElapsed} /> : null}</div>; })()}
      </td>
      {cell(leadsV == null ? faint(g.leads) : <><Pair v={leadsV} g={g.leads} /><Pct v={leadsV} g={g.leads} /></>)}
      {cell(oppsV == null ? faint(g.opps) : <><Pair v={oppsV} g={g.opps} /><Pct v={oppsV} g={g.opps} /></>)}
      {cell(aripV == null ? faint(g.arip) : <><Pair v={aripV} g={g.arip} /><Pct v={aripV} g={g.arip} /></>)}
      {cell($(g.rev), { fontWeight: 600 })}
      {cell(<>{$(o.closed)}<Pct v={o.closed} g={g.rev} /><div className="text-[10.5px]" style={{ color: T.faint }}>{o.closedN} closed</div></>)}
      {cell(<>{$(o.open)}<div className="text-[10.5px]" style={{ color: T.faint }}>{o.openN} open</div></>, { color: T.sub })}
      {cell(<>{$(o.forecast)}<Pct v={o.forecast} g={g.rev} /></>, { fontWeight: 700 })}
    </tr>); };
  // Emails (Growth) / Emails (Life Cycle Opportunities) / Email (Life Cycle Leads): see emailChannels.
  const EmailRow = ({ r, e }) => { const g = r.goals, o = e.out, faint = (v) => <span style={{ color: T.faint }}>— / {n0(v)}</span>;
    const cell = (child, extra) => <td className="py-2 px-2 text-right" style={{ ...bd, ...tn, ...(extra || {}) }}>{child}</td>;
    const kind = emailRowKind(r.label), noun = kind === "lco" ? "opps" : "leads";
    const what = kind === "growth" ? "seller leads emailed in a MassMailer blast" : kind === "lcl" ? "leads emailed one-to-one by a rep (MassMailer)" : "opportunities emailed by a rep (MassMailer), not appointment / stage notices";
    return (<tr style={{ color: T.ink }}>
      <td className="py-2 px-2" style={{ ...bd, whiteSpace: "nowrap" }}>
        <div style={{ fontWeight: 600 }}>{r.label}</div>
        <div className="text-[10.5px]" style={{ color: T.faint, maxWidth: 280, whiteSpace: "normal" }}>{what}</div>
        <div className="text-[10.5px] mt-0.5" style={{ color: T.sub, maxWidth: 290, whiteSpace: "normal" }}>
          {e.availLoaded ? <><b>{n0(e.avail)}</b> {kind === "growth" ? "leads available" : kind === "lcl" ? "working leads" : "open opps"} · </> : null}
          <b>{n0(e.sent)}</b> emails to <b>{n0(e.records)}</b> {noun}{e.rate != null ? <> · <b>{(e.rate * 100).toFixed(1)}%</b> came back</> : null}
          {e.availLoaded ? <SentGoal sent={e.sent} goal={sentGoalOf(r, e.avail)} noun="emails" avail={e.avail} per={r.sentPerMonth === 1 ? "1 email" : `${r.sentPerMonth} emails`} elapsed={r.sentElapsed} /> : null}</div>
        {e.subjects.length ? <div className="text-[10px]" style={{ color: T.faint, maxWidth: 290, whiteSpace: "normal" }}>{e.subjects.map(([sj, n]) => `"${sj}" ${n.toLocaleString()}`).join(" · ")}</div> : null}
      </td>
      {cell(<><Pair v={e.leads} g={g.leads} /><Pct v={e.leads} g={g.leads} /></>)}
      {cell(e.opps == null ? (g.opps ? faint(g.opps) : <span style={{ color: T.faint }}>—</span>) : <><Pair v={e.opps} g={g.opps} /><Pct v={e.opps} g={g.opps} /></>)}
      {cell(<><Pair v={o.arip} g={g.arip} /><Pct v={o.arip} g={g.arip} /></>)}
      {cell($(g.rev), { fontWeight: 600 })}
      {cell(<>{$(o.closed)}<Pct v={o.closed} g={g.rev} /><div className="text-[10.5px]" style={{ color: T.faint }}>{o.closedN} closed</div></>)}
      {cell(<>{$(o.open)}<div className="text-[10.5px]" style={{ color: T.faint }}>{o.openN} open</div></>, { color: T.sub })}
      {cell(<>{$(o.forecast)}<Pct v={o.forecast} g={g.rev} /></>, { fontWeight: 700 })}
    </tr>); };
  const withSubs = (r) => {
    if (!r.tracked && email && email.loaded && email.growth && emailRowKind(r.label)) return [<EmailRow key={r.key} r={r} e={email[emailRowKind(r.label)]} />];
    if (!r.tracked && cadence && cadence.loaded && /cadence/i.test(r.label)) {
      const kind = /opp/i.test(r.label) ? "opps" : "leads", b = cadence[kind];
      // Each sub-row carries its own ARIP / revenue: the opps that replied that way (leads: through their converted opp).
      const v = (via) => { const o = cadence.viaOut[kind][via];
        const money = { arip: o.arip, closed: o.closed, closedN: o.closedN, open: o.open, openN: o.openN, forecast: o.forecast };
        return kind === "opps" ? { leads: null, opps: b[via], ...money } : { leads: b[via], opps: cadence.leadConv.loaded ? cadence.leadConv[via] : null, ...money }; };
      return [<CadRow key={r.key} r={r} kind={kind} />,
        <Sub key={r.key + "__call"} label="Replied by call" v={v("call")} leadsGoal={kind === "leads" ? r.goals.leadsCall : null} oppsGoal={kind === "opps" ? r.goals.oppsCall : null} />,
        <Sub key={r.key + "__text"} label="Replied by text" v={v("text")} leadsGoal={kind === "leads" ? r.goals.leadsText : null} oppsGoal={kind === "opps" ? r.goals.oppsText : null} />];
    }
    if (r.other && r.breakdown && r.breakdown.length) return [<Row key={r.key} r={r} />, ...r.breakdown.map((b) => <Sub key={r.key + "__" + b.key} label={b.label} v={b.actual} />)];
    if (r.tracked && !r.other && /\bSEO\b/.test(r.label || "")) return [<Row key={r.key} r={r} />, <GscSearchRows key={r.key + "__gsc"} gsc={gsc} cols={head.length} />,
      <TargetRows key={r.key + "__seot"} t={seoPpc} kind="seo" cols={head.length} gsc={gsc} />,
      ...(/\bPPC\b/.test(r.label || "") ? [<TargetRows key={r.key + "__ppct"} t={seoPpc} kind="ppc" cols={head.length} />] : [])];
    if (!r.other && /\bPPC\b/.test(r.label || "") && !/\bSEO\b/.test(r.label || "")) return [<Row key={r.key} r={r} />, <TargetRows key={r.key + "__ppct"} t={seoPpc} kind="ppc" cols={head.length} />];
    if (r.tracked && !r.other && (r.srcKeys || []).includes(srcKey("Pay Per Lead"))) return [<Row key={r.key} r={r} />, <PplSpendRows key={r.key + "__ppl"} ppl={ppl} cols={head.length} />];
    const ch = react && r.tracked && !r.other ? reactChanOfKeys(r.srcKeys) : null;
    if (!ch) return [<Row key={r.key} r={r} />];
    const nm = ch === "sms" ? "SMS" : "call center", a = r.newActual || {}, x = r.reactActual || {};
    return [<Row key={r.key} r={r} />,
      <Sub key={r.key + "__new"} label={`New ${nm} leads`} v={{ leads: a.leads, opps: a.opps, arip: a.arip, closed: a.closed, closedN: a.closedN, open: a.open, openN: a.openN, forecast: a.forecast }} />,
      <Sub key={r.key + "__react"} label={`Reactivated ${nm} leads`} hi oppsNote={oppsNote} v={{ leads: x.leads, opps: react.oppsAttributed ? x.opps : null,
        arip: x.arip, closed: x.closed, closedN: x.closedN, open: x.open, openN: x.openN, forecast: x.forecast }} />,
      ...(lt && lt.loaded ? [(() => { const t = ch === "sms" ? lt.sms : lt.cc;
        return <Sub key={r.key + "__lt"} label={`Live transfers (gross): ${t.connected.toLocaleString()} connected of ${t.attempted.toLocaleString()} attempted`}
          v={{ leads: t.connected, opps: t.opps, arip: t.arip, closed: t.closed, closedN: t.closedN, open: t.open, openN: t.openN, forecast: t.forecast }} />; })()] : [])]; };
  // Row order (Jared, Marketing sync Dec 22): Call Center, SMS, Email, Cadences, Direct Mail, PPL, Instagram, PPC, SEO last
  // (it has the Search Console / targets breakout under it), then Other sources. Rows of the same kind sit together, and a
  // labeled break row separates each section so the format only changes at a break.
  const sectionOf = (r) => { const l = String(r.label || "").toLowerCase(), k = r.srcKeys || [];
    if (r.other) return [99, "Other sources"];
    if (emailRowKind(r.label)) return [3, "Email"];
    if (/cadence/.test(l)) return [4, "Cadences"];
    if (/\bseo\b/.test(l)) return [9, /\bppc\b/.test(l) ? "SEO & PPC" : "SEO"];
    if (/\bppc\b/.test(l)) return [8, "PPC"];
    if (/instagram/.test(l)) return [7, "Instagram"];
    if (k.includes(srcKey("Pay Per Lead")) || /\bppl\b|pay per lead/.test(l)) return [6, "PPL"];
    if (k.includes(srcKey("Direct Mail Campaign")) || /direct mail/.test(l)) return [5, "Direct Mail"];
    const ch = reactChanOfKeys(k);
    if (ch === "sms" || /\bsms\b|text message/.test(l)) return [2, "SMS"];
    if (ch === "cc" || /call center/.test(l)) return [1, "Call Center"];
    return [6.5, r.label]; };
  const ordered = data.rows.map((r, i) => ({ r, i, s: sectionOf(r) })).sort((a, b) => a.s[0] - b.s[0] || a.i - b.i);
  const Break = ({ label, first }) => (<tr><td colSpan={head.length} className="px-2 text-[10.5px] uppercase tracking-wider font-semibold"
    style={{ color: T.sub, paddingTop: first ? 10 : 22, paddingBottom: 6, borderTop: first ? undefined : `2px solid ${T.border}`, borderBottom: `1px solid ${T.border}` }}>{label}</td></tr>);
  const body = ordered.flatMap(({ r, s }, j) => [...(j === 0 || ordered[j - 1].s[1] !== s[1] ? [<Break key={"__brk" + r.key} label={s[1] === r.label ? "" : s[1]} first={j === 0} />] : []), ...withSubs(r)]);
  return (<Panel title={`Channel goals · realized vs forecast — ${periodLabel}`}>
    <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
      <table className="w-full text-[13px]" style={{ borderCollapse: "collapse", minWidth: 900 }}>
        <thead><tr className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>
          {head.map((h, i) => <th key={h} className="py-2 px-2 whitespace-nowrap" style={{ ...bd, textAlign: i ? "right" : "left" }}>{h}</th>)}</tr></thead>
        <tbody>{body}<Break label="" /><Row r={{ label: "Total", tracked: true, goals: data.total.goals, actual: data.total.actual }} total /></tbody>
      </table>
    </div>
    {email && email.loaded && email.growth ? <div className="text-[11.5px] mt-3" style={{ color: T.sub }}>Email KPIs (delivered, opened, clicked, bounced, unsubscribed, replies) are on the <b>Email</b> tab.</div> : null}
    <div className="text-[11px] mt-3 leading-relaxed" style={{ color: T.faint }}>Each cell = actual / goal, % of goal colored (green ≥ 100%, amber ≥ 70%). Goals come from the <b>Marketing Metrics/Planning</b> sheet (monthly Leads Created, Opps Created, Deals Created, Closed Revenue; read only), with Lead Sources mapped in Context › KPI_Targets_by_Role (Scope <b>Channel</b>); if that sheet can't be read, the KPI_Targets_by_Role goals are used. Goals scale to the full period like the tiles. <b>Leads</b> by Create Date · <b>Opps</b> by Created Date · <b>Deals to ARIP</b> = opps entering ARIP by Edit Date · <b>Realized</b> = closed revenue (Closed Opps, Total Forecasted Revenue) by Close Date · <b>Open pipeline</b> = open opps closing from the period start through period end, unweighted, past-due included · <b>Forecasted</b> = realized + open pipeline, compared with the revenue goal. Channels that share a Lead Source are combined so revenue isn't counted twice{data.rows.some((r) => r.merged) ? ` (${data.rows.filter((r) => r.merged).map((r) => r.label).join("; ")})` : ""}. {data.untracked.length ? <>Goal only — no Salesforce Lead Source yet: <b>{data.untracked.join(", ")}</b>. </> : null}Every other Lead Source is in <b>Other sources</b>, listed one per line underneath (they add up to the Other row), so the Total row matches company-wide numbers. <b>Reactivated</b> rows (shaded) = leads whose status went back to New Lead in the period from any other status, by Edit Date, unique leads, from the Reactivated Leads / Reactivated Opportunity reports: Secondary Lead Attribution Text Message Campaign → SMS, anything else → Call Center. Reactivated business is moved out of its Lead Source row into these rows, so each Call Center / SMS row = New + Reactivated and the Total is unchanged.{react && !react.oppsAttributed ? <> Reactivated opps show "—" until the Reactivated Opportunity report has a Secondary Lead Attribution column.</> : null} <b>Cadences Leads / Cadence Opps</b> = smrtPhone incoming calls and texts to the cadence lines in the period (Cadence Replies tab); Opps on Cadences Leads = leads that replied and then converted in the period (their opp's Created Date): a reply linked to an Opportunity (What ID) counts once per opp under Cadence Opps; one linked only to a Lead or Contact (Who ID) counts once per person under Cadences Leads; Deals to ARIP = those opps that entered ARIP in the period. Replies linked to neither are left out ({cadence && cadence.loaded ? cadence.unlinked.toLocaleString() : 0} this period). Each lead / opp sits in one sub-row, by how it first replied (call or text), so the two sub-rows add up to the row. Cadence rows are not in the Total. <b>Revenue on cadence and reactivated rows</b>: every opp that replied / was reactivated on or before the period's end (leads through their converted opportunity), then Realized = those opps' Closed Opps closing in the period (by Opportunity ID or name), Open pipeline = their open pipeline closing in the period (by name: the pipeline report has no Opportunity ID), Forecasted = Realized + Open; a Back-End deal counts with its front-end. Cadence rows overlap the channel rows, so they are not added to the Total. <b>Email rows</b> = MassMailer emails logged in Salesforce ("Email Sends" tab, last 90 days; buyer off-market blasts left out): to an opportunity → Life Cycle Opportunities (appointment confirmations / reminders, stage notices and sale congratulations left out{email && email.loaded && email.transactional ? `, ${email.transactional.toLocaleString()} this period` : ""}); to a lead in a blast (same subject from one sender to ${EMAIL_BLAST_MIN}+ leads in a day) → Growth; to a lead one-to-one → Life Cycle Leads. Leads = emailed records that came back in the period after their first email (called or texted a cadence line, or reactivated to New Lead); "came back" % = that ÷ records emailed in the period. Opps = emailed leads whose converted opp was created in the period after the email. ARIP and revenue = those opps (Life Cycle Opportunities: every emailed opp), like the cadence rows. Email replies and opens aren't logged in Salesforce, so they aren't counted. Email rows overlap the channel rows and are not added to the Total.{react && react.loaded && !react.leadsLinked ? <> Reactivated leads that converted add revenue once a Converted Leads All Time tab (Lead ID + Converted Opportunity ID) is in the Marketing workbook.</> : null}</div>
  </Panel>);
}
function SubHead({ label, note }) {
  return (<div className="flex items-baseline gap-2.5 mt-1">
    <span className="text-[13px] font-semibold" style={{ color: T.sub, letterSpacing: "-0.01em" }}>{label}</span>
    <span className="text-[11px]" style={{ color: T.faint }}>{note}</span>
  </div>);
}
// At-a-glance strip: a few headline numbers with a trailing-12mo trend arrow, above the full grid.
// Print-safe (static). items: [{ label, value, format, trend: 1 | -1 | 0 | null }].
function SummaryStrip({ items }) {
  return (<div className="rounded-2xl p-4 flex flex-wrap gap-x-8 gap-y-4" style={{ background: T.card, border: `1px solid ${T.border}`, boxShadow: T.shadow }}>
    {items.map((it) => (
      <div key={it.label} className="flex flex-col gap-1" style={{ minWidth: 128 }}>
        <span className="text-[11px] uppercase tracking-wide" style={{ color: T.faint, letterSpacing: "0.06em" }}>{it.label}</span>
        {it.text != null ? (<><div className="flex items-baseline gap-1.5">
          <span className="text-[24px] font-bold leading-none tracking-tight" style={{ color: it.text === "—" ? T.faint : T.ink }}>{it.text}</span>{it.provisional && <ProvisionalTag title="VP ranking rule assumed; not yet confirmed by Bhavin" />}</div>
          {it.sub && <span className="text-[11px]" style={{ color: T.faint }}>{it.sub}</span>}</>) : (
        <div className="flex items-baseline gap-1.5">
          <span className="text-[28px] font-bold leading-none tracking-tight" style={{ color: T.ink, fontVariantNumeric: "tabular-nums" }}><CountNum value={it.value} format={it.format} /></span>
          {it.trend != null && it.trend !== 0 && <span className="text-[13px] font-semibold" style={{ color: it.trend > 0 ? T.good : T.bad }} title="vs. previous month">{it.trend > 0 ? "▲" : "▼"}</span>}
        </div>)}
      </div>))}
  </div>);
}
// Role-aware appointment stats. Setter axis = "Created By"; attendee axis = "Assigned".
// scored = has a real outcome; met = attended (appointment met, not no-show/missed).
function apptStats(store, dir, range) {
  // Attended + Show Rate run off Start date. scored = show-rate denominator (excl. cancelled/rescheduled); met = attended (Met only).
  // LP-routed appts (Assigned = Listing Partner) go to their own bucket L, kept out of the AM/FU (setter) and VP (attendee) axes.
  const rows = applyFilters(store.appointments_attended || [], DATASETS.appointments_attended, ALL_ORG, range, dir);
  const key = (v) => String(v ?? "").trim();
  const scored = (o) => !apptExcluded(o.outcome);
  const met = (o) => apptAttended(o.outcome);
  const S = {}, A = {}, L = {};
  rows.forEach((o) => {
    const setter = key(o.createdBy), att = key(o.rep), sc = scored(o), mt = met(o);
    if (o.lpAssigned) {
      if (att) { const e = L[att] = L[att] || { rep: att, total: 0, scored: 0, met: 0, by: {} }; e.total++; if (sc) e.scored++; if (mt) e.met++;
        if (setter) { const b = e.by[setter] = e.by[setter] || { label: setter, total: 0, scored: 0, met: 0 }; b.total++; if (sc) b.scored++; if (mt) b.met++; } }
      return;
    }
    if (setter) { const e = S[setter] = S[setter] || { rep: setter, total: 0, scored: 0, met: 0, by: {} }; e.total++; if (sc) e.scored++; if (mt) e.met++;
      if (att) { const b = e.by[att] = e.by[att] || { label: att, total: 0, scored: 0, met: 0 }; b.total++; if (sc) b.scored++; if (mt) b.met++; } }
    if (att) { const e = A[att] = A[att] || { rep: att, total: 0, scored: 0, met: 0, by: {} }; e.total++; if (sc) e.scored++; if (mt) e.met++;
      if (setter) { const b = e.by[setter] = e.by[setter] || { label: setter, total: 0, scored: 0, met: 0 }; b.total++; if (sc) b.scored++; if (mt) b.met++; } }
  });
  return { S, A, L, rows };
}
function ApptCard({ title, bigText, caption, items, kind }) {
  const max = kind === "count" ? Math.max(1, ...items.map((i) => i.value)) : 1;
  return (<div className="rounded-2xl p-4 flex flex-col gap-3" style={{ background: T.card, border: `1px solid ${T.border}` }}>
    <div className="flex items-center gap-1.5">
      <span className="text-[13px] font-medium truncate" style={{ color: T.sub }}>{title}</span>
      <span className="text-[8px] font-bold px-1 py-0.5 rounded tracking-wider shrink-0" style={{ color: T.accent, background: T.accentSoft }}>LIVE</span>
    </div>
    <div className="text-[34px] font-bold leading-none tracking-tight" style={{ color: T.ink, fontVariantNumeric: "tabular-nums" }}>{bigText}</div>
    <span className="text-[11px]" style={{ color: T.faint }}>{caption}</span>
    {items.length > 0 ? (<div className="flex flex-col gap-2 pt-2 mt-1" style={{ borderTop: `1px solid ${T.border}` }}>
      {items.slice(0, 8).map((it) => (
        <div key={it.label} className="flex items-center gap-2">
          <span className="text-[11px] shrink-0 truncate" style={{ width: 96, color: T.sub }} title={it.label}>{it.label}</span>
          <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background: T.track }}><div style={{ width: `${kind === "count" ? Math.round((it.value / max) * 100) : Math.round((it.pct || 0) * 100)}%`, height: "100%", background: T.accent }} /></div>
          <div className="text-[11px] text-right shrink-0" style={{ width: 52, fontVariantNumeric: "tabular-nums", color: T.ink }}>{kind === "count" ? it.value.toLocaleString() : (it.pct == null ? "—" : (it.pct * 100).toFixed(0) + "%")}</div>
        </div>))}
    </div>) : <span className="text-[11px]" style={{ color: T.faint }}>No appointments in scope</span>}
  </div>);
}
// Canonical appointment-outcome order + colors for the breakout donuts.
function outcomeMeta() {
  return [
    ["Appointment Met", T.accent],
    ["(blank)", "#64748b"],
    ["No Show", "#f87171"],
    ["Appointment Missed", "#ef4444"],
    ["Attended, No Show", "#fb923c"],
    ["Rescheduled", "#fbbf24"],
    ["Cancelled", "#94a3b8"],
  ];
}
function tallyOutcomes(rows) { const m = {}; rows.forEach((r) => { const o = String(r.outcome || "").trim() || "(blank)"; m[o] = (m[o] || 0) + 1; }); return m; }
function Donut({ data, size = 116, thickness = 15 }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const r = (size - thickness) / 2, C = 2 * Math.PI * r; let off = 0;
  return (<svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flexShrink: 0 }}>
    <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={T.track} strokeWidth={thickness} />
    <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
      {total > 0 && data.filter((d) => d.value > 0).map((d, i) => { const len = (d.value / total) * C;
        const seg = <circle key={i} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={d.color} strokeWidth={thickness} strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} strokeLinecap="butt" />;
        off += len; return seg; })}
    </g>
    <text x="50%" y="47%" textAnchor="middle" dominantBaseline="central" style={{ fill: T.ink, fontSize: 22, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{total.toLocaleString()}</text>
    <text x="50%" y="63%" textAnchor="middle" dominantBaseline="central" style={{ fill: T.faint, fontSize: 9, letterSpacing: "0.06em" }}>APPTS</text>
  </svg>);
}
function OutcomeDonutCard({ title, tally, big }) {
  const meta = outcomeMeta();
  const data = meta.map(([label, color]) => ({ label, color, value: tally[label] || 0 }));
  const total = data.reduce((s, d) => s + d.value, 0);
  const present = data.filter((d) => d.value > 0);
  return (<div className="rounded-2xl p-4" style={{ background: T.card, border: `1px solid ${T.border}` }}>
    <div className="flex items-center gap-1.5 mb-3">
      <span className={`${big ? "text-[14px]" : "text-[13px]"} font-medium truncate`} style={{ color: T.sub }}>{title}</span>
      <span className="text-[8px] font-bold px-1 py-0.5 rounded tracking-wider shrink-0" style={{ color: T.accent, background: T.accentSoft }}>LIVE</span>
    </div>
    {total > 0 ? (<div className="flex items-center gap-4">
      <Donut data={data} size={big ? 132 : 112} thickness={big ? 17 : 14} />
      <div className="flex-1 flex flex-col gap-1.5 min-w-0">
        {present.map((d) => (<div key={d.label} className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: d.color }} />
          <span className="text-[11px] truncate flex-1" style={{ color: T.sub }} title={d.label}>{d.label}</span>
          <span className="text-[11px] tabular-nums shrink-0" style={{ color: T.ink }}>{d.value.toLocaleString()}</span>
          <span className="text-[11px] tabular-nums shrink-0 text-right" style={{ width: 40, color: T.faint }}>{(d.value / total * 100).toFixed(0)}%</span>
        </div>))}
      </div>
    </div>) : <span className="text-[11px]" style={{ color: T.faint }}>No appointments in scope</span>}
  </div>);
}
// Horizontal bars of avg ICP per group (appointment type / subject). Bars scale to the group max so
// differences read clearly; each row shows the average (0–7) and the appointment count.
function AvgIcpBars({ items }) {
  if (!items || !items.length) return <div className="text-[12px]" style={{ color: T.faint }}>No scored appointments in scope.</div>;
  const max = Math.max(1, ...items.map((i) => i.value));
  return (<div className="flex flex-col gap-2">{items.map((o) => (
    <div key={o.label} className="flex items-center gap-3">
      <div className="text-[12px] shrink-0 truncate" style={{ width: 176, color: T.sub }} title={o.label}>{o.label} <span style={{ color: T.faint }}>({o.n})</span></div>
      <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ background: T.track }}><div style={{ width: `${Math.round((o.value / max) * 100)}%`, height: "100%", background: T.accent }} /></div>
      <div className="text-[12px] text-right shrink-0" style={{ width: 40, fontVariantNumeric: "tabular-nums", color: T.ink }}>{o.value.toFixed(1)}</div>
    </div>))}</div>);
}
function ApptOutcomeBreakout({ groups }) {
  const anyGroup = groups.am + groups.vp + groups.lp;
  return (<div className="flex flex-col gap-4 mt-1">
    <SubHead label="Outcome breakout" note="every appointment by disposition · attended axis (Start date)" />
    <OutcomeDonutCard big title="All appointments — combined" tally={groups.combinedTally} />
    <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
      {groups.amTotal > 0 && <OutcomeDonutCard title="Acquisition Managers — appts they set" tally={groups.amTally} />}
      {groups.vpTotal > 0 && <OutcomeDonutCard title="Vice Presidents — appts assigned" tally={groups.vpTally} />}
      {groups.lpTotal > 0 && <OutcomeDonutCard title="Listing Partners — appts assigned" tally={groups.lpTally} />}
    </div>
  </div>);
}
function ApptRoleSection({ store, dir, org, range, part = "both" }) {
  const { S, A, L, rows } = useMemo(() => apptStats(store, dir, range), [store, dir, range]);
  const inDir = useMemo(() => directorySet(dir), [dir]);
  const isVPrep = (rep) => /vice\s*president|\bvp\b/i.test(String(dir.byRep[String(rep).trim()]?.role || ""));
  const scope = repsInScope(dir, org);
  const inScope = (rep) => (!scope || scope.has(rep)) && (!inDir || inDir.has(rep));
  const outcomes = useMemo(() => {
    const role = (n) => String(dir.byRep[String(n).trim()]?.role || "");
    const isAMFU = (n) => /acqu|follow.?up/i.test(role(n));
    const isVP = (n) => /vice\s*president|\bvp\b/i.test(role(n));
    const core = rows.filter((r) => !r.lpAssigned);
    const combined = rows.filter((r) => inScope(String(r.createdBy).trim()) || inScope(String(r.rep).trim()));
    const am = core.filter((r) => isAMFU(r.createdBy) && inScope(String(r.createdBy).trim()));
    const vp = core.filter((r) => isVP(r.rep) && inScope(String(r.rep).trim()));
    const lp = rows.filter((r) => r.lpAssigned && inScope(String(r.rep).trim()));
    return { combinedTally: tallyOutcomes(combined),
      amTally: tallyOutcomes(am), amTotal: am.length,
      vpTally: tallyOutcomes(vp), vpTotal: vp.length,
      lpTally: tallyOutcomes(lp), lpTotal: lp.length };
  }, [rows, dir, scope]);
  const single = org.rep !== "All";
  const vpScope = isVpScope(dir, org);
  const lpScope = !!(scope && scope.size && [...scope].every((r) => isLProle(dir.byRep[r]?.role, dir.byRep[r]?.team)));
  const noOrg = org.team === "All" && org.rep === "All" && org.role === "All" && org.department === "All" && org.company === "All";
  const rateOf = (e) => (e.scored ? e.met / e.scored : null);

  const groupCard = (members, metric, groupLabel, noun, keyp) => {
    const totMet = members.reduce((s, e) => s + e.met, 0), totScored = members.reduce((s, e) => s + e.scored, 0);
    if (metric === "rate") {
      const items = members.map((e) => ({ label: e.rep, pct: rateOf(e) })).filter((x) => x.pct != null).sort((a, b) => b.pct - a.pct);
      return <ApptCard key={keyp} title={`Show Rate — ${groupLabel}`} bigText={totScored ? (totMet / totScored * 100).toFixed(1) + "%" : "—"} caption={`Met ÷ scheduled · excl. cancelled&rescheduled · per ${noun}`} items={items} kind="rate" />;
    }
    const items = members.map((e) => ({ label: e.rep, value: e.met })).filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
    return <ApptCard key={keyp} title={`Appts Attended — ${groupLabel}`} bigText={totMet.toLocaleString()} caption={`Attended (Met) · per ${noun}`} items={items} kind="count" />;
  };
  const singleCard = (e, metric, breakoutNoun, keyp) => {
    const by = Object.values(e.by).filter((b) => !inDir || inDir.has(b.label));
    if (metric === "rate") {
      const items = by.map((b) => ({ label: b.label, pct: b.scored ? b.met / b.scored : null })).filter((x) => x.pct != null).sort((a, b) => b.pct - a.pct);
      return <ApptCard key={keyp} title="Show Rate" bigText={e.scored ? (e.met / e.scored * 100).toFixed(1) + "%" : "—"} caption={`Met ÷ scheduled · excl. cancelled&rescheduled · per ${breakoutNoun}`} items={items} kind="rate" />;
    }
    const items = by.map((b) => ({ label: b.label, value: b.met })).filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
    return <ApptCard key={keyp} title="Appts Attended" bigText={e.met.toLocaleString()} caption={`Attended (Met) · per ${breakoutNoun}`} items={items} kind="count" />;
  };

  let cards = [];
  if (single) {
    const rep = String(org.rep).trim();
    if (vpScope) { const e = A[rep] || { rep, scored: 0, met: 0, by: {} }; cards = [singleCard(e, "rate", "setter", "sr"), singleCard(e, "count", "setter", "aa")]; }
    else { const e = S[rep] || { rep, scored: 0, met: 0, by: {} }; cards = [singleCard(e, "rate", "closer", "sr"), singleCard(e, "count", "closer", "aa")]; }
  } else if (vpScope) {
    const m = Object.values(A).filter((e) => inScope(e.rep) && isVPrep(e.rep));
    cards = [groupCard(m, "rate", "Vice Presidents", "VP", "sr"), groupCard(m, "count", "Vice Presidents", "VP", "aa")];
  } else if (lpScope) {
    const m = Object.values(L).filter((e) => inScope(e.rep));
    cards = [groupCard(m, "rate", "Listing Partners", "LP", "sr"), groupCard(m, "count", "Listing Partners", "LP", "aa")];
  } else if (!noOrg) {
    const m = Object.values(S).filter((e) => inScope(e.rep) && !isVPrep(e.rep));
    cards = [groupCard(m, "rate", "Acquisition Managers", "AM", "sr"), groupCard(m, "count", "Acquisition Managers", "AM", "aa")];
  } else {
    const am = Object.values(S).filter((e) => inScope(e.rep) && !isVPrep(e.rep));
    const vp = Object.values(A).filter((e) => inScope(e.rep) && isVPrep(e.rep));
    const lp = Object.values(L).filter((e) => inScope(e.rep));
    cards = [groupCard(am, "rate", "Acquisition Managers", "AM", "sr-am"), groupCard(vp, "rate", "Vice Presidents", "VP", "sr-vp"),
      groupCard(am, "count", "Acquisition Managers", "AM", "aa-am"), groupCard(vp, "count", "Vice Presidents", "VP", "aa-vp")];
    if (lp.length) cards.push(groupCard(lp, "rate", "Listing Partners", "LP", "sr-lp"), groupCard(lp, "count", "Listing Partners", "LP", "aa-lp"));
  }
  return (<div className="flex flex-col gap-4">
    {part !== "breakout" && <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(248px, 1fr))" }}>{cards}</div>}
    {part !== "rate" && <ApptOutcomeBreakout groups={outcomes} />}
  </div>);
}

function ListingPartnerView({ store, dir, range, lp }) {
  const inR = (d) => { if (!range) return true; const t = parseDate(d); return !!(t && t >= range.start && t <= range.end); };
  // Listing pipeline (snapshot — these tabs carry no date), matched to this partner by tab name.
  const pipe = (store.listing_pipeline || []).filter((r) => nameMatch(lp, tabLP(r.sourceTab)));
  const SIGNED = /signed listing|on market|under contract|closed won/i; // signed-listing milestone or beyond
  const signedRev = pipe.filter((r) => SIGNED.test(String(r.stage || ""))).reduce((s, r) => s + num(r.forecast), 0);
  const pipeByStage = (() => { const m = {}; pipe.forEach((r) => { const k = String(r.stage || "").trim() || "(unset)"; m[k] = (m[k] || 0) + num(r.forecast); });
    return Object.entries(m).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value); })();
  // Closed revenue via the Listing Partner column on closed deals, date-gated.
  const closed = (store.closed_opps || []).filter((r) => nameMatch(lp, r.listingPartner) && inR(r.closeDate));
  const closedRev = closed.reduce((s, r) => s + num(r.revenue), 0);
  const closedByMonth = (() => { const m = {}; closed.forEach((r) => { const k = monthKey(r.closeDate); if (k) m[k] = (m[k] || 0) + num(r.revenue); });
    return Object.entries(m).sort().slice(-12).map(([label, value]) => ({ label, value })); })();
  // Appointments assigned to this partner (they're the closer), date-gated; setter = Created By.
  const appts = (store.listing_appts || []).filter((r) => nameMatch(lp, r.rep) && inR(r.date));
  const isMet = (a) => /met/i.test(String(a.outcome || "")) && !/no show|missed/i.test(String(a.outcome || ""));
  const scored = appts.filter((a) => { const o = String(a.outcome || "").trim(); return o && !/^no outcome$/i.test(o); });
  const attended = scored.filter(isMet).length;
  const showRate = scored.length ? attended / scored.length : 0;
  const cnt = (rows, keyFn) => { const m = {}; rows.forEach((r) => { const k = String(keyFn(r) || "").trim() || "(unset)"; m[k] = (m[k] || 0) + 1; });
    const tot = rows.length || 1; return Object.entries(m).map(([label, count]) => ({ label, count, pct: count / tot })).sort((a, b) => b.count - a.count); };
  const card = (label, value, format, dataset) => ({ kpi: { id: label, label, format, dataset }, result: { value, target: null, progress: null, variance: null, status: "none", rows: [] } });
  const cards = [
    card("Forecasted Rev · Signed Listing", signedRev, "currency", "listing_pipeline"),
    card("Closed Revenue", closedRev, "currency", "closed_opps"),
    card("Appointments Attended", attended, "number", "listing_appts"),
    card("Appt Show Rate", showRate, "percent", "listing_appts"),
  ];
  const empty = (t) => <div className="text-[12px]" style={{ color: T.faint }}>{t}</div>;
  return (<div className="flex flex-col gap-5">
    <div className="text-[12px]" style={{ color: T.faint }}>Listing Partner view · <span style={{ color: T.sub }}>{lp}</span> — deal metrics track signed listings; appointments are scored on those assigned to {lp}, broken out by who set them.</div>
    <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
      {cards.map((c) => <KpiCard key={c.kpi.id} kpi={c.kpi} result={c.result} breakout={null} spark={null} />)}
      <div className="rounded-2xl p-4 flex flex-col gap-2" style={{ background: T.card, border: `1px dashed ${T.border}` }}>
        <span className="text-[13px] font-medium" style={{ color: T.sub }}>Deals to Signed Listing</span>
        <span className="text-[13px]" style={{ color: T.faint }}>Pending your report — will wire in when it lands.</span>
      </div>
    </div>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
      <Panel title={`Appointment outcomes — ${lp}`}>{appts.length ? <Bars items={cnt(appts, (a) => a.outcome)} /> : empty("No appointments in range.")}</Panel>
      <Panel title={`Who set the appointments — ${lp}`}>{appts.length ? <Bars items={cnt(appts, (a) => a.createdBy)} tint={T.chart[2]} /> : empty("No appointments in range.")}</Panel>
    </div>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
      <Panel title={`Closed revenue by month — ${lp}`}>{closedByMonth.length ? <MoneyBars items={closedByMonth} fmtVal={(v) => fmt(v, "currency")} /> : empty("No closed revenue in range.")}</Panel>
      <Panel title={`Listing pipeline by stage — ${lp}`}>{pipeByStage.length ? <MoneyBars items={pipeByStage} tint={T.chart[1]} fmtVal={(v) => fmt(v, "currency")} /> : empty("No listing pipeline found for this partner.")}</Panel>
    </div>
  </div>);
}
// ── DISPOSITIONS ─────────────────────────────────────────────────────────────────────────────────────
// Config-driven so new stages/statuses drop in without touching the view. Confirmed with JP:
//   • Active = opps being marketed to buyers (Pre Marketing / Delayed Marketing / Marketing)
//   • Pre Closing folds into Closed/successful; Deals w/ Issues gets its own Watchlist bucket
const DISPO_ACTIVE_STAGES = ["Pre Marketing", "Delayed Marketing", "Marketing"];
const DISPO_OUTCOME_BUCKETS = [
  { key: "closed", label: "Closed / Successful", tone: "good", stages: ["Closed Won", "Closed With Escrow", "Closed in Accounting Reconciliation", "Pre Closing"] },
  { key: "uc",     label: "Under Contract",      tone: "good", stages: ["Under Contract"] },
  { key: "arip",   label: "Buyer ARIP",          tone: "good", stages: ["Buyer ARIP"] },
  { key: "watch",  label: "Watchlist · Deals w/ Issues", tone: "warn", stages: ["Deals w/ Issues"] },
  { key: "dead",   label: "Dead",                tone: "bad",  stages: ["Dead"] },
];
// Current campaign-member status ordered as the dispositions funnel (buyer journey).
const DISPO_STATUS_FUNNEL = ["New", "Sent", "Responded", "Interested", "Follow-Up Required", "Contact Attempted",
  "Confirmed Walkthrough", "Can't Attend Walkthrough", "Walkthrough Attended - New", "Walkthrough Attended - Interested",
  "Walkthrough Attended - Offer Made", "Walkthrough Attended - Not Interested", "Not Interested", "Prospect"];
// Cumulative "ever-reached" milestones from the campaign-member checkboxes (sparse now, backfills over time).
const DISPO_CUMULATIVE = [
  { key: "cbInterested", label: "Interested" },
  { key: "cbConfirmed",  label: "Confirmed Walkthrough" },
  { key: "cbWalkNew",    label: "Walkthrough Attended" },
  { key: "cbOffer",      label: "Offer Made" },
];
const OFFER_STATUS = "Walkthrough Attended - Offer Made";
// Milestone ladder for the per-campaign live feed. rank orders the funnel; a member's "reached" level =
// max(current-status rank, highest checked-checkbox rank), so reached counts are monotonic/inclusive
// (reaching Offer implies Interested) even while the newer checkbox fields are still backfilling.
const DISPO_MILESTONES = [
  { rank: 1, key: "cbInterested", label: "Interested" },
  { rank: 2, key: "cbConfirmed",  label: "Confirmed WT" },
  { rank: 3, key: "cbWalkNew",    label: "WT Attended" },
  { rank: 4, key: "cbOffer",      label: "Offer Made" },
];
const dispoCurRank = (st) => { st = String(st ?? "").trim();
  if (st === OFFER_STATUS) return 4;
  if (/^Walkthrough Attended/.test(st)) return 3;
  if (st === "Confirmed Walkthrough") return 2;
  if (st === "Interested") return 1; return 0; };

function DispoStat({ label, value, sub, tag }) {
  return (
    <div className="rounded-2xl p-4" style={{ background: T.card, border: `1px solid ${T.border}` }}>
      <div className="flex items-center gap-2">
        <div className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>{label}</div>
        {tag && <DispoTag kind={tag} />}
      </div>
      <div className="text-[26px] font-bold leading-tight mt-1" style={{ color: T.ink, fontVariantNumeric: "tabular-nums" }}>{value}</div>
      {sub && <div className="text-[11px] mt-0.5" style={{ color: T.sub }}>{sub}</div>}
    </div>);
}
// Tags every metric with the lens it uses, so it's unambiguous which numbers move when the date picker changes.
function DispoTag({ kind }) {
  const dated = kind === "dated";
  return (
    <span className="text-[9px] uppercase tracking-wide font-semibold px-1.5 py-0.5 rounded" title={dated ? "Follows the date filter (by opportunity close date)" : "Live snapshot — current state as of the latest sync; not affected by the date filter"}
      style={{ background: dated ? T.accentSoft : T.track, color: dated ? T.accent : T.faint, whiteSpace: "nowrap" }}>
      {dated ? "date-filtered" : "as of now"}</span>);
}
function DispoBars({ items, tint }) {
  const max = Math.max(1, ...items.map((x) => x.value));
  const color = (it) => it.tone === "good" ? T.pos || T.accent : it.tone === "bad" ? (T.neg || T.warn) : it.tone === "warn" ? T.warn : (tint || T.accent);
  if (!items.length) return <div className="text-[13px] py-6 text-center" style={{ color: T.sub }}>No records.</div>;
  return (
    <div className="flex flex-col gap-2">
      {items.map((it) => (
        <div key={it.label} className="flex items-center gap-3">
          <div className="text-[12px] shrink-0" style={{ color: T.sub, width: 210, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={it.label}>{it.label}</div>
          <div className="flex-1 h-[18px] rounded" style={{ background: T.track, position: "relative", minWidth: 40 }}>
            <div style={{ position: "absolute", inset: 0, width: `${(it.value / max) * 100}%`, background: color(it), borderRadius: 4, minWidth: it.value > 0 ? 3 : 0 }} />
          </div>
          <div className="text-[12px] text-right shrink-0" style={{ color: T.ink, width: 62, fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>{it.value.toLocaleString()}</div>
        </div>))}
    </div>);
}

// Underwriting view. Two lenses, each tagged: cycle time (Appt Set -> UW Complete, windowed by appt-set date)
// and closed-deal accuracy (valuation delta, dated by close date via Opp-ID join to Closed Opps; undated deals
// are counted in every window). Accuracy delta = David's formula: (sold-asIs)/sold when sold>asIs else
// (asIs-sold)/asIs — always >=0, lower is better. Back-End (flips) use the front-end opp's ARV (matched by
// Opportunity Name) vs the back-end sold price instead of as-is. Org Team/Rep scope runs through applyFilters
// on the underwriter/DD fields.
// ── Underwriting › Appointments → ARIP, contract reviews, and deals that died over numbers after ARIP ──────────
// Contract reviews: Subject exactly "Contract Review" (isContractReview). Set = by Created Date, Attended = Appointment
// Met by Start, show rate = met ÷ scheduled (cancelled / rescheduled left out). Credited to the assigned VP.
// Conversion: each attended appointment (by Start, in the period) counts as converted when its opportunity entered ARIP
// on or after the appointment day (Opps - ARIP tabs, matched by opportunity name, any later date). Types by Event Type:
// In Person (contract reviews taken out), Virtual, Follow Up; plus Contract Review by subject.
// Died over numbers: Dead Opportunity Reason is one of UW_NUMBERS_REASONS and the deal died on or after its ARIP date,
// dated by Last Deaded Date; compared with deals out of ARIP in the same period (Opps - Out of ARIP, unique opps).
const UW_NUMBERS_REASONS = ["Underwater", "Seller backed out", "Seller attorney killed deal", "Underwriting is wrong", "Can't list a Novate"];
const uwReasonKey = (v) => String(v ?? "").replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();
const UW_NUMBERS_SET = new Set(UW_NUMBERS_REASONS.map(uwReasonKey));
const UW_CONV_TYPES = [
  { key: "ip", label: "In-person (IPs)", test: (r) => !isContractReview(r) && /in\s*person/i.test(String(r.eventType ?? "")) },
  { key: "virtual", label: "Virtuals", test: (r) => !isContractReview(r) && /virtual/i.test(String(r.eventType ?? "")) },
  { key: "fu", label: "Follow-ups (FUs)", test: (r) => !isContractReview(r) && /follow.?up/i.test(String(r.eventType ?? "")) },
  { key: "cr", label: "Contract reviews", test: (r) => isContractReview(r) },
];
function uwFunnel(store, range, dir) {
  const inR = (d) => { if (!range) return true; const t = parseDate(d); return !!t && t >= range.start && t <= range.end; };
  const rep = (r) => String(r.rep ?? "").trim() || "(unassigned)";
  const isVp = (n) => isVpRole((dir && dir.byRep && dir.byRep[n] && dir.byRep[n].role) || "");
  // contract reviews
  const set = (store.appointments || []).filter((r) => isContractReview(r) && inR(r.date));
  const sched = (store.appointments_attended || []).filter((r) => isContractReview(r) && inR(r.date));
  const crRows = new Map(), crRow = (n) => { if (!crRows.has(n)) crRows.set(n, { name: n, set: 0, sched: 0, met: 0 }); return crRows.get(n); };
  set.forEach((r) => crRow(rep(r)).set++);
  sched.forEach((r) => { if (apptExcluded(r.outcome)) return; const x = crRow(rep(r)); x.sched++; if (apptAttended(r.outcome)) x.met++; });
  const crList = [...crRows.values()].sort((a, b) => b.met - a.met || b.set - a.set);
  const cr = { set: set.length, sched: crList.reduce((a, x) => a + x.sched, 0), met: crList.reduce((a, x) => a + x.met, 0), rows: crList };
  // first ARIP date per opportunity name (any date)
  const firstArip = new Map(); (store.arip_entered || []).forEach((r) => { const k = oppNameKey(r.name), t = parseDate(r.date); if (!k || !t) return;
    if (!firstArip.has(k) || t < firstArip.get(k)) firstArip.set(k, t); });
  const aripLoaded = firstArip.size > 0;
  const att = (store.appointments_attended || []).filter((r) => inR(r.date) && !r.lpAssigned && apptAttended(r.outcome));
  const conv = new Map(), cRow = (n) => { if (!conv.has(n)) conv.set(n, { name: n, vp: isVp(n), t: Object.fromEntries(UW_CONV_TYPES.map((x) => [x.key, { n: 0, arip: 0 }])) }); return conv.get(n); };
  const tot = Object.fromEntries(UW_CONV_TYPES.map((x) => [x.key, { n: 0, arip: 0 }]));
  att.forEach((r) => { const ty = UW_CONV_TYPES.find((x) => x.test(r)); if (!ty) return; const a = parseDate(r.date), f = firstArip.get(oppNameKey(r.name));
    const hit = !!(a && f && f >= new Date(a.getFullYear(), a.getMonth(), a.getDate())); const row = cRow(rep(r));
    row.t[ty.key].n++; tot[ty.key].n++; if (hit) { row.t[ty.key].arip++; tot[ty.key].arip++; } });
  const vpRows = [...conv.values()].filter((x) => x.vp).sort((a, b) => UW_CONV_TYPES.reduce((s, t) => s + b.t[t.key].n, 0) - UW_CONV_TYPES.reduce((s, t) => s + a.t[t.key].n, 0));
  // died over numbers after ARIP vs deals out of ARIP
  const deadRows = store.dead_after_arip || [];
  const after = deadRows.filter((r) => { const d = parseDate(r.date), a = parseDate(r.aripDate); return inR(r.date) && d && a && d >= a; });
  const numbers = after.filter((r) => UW_NUMBERS_SET.has(uwReasonKey(r.reason)));
  const byReason = UW_NUMBERS_REASONS.map((k) => ({ label: k, n: numbers.filter((r) => uwReasonKey(r.reason) === uwReasonKey(k)).length }));
  const outIds = new Set(); (store.arip_out || []).forEach((r) => { if (inR(r.date) && isAripOut(r.newValue)) outIds.add(sfId15(r.id) || oppNameKey(r.name)); });
  const by = (f) => { const m = new Map(); numbers.forEach((r) => { const k = String((f === "vp" ? r.vp || r.owner : r[f]) ?? "").trim() || "(none)"; m.set(k, (m.get(k) || 0) + 1); });
    return [...m.entries()].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n); };
  return { cr, conv: { rows: vpRows, tot, aripLoaded, attended: att.length },
    dead: { loaded: deadRows.length > 0, afterArip: after.length, numbers: numbers.length, byReason, out: outIds.size,
      byUw: by("underwriter"), byVp: by("vp"), list: numbers.slice().sort((a, b) => String(b.deadAt).localeCompare(String(a.deadAt))) } };
}
const UW_DEAD_SOQL = `SELECT Id, Name, Dead_Opportunity_Reason__c, Last_Deaded_Date__c, Arip_Date__c, RecordType.Name, Owner.Name, Acquisition_Manager__r.Name, Leead_Manager__r.Name, Underwriter__r.Name, Due_Diligence_Specialist__r.Name FROM Opportunity WHERE StageName = 'Dead' AND Arip_Date__c != null AND Last_Deaded_Date__c >= 2025-01-01T00:00:00Z ORDER BY Last_Deaded_Date__c DESC`;
function UwFunnelPanels({ f, spanLabel }) {
  const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "—");
  const th = { padding: "7px 10px", fontSize: 10.5, textTransform: "uppercase", letterSpacing: ".04em", color: T.faint, fontWeight: 600, borderBottom: `1px solid ${T.border}` };
  const td = { padding: "7px 10px", fontSize: 12.5, borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums" };
  const Cell = ({ c }) => (<td style={{ ...td, textAlign: "right" }}>{c.n ? <><b style={{ color: T.ink }}>{pct(c.arip, c.n)}</b> <span style={{ color: T.faint }}>· {c.arip} of {c.n}</span></> : <span style={{ color: T.faint }}>—</span>}</td>);
  const D = f.dead;
  const fmtD = (v) => { const t = parseDate(v); return t ? t.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—"; };
  return (<>
    <Panel title="Contract reviews — set and attended">
      <div className="flex items-start gap-2 flex-wrap mb-3"><DispoTag kind="dated" /><span className="text-[11px]" style={{ color: T.faint }}>set by created date · attended by start date · {spanLabel} · also on the Sales tab</span></div>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        <UwStat label="Contract reviews set" value={f.cr.set.toLocaleString()} sub="booked in the period" />
        <UwStat label="Contract reviews attended" value={f.cr.met.toLocaleString()} sub={`met · of ${f.cr.sched} scheduled`} />
        <UwStat label="Show rate" value={pct(f.cr.met, f.cr.sched)} sub="met ÷ scheduled · excl. cancelled & rescheduled" />
      </div>
      {f.cr.rows.length > 0 && (<div className="mt-4 overflow-x-auto"><table className="w-full" style={{ borderCollapse: "collapse" }}>
        <thead><tr><th style={{ ...th, textAlign: "left" }}>Assigned to</th><th style={{ ...th, textAlign: "right" }}>Set</th><th style={{ ...th, textAlign: "right" }}>Attended</th><th style={{ ...th, textAlign: "right" }}>Show rate</th></tr></thead>
        <tbody>{f.cr.rows.map((x) => (<tr key={x.name}><td style={{ ...td, color: T.ink }}>{x.name}</td><td style={{ ...td, textAlign: "right" }}>{x.set}</td>
          <td style={{ ...td, textAlign: "right" }}>{x.met}</td><td style={{ ...td, textAlign: "right" }}>{pct(x.met, x.sched)}</td></tr>))}</tbody></table></div>)}
    </Panel>
    <Panel title="VP conversion to ARIP — by appointment type">
      <div className="flex items-start gap-2 flex-wrap mb-3"><DispoTag kind="dated" /><span className="text-[11px]" style={{ color: T.faint }}>attended appointments by start date · {spanLabel} · converted = that opportunity entered ARIP on or after the appointment</span></div>
      {!f.conv.aripLoaded ? <div className="text-[12px]" style={{ color: T.warn }}>Waiting on the Opps - ARIP tabs (Opportunities workbook).</div> : (
        <div className="overflow-x-auto"><table className="w-full" style={{ borderCollapse: "collapse", minWidth: 640 }}>
          <thead><tr><th style={{ ...th, textAlign: "left" }}>VP (assigned)</th>{UW_CONV_TYPES.map((t) => <th key={t.key} style={{ ...th, textAlign: "right" }}>{t.label}</th>)}</tr></thead>
          <tbody>{f.conv.rows.map((x) => (<tr key={x.name}><td style={{ ...td, color: T.ink }}>{x.name}</td>{UW_CONV_TYPES.map((t) => <Cell key={t.key} c={x.t[t.key]} />)}</tr>))}
            <tr style={{ background: T.zebra }}><td style={{ ...td, fontWeight: 700, color: T.ink }}>All attended (company)</td>{UW_CONV_TYPES.map((t) => <Cell key={t.key} c={f.conv.tot[t.key]} />)}</tr></tbody></table></div>)}
      <div className="text-[11px] mt-2" style={{ color: T.faint }}>Each cell = % of attended appointments of that type whose opportunity reached ARIP, with the counts. In-person excludes contract reviews (they have their own column). The company row covers every attendee, not only VPs. Listing Partner appointments are left out.</div>
    </Panel>
    <Panel title="Deals that died over the numbers after ARIP — vs deals out of ARIP">
      <div className="flex items-start gap-2 flex-wrap mb-3"><DispoTag kind="dated" /><span className="text-[11px]" style={{ color: T.faint }}>died by last deaded date · out of ARIP by edit date · {spanLabel}</span></div>
      {!D.loaded ? (<div className="text-[12px] leading-relaxed" style={{ color: T.warn }}>Waiting on the <b>Dead After ARIP</b> tab in the Underwriting workbook. Add a Coefficient import (Salesforce → Custom SOQL Query) on a new tab named "Dead After ARIP", refresh hourly, with:
        <pre className="mt-1 p-2 rounded-lg text-[11px]" style={{ background: T.track, color: T.sub, whiteSpace: "pre-wrap" }}>{UW_DEAD_SOQL}</pre></div>) : (<>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <UwStat label="Died over numbers" value={D.numbers.toLocaleString()} sub="after ARIP · reasons below" tone={D.numbers ? T.bad : T.ink} />
          <UwStat label="Deals out of ARIP" value={D.out.toLocaleString()} sub="moved past ARIP in the period" />
          <UwStat label="Numbers deaths per deal out" value={D.out ? `${D.numbers} : ${D.out}` : "—"} sub={D.out ? `${Math.round((D.numbers / D.out) * 100)}% as many as moved out` : "no deals out of ARIP"} />
          <UwStat label="All deaths after ARIP" value={D.afterArip.toLocaleString()} sub="any reason, for context" />
        </div>
        <div className="grid md:grid-cols-3 gap-4 mt-4">
          {[["By reason", D.byReason.map((x) => ({ name: x.label, n: x.n }))], ["By underwriter", D.byUw], ["By VP (or opp owner)", D.byVp]].map(([h, rows]) => (<div key={h}>
            <div className="text-[11px] uppercase tracking-wide mb-1" style={{ color: T.faint }}>{h}</div>
            <table className="w-full" style={{ borderCollapse: "collapse" }}><tbody>{rows.length ? rows.map((x) => (<tr key={x.name}><td style={{ ...td, color: T.ink }}>{x.name}</td><td style={{ ...td, textAlign: "right" }}>{x.n}</td></tr>))
              : <tr><td style={{ ...td, color: T.faint }}>None in the period</td></tr>}</tbody></table></div>))}
        </div>
        {D.list.length > 0 && (<div className="mt-4 overflow-x-auto"><table className="w-full" style={{ borderCollapse: "collapse" }}>
          <thead><tr>{["Deal", "Reason", "ARIP date", "Died", "Underwriter", "VP / owner"].map((h) => <th key={h} style={{ ...th, textAlign: "left" }}>{h}</th>)}</tr></thead>
          <tbody>{D.list.map((r) => (<tr key={r.id}><td style={{ ...td }}><a href={`https://leveragecompanies.lightning.force.com/lightning/r/Opportunity/${r.id}/view`} target="_blank" rel="noreferrer" style={{ color: T.accent }}>{r.name}</a></td>
            <td style={td}>{String(r.reason ?? "").trim()}</td><td style={td}>{fmtD(r.aripDate)}</td><td style={td}>{fmtD(r.date)}</td><td style={td}>{r.underwriter || "—"}</td><td style={td}>{r.vp || r.owner || "—"}</td></tr>))}</tbody></table></div>)}
        <div className="text-[11px] mt-2" style={{ color: T.faint }}>Died over numbers = Dead Opportunity Reason {UW_NUMBERS_REASONS.join(", ")}, on deals that died on or after their ARIP date (Dead After ARIP tab). Deals out of ARIP = unique opps that moved past ARIP in the period (Opps - Out of ARIP).</div>
      </>)}
    </Panel>
  </>);
}
// ── Underwriting Audit: Off Market / On Market accuracy (hand-off "Underwriting Accuracy Tiles", Jackson, Nov 13) ──
// Two pre-aggregated values read straight from the Underwriting Audit workbook's "Leverage Closed Metrics Summary" tab.
// They cover every closed deal in that sheet, so they do NOT follow the date / team filters. The cells are found by their
// labels, not by address, so moving or inserting rows in the sheet doesn't break them:
//  · Off Market = the "AvgIf Function" result next to the label in the OFF MARKET column block (E6 on Nov 13);
//  · On Market  = the cell under the "ON MARKET ACCUARCY" label (G9:H9, custom format "99.2% As-Is Accuracy").
// Values are read UNFORMATTED (raw numbers). A missing tab, a missing label or a cell that isn't a number shows "—" and the
// reason, never a wrong number. The workbook must stay shared "Anyone with the link → Viewer".
const UW_AUDIT = { id: "1J-1wI_8QLKqHPGhtpXypB3GpH-3UytqGncKyrlbZI6I", tab: "Leverage Closed Metrics Summary",
  url: "https://docs.google.com/spreadsheets/d/1J-1wI_8QLKqHPGhtpXypB3GpH-3UytqGncKyrlbZI6I/edit?gid=1890913961" };
function findUwAuditValues(rows) {
  const cells = []; (rows || []).forEach((r, i) => (r || []).forEach((v, j) => cells.push({ i, j, v })));
  const lab = (re) => cells.find((c) => typeof c.v === "string" && re.test(c.v));
  const at = (i, j) => (rows[i] || [])[j];
  const read = (v, where) => (typeof v === "number" && isFinite(v) ? { value: v } : { value: null,
    error: v == null || v === "" ? `${where} is empty` : `${where} shows ${JSON.stringify(v)}${/^#/.test(String(v)) ? " (a formula error in the sheet)" : ", not a number"}` });
  const offL = lab(/off\s*market\s*acc/i), onL = lab(/on\s*market\s*acc/i);
  let off;
  if (!offL) off = { value: null, error: 'No "OFF MARKET ACCURACY" label on the tab' };
  else { const avg = cells.find((c) => c.j === offL.j && typeof c.v === "string" && /avg\s*if/i.test(c.v));
    off = avg ? read(at(avg.i, avg.j + 1), "The Off Market AvgIf Function cell") : { value: null, error: 'No "AvgIf Function" label above OFF MARKET ACCURACY' }; }
  const on = onL ? read(at(onL.i + 1, onL.j), "The cell under ON MARKET ACCURACY") : { value: null, error: 'No "ON MARKET ACCURACY" label on the tab' };
  return { off, on };
}
function useUwAudit() {
  const [st, setSt] = useState({ loading: !!API_KEY });
  useEffect(() => { if (!API_KEY) return; let dead = false;
    const range = encodeURIComponent(`'${UW_AUDIT.tab}'!A1:Z60`);
    fetch(`${SHEETS_API}/${UW_AUDIT.id}/values/${range}?valueRenderOption=UNFORMATTED_VALUE&key=${API_KEY}&_=${Date.now()}`)
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => { if (dead) return;
        if (!ok) { const msg = (j && j.error && j.error.message) || "Couldn't read the Underwriting Audit sheet"; console.warn("[Underwriting Audit]", msg);
          setSt({ off: { value: null, error: msg }, on: { value: null, error: msg }, at: new Date() }); return; }
        const v = findUwAuditValues(j.values || []); [v.off, v.on].forEach((x) => x.error && console.warn("[Underwriting Audit]", x.error));
        setSt({ ...v, at: new Date() }); })
      .catch((e) => { if (dead) return; const msg = String(e && e.message || e); console.warn("[Underwriting Audit]", msg); setSt({ off: { value: null, error: msg }, on: { value: null, error: msg }, at: new Date() }); });
    return () => { dead = true; }; }, []);
  return st;
}
function UwAuditTiles({ audit }) {
  const note = "All closed deals in the Underwriting Audit sheet (Leverage Closed Metrics Summary). Not affected by date or team filters.";
  const Tile = ({ label, x, fmt }) => (<a href={UW_AUDIT.url} target="_blank" rel="noreferrer" title={x && x.error ? x.error : note}
    className="rounded-2xl p-4 block" style={{ background: T.card, border: `1px solid ${T.border}`, textDecoration: "none" }}>
    <div className="flex items-center gap-2 flex-wrap"><div className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>{label}</div>
      <span className="text-[10px] rounded-full px-2 py-0.5" title={note} style={{ background: T.track, color: T.sub, border: `1px solid ${T.border}` }}>All closed deals · not filtered</span></div>
    <div className="text-[26px] font-bold leading-tight mt-1" style={{ color: x && x.value != null ? T.ink : T.faint, fontVariantNumeric: "tabular-nums" }}>
      {!x ? "…" : x.value != null ? fmt(x.value) : <>— <span title={x.error} style={{ color: T.warn, fontSize: 16 }}>⚠</span></>}</div>
    <div className="text-[11px] mt-0.5" style={{ color: x && x.error ? T.warn : T.sub }}>{x && x.error ? x.error : "from the Underwriting Audit sheet · opens it"}</div></a>);
  return (<div className="mb-4">
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <Tile label="Off Market Accuracy" x={audit.loading ? null : audit.off} fmt={(v) => `${(v * 100).toFixed(1)}¢ on the dollar`} />
      <Tile label="On Market Accuracy" x={audit.loading ? null : audit.on} fmt={(v) => `${(v * 100).toFixed(1)}%`} />
    </div>
    <div className="text-[11px] mt-1.5" style={{ color: T.faint }}>Read straight from the Underwriting Audit sheet{audit.at ? ` · as of ${audit.at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}` : ""}. These two cover every closed deal in that sheet and stay the same whatever period or team is picked; the numbers below follow the filters.</div>
  </div>);
}
function UwStat({ label, value, sub, tag, tone }) {
  return (<div className="rounded-2xl p-4" style={{ background: T.card, border: `1px solid ${T.border}` }}>
    <div className="flex items-center gap-2"><div className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>{label}</div>{tag && <DispoTag kind={tag} />}</div>
    <div className="text-[26px] font-bold leading-tight mt-1" style={{ color: tone || T.ink, fontVariantNumeric: "tabular-nums" }}>{value}</div>
    {sub && <div className="text-[11px] mt-0.5" style={{ color: T.sub }}>{sub}</div>}</div>);
}
function UwTable({ cols, rows }) {
  if (!rows.length) return <div className="text-[13px] py-4 text-center" style={{ color: T.sub }}>No records.</div>;
  return (<div className="overflow-x-auto"><table className="w-full text-[12px]" style={{ borderCollapse: "collapse" }}>
    <thead><tr>{cols.map((c, i) => (<th key={c.key} className="text-left font-semibold py-1.5 px-2" style={{ color: T.faint, textAlign: i ? "right" : "left", borderBottom: `1px solid ${T.border}`, whiteSpace: "nowrap" }}>{c.label}</th>))}</tr></thead>
    <tbody>{rows.map((r, ri) => (<tr key={ri} style={{ background: ri % 2 ? T.track : "transparent" }}>
      {cols.map((c, i) => (<td key={c.key} className="py-1.5 px-2" style={{ color: i ? T.ink : T.sub, textAlign: i ? "right" : "left", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{c.fmt ? c.fmt(r[c.key], r) : r[c.key]}</td>))}
    </tr>))}</tbody></table></div>);
}
const UW_TREND_TIP = { border: `1px solid ${T.border}`, borderRadius: 10, fontSize: 12, background: T.card, color: T.ink, boxShadow: T.shadow };
// ── Sales › Tier One ─────────────────────────────────────────────────────────────────────────────────────────────
// Everything with Lead Source Call Center or Text Message Campaign, by the Tier 1 Agent on the record, for the period:
// leads created (Created Date), leads converted (Converted Date), appointments (Date/Time is Appt Set), ARIPs (Arip Date),
// deal review (Date Moved to Deal Review), closed (a Closed… stage with its Close Date in the period, + Total Forecasted
// Revenue). Each stage is counted on its own date, so the rates compare counts in the same period.
const T1_SOURCES = [["all", "All"], ["Call Center", "Call Center"], ["Text Message Campaign", "Texting"]];
const t1Day = (v) => { const s = String(v ?? "").trim(); if (!s) return null; return parseDate(/T\d/.test(s) ? isoToLocalDate(s) : s); };
const t1Closed = (st) => /^closed/i.test(String(st ?? "").trim()) && !/lost/i.test(String(st ?? ""));
function tierOne(store, range, src) {
  const inR = (v) => { const t = t1Day(v); return !!t && (!range || (t >= range.start && t <= range.end)); };
  const okSrc = (r) => src === "all" || String(r.source ?? "").trim() === src;
  const L = (store.tier1_leads || []).filter(okSrc), O = (store.tier1_opps || []).filter(okSrc);
  const agentOf = (r) => String(r.agent ?? "").trim() || "(no Tier 1 agent)";
  const rows = new Map(), row = (n) => { if (!rows.has(n)) rows.set(n, { name: n, leads: 0, conv: 0, appts: 0, arip: 0, dr: 0, closed: 0, rev: 0 }); return rows.get(n); };
  const tot = { leads: 0, conv: 0, appts: 0, arip: 0, dr: 0, closed: 0, rev: 0 };
  const add = (r, k, v = 1) => { row(agentOf(r))[k] += v; tot[k] += v; };
  L.forEach((r) => { if (inR(r.created)) add(r, "leads"); if (/^true$/i.test(String(r.converted ?? "")) && inR(r.convDate)) add(r, "conv"); });
  O.forEach((r) => { if (inR(r.apptSet)) add(r, "appts"); if (inR(r.aripDate)) add(r, "arip"); if (inR(r.drDate)) add(r, "dr");
    if (t1Closed(r.stage) && inR(r.closeDate)) { add(r, "closed"); add(r, "rev", num(r.revenue)); } });
  const list = [...rows.values()].filter((x) => x.leads || x.conv || x.appts || x.arip || x.dr || x.closed)
    .sort((a, b) => (a.name.startsWith("(") ? 1 : 0) - (b.name.startsWith("(") ? 1 : 0) || b.leads - a.leads || b.appts - a.appts);
  const closedList = O.filter((r) => t1Closed(r.stage) && inR(r.closeDate)).sort((a, b) => String(b.closeDate).localeCompare(String(a.closeDate)));
  return { loaded: (store.tier1_leads || []).length > 0 || (store.tier1_opps || []).length > 0, tot, list, closedList,
    agentShare: { leads: tot.leads ? 1 - ((rows.get("(no Tier 1 agent)") || {}).leads || 0) / tot.leads : null } };
}
// Tier One › Talked to a human (1+ min): of the Call Center / Text Message Campaign leads created in the period, how many
// have had at least one smrtPhone call of 1+ minute that someone answered — on the lead itself (WhoId) or, after it
// converted, on its opportunity (WhatId = Converted Opportunity Id). Calls are counted whenever they happened, so a lead
// created this week only shows the calls so far. smrtPhone call logging in Salesforce starts Dec 2025.
const T1_NOT_TALK = /^(no answer|voicemail|voice mail|left voicemail|no answer\/spam|skip|wrong number)$/i;
const t1Ts = (v) => { const s = String(v ?? "").trim(); if (!s) return null;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})$/);
  if (m) { let ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
    if (m[7] !== "Z") { const sg = m[7][0] === "-" ? -1 : 1; ms -= sg * (+m[7].slice(1, 3) * 60 + +m[7].slice(-2)) * 60000; } return new Date(ms); }
  return parseDateTime(s); };
const T1_TALK_BUCKETS = [["sameDay", "Within 24 h"], ["d7", "1–7 days"], ["d30", "8–30 days"], ["d30p", "30+ days"], ["before", "Before lead created"]];
function t1Talk(store, range) {
  const talks = store.t1_talks || [], first = new Map();
  talks.forEach((c) => { const dur = num(c.dur), dispo = String(c.dispo ?? "").trim();
    if (!(dur >= 60) || !dispo || T1_NOT_TALK.test(dispo)) return; const t = t1Ts(c.created); if (!t) return;
    [c.who, c.what].forEach((k) => { k = String(k ?? "").trim(); if (k && (!first.has(k) || t < first.get(k))) first.set(k, t); }); });
  // r140: smrtDialer and other smrtPhone calls (smrtPhone Logs, "All Talks 1min") count too, same 1+ minute / answered rule.
  (store.all_talks || []).forEach((c) => { if (!(num(c.dur) >= 60)) return; const st = String(c.status ?? "").trim(); if (!st || T1_NOT_TALK.test(st) || /^no answer\/spam$|^left voicemail$/i.test(st)) return;
    const t = parseDateTime(c.created); if (!t) return;
    [c.lead, c.opp].forEach((k) => { k = String(k ?? "").trim(); if (k && (!first.has(k) || t < first.get(k))) first.set(k, t); }); });
  const blank = () => ({ leads: 0, talked: 0, sameDay: 0, d7: 0, d30: 0, d30p: 0, before: 0, gaps: [] });
  const by = { all: blank(), "Call Center": blank(), "Text Message Campaign": blank() }, months = new Map();
  (store.tier1_leads || []).forEach((r) => {
    const src = String(r.source ?? "").trim(); if (!by[src]) return;
    const day = t1Day(r.created); if (!day || (range && (day < range.start || day > range.end))) return;
    const created = t1Ts(r.created); let f = null;
    [r.id, r.convOpp].forEach((k) => { k = String(k ?? "").trim(); const t = k && first.get(k); if (t && (!f || t < f)) f = t; });
    const mk = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}`;
    if (!months.has(mk)) months.set(mk, { cc: blank(), tx: blank() });
    [by.all, by[src], src === "Call Center" ? months.get(mk).cc : months.get(mk).tx].forEach((b) => { b.leads++;
      if (!f) return; b.talked++; const d = created ? (f - created) / 86400000 : null;
      if (d == null) return; if (d < 0) b.before++; else { b.gaps.push(d); if (d < 1) b.sameDay++; else if (d <= 7) b.d7++; else if (d <= 30) b.d30++; else b.d30p++; } }); });
  const med = (a) => { if (!a.length) return null; const x = [...a].sort((p, q) => p - q), h = Math.floor(x.length / 2); return x.length % 2 ? x[h] : (x[h - 1] + x[h]) / 2; };
  Object.values(by).forEach((b) => { b.median = med(b.gaps); });
  return { loaded: talks.length > 0, leadsLoaded: (store.tier1_leads || []).length > 0, calls: talks.length, by,
    months: [...months.entries()].sort((a, b) => b[0].localeCompare(a[0])) };
}
const T1_TALK_GOAL = 0.95; // Asana: 95% of leads created should have a 1+ minute human conversation
function TierOneTalkPanel({ store, range }) {
  const t = useMemo(() => t1Talk(store, range), [store, range]);
  const pct = (a, b) => (b ? `${((a / b) * 100).toFixed(1)}%` : "—");
  const days = (d) => d == null ? "—" : d < 1 ? `${Math.max(1, Math.round(d * 24))} h` : `${d.toFixed(1)} days`;
  const th = { padding: "8px 10px", fontSize: 10.5, textTransform: "uppercase", letterSpacing: ".04em", color: T.faint, fontWeight: 600, borderBottom: `1px solid ${T.border}`, textAlign: "right", whiteSpace: "nowrap" };
  const td = { padding: "8px 10px", fontSize: 12.5, borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums", textAlign: "right" };
  if (!t.loaded) return (<Panel title="Talked to a human (1+ min)"><div className="text-[13px]" style={{ color: T.sub }}>
    Waiting on the "Tier 1 Talks - Leads" and "Tier 1 Talks - Opps" tabs in the Leads workbook (Homes Dashboard Pt 1 (Leads)).</div></Panel>);
  const rows = [["All Tier One", t.by.all], ["Call Center", t.by["Call Center"]], ["Texting", t.by["Text Message Campaign"]]];
  return (<Panel title="Leads with a human conversation (1+ min) — goal 95% of Call Center and Texting leads created">
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
      {rows.map(([l, b]) => (<div key={l} className="rounded-2xl p-4" style={{ background: T.card, border: `1px solid ${T.border}` }}>
        <div className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>{l}</div>
        {(() => { const r = b.leads ? b.talked / b.leads : null, col = r == null ? T.faint : r >= T1_TALK_GOAL ? T.good : r >= T1_TALK_GOAL * 0.7 ? T.warn : T.bad;
          return (<div className="flex items-baseline gap-2 mt-1"><span className="text-[28px] font-bold leading-tight" style={{ color: T.ink, fontVariantNumeric: "tabular-nums" }}>{pct(b.talked, b.leads)}</span>
            <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded" style={{ color: col, background: T.track }}>goal {Math.round(T1_TALK_GOAL * 100)}%</span></div>); })()}
        <div className="h-1.5 rounded-full mt-2 relative" style={{ background: T.track }}>
          <div className="h-1.5 rounded-full" style={{ width: `${Math.min(100, b.leads ? (b.talked / b.leads) * 100 : 0)}%`, background: b.leads && b.talked / b.leads >= T1_TALK_GOAL ? T.good : T.accent }} />
          <div style={{ position: "absolute", left: `${T1_TALK_GOAL * 100}%`, top: -3, width: 2, height: 12, background: T.ink, opacity: 0.5 }} title="95% goal" /></div>
        <div className="text-[11px] mt-1.5" style={{ color: T.sub }}>{b.talked.toLocaleString()} of {b.leads.toLocaleString()} leads · {b.leads ? Math.max(0, Math.ceil(T1_TALK_GOAL * b.leads) - b.talked).toLocaleString() : 0} more to reach goal · median {days(b.median)} to first talk</div></div>))}
    </div>
    <div className="overflow-x-auto"><table className="w-full" style={{ borderCollapse: "collapse", minWidth: 820 }}>
      <thead><tr><th style={{ ...th, textAlign: "left" }}>Source</th><th style={th}>Leads created</th><th style={th}>Talked 1+ min</th><th style={th}>%</th>
        {T1_TALK_BUCKETS.map(([k, l]) => <th key={k} style={th}>{l}</th>)}<th style={th}>Never</th></tr></thead>
      <tbody>{rows.map(([l, b], i) => (<tr key={l} style={{ fontWeight: i === 0 ? 700 : 400, color: T.ink, background: i === 0 ? T.zebra : "transparent" }}>
        <td style={{ ...td, textAlign: "left" }}>{l}</td><td style={td}>{b.leads.toLocaleString()}</td><td style={td}>{b.talked.toLocaleString()}</td><td style={td}>{pct(b.talked, b.leads)}</td>
        {T1_TALK_BUCKETS.map(([k]) => <td key={k} style={td}>{b[k].toLocaleString()}</td>)}<td style={td}>{(b.leads - b.talked).toLocaleString()}</td></tr>))}</tbody></table></div>
    {t.months.length > 1 && (<div className="overflow-x-auto mt-4"><table className="w-full" style={{ borderCollapse: "collapse", minWidth: 560 }}>
      <thead><tr><th style={{ ...th, textAlign: "left" }}>Created in</th><th style={th}>Call Center</th><th style={th}>Talked %</th><th style={th}>Texting</th><th style={th}>Talked %</th></tr></thead>
      <tbody>{t.months.map(([mk, m]) => (<tr key={mk} style={{ color: T.ink }}>
        <td style={{ ...td, textAlign: "left" }}>{new Date(+mk.slice(0, 4), +mk.slice(5) - 1, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" })}</td>
        <td style={td}>{m.cc.leads.toLocaleString()}</td><td style={td}>{pct(m.cc.talked, m.cc.leads)}</td><td style={td}>{m.tx.leads.toLocaleString()}</td><td style={td}>{pct(m.tx.talked, m.tx.leads)}</td></tr>))}</tbody></table></div>)}
    <div className="text-[11px] mt-2" style={{ color: T.faint }}>Leads = Lead Source Call Center or Text Message Campaign, created in the period. Talked = at least one smrtPhone call of 1 minute or more with a disposition other than No Answer, Voicemail, Skip, Spam or Wrong Number (call length includes ring time, so a long unanswered call doesn't count), logged on the lead or, once converted, on its opportunity — at any time, so recent leads have had less time. Time to first talk runs from lead Created Date to the first such call. smrtPhone calls are in Salesforce from Dec 2025, so earlier leads only show calls from then on. {t.calls.toLocaleString()} qualifying calls loaded.</div>
  </Panel>);
}
function TierOneView({ store, range }) {
  const [src, setSrc] = useState("all");
  const t = useMemo(() => tierOne(store, range, src), [store, range, src]);
  const spanLabel = range ? `${iso(range.start)} → ${iso(range.end)}` : "all time";
  const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "—"), money = (v) => "$" + Math.round(v || 0).toLocaleString();
  const th = { padding: "8px 10px", fontSize: 10.5, textTransform: "uppercase", letterSpacing: ".04em", color: T.faint, fontWeight: 600, borderBottom: `1px solid ${T.border}`, textAlign: "right", whiteSpace: "nowrap" };
  const td = { padding: "8px 10px", fontSize: 12.5, borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums", textAlign: "right" };
  if (!t.loaded) return (<div className="rounded-2xl p-4 text-[13px]" style={{ background: T.warnSoft, border: `1px solid ${T.warn}33`, color: T.ink }}>
    Waiting on the "Tier 1 Leads" and "Tier 1 Opps" tabs in the Leads workbook (Homes Dashboard Pt 1 (Leads)).</div>);
  const T0 = t.tot;
  const steps = [["Leads created", T0.leads, null], ["Leads converted", T0.conv, pct(T0.conv, T0.leads) + " of leads"], ["Appointments", T0.appts, pct(T0.appts, T0.conv) + " of converted"],
    ["ARIPs", T0.arip, pct(T0.arip, T0.appts) + " of appts"], ["Deal review", T0.dr, pct(T0.dr, T0.arip) + " of ARIPs"], ["Closed", T0.closed, `${pct(T0.closed, T0.dr)} of deal review · ${money(T0.rev)}`]];
  return (<div className="flex flex-col gap-5" id="tier-one-view">
    <div className="rounded-2xl p-3.5 text-[12px] leading-relaxed" style={{ background: T.track, color: T.sub }}>
      <b style={{ color: T.ink }}>Tier One</b> = every lead and opportunity with Lead Source <b>Call Center</b> or <b>Text Message Campaign</b>, credited to the <b>Tier 1 Agent</b> on the record. Each stage counts on its own date in the period ({spanLabel}), so the rates compare counts, not the same records. The Team / Rep filters above don't apply here (Tier 1 agents aren't in the rep directory).</div>
    <div className="flex items-center gap-1 p-1 rounded-lg self-start" style={{ background: T.track }}>
      {T1_SOURCES.map(([v, l]) => (<button key={v} onClick={() => setSrc(v)} className="text-[12.5px] font-medium px-3 py-1 rounded-md"
        style={{ background: src === v ? T.card : "transparent", color: src === v ? T.ink : T.sub }}>{l}</button>))}</div>
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
      {steps.map(([l, v, sub]) => (<div key={l} className="rounded-2xl p-4" style={{ background: T.card, border: `1px solid ${T.border}` }}>
        <div className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>{l}</div>
        <div className="text-[26px] font-bold leading-tight mt-1" style={{ color: T.ink, fontVariantNumeric: "tabular-nums" }}>{v.toLocaleString()}</div>
        {sub ? <div className="text-[11px] mt-0.5" style={{ color: T.sub }}>{sub}</div> : <div className="text-[11px] mt-0.5" style={{ color: T.sub }}>{t.agentShare.leads != null ? `${Math.round(t.agentShare.leads * 100)}% have a Tier 1 agent` : ""}</div>}</div>))}
    </div>
    <Panel title="By Tier 1 agent">
      <div className="overflow-x-auto"><table className="w-full" style={{ borderCollapse: "collapse", minWidth: 820 }}>
        <thead><tr><th style={{ ...th, textAlign: "left" }}>Tier 1 agent</th><th style={th}>Leads created</th><th style={th}>Converted</th><th style={th}>Conv %</th>
          <th style={th}>Appointments</th><th style={th}>ARIPs</th><th style={th}>Deal review</th><th style={th}>Closed</th><th style={th}>Revenue</th></tr></thead>
        <tbody>{t.list.map((x) => (<tr key={x.name} style={{ color: x.name.startsWith("(") ? T.sub : T.ink }}>
          <td style={{ ...td, textAlign: "left", fontWeight: 600 }}>{x.name}</td><td style={td}>{x.leads}</td><td style={td}>{x.conv}</td><td style={td}>{pct(x.conv, x.leads)}</td>
          <td style={td}>{x.appts}</td><td style={td}>{x.arip}</td><td style={td}>{x.dr}</td><td style={td}>{x.closed}</td><td style={td}>{x.rev ? money(x.rev) : "—"}</td></tr>))}
          <tr style={{ background: T.zebra, fontWeight: 700, color: T.ink }}><td style={{ ...td, textAlign: "left" }}>Total</td><td style={td}>{T0.leads}</td><td style={td}>{T0.conv}</td><td style={td}>{pct(T0.conv, T0.leads)}</td>
            <td style={td}>{T0.appts}</td><td style={td}>{T0.arip}</td><td style={td}>{T0.dr}</td><td style={td}>{T0.closed}</td><td style={td}>{money(T0.rev)}</td></tr></tbody></table></div>
      <div className="text-[11px] mt-2" style={{ color: T.faint }}>Leads created by Created Date · converted by Converted Date · appointments by Date/Time is Appt Set · ARIPs by Arip Date · deal review by Date Moved to Deal Review · closed = a Closed stage with Close Date in the period, revenue = Total Forecasted Revenue. Texting leads rarely carry a Tier 1 agent, so most sit under "(no Tier 1 agent)". Source: "Tier 1 Leads" and "Tier 1 Opps" tabs (Leads workbook, last 400 days, hourly).</div>
    </Panel>
    {t.closedList.length > 0 && (<Panel title="Closed deals">
      <div className="overflow-x-auto"><table className="w-full" style={{ borderCollapse: "collapse" }}>
        <thead><tr>{["Deal", "Source", "Tier 1 agent", "Stage", "Close date", "Revenue"].map((h, i) => <th key={h} style={{ ...th, textAlign: i < 4 ? "left" : "right" }}>{h}</th>)}</tr></thead>
        <tbody>{t.closedList.map((r) => (<tr key={r.id}><td style={{ ...td, textAlign: "left" }}><a href={`https://leveragecompanies.lightning.force.com/lightning/r/Opportunity/${r.id}/view`} target="_blank" rel="noreferrer" style={{ color: T.accent }}>{r.name}</a></td>
          <td style={{ ...td, textAlign: "left" }}>{/text/i.test(r.source) ? "Texting" : r.source}</td><td style={{ ...td, textAlign: "left" }}>{r.agent || "—"}</td><td style={{ ...td, textAlign: "left" }}>{r.stage}</td>
          <td style={td}>{t1Day(r.closeDate) ? t1Day(r.closeDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—"}</td><td style={td}>{money(num(r.revenue))}</td></tr>))}</tbody></table></div>
    </Panel>)}
  </div>);
}

// ── Underwriting metrics (Jackson's Dec 22, 2026 hand-off) ─────────────────────────────────────────────────────────────
// Revenue per property underwritten = Total Net Revenue on closed deals ÷ underwriting records completed, plus On Market
// accuracy (1 − average ABSOLUTE miss of sale vs as-is) and Cents on the Dollar (plain average of sale ÷ (ARV − rehab)).
// Every tile, chart and table follows the period plus this section's underwriter / revenue basis / back-end controls.
// Sources: Time to UW Complete (uw_cycle), Closed Opps (closed_opps), YTD x Pipeline Forecast (pipeline, Total Net
// Revenue), Closed Deals x YTD Underwriting Delta (uw_accuracy, deal → underwriter), Underwriting Audit (uw_audit_*).
// Targets: Context › KPI_Targets_by_Role, Scope Company, uw_on_market_accuracy / uw_cents_on_the_dollar (defaults 1 / 0.75).
const UW_ON_MARKET = ["Novation", "Listing", "Double Close (Retail)"];
const UW_OFF_MARKET = ["Assignment", "Double Close (Wholesale)", "LLC Buyout"];
const UW_OTHER = "__other__", UW_NONE = "No underwriter";
function uwMarketOf(t) { const x = String(t ?? "").trim(); return UW_ON_MARKET.includes(x) ? "On Market" : UW_OFF_MARKET.includes(x) ? "Off Market" : null; }
function uwNum(v) { if (v == null || v === "") return null; if (typeof v === "number") return isFinite(v) ? v : null;
  const t = String(v).trim(); const n = parseFloat(t.replace(/[$,%\s]/g, "")); if (!isFinite(n)) return null; return t.endsWith("%") ? n / 100 : n; }

function uwPrevRange(range, firstYear) {
  if (!range) return null;
  const s = new Date(range.start), e = new Date(range.end), day = 86400000, span = Math.round((e - s) / day);
  const shiftM = (d, k) => { const x = new Date(d.getFullYear(), d.getMonth() - k, 1); const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
    return new Date(x.getFullYear(), x.getMonth(), Math.min(d.getDate(), last), d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()); };
  let p;
  if (s.getDate() === 1 && s.getMonth() === 0 && span > 92) p = { start: shiftM(s, 12), end: shiftM(e, 12) };
  else if (s.getDate() === 1 && s.getMonth() % 3 === 0 && span > 31) p = { start: shiftM(s, 3), end: shiftM(e, 3) };
  else if (s.getDate() === 1 && span <= 31) p = { start: shiftM(s, 1), end: shiftM(e, 1) };
  else p = { start: new Date(s - (span + 1) * day), end: new Date(e - (span + 1) * day) };
  return firstYear && p.start < new Date(firstYear, 0, 1) ? null : p;
}

function uwMetricsBase(store, dir) {
  const s = (v) => String(v ?? "").trim();
  const main = ((dir && dir.people) || []).filter((p) => s(p.team) === "Underwriters").map((p) => s(p.rep)).filter(Boolean).sort();
  const records = []; const doneById = new Map();
  (store.uw_cycle || []).forEach((r) => { const t = parseDate(r.uwComplete); const u = s(r.underwriter) || UW_NONE;
    if (r.uwId) doneById.set(s(r.uwId), t); records.push({ done: t, underwriter: u }); });
  const uwByOpp = new Map();
  (store.uw_accuracy || []).forEach((r) => { const id = sfId15(r.oid); if (id && !uwByOpp.has(id)) uwByOpp.set(id, r); });
  const revById = new Map();
  (store.pipeline || []).forEach((r) => { const id = sfId15(r.id); if (id) revById.set(id, uwNum(r.netRev)); });
  const closings = (store.closed_opps || []).filter((r) => s(r.id)).map((r) => { const id = sfId15(r.id), uw = uwByOpp.get(id);
    return { id, name: s(r.name), recordType: s(r.recordType), closed: parseDate(r.closeDate), netRevenue: revById.has(id) ? revById.get(id) : null,
      underwriter: (uw && s(uw.underwriter)) || UW_NONE, uwDone: uw && uw.uwId ? doneById.get(s(uw.uwId)) || null : null }; });
  const sfArvByName = new Map();
  (store.uw_audit_sf || []).forEach((r) => { const n = s(r.name); if (!n) return; (sfArvByName.get(n) || sfArvByName.set(n, []).get(n)).push(uwNum(r.arv)); });
  const audit = (store.uw_audit_calc || []).filter((r) => s(r.name)).map((r) => ({ name: s(r.name), sale: uwNum(r.sale), asIs: uwNum(r.asIs),
    arv: uwNum(r.arv), rehab: uwNum(r.rehab), txType: s(r.txType), sfArvs: sfArvByName.get(s(r.name)) || [] }));
  const tgt = (key, def) => { const t = (store.targets || []).find((x) => x.kpiId === key && s(x.scope) === "Company" && uwNum(x.value) != null);
    return t ? { value: uwNum(t.value), fromSheet: true } : { value: def, fromSheet: false }; };
  const firstClose = closings.map((c) => c.closed).filter(Boolean).sort((a, b) => a - b)[0];
  return { main, records, closings, audit, targets: { onMarket: tgt("uw_on_market_accuracy", 1), cents: tgt("uw_cents_on_the_dollar", 0.75) },
    firstYear: firstClose ? firstClose.getFullYear() : null, auditLoaded: (store.uw_audit_calc || []).length > 0 };
}
function uwBackedOut(r) { if (!r.sale || !r.arv) return false;
  return Math.abs(r.sale / 0.75 - r.arv) < 1 && !r.sfArvs.some((x) => x != null && Math.abs(x - r.arv) < 1); }

function uwMetrics(base, range, f) {
  const inR = (t, rg) => !rg || (t && t >= rg.start && t <= rg.end);
  const group = (u) => (base.main.includes(u) || u === f.uw ? u : "Other");
  const match = (u) => !f.uw || (f.uw === UW_OTHER ? group(u) === "Other" : u === f.uw);
  const typeOK = (c) => f.backEnd || !/back-end/i.test(c.recordType);
  const revDate = (c) => (f.basis === "underwritten" ? c.uwDone : c.closed);
  const recs = base.records.filter((r) => match(r.underwriter)), cls = base.closings.filter((c) => typeOK(c) && match(c.underwriter));
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const summarize = (rs, cs) => { const revenue = sum(cs.map((c) => c.netRevenue || 0));
    return { revenue, properties: rs.length, closings: cs.length, perProperty: rs.length ? revenue / rs.length : null, perClosing: cs.length ? rs.length / cs.length : null }; };
  const recsIn = (rg) => recs.filter((r) => inR(r.done, rg)), clsIn = (rg) => cls.filter((c) => inR(revDate(c), rg));
  const curR = recsIn(range), curC = clsIn(range);
  const prevRg = uwPrevRange(range, base.firstYear);
  const today = new Date(), year = (range ? new Date(range.end) : today).getFullYear(), lastM = year === today.getFullYear() ? today.getMonth() : 11;
  let cumRev = 0, cumProps = 0;
  const monthly = Array.from({ length: lastM + 1 }, (_, m) => { const rg = { start: new Date(year, m, 1), end: new Date(year, m + 1, 0, 23, 59, 59, 999) };
    const x = summarize(recsIn(rg), clsIn(rg)); cumRev += x.revenue; cumProps += x.properties;
    return { label: new Date(year, m, 1).toLocaleString("en-US", { month: "short" }), perProperty: x.perProperty == null ? null : Math.round(x.perProperty),
      ytd: cumProps ? Math.round(cumRev / cumProps) : null, partial: m === lastM && year === today.getFullYear(), ...x }; });
  const names = [...new Set([...curR, ...curC].map((x) => group(x.underwriter)))];
  const byUw = names.map((u) => { const x = summarize(curR.filter((r) => group(r.underwriter) === u), curC.filter((c) => group(c.underwriter) === u));
    return { underwriter: u, ...x, perProperty: x.properties >= 50 ? x.perProperty : null }; })
    .sort((a, b) => (a.underwriter === "Other") - (b.underwriter === "Other") || b.properties - a.properties);
  // accuracy: audit rows matched to the closings in view, by name (the audit has no Salesforce ID yet)
  const byName = new Map(curC.map((c) => [c.name, c]));
  let waiting = 0; const acc = [];
  base.audit.forEach((r) => { const m = uwMarketOf(r.txType); if (!m) return;
    if (m === "Off Market" && uwBackedOut(r)) { waiting++; return; }
    const c = byName.get(r.name); if (!c || !r.sale || r.sale <= 0) return;
    const val = m === "On Market" ? (r.asIs || 0) : (r.arv || 0) - (r.rehab || 0); if (val <= 0) return;
    const ratio = r.sale / val; acc.push({ name: r.name, market: m, underwriter: group(c.underwriter), closed: c.closed, sale: r.sale, value: val, ratio, miss: Math.abs(1 - ratio) }); });
  acc.sort((a, b) => b.miss - a.miss);
  const mean = (a) => (a.length ? sum(a) / a.length : null);
  const onAcc = (rs) => { const m = mean(rs.filter((r) => r.market === "On Market").map((r) => r.miss)); return m == null ? null : 1 - m; };
  const cents = (rs) => mean(rs.filter((r) => r.market === "Off Market").map((r) => r.ratio));
  const cnt = (rs, m) => rs.filter((r) => r.market === m).length;
  const accByUw = [...new Set(acc.map((r) => r.underwriter))].map((u) => { const rs = acc.filter((r) => r.underwriter === u);
    return { underwriter: u, onMarket: onAcc(rs), onN: cnt(rs, "On Market"), cents: cents(rs), offN: cnt(rs, "Off Market") }; })
    .sort((a, b) => (a.underwriter === "Other") - (b.underwriter === "Other") || (b.onN + b.offN) - (a.onN + a.offN));
  const unassigned = base.closings.filter((c) => typeOK(c) && c.underwriter === UW_NONE && inR(revDate(c), range));
  const allNames = new Set(base.closings.map((c) => c.name));
  return { summary: summarize(curR, curC), previous: prevRg ? summarize(recsIn(prevRg), clsIn(prevRg)) : null, prevRg, monthly, year, byUw,
    closings: [...curC].sort((a, b) => (b.netRevenue || 0) - (a.netRevenue || 0)).map((c) => ({ ...c, group: group(c.underwriter) })),
    acc, accByUw, onMarket: onAcc(acc), onN: cnt(acc, "On Market"), cents: cents(acc), offN: cnt(acc, "Off Market"), waiting,
    quality: { noUw: unassigned.length, noUwRev: sum(unassigned.map((c) => c.netRevenue || 0)), unmatchedAudit: base.audit.filter((r) => !allNames.has(r.name)).length } };
}

function UwMetricsSection({ store, range, dir }) {
  const base = useMemo(() => uwMetricsBase(store, dir), [store, dir]);
  const [f, setF] = useState({ uw: "", basis: "closed", backEnd: true });
  const [moreC, setMoreC] = useState(false), [moreA, setMoreA] = useState(false);
  const m = useMemo(() => uwMetrics(base, range, f), [base, range, f]);
  const others = useMemo(() => { const c = new Map();
    [...base.records, ...base.closings].forEach((x) => { if (!base.main.includes(x.underwriter)) c.set(x.underwriter, (c.get(x.underwriter) || 0) + 1); });
    const ppl = [...c].filter(([n]) => n !== UW_NONE).sort((a, b) => b[1] - a[1]).map(([n]) => n); return c.has(UW_NONE) ? [...ppl, UW_NONE] : ppl; }, [base]);
  const money = (x) => (x == null || isNaN(x)) ? "—" : "$" + Math.round(x).toLocaleString();
  const big = (x) => (x == null ? "—" : Math.abs(x) >= 1e6 ? `$${(x / 1e6).toFixed(2)}M` : money(x));
  const pct = (x) => (x == null ? "—" : `${(x * 100).toFixed(1)}%`);
  const cents = (x) => (x == null ? "—" : `$${x.toFixed(2)}`);
  const dt = (d) => (d ? `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}` : "—");
  const S = m.summary, P = m.previous;
  const chg = (cur, prev, fmt) => (P && prev != null && cur != null ? `${cur >= prev ? "▲" : "▼"} ${fmt(Math.abs(cur - prev))} vs ${dt(m.prevRg.start)}–${dt(m.prevRg.end)}` : null);
  const tOn = base.targets.onMarket, tC = base.targets.cents;
  const meets = (v, t, step) => (v == null || t == null ? null : Math.round((v - t) / step) >= 0);
  const tone = (ok) => (ok == null ? T.ink : ok ? T.good : T.warn);
  const sel = { padding: "6px 10px", borderRadius: 10, border: `1px solid ${T.border}`, background: T.card, color: T.ink, fontSize: 13 };
  const uwLabel = !f.uw ? "All underwriters" : f.uw === UW_OTHER ? "Other" : f.uw;
  const tgtNote = (t) => (t.fromSheet ? "" : " (default; add to KPI_Targets_by_Role)");
  return (<Panel title="Underwriting metrics — revenue per property & accuracy">
    <div className="flex flex-wrap items-end gap-3 mb-4">
      <label className="text-[11px]" style={{ color: T.faint }}>Underwriter<br />
        <select style={sel} value={f.uw} onChange={(e) => setF({ ...f, uw: e.target.value })}>
          <option value="">All underwriters</option>
          {base.main.map((u) => <option key={u} value={u}>{u}</option>)}
          <option value={UW_OTHER}>Other (everyone else)</option>
          {others.length > 0 && <optgroup label="Other — one person">{others.map((u) => <option key={u} value={u}>{u}</option>)}</optgroup>}
        </select></label>
      <label className="text-[11px]" style={{ color: T.faint }}>Revenue to count<br />
        <select style={sel} value={f.basis} onChange={(e) => setF({ ...f, basis: e.target.value })}>
          <option value="closed">Closed in the date range</option>
          <option value="underwritten">From properties underwritten in the date range</option>
        </select></label>
      <label className="text-[12px] flex items-center gap-1.5 pb-1.5" style={{ color: T.sub }}>
        <input type="checkbox" checked={f.backEnd} onChange={(e) => setF({ ...f, backEnd: e.target.checked })} /> Include back-end deals</label>
    </div>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <UwStat label="Revenue per property underwritten" value={money(S.perProperty)} sub={chg(S.perProperty, P && P.perProperty, money) || "closed revenue ÷ properties underwritten"} />
      <UwStat label="Closed revenue" value={big(S.revenue)} sub={`Total Net Revenue · ${S.closings.toLocaleString()} closings`} />
      <UwStat label="Properties underwritten" value={S.properties.toLocaleString()} sub="underwriting records completed in the range" />
      <UwStat label="Underwritten per closing" value={S.perClosing == null ? "—" : S.perClosing.toFixed(1)} sub="properties underwritten ÷ closed deals" />
      <UwStat label="On Market accuracy" value={pct(m.onMarket)} tone={tone(meets(m.onMarket, tOn.value, 0.001))}
        sub={`${m.onN} records · goal ${pct(tOn.value)}${tgtNote(tOn)} · 100% − avg absolute miss of sale vs as-is`} />
      <UwStat label="Cents on the Dollar" value={cents(m.cents)} tone={tone(meets(m.cents, tC.value, 0.01))}
        sub={`${m.offN} records · goal ${cents(tC.value)}${tgtNote(tC)} · avg sale ÷ (ARV − rehab), Off Market${m.waiting ? ` · ${m.waiting} waiting on a real ARV` : ""}`} />
    </div>
    {!base.auditLoaded && <div className="text-[11px] mt-2" style={{ color: T.warn }}>Accuracy needs the Underwriting Audit workbook (Data sheet Leverage Closed Metrics tab), which didn't load.</div>}

    {m.monthly.length > 0 && (<div className="mt-5"><div className="text-[11px] uppercase tracking-wide mb-2" style={{ color: T.faint }}>Revenue per property by month · {m.year} · {uwLabel} (bars) and year to date (line)</div>
      <div style={{ height: 220 }}><ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={m.monthly} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={T.border} vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: T.faint }} axisLine={{ stroke: T.border }} tickLine={false} />
          <YAxis tick={{ fontSize: 11, fill: T.faint }} axisLine={false} tickLine={false} tickFormatter={(v) => "$" + v.toLocaleString()} />
          <Tooltip cursor={{ fill: T.track }} contentStyle={UW_TREND_TIP} formatter={(v, k) => [money(v), k === "ytd" ? "Year to date" : "Month"]} />
          <Bar dataKey="perProperty" radius={[4, 4, 0, 0]}>{m.monthly.map((x, i) => <Cell key={i} fill={T.accent} fillOpacity={x.partial ? 0.45 : 1} />)}</Bar>
          <Line dataKey="ytd" stroke={T.ink} strokeWidth={2} dot={false} />
        </ComposedChart></ResponsiveContainer></div>
      <div className="text-[11px] mt-1" style={{ color: T.faint }}>The current month is lighter because it isn't finished. The chart always shows the whole year; the underwriter, revenue and back-end controls still apply.</div></div>)}

    <div className="mt-5"><div className="text-[11px] uppercase tracking-wide mb-2" style={{ color: T.faint }}>Revenue by underwriter</div>
      <UwTable cols={[{ key: "underwriter", label: "Underwriter" }, { key: "properties", label: "Properties", fmt: (v) => v.toLocaleString() },
        { key: "closings", label: "Closings" }, { key: "revenue", label: "Net revenue", fmt: money },
        { key: "perProperty", label: "Per property", fmt: (v, r) => (v == null && r.properties < 50 ? "under 50 props" : money(v)) },
        { key: "perClosing", label: "Underwritten per closing", fmt: (v) => (v == null ? "—" : v.toFixed(1)) }]} rows={m.byUw} /></div>

    <div className="mt-5"><div className="text-[11px] uppercase tracking-wide mb-2" style={{ color: T.faint }}>Closings behind the number ({m.closings.length})</div>
      <UwTable cols={[{ key: "name", label: "Deal" }, { key: "closed", label: "Close date", fmt: dt }, { key: "recordType", label: "Record type" },
        { key: "group", label: "Underwriter" }, { key: "netRevenue", label: "Net revenue", fmt: money }]} rows={moreC ? m.closings : m.closings.slice(0, 10)} />
      {m.closings.length > 10 && <button type="button" className="text-[12px] mt-1" style={{ color: T.accent }} onClick={() => setMoreC(!moreC)}>{moreC ? "Show fewer" : `Show all ${m.closings.length}`}</button>}</div>

    <div className="mt-5"><div className="text-[11px] uppercase tracking-wide mb-2" style={{ color: T.faint }}>Accuracy by underwriter</div>
      <UwTable cols={[{ key: "underwriter", label: "Underwriter" }, { key: "onMarket", label: "On Market accuracy", fmt: (v, r) => (r.onN ? `${pct(v)} (${r.onN})` : "No records") },
        { key: "cents", label: "Cents on the Dollar", fmt: (v, r) => (r.offN ? `${cents(v)} (${r.offN})` : "No records") }]} rows={m.accByUw} /></div>

    <div className="mt-5"><div className="text-[11px] uppercase tracking-wide mb-2" style={{ color: T.faint }}>Records behind the accuracy · largest miss first ({m.acc.length})</div>
      <UwTable cols={[{ key: "name", label: "Deal" }, { key: "market", label: "Market" }, { key: "underwriter", label: "Underwriter" }, { key: "sale", label: "Sale price", fmt: money },
        { key: "value", label: "Underwritten value", fmt: money }, { key: "ratio", label: "Sale ÷ value", fmt: (v) => `${(v * 100).toFixed(1)}%` },
        { key: "miss", label: "Miss", fmt: (v) => `${(v * 100).toFixed(1)}%` }]} rows={moreA ? m.acc : m.acc.slice(0, 10)} />
      {m.acc.length > 10 && <button type="button" className="text-[12px] mt-1" style={{ color: T.accent }} onClick={() => setMoreA(!moreA)}>{moreA ? "Show fewer" : `Show all ${m.acc.length}`}</button>}</div>

    <div className="text-[11px] mt-4 leading-relaxed" style={{ color: T.faint }}>
      Properties underwritten = underwriting records with a completion date in the range (Time to UW Complete). Closed revenue = Total Net Revenue (YTD x Pipeline
      Forecast) on closed deals (Closed Opps, by Close Date); each deal's underwriter comes from Closed Deals x YTD Underwriting Delta. <b>Other</b> = everyone outside the
      Underwriters team in Context › Team ({base.main.join(", ") || "none found"}), plus deals with no underwriter, unless picked by name. Accuracy comes from the Underwriting
      Audit sheet, matched to closings by property name: On Market = Novation, Listing, Double Close (Retail); Off Market = Assignment, Double Close (Wholesale), LLC Buyout;
      a blank rehab counts as $0; an Off Market ARV equal to sale ÷ 75% that isn't the Salesforce ARV is left out until a real ARV replaces it.
      {m.quality.noUw > 0 && <> <b style={{ color: T.warn }}>{m.quality.noUw} closings ({money(m.quality.noUwRev)}) have no underwriter</b> and fall into Other.</>}
      {m.quality.unmatchedAudit > 0 && <> {m.quality.unmatchedAudit} audit rows don't match a closing by name.</>}
      {" "}Underwriting due date / on-time isn't shown yet (on hold until the due-date rule is agreed with Jackson).
    </div>
  </Panel>);
}

function UnderwritingView({ store, range, dir, org }) {
  const uwF = useMemo(() => uwFunnel(store, range, dir), [store, range, dir]);
  const s = (v) => String(v ?? "").trim();
  const inRange = (d) => { if (!range) return true; const t = parseDate(d); return !!(t && t >= range.start && t <= range.end); };
  const spanLabel = range ? `${iso(range.start)} → ${iso(range.end)}` : "all time";
  const quantile = (arr, q) => { const a = arr.filter((n) => n > 0).sort((x, y) => x - y); if (!a.length) return 0; const p = (a.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p); return lo === hi ? a[lo] : a[lo] + (a[hi] - a[lo]) * (p - lo); };
  const fmtSpan = (sec) => { if (sec == null || isNaN(sec)) return "—"; if (sec < 48 * 3600) return fmtDur(sec); return `${(sec / 86400).toFixed(1)}d`; };
  const pctF = (x) => (x == null || isNaN(x)) ? "—" : `${(x * 100).toFixed(1)}%`;
  const money = (x) => (x == null || isNaN(x)) ? "—" : "$" + Math.round(x).toLocaleString();
  const closeMap = useMemo(() => { const m = new Map(); (store.closed_opps || []).forEach((r) => { const id = s(r.id); if (id) m.set(id, r); }); return m; }, [store]);

  // ── Cycle time (Appt Set → UW Complete) · windowed by appt-set date (deals UW was requested on) ──────
  const cycleRows = useMemo(() => applyFilters(store.uw_cycle || [], DATASETS.uw_cycle, org, range, dir), [store, org, range, dir]);
  const cycle = useMemo(() => {
    const durs = [], perU = {}, perDD = {}, monthAgg = {};
    cycleRows.forEach((r) => {
      const a = parseDateTime(r.apptSet), b = parseDateTime(r.uwComplete);
      if (!a || !b) return; const sec = (b - a) / 1000; if (sec < 0) return;
      durs.push(sec); const u = s(r.underwriter) || "(unattributed)"; (perU[u] = perU[u] || []).push(sec);
      const dd = s(r.dd); if (dd) (perDD[dd] = perDD[dd] || []).push(sec);
      const mk = monthKey(r.apptSet); if (mk) (monthAgg[mk] = monthAgg[mk] || []).push(sec);
    });
    const bk = [{ label: "< 4h", lo: 0, hi: 4 * 3600 }, { label: "4–24h", lo: 4 * 3600, hi: 24 * 3600 }, { label: "24–48h", lo: 24 * 3600, hi: 48 * 3600 }, { label: "48h +", lo: 48 * 3600, hi: Infinity }];
    const buckets = bk.map((z) => { const c = durs.filter((d) => d >= z.lo && d < z.hi).length; return { label: z.label, count: c, pct: durs.length ? c / durs.length : 0 }; });
    const rollup = (m) => Object.entries(m).map(([name, v]) => ({ name, n: v.length, med: median(v) })).sort((x, y) => y.n - x.n);
    const trend = Object.keys(monthAgg).sort().map((k) => ({ label: k.slice(2), value: Math.round(median(monthAgg[k]) / 3600 * 10) / 10 }));
    return { n: durs.length, median: median(durs), p90: quantile(durs, 0.9), avg: mean(durs), buckets, perU: rollup(perU), perDD: rollup(perDD), trend };
  }, [cycleRows]);
  // "Awaiting UW" is a live QUEUE, not a windowed metric — it must NOT ride the date filter (an appt set months
  // ago and still not underwritten is in the queue today). Rep/Team scope still applies; the date range does not.
  const backlog = useMemo(() => {
    const rows = applyFilters(store.uw_cycle || [], DATASETS.uw_cycle, org, null, dir);
    return rows.filter((r) => { const a = parseDateTime(r.apptSet), b = parseDateTime(r.uwComplete); return a && !b; }).length;
  }, [store, org, dir]);
  const fallout = useMemo(() => { const ids = new Set(cycleRows.map((r) => s(r.oid)).filter(Boolean)); let closed = 0; ids.forEach((id) => { if (closeMap.has(id)) closed++; }); return { total: ids.size, closed, open: ids.size - closed }; }, [cycleRows, closeMap]);

  // ── Accuracy (valuation delta) · org-scoped; date lens = close-date join (undated always shown) ──────
  const accRows = useMemo(() => applyFilters(store.uw_accuracy || [], DATASETS.uw_accuracy, org, null, dir), [store, org, dir]);
  const acc = useMemo(() => {
    const norm = (v) => s(v).toLowerCase().replace(/[\s,]+/g, " ").replace(/[-\s]+$/, "").trim();
    const arvByName = new Map();
    accRows.forEach((r) => { const k = norm(r.oppName), a = num(r.arv); if (k && a > 0 && !arvByName.has(k)) arvByName.set(k, a); });
    const bucketOf = (rt) => { const t = s(rt).toLowerCase(); if (/back.?end/.test(t)) return "Back-End"; if (/front.?end/.test(t)) return "Front-End"; if (/listing/.test(t)) return "Listing"; return "Wholesale"; };
    const scored = []; let closeMatched = 0, flipNoArv = 0, inWindow = 0, skippedNoBasis = 0; const fees = []; const moAgg = {};
    accRows.forEach((r) => {
      // Date gate FIRST — the cohort is "deals that closed in this window" (undated only under All-time).
      const c = closeMap.get(s(r.oid)); if (c) closeMatched++;
      const dated = c ? inRange(c.closeDate) : !range; if (!dated) return;
      inWindow++;
      const fee = c ? num(c.revenue) : 0; if (fee > 0) fees.push(fee); // fee/revenue per closed deal, from the join
      const cm = c ? monthKey(c.closeDate) : null; if (cm) (moAgg[cm] || (moAgg[cm] = { n: 0, deltas: [] })).n++; // deals closed / month
      const bucket = bucketOf(r.recordType), sold = num(r.endBuyer);
      let basis = null;
      if (bucket === "Back-End") {
        // basis = front-end opp's ARV. Prefer it pulled directly onto the row (stable, no matching); else match
        // the front-end by name from any ARV-bearing row; else the back-end's own ARV; else skip.
        const direct = num(r.feArv), byName = num(arvByName.get(norm(r.feName))), own = num(r.arv);
        basis = direct > 0 ? direct : (byName > 0 ? byName : (own > 0 ? own : null));
        if (!(basis > 0)) flipNoArv++;
      }
      else { const a1 = num(r.asIs), a2 = num(r.asIsUw); basis = a1 > 0 ? a1 : (a2 > 0 ? a2 : null); }
      if (!(basis > 0 && sold > 0)) { skippedNoBasis++; return; } // in-window but missing a valuation basis or sold price
      const delta = (sold - basis) > 0 ? (sold - basis) / sold : (basis - sold) / basis;
      const signed = (sold - basis) / basis;
      if (cm) moAgg[cm].deltas.push(delta);
      scored.push({ ...r, bucket, basis, sold, delta, signed, over: sold >= basis, closeM: cm,
        spread: num(r.endBuyer) - num(r.contractPrice), discount: num(r.asIs) > 0 ? num(r.contractPrice) / num(r.asIs) : null,
        arvReal: bucket === "Back-End" ? sold / basis : (num(r.arv) > 0 ? sold / num(r.arv) : null) });
    });
    const deltas = scored.map((x) => x.delta);
    const within = (thr) => deltas.length ? deltas.filter((d) => d <= thr).length / deltas.length : 0;
    const bmap = { Wholesale: [], "Front-End": [], "Back-End": [], Listing: [] };
    scored.forEach((x) => { (bmap[x.bucket] = bmap[x.bucket] || []).push(x); });
    const byBucket = Object.entries(bmap).filter(([, v]) => v.length).map(([label, v]) => ({ label, n: v.length, avg: mean(v.map((z) => z.delta)), med: median(v.map((z) => z.delta)) }));
    const rollup = (field) => { const m = {}; scored.forEach((x) => { const k = s(x[field]); if (!k) return; (m[k] = m[k] || []).push(x.delta); });
      return Object.entries(m).map(([name, v]) => ({ name, n: v.length, avg: mean(v) })).sort((a, b) => a.avg - b.avg); };
    const perURows = rollup("underwriter"), perDDRows = rollup("dd");
    // trend: avg |delta| (left axis) AND deals closed (right axis) per close month, for the dual-axis chart
    const trend = Object.keys(moAgg).sort().map((k) => ({ label: k.slice(2),
      value: moAgg[k].deltas.length ? Math.round(mean(moAgg[k].deltas) * 1000) / 10 : 0, count: moAgg[k].n }));
    const spreads = scored.map((x) => x.spread).filter((v) => !isNaN(v));
    const discounts = scored.map((x) => x.discount).filter((v) => v != null);
    const arvReals = scored.filter((x) => x.bucket === "Back-End").map((x) => x.arvReal).filter((v) => v != null);
    const over = scored.filter((x) => x.over), under = scored.filter((x) => !x.over);
    return { total: accRows.length, inWindow, skippedNoBasis, scored: scored.length, closeMatched, flipNoArv, avg: mean(deltas), med: median(deltas),
      avgFee: fees.length ? mean(fees) : null, medFee: median(fees), totalFee: fees.reduce((a, b) => a + b, 0), feeN: fees.length,
      within10: within(0.10), within5: within(0.05), over, under,
      overAvg: over.length ? mean(over.map((x) => x.delta)) : null, underAvg: under.length ? mean(under.map((x) => x.delta)) : null,
      shareUnder: scored.length ? under.length / scored.length : 0,
      byBucket, perU: perURows, perDD: perDDRows, trend, avgSpread: spreads.length ? mean(spreads) : null, avgDiscount: discounts.length ? mean(discounts) : null,
      avgArvReal: arvReals.length ? mean(arvReals) : null, namedU: scored.filter((x) => s(x.underwriter)).length };
  }, [accRows, closeMap, range]);

  if (!(store.uw_cycle || []).length && !(store.uw_accuracy || []).length) return (
    <div id="underwriting-view" className="rounded-2xl p-4 text-[13px]" style={{ background: T.warnSoft, border: `1px solid ${T.warn}33`, color: T.ink }}>
      No Underwriting data loaded yet — check that the "Time to UW Complete x YTD" and "Closed Deals x YTD Underwriting" tabs are present in the Underwriting workbook and the Sheets API key is set.</div>);

  return (
    <div className="flex flex-col gap-5" id="underwriting-view">
      <div className="rounded-2xl p-3.5 text-[12px] leading-relaxed" style={{ background: T.track, color: T.sub }}>
        <b style={{ color: T.ink }}>Underwriting</b> tracks two things. <b>Cycle time</b> <span className="inline-block mx-1"><DispoTag kind="dated" /></span> = how long from appointment set to UW complete; the window shows the deals <b>UW was requested on</b> (by appt-set date). <b>Accuracy</b> <span className="inline-block mx-1"><DispoTag kind="dated" /></span> = the valuation delta on closed deals — <i>(sold − as-is) ÷ sold</i> when sold beats as-is, else <i>(as-is − sold) ÷ as-is</i>; always positive, <b>lower is better</b>. Flips (Back-End) compare the front-end opp's ARV to the back-end sold price. Accuracy's window shows the deals that <b>closed</b> in it (by close date); a closed deal with no matched close date only appears under the All-time window.
      </div>

      <UwMetricsSection store={store} range={range} dir={dir} />

      <UwFunnelPanels f={uwF} spanLabel={spanLabel} />

      {/* CYCLE TIME */}
      <Panel title="Underwriting cycle time — appointment set → UW complete">
        <div className="flex items-start gap-2 flex-wrap mb-3"><DispoTag kind="dated" /><span className="text-[11px]" style={{ color: T.faint }}>by appt-set date · deals UW was requested on · {spanLabel}</span></div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <UwStat label="UW Completed" value={cycle.n.toLocaleString()} sub="requests in window now complete" />
          <UwStat label="Median cycle" value={fmtSpan(cycle.median)} sub="typical appt-set → complete" />
          <UwStat label="Average cycle" value={fmtSpan(cycle.avg)} sub="mean duration" />
          <UwStat label="90th percentile" value={fmtSpan(cycle.p90)} sub="9 in 10 finish within" />
        </div>
        {cycle.n > 0 && (<div className="mt-4"><div className="text-[11px] uppercase tracking-wide mb-2" style={{ color: T.faint }}>Completion time distribution</div>
          <Bars items={cycle.buckets} /></div>)}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mt-4">
          <UwStat label="Awaiting UW" value={backlog.toLocaleString()} sub="appt set, not yet complete · all open" tag="snapshot" />
          <UwStat label="Closed (of UW'd)" value={`${fallout.closed}/${fallout.total}`} sub="UW'd opps now in Closed Opps" />
          <UwStat label="Not yet closed" value={fallout.open.toLocaleString()} sub="UW complete, no close on record" />
        </div>
        {cycle.perU.length > 0 && (<div className="mt-5"><div className="text-[11px] uppercase tracking-wide mb-2" style={{ color: T.faint }}>By underwriter</div>
          <UwTable cols={[{ key: "name", label: "Underwriter" }, { key: "n", label: "Completed", fmt: (v) => v.toLocaleString() }, { key: "med", label: "Median cycle", fmt: (v) => fmtSpan(v) }]} rows={cycle.perU} /></div>)}
        {cycle.perDD.length > 0 && (<div className="mt-5"><div className="text-[11px] uppercase tracking-wide mb-2" style={{ color: T.faint }}>By due diligence specialist</div>
          <UwTable cols={[{ key: "name", label: "DD specialist" }, { key: "n", label: "Completed", fmt: (v) => v.toLocaleString() }, { key: "med", label: "Median cycle", fmt: (v) => fmtSpan(v) }]} rows={cycle.perDD} /></div>)}
        {cycle.trend.length > 1 && (<div className="mt-5"><div className="text-[11px] uppercase tracking-wide mb-2" style={{ color: T.faint }}>Median cycle by month (hours)</div>
          <div style={{ height: 200 }}><ResponsiveContainer width="100%" height="100%">
            <BarChart data={cycle.trend} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={T.border} vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: T.faint }} axisLine={{ stroke: T.border }} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: T.faint }} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: T.track }} contentStyle={UW_TREND_TIP} formatter={(v) => [`${v}h`, "Median"]} />
              <Bar dataKey="value" fill={T.accent} radius={[4, 4, 0, 0]} />
            </BarChart></ResponsiveContainer></div></div>)}
      </Panel>

      {/* ACCURACY */}
      <Panel title="Underwriting accuracy — valuation delta on closed deals">
        <div className="flex items-start gap-2 flex-wrap mb-3"><DispoTag kind="dated" /><span className="text-[11px]" style={{ color: T.faint }}>by close date · deals that closed in {spanLabel}</span></div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <UwStat label="Deals scored" value={acc.scored.toLocaleString()} sub={`${acc.inWindow} closed in window · ${acc.skippedNoBasis} skipped (no basis/price)`} />
          <UwStat label="Avg |delta|" value={pctF(acc.avg)} sub="absolute · lower is better" tone={acc.avg <= 0.1 ? T.good : acc.avg <= 0.2 ? T.warn : T.bad} />
          <UwStat label="Median |delta|" value={pctF(acc.med)} sub="typical deal" />
          <UwStat label="Within 10%" value={pctF(acc.within10)} sub={`within 5%: ${pctF(acc.within5)}`} />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mt-4">
          <UwStat label="Δ · sold over as-is" value={pctF(acc.overAvg)} sub={`${acc.over.length} deals · UW under-valued`} />
          <UwStat label="Δ · sold under as-is" value={pctF(acc.underAvg)} sub={`${acc.under.length} deals · UW over-valued`} />
          <UwStat label="Sold under as-is" value={pctF(acc.shareUnder)} sub={acc.shareUnder >= 0.5 ? "most deals — UW runs high" : "minority — UW runs low"} tone={acc.shareUnder >= 0.6 ? T.warn : T.ink} />
        </div>
        <div className="text-[11px] mt-2" style={{ color: T.faint }}>All three deltas are absolute magnitudes (over- and under-valuations never cancel): the headline Avg |delta| is every deal's absolute miss; these split it into deals that sold above vs below the as-is.</div>
        {acc.byBucket.length > 0 && (<div className="mt-5"><div className="text-[11px] uppercase tracking-wide mb-2" style={{ color: T.faint }}>By record type (Pod / Co-Wholesale fold into Wholesale)</div>
          <UwTable cols={[{ key: "label", label: "Record type" }, { key: "n", label: "Deals", fmt: (v) => v.toLocaleString() }, { key: "avg", label: "Avg delta", fmt: (v) => pctF(v) }, { key: "med", label: "Median", fmt: (v) => pctF(v) }]} rows={acc.byBucket} /></div>)}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4">
          <UwStat label="Avg fee size" value={money(acc.avgFee)} sub={`revenue per closed deal · ${acc.feeN} of ${acc.inWindow} deals have a fee`} />
          <UwStat label="Avg gross spread" value={money(acc.avgSpread)} sub="end buyer − seller contract" />
          <UwStat label="Avg buy discount" value={acc.avgDiscount == null ? "—" : pctF(acc.avgDiscount)} sub="contract ÷ as-is" />
          <UwStat label="Flip ARV realization" value={acc.avgArvReal == null ? "—" : pctF(acc.avgArvReal)} sub="back-end sold ÷ front-end ARV" />
        </div>
        {acc.perU.length > 0 && (<div className="mt-5"><div className="text-[11px] uppercase tracking-wide mb-2" style={{ color: T.faint }}>By underwriter (best accuracy first)</div>
          <UwTable cols={[{ key: "name", label: "Underwriter" }, { key: "n", label: "Deals", fmt: (v) => v.toLocaleString() }, { key: "avg", label: "Avg |delta|", fmt: (v) => pctF(v) }]} rows={acc.perU} />
          <div className="text-[11px] mt-2" style={{ color: T.faint }}>{acc.namedU} of {acc.scored} scored deals carry an underwriter name; the rest are counted in the totals above but not attributed.</div></div>)}
        {acc.perDD.length > 0 && (<div className="mt-5"><div className="text-[11px] uppercase tracking-wide mb-2" style={{ color: T.faint }}>By due diligence specialist (best accuracy first)</div>
          <UwTable cols={[{ key: "name", label: "DD specialist" }, { key: "n", label: "Deals", fmt: (v) => v.toLocaleString() }, { key: "avg", label: "Avg |delta|", fmt: (v) => pctF(v) }]} rows={acc.perDD} /></div>)}
        {acc.trend.length > 1 && (<div className="mt-5"><div className="text-[11px] uppercase tracking-wide mb-2" style={{ color: T.faint }}>Avg |delta| &amp; deals closed by month</div>
          <div className="flex items-center gap-4 mb-2 text-[11px]" style={{ color: T.sub }}>
            <span className="inline-flex items-center gap-1.5"><span style={{ width: 10, height: 10, borderRadius: 2, background: T.accent, display: "inline-block" }} />Avg |delta| % (left)</span>
            <span className="inline-flex items-center gap-1.5"><span style={{ width: 10, height: 10, borderRadius: 2, background: T.sub, display: "inline-block" }} />Deals closed (right)</span>
          </div>
          <div style={{ height: 220 }}><ResponsiveContainer width="100%" height="100%">
            <BarChart data={acc.trend} margin={{ top: 5, right: 6, left: 0, bottom: 0 }} barGap={2}>
              <CartesianGrid strokeDasharray="3 3" stroke={T.border} vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: T.faint }} axisLine={{ stroke: T.border }} tickLine={false} />
              <YAxis yAxisId="left" tick={{ fontSize: 11, fill: T.faint }} axisLine={false} tickLine={false} />
              <YAxis yAxisId="right" orientation="right" allowDecimals={false} tick={{ fontSize: 11, fill: T.faint }} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: T.track }} contentStyle={UW_TREND_TIP} formatter={(v, n) => [String(n).includes("delta") ? `${v}%` : v, n]} />
              <Bar yAxisId="left" dataKey="value" name="Avg |delta| %" fill={T.accent} radius={[4, 4, 0, 0]} />
              <Bar yAxisId="right" dataKey="count" name="Deals closed" fill={T.sub} radius={[4, 4, 0, 0]} />
            </BarChart></ResponsiveContainer></div></div>)}
        <div className="text-[11px] mt-3" style={{ color: T.faint }}>Basis = the first "As Is Valuation" column (falls back to the second when blank). Back-End flips use the front-end opp's ARV — pulled directly from a "Front-End Opportunity: ARV" column if present, otherwise matched by name{acc.flipNoArv > 0 ? ` (${acc.flipNoArv} flip${acc.flipNoArv === 1 ? "" : "s"} skipped — no front-end ARV found)` : ""}. {acc.closeMatched} of {acc.total} rows have a matched close date; deals without one appear only under the All-time window.</div>
      </Panel>

      {/* REHAB DELTA — awaiting new report */}
      <div className="rounded-2xl flex flex-col items-center justify-center text-center gap-2 p-8" style={{ background: T.card, border: `1px dashed ${T.border}` }}>
        <div className="w-2 h-6 rounded-sm mb-1" style={{ background: T.accent, opacity: 0.5 }} />
        <div className="text-[14px] font-semibold" style={{ color: T.ink }}>Rehab estimate delta — AM vs UW vs PM</div>
        <div className="text-[12px] max-w-[520px] leading-relaxed" style={{ color: T.faint }}>Awaiting the new report. Needs one row per Opportunity ID carrying AM Estimated Rehab, UW Estimated Rehab, and PM Estimated Rehab; it will auto-join here once added to the Underwriting workbook.</div>
      </div>
    </div>);
}

function DispositionsView({ store, range, dir }) {
  const rows = store.dispositions || [];
  const s = (v) => String(v ?? "").trim();
  const activeSet = new Set(DISPO_ACTIVE_STAGES);
  const active = useMemo(() => rows.filter((r) => activeSet.has(s(r.stage))), [rows]);
  const distinctOpps = (rs) => new Set(rs.map((r) => s(r.oid)).filter(Boolean)).size;

  const activeCampaigns = useMemo(() => distinctOpps(active), [active]);
  const offersAll = useMemo(() => rows.filter((r) => s(r.memberStatus) === OFFER_STATUS).length, [rows]);
  const ucOpps = useMemo(() => distinctOpps(rows.filter((r) => s(r.stage) === "Under Contract")), [rows]);

  const outcome = useMemo(() => DISPO_OUTCOME_BUCKETS.map((b) => {
    const set = new Set(b.stages);
    return { label: b.label, tone: b.tone, value: distinctOpps(rows.filter((r) => set.has(s(r.stage)))) };
  }).filter((x) => x.value > 0), [rows]);

  const funnel = useMemo(() => {
    const cnt = {}; active.forEach((r) => { const k = s(r.memberStatus) || "(blank)"; cnt[k] = (cnt[k] || 0) + 1; });
    return DISPO_STATUS_FUNNEL.filter((k) => cnt[k]).map((k) => ({ label: k, value: cnt[k] }));
  }, [active]);

  const cumulative = useMemo(() => DISPO_CUMULATIVE
    .map((c) => ({ label: c.label, value: active.filter((r) => s(r[c.key]) === "1").length }))
    .filter((x) => x.value > 0), [active]);

  const sources = useMemo(() => {
    const cnt = {};
    rows.forEach((r) => { let v = s(r.source); if (!v) return; if (/^curb\s*hero$/i.test(v)) v = "Curb Hero"; cnt[v] = (cnt[v] || 0) + 1; });
    return Object.entries(cnt).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  }, [rows]);

  // DATE-DRIVEN lens. Dispositions has no close date of its own, so we join to the Closed Opps report on the
  // stable Opportunity ID and filter by its Close Date — the one metric here that responds to the date picker.
  const inRange = (d) => { if (!range) return true; const t = parseDate(d); return !!(t && t >= range.start && t <= range.end); };
  const dispoOids = useMemo(() => new Set(rows.map((r) => s(r.oid)).filter(Boolean)), [rows]);
  const closeMap = useMemo(() => { const m = new Map(); (store.closed_opps || []).forEach((r) => { const id = s(r.id); if (id) m.set(id, r); }); return m; }, [store]);
  const closedInRange = useMemo(() => {
    let n = 0, rev = 0; const byType = {};
    dispoOids.forEach((id) => { const c = closeMap.get(id); if (c && inRange(c.closeDate)) { n++; rev += num(c.revenue); const t = s(c.txType) || "(unset)"; byType[t] = (byType[t] || 0) + 1; } });
    return { n, rev, byType: Object.entries(byType).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value) };
  }, [dispoOids, closeMap, range]);
  const spanLabel = range ? `${iso(range.start)} → ${iso(range.end)}` : "all time";

  // Per-campaign live feed (active campaigns only). Each milestone shows current · reached, where reached is
  // inclusive: member's reached level = max(current-status rank, highest checked checkbox rank).
  const feed = useMemo(() => {
    const g = new Map();
    for (const r of active) {
      const name = s(r.campName) || s(r.campId); if (!name) continue;
      let o = g.get(name);
      if (!o) { o = { name, members: 0, stage: s(r.stage), cur: [0, 0, 0, 0], reached: [0, 0, 0, 0] }; g.set(name, o); }
      o.members++;
      const cr = dispoCurRank(r.memberStatus);
      let rr = cr;
      DISPO_MILESTONES.forEach((m) => { if (s(r[m.key]) === "1") rr = Math.max(rr, m.rank); });
      if (cr >= 1) o.cur[cr - 1]++;
      for (let k = 1; k <= 4; k++) if (rr >= k) o.reached[k - 1]++;
    }
    return [...g.values()].sort((a, b) => b.members - a.members);
  }, [active]);

  if (!rows.length) return (
    <div className="rounded-2xl p-4 text-[13px]" style={{ background: T.warnSoft, border: `1px solid ${T.warn}33`, color: T.ink }}>
      No Dispositions data loaded yet — check that the "Opportunities &amp; Campaigns x YTD" tab is present in the Dispositions workbook and the Sheets API key is set.</div>);

  return (
    <div className="flex flex-col gap-5" id="dispositions-view">
      <div className="rounded-2xl p-3.5 text-[12px] leading-relaxed" style={{ background: T.track, color: T.sub }}>
        <b style={{ color: T.ink }}>Dispositions</b> tracks buyer campaigns — the marketing of each opportunity to a pool of buyers, and where every campaign member sits in the buyer journey. Two lenses live on this tab, tagged on each metric:
        <span className="inline-block mx-1"><DispoTag kind="snapshot" /></span> = live state right now (ignores the date filter),
        <span className="inline-block mx-1"><DispoTag kind="dated" /></span> = follows the date filter, by opportunity <b>close date</b>. Active-campaign health is inherently a "right now" question, so it stays a snapshot; closed volume is the metric that moves with the date window. "Active" = opportunities in <b>Pre-Marketing, Delayed Marketing, or Marketing</b>.
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <DispoStat label="Active Campaigns" value={activeCampaigns.toLocaleString()} sub="opps being marketed (Pre-Mkt / Mkt)" tag="snapshot" />
        <DispoStat label="Active Buyer Pool" value={active.length.toLocaleString()} sub="members on active campaigns" tag="snapshot" />
        <DispoStat label="Offers Made" value={offersAll.toLocaleString()} sub="members at offer-made · all campaigns" tag="snapshot" />
        <DispoStat label="Under Contract" value={ucOpps.toLocaleString()} sub="opps currently under contract" tag="snapshot" />
      </div>

      <Panel title={`Closed opportunities — ${spanLabel}`}>
        <div className="flex items-start gap-2 flex-wrap mb-3"><DispoTag kind="dated" /></div>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          <div><div className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>Deals Closed</div>
            <div className="text-[26px] font-bold" style={{ color: T.ink, fontVariantNumeric: "tabular-nums" }}>{closedInRange.n.toLocaleString()}</div></div>
          <div><div className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>Closed Revenue</div>
            <div className="text-[26px] font-bold" style={{ color: T.ink, fontVariantNumeric: "tabular-nums" }}>{fmt(closedInRange.rev, "currency")}</div></div>
          <div className="col-span-2 md:col-span-1"><div className="text-[11px] uppercase tracking-wide mb-1" style={{ color: T.faint }}>By transaction type</div>
            {closedInRange.byType.length ? <DispoBars items={closedInRange.byType} tint={T.chart ? T.chart[3] : T.accent} /> : <div className="text-[12px]" style={{ color: T.sub }}>—</div>}</div>
        </div>
        <div className="text-[11px] mt-3" style={{ color: T.faint }}>Dispositions opportunities whose <b>close date</b> falls in the selected window — the one figure on this tab driven by the date filter. Joined from the Closed Opps report on Opportunity ID (Dispositions carries no close date of its own). Change the date range up top to move this panel.</div>
      </Panel>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Panel title="Current opportunity states">
          <div className="mb-3"><DispoTag kind="snapshot" /></div>
          <DispoBars items={outcome} />
          <div className="text-[11px] mt-3" style={{ color: T.faint }}>Where every disposition opportunity stands <b>right now</b>, by stage — one count per distinct opportunity. Under Contract / Buyer ARIP / Dead have no close date, so they're shown as current state rather than date-filtered. Pre-Closing folds into Closed; Deals w/ Issues is the Watchlist.</div>
        </Panel>
        <Panel title="Member source">
          <div className="mb-3"><DispoTag kind="snapshot" /></div>
          <DispoBars items={sources} tint={T.chart ? T.chart[2] : T.accent} />
          <div className="text-[11px] mt-3" style={{ color: T.faint }}>How each buyer entered the campaign — Reverse Prospect, Taproot, Curb Hero, Showing Time Request. Sparse today: most members carry no source yet, so treat this as directional until the field backfills.</div>
        </Panel>
      </div>

      <Panel title="Active campaigns — current member status">
        <div className="mb-3"><DispoTag kind="snapshot" /></div>
        <DispoBars items={funnel} tint={T.accent} />
        <div className="text-[11px] mt-3" style={{ color: T.faint }}>Where the live buyer pool sits <b>this moment</b>, across active (Pre-Marketing / Marketing) campaigns — each member counted once at their current status. Read it as the top-of-funnel-to-offer shape of the active book.</div>
      </Panel>

      <Panel title="Active campaigns — cumulative milestones reached">
        <div className="mb-3"><DispoTag kind="snapshot" /></div>
        <DispoBars items={cumulative} tint={T.chart ? T.chart[1] : T.accent} />
        <div className="text-[11px] mt-3" style={{ color: T.faint }}>How many members <b>ever hit</b> each milestone — from the status checkboxes, so it counts people who've since moved on. This is true campaign health (throughput), independent of where members sit now. The checkbox fields are newly added, so these fill in over time.</div>
      </Panel>

      <Panel title="Active campaigns — live feed">
        <div className="mb-3"><DispoTag kind="snapshot" /></div>
        {feed.length ? (() => {
          const maxR = DISPO_MILESTONES.map((_, i) => Math.max(1, ...feed.map((f) => f.reached[i])));
          return (<>
            <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
              <table className="w-full text-[13px]" style={{ borderCollapse: "collapse", minWidth: 720 }}>
                <thead><tr style={{ color: T.faint }} className="text-[11px] uppercase tracking-wide">
                  <th className="py-2 px-2 text-left" style={{ borderBottom: `1px solid ${T.border}` }}>Campaign</th>
                  <th className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}` }}>Members</th>
                  {DISPO_MILESTONES.map((m) => (
                    <th key={m.label} className="py-2 px-2 text-right whitespace-nowrap" style={{ borderBottom: `1px solid ${T.border}` }}>{m.label}</th>))}
                </tr></thead>
                <tbody>{feed.map((f) => (
                  <tr key={f.name} style={{ color: T.ink }}>
                    <td className="py-2 px-2" style={{ borderBottom: `1px solid ${T.border}`, fontWeight: 600, maxWidth: 260, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={f.name}>{f.name}</td>
                    <td className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums", color: T.sub }}>{f.members.toLocaleString()}</td>
                    {DISPO_MILESTONES.map((m, i) => (
                      <td key={m.label} className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums", ...(heatBg(f.reached[i], maxR[i], false) || {}) }}>
                        <span style={{ fontWeight: 700 }}>{f.cur[i].toLocaleString()}</span>
                        <span style={{ color: T.faint }}> · </span>
                        <span style={{ color: T.sub }}>{f.reached[i].toLocaleString()}</span>
                      </td>))}
                  </tr>))}
                </tbody>
              </table>
            </div>
            <div className="text-[11px] mt-3" style={{ color: T.faint }}>Each cell is <b style={{ color: T.ink }}>at status now</b> · <b>ever reached</b> (inclusive — reaching a later milestone counts toward every earlier one, and folds in the status checkboxes as they backfill). Active campaigns only, refreshes each sync.</div>
          </>);
        })() : <div className="text-[13px] py-8 text-center" style={{ color: T.sub }}>No active campaigns.</div>}
      </Panel>
    </div>);
}

// ── VP FOCUS (drilldown) ─────────────────────────────────────────────────────────────────────────────
// Consolidated section shown at the TOP of the Sales view whenever the scope is the VP team or a single VP.
// Verified live: appointment Event Type = "In Person Appointment" / "Virtual Appointment" / "Follow Up
// Appointment" (mutually exclusive), attendee = Assigned, setter = Created By, dated by Start; call subjects
// are "Outgoing Call …" / "Incoming Call …". ARIP is the count of the VP's own opps that ENTERED ARIP in the
// same window (dated by Edit Date, deduped per opp) — a window count, NOT a name-join to each appointment's
// opportunity. So a ratio like "1 in 6" = 6 appointments per ARIP that landed in the window. Both the assigned
// and attended funnels carry a self-set vs assigned-by-others breakout. Team scope blends; per-VP table below.
const VP_APPT_TYPES = [
  { key: "ip",      label: "In Person", test: (e) => /in person/i.test(e) },
  { key: "virtual", label: "Virtual",   test: (e) => /virtual/i.test(e) },
  { key: "fu",      label: "Follow Up", test: (e) => /follow.?up/i.test(e) },
];
const vpApptType = (r) => { const e = String(r.eventType ?? ""); const m = VP_APPT_TYPES.find((t) => t.test(e)); return m ? m.key : "other"; };
// "1 in N" label for an appts→ARIP ratio (appointments per ARIP). Dash when either side is 0.
const ratio1inN = (arips, appts) => (arips > 0 && appts > 0 ? `1 in ${(appts / arips).toFixed(1).replace(/\.0$/, "")}` : "—");
const vpPct = (x) => (x == null ? "—" : (x * 100).toFixed(1) + "%");
const vpShare = (part, total) => (total ? `${Math.round((part / total) * 100)}%` : "—");
// Shared appointment show-rate + type-group helpers (used by both the VP and AM/FU metric bundles).
const apptSrOf = (rows) => { const den = rows.filter((r) => !apptExcluded(r.outcome)); const met = den.filter((r) => apptAttended(r.outcome)).length; return { sched: den.length, met, rate: den.length ? met / den.length : null }; };
const apptGroupOf = (rows) => ({
  total: rows.length,
  countByType: VP_APPT_TYPES.map((t) => ({ ...t, value: rows.filter((r) => vpApptType(r) === t.key).length })),
  showByType: VP_APPT_TYPES.map((t) => ({ ...t, ...apptSrOf(rows.filter((r) => vpApptType(r) === t.key)) })),
  showOverall: apptSrOf(rows),
});
// Like apptGroupOf but with a split date axis: set COUNTS come from countRows (Created-Date population),
// while SHOW RATE comes from showRows (Start-Date population). Used by the AM/FU card so "appts set" counts
// by when they were booked, and show rate by whether the meeting (Start) fell in the window.
const apptGroupMixed = (countRows, showRows) => ({
  total: countRows.length,
  countByType: VP_APPT_TYPES.map((t) => ({ ...t, value: countRows.filter((r) => vpApptType(r) === t.key).length })),
  showByType: VP_APPT_TYPES.map((t) => ({ ...t, ...apptSrOf(showRows.filter((r) => vpApptType(r) === t.key)) })),
  showOverall: apptSrOf(showRows),
});
// ── VP to-dos (Claude Reports workbook) ─────────────────────────────────────────────────────────────
// Called in on time: a miss = Called In FALSE (not called within ±5 min of start); can't be fixed later, so
//   only misses dated in the selected range count (TRUE rows give the miss-rate denominator).
// Past dues: every row on the report is open now (Outstanding, ignores the date range); "in range" = callback
//   date inside the window. Appointment feedback: done = Appointment Feedback filled in; past appointments only.
// On time = the VP's call-in falls within 5 minutes before to 5 minutes after the appointment Start.
// No Called In Time = a miss. If Start can't be read, fall back to the report's Called In flag.
const CALLIN_WINDOW_MIN = 5;
function calledInOnTime(r) {
  const st = parseDateTime(r.start), ci = parseDateTime(r.calledInTime);
  if (!st) return isYes(r.calledIn);
  if (!ci) return false;
  return Math.abs(ci - st) <= CALLIN_WINDOW_MIN * 60000;
}
const apptHappened = (r, now = new Date()) => { const t = parseDateTime(r.start) || parseDate(r.date); return !!(t && t <= now); };
function vpTodosFor(store, dir, org, range) {
  const set = repsInScope(dir, org);
  const inS = (r) => !set || set.has(String(r.rep ?? "").trim());
  const inWin = (d) => { const t = parseDate(d); return !!(t && range && t >= range.start && t <= range.end); };
  const now = new Date();
  const loaded = ["vp_callin", "vp_pastdue", "vp_feedback"].some((k) => (store[k] || []).length);
  const blank = (v) => !String(v ?? "").trim();
  const ci = (store.vp_callin || []).filter(inS).filter((r) => inWin(r.date) && apptHappened(r, now)); // future appts aren't misses yet
  const ciMiss = ci.filter((r) => !calledInOnTime(r));
  const pd = (store.vp_pastdue || []).filter(inS);
  const fb = (store.vp_feedback || []).filter(inS).filter((r) => { const t = parseDate(r.date); return t && t <= now; });
  const fbWin = fb.filter((r) => inWin(r.date));
  return { loaded,
    callin: { missed: ciMiss.length, total: ci.length, rows: ciMiss },
    pastdue: { open: pd.length, missed: pd.filter((r) => inWin(r.date)).length, rows: pd },
    feedback: { open: fb.filter((r) => blank(r.feedback)).length, missed: fbWin.filter((r) => blank(r.feedback)).length, total: fbWin.length, rows: fb.filter((r) => blank(r.feedback)) } };
}
// Who has items: per-rep counts for a list of rows (sorted, largest first).
const whoHas = (rows) => { const m = {}; rows.forEach((r) => { const k = String(r.rep ?? "").trim() || "(unassigned)"; m[k] = (m[k] || 0) + 1; });
  return Object.entries(m).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value); };
// Compute the full VP metric bundle for a given org scope (whole VP team, or one VP for the per-VP row).
function vpMetricsFor(store, dir, org, range, rangeFwd) {
  const vpSet = repsInScope(dir, org) || new Set();
  const inVp = (r) => vpSet.has(String(r.rep ?? "").trim());
  const inWin = (d) => { if (!range) return true; const t = parseDate(d); return !!(t && t >= range.start && t <= range.end); };
  const isSelf = (r) => { const c = normName(r.createdBy); return !!c && c === normName(r.rep); }; // VP set it for themselves
  const appts = (store.appointments_attended || []).filter((r) => inVp(r) && inWin(r.date)); // attendee = Assigned ∈ VP, by Start
  const attended = appts.filter((r) => apptAttended(r.outcome));
  // ARIPs in the SAME window, VP-scoped (owner) — distinct opps entering ARIP (Edit Date). Window count.
  const arips = applyFilters(store.arip_entered || [], DATASETS.arip_entered, org, range, dir).length;
  // #1 Opps assigned → ARIP: opportunities assigned to the VP (opps_assigned, dated by Created Date), with a
  // self-set split (VP created the opp themselves: Created By == owner/VP) and a by-creator breakout. NOT
  // appointments. Numerator is the same window ARIP count.
  const assignedOpps = applyFilters(store.opps_assigned || [], DATASETS.opps_assigned, org, range, dir);
  const isSelfOpp = (r) => { const c = normName(r.createdBy); return !!c && (c === normName(r.owner) || c === normName(r.rep)); };
  const selfOpps = assignedOpps.filter(isSelfOpp);
  const byCreator = {};
  assignedOpps.filter((r) => !isSelfOpp(r)).forEach((r) => { const s = String(r.createdBy ?? "").trim() || "(unset)"; byCreator[s] = (byCreator[s] || 0) + 1; });
  const setterRows = Object.entries(byCreator).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  const assigned = { count: assignedOpps.length, arips, selfSet: selfOpps.length, byOthers: assignedOpps.length - selfOpps.length, setterRows };
  // #2 Attended → ARIP: by type + self-set/others split (ratio uses the shared window ARIP count).
  const attSelf = attended.filter(isSelf).length;
  const attByType = { rows: VP_APPT_TYPES.map((t) => ({ ...t, appts: attended.filter((r) => vpApptType(r) === t.key).length })), overall: { appts: attended.length } };
  const attRouting = { self: attSelf, others: attended.length - attSelf };
  // #3/#4 Appointment groups — the VP's appointments split by who set them, each with set-count-by-type AND
  // show-rate-by-type, kept SEPARATE (never combined): self-set (Created By == VP) vs assigned-by-others.
  const selfSetAppts = appts.filter(isSelf);
  const selfGroup = apptGroupOf(selfSetAppts);                 // #3 Self-set appointments
  const assignedGroup = apptGroupOf(appts.filter((r) => !isSelf(r))); // #4 Assigned (by others) appointments
  // #5 ARIP → Deal Review %.
  const shRows = applyFilters(store.stage_history || [], DATASETS.stage_history, org, null, dir);
  const closedSet = new Set((store.closed_opps || []).map((r) => String(r.id ?? "").trim()).filter(Boolean));
  const agg = stageOppAgg(shRows, closedSet);
  let cohort = 0, adv = 0;
  agg.forEach((o) => { if (!enteredInRange(o, "Arip", range)) return; cohort++; if (reachedStage(o, "Deal Review")) adv++; });
  const aripToDR = { cohort, adv, rate: cohort ? adv / cohort : null };
  // #6 Contracts Sent, #8 Pipeline forecast, #9 Closed revenue.
  const contracts = computeKpi(KPIS.contracts_sent, store, dir, org, range, range).value || 0;
  const pipeline = computeKpi(KPIS.pipeline_forecast, store, dir, org, rangeFwd, rangeFwd).value || 0;
  const closedRev = computeKpi(KPIS.closed_revenue, store, dir, org, range, range).value || 0;
  // #7 VP's own OUTBOUND calls.
  const callRows = applyFilters(store.calls || [], DATASETS.calls, org, range, dir).filter((r) => /outgoing/i.test(String(r.subject ?? "")));
  const cmins = callRows.reduce((s, r) => s + num(r.durationMin), 0);
  const calls = { calls: callRows.length, minutes: cmins, qcs: callRows.filter(isQC).length, avgSec: callRows.length ? (cmins / callRows.length) * 60 : 0 };
  // Extra headline KPIs (the ones shown as tiles) so the Per-VP breakout can list every metric.
  const kv = (id, fwd) => { const r = fwd ? rangeFwd : range; return computeKpi(KPIS[id], store, dir, org, r, r).value; };
  const extra = { dealsOutArip: kv("arip_dealreview"), revOutArip: kv("rev_out_of_arip"), avgDeal: kv("avg_deal"),
    dealsClosed: kv("deals_closed"), oppsAssigned: kv("opps_assigned"), oppsCreated: kv("opps_created"),
    oppsDeaded: kv("opps_deaded"), avgIcp: kv("avg_icp_per_appt"), contractReviews: kv("contract_reviews_attended"), ipAttended: kv("vp_ip_appts_attended") };
  const todos = vpTodosFor(store, dir, org, range);
  return { arips, assigned, attByType, attRouting, selfGroup, assignedGroup, aripToDR, contracts, pipeline, closedRev, calls, extra, todos };
}

// AM / FU metric bundle — mirrors vpMetricsFor from the setter/opp-tag perspective (JP spec): appointments are
// the ones the rep SET (Created By ∈ scope, excl. Listing-Partner-routed), and ARIP / revenue / deals credit the
// rep wherever they're tagged on the opp (Acquisition Manager 1/2 or Follow-Up) — the same OR-match applyFilters
// already uses via repFields. Appt-type + show-rate machinery is shared with VP (apptGroupOf / vpApptType).
function amFuMetricsFor(store, dir, org, range, rangeFwd) {
  const setAppts = applyFilters(store.appointments_attended || [], DATASETS.appointments_attended, org, range, dir).filter((r) => !r.lpAssigned); // by Start (show rate + attended)
  const setCreated = applyFilters(store.appointments || [], DATASETS.appointments, org, range, dir).filter((r) => !r.lpAssigned); // by Created Date (set counts)
  const attended = setAppts.filter((r) => apptAttended(r.outcome));
  const setGroup = apptGroupMixed(setCreated, setAppts);     // counts by Created Date, show rate by Start
  const arips = applyFilters(store.arip_entered || [], DATASETS.arip_entered, org, range, dir).length; // opps where rep is AM1/AM2/FUS entering ARIP (window count)
  const attByType = {                                        // attended (met) → ARIP: IP alone, Virtual+FU combined, overall
    ip: attended.filter((r) => vpApptType(r) === "ip").length,
    virtfu: attended.filter((r) => { const k = vpApptType(r); return k === "virtual" || k === "fu"; }).length,
    overall: attended.length,
  };
  // ARIP → Deal Review %: numerator = the rep's ARIP→Deal-Review transitions from the AM/FU-attributed
  // "Arips to Deal Review" report (New Value = Deal Review, out-of-ARIP flag = 1) — the SAME source the Rep
  // scorecard uses, so it carries Acquisition-Manager AND Follow-Up attribution (stage_history, in the
  // transactions workbook, does not populate the AM/FU fields, so a cohort keyed off it comes back empty).
  // Denominator = opps entering ARIP in the window (arips, above). A window ratio, so it can exceed 100%.
  const aripScope = repsInScope(dir, org);
  const aripInScope = (r) => { if (!aripScope) return true; return [r.rep, r.followUp].some((v) => aripScope.has(String(v ?? "").trim())); };
  const aripInWin = (d) => { if (!range) return true; const t = parseDate(d); return !!(t && t >= range.start && t <= range.end); };
  const drAdv = (store.arip || []).filter((r) => aripInScope(r) && aripInWin(r.date) && String(r.newValue).trim() === "Deal Review" && Number(r.outArip) === 1).length;
  const aripToDR = { cohort: arips, adv: drAdv, rate: arips ? drAdv / arips : null };
  const pipeline = computeKpi(KPIS.pipeline_forecast, store, dir, org, rangeFwd, rangeFwd).value || 0;
  const closedRev = computeKpi(KPIS.closed_revenue, store, dir, org, range, range).value || 0;
  const callRows = applyFilters(store.calls || [], DATASETS.calls, org, range, dir); // every logged call (AM/FU count all calls, matching the Calls Logged tile)
  const cmins = callRows.reduce((s, r) => s + num(r.durationMin), 0);
  const calls = { calls: callRows.length, minutes: cmins, qcs: callRows.filter(isQC).length, avgSec: callRows.length ? (cmins / callRows.length) * 60 : 0 };
  const outRows = callRows.filter((r) => /outgoing/i.test(String(r.subject ?? ""))); // outbound subset
  const outMin = outRows.reduce((s, r) => s + num(r.durationMin), 0);
  const outbound = { calls: outRows.length, minutes: outMin, avgSec: outRows.length ? (outMin / outRows.length) * 60 : 0 };
  const kv = (id, fwd) => { const r = fwd ? rangeFwd : range; return computeKpi(KPIS[id], store, dir, org, r, r).value; };
  const extra = { dealsOutArip: kv("arip_dealreview"), revOutArip: kv("rev_out_of_arip"), avgDeal: kv("avg_deal"),
    dealsClosed: kv("deals_closed"), oppsCreated: kv("opps_created"), leadsClaimed: kv("leads_claimed"),
    leadsDeaded: kv("leads_deaded"), avgIcp: kv("avg_icp_per_appt") };
  return { arips, setGroup, attByType, aripToDR, pipeline, closedRev, calls, outbound, extra };
}
// Small tile in the dashboard's card language.
function VpStat({ label, value, sub, tone }) {
  const c = tone === "good" ? T.good : tone === "bad" ? T.bad : T.ink;
  return (<div className="lh-card rounded-2xl p-4 flex flex-col gap-2 h-full" style={{ background: T.card, border: `1px solid ${T.border}`, boxShadow: T.shadow }}>
    <div className="text-[11px] font-medium" style={{ color: T.faint }}>{label}</div>
    <div className="text-[23px] font-bold leading-none tracking-tight" style={{ color: c, fontVariantNumeric: "tabular-nums" }}>{value}</div>
    {sub && <div className="text-[11px] leading-snug" style={{ color: T.sub }}>{sub}</div>}
  </div>);
}
// Larger "hero" tile — used to pull the headline revenue numbers out above the metric grid.
function VpHeroStat({ label, value, sub, tone }) {
  const c = tone === "good" ? T.good : tone === "bad" ? T.bad : T.ink;
  return (<div className="lh-card rounded-2xl p-5 flex flex-col gap-2 h-full" style={{ background: T.card, border: `1px solid ${T.border}`, boxShadow: T.shadow }}>
    <div className="text-[12px] font-semibold uppercase" style={{ color: T.faint, letterSpacing: "0.04em" }}>{label}</div>
    <div className="text-[38px] font-bold leading-none tracking-tight" style={{ color: c, fontVariantNumeric: "tabular-nums" }}>{value}</div>
    {sub && <div className="text-[12px] leading-snug" style={{ color: T.sub }}>{sub}</div>}
  </div>);
}
// Titled sub-card matching the dashboard tiles, with an optional number badge and right-slot.
function VpCard({ n, title, hint, right, children }) {
  return (<div className="lh-card rounded-2xl p-4 flex flex-col gap-3.5" style={{ background: T.card, border: `1px solid ${T.border}`, boxShadow: T.shadow }}>
    <div className="flex items-start justify-between gap-3">
      <div className="flex items-start gap-2 min-w-0">
        {n && <span className="text-[10px] font-bold rounded px-1.5 py-0.5 shrink-0 mt-px" style={{ background: T.accentSoft, color: T.accent }}>{n}</span>}
        <div className="min-w-0">
          <div className="text-[13px] font-semibold" style={{ color: T.ink, letterSpacing: "-0.01em" }}>{title}</div>
          {hint && <div className="text-[11px] mt-0.5" style={{ color: T.faint }}>{hint}</div>}
        </div>
      </div>
      {right}
    </div>
    {children}
  </div>);
}
// A labeled breakout group (a small caption + aligned rows) inside a card.
function VpGroup({ label, rows, empty, extra }) {
  const max = Math.max(1, ...rows.map((r) => r.value || 0));
  return (<div className="flex flex-col gap-2 pt-3" style={{ borderTop: `1px solid ${T.border}` }}>
    <div className="text-[10px] font-semibold uppercase" style={{ color: T.faint, letterSpacing: "0.06em" }}>{label}</div>
    {rows.length ? (<div className="flex flex-col gap-2">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 shrink-0" style={{ width: 108 }}>
            {r.tag && <span className="text-[8px] font-bold px-1 py-0.5 rounded shrink-0" style={{ background: T.accentSoft, color: T.accent }}>{r.tag}</span>}
            <span className="text-[12px] truncate" style={{ color: T.sub }} title={r.label}>{r.label}</span>
          </div>
          <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background: T.track }}><div style={{ width: `${Math.round(((r.value || 0) / max) * 100)}%`, height: "100%", background: T.accent }} /></div>
          <div className="text-[13px] text-right shrink-0" style={{ width: 36, color: T.ink, fontVariantNumeric: "tabular-nums", fontWeight: 500 }}>{(r.value || 0).toLocaleString()}</div>
          <div className="text-[11px] text-right shrink-0" style={{ width: r.wide ? 112 : 44, color: T.faint, fontVariantNumeric: "tabular-nums" }}>{r.right}</div>
        </div>))}
    </div>) : <div className="text-[12px]" style={{ color: T.faint }}>{empty || "None in scope."}</div>}
    {extra}
  </div>);
}
// Inline stat columns with dividers (Show rate / Self-set), last item emphasized.
function VpStatColumns({ items }) {
  return (<div className="flex flex-wrap gap-y-3">
    {items.map((it, i) => (
      <div key={it.label} className="flex flex-col gap-1 pl-5 pr-5 first:pl-0" style={{ borderLeft: i > 0 ? `1px solid ${T.border}` : "none", minWidth: 104 }}>
        <span className="text-[10.5px] uppercase tracking-wide" style={{ color: T.faint, letterSpacing: "0.04em" }}>{it.label}</span>
        <span className="text-[22px] font-bold leading-none tracking-tight" style={{ color: it.tone === "good" ? T.good : T.ink, fontVariantNumeric: "tabular-nums" }}>{it.value}</span>
        {it.sub && <span className="text-[11px]" style={{ color: T.sub }}>{it.sub}</span>}
      </div>))}
  </div>);
}
function VpRatio({ arips, appts, unit }) {
  return (<div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
    <span className="text-[32px] font-bold leading-none tracking-tight" style={{ color: T.ink, fontVariantNumeric: "tabular-nums" }}>{ratio1inN(arips, appts)}</span>
    <span className="text-[11px]" style={{ color: T.faint }}>{appts.toLocaleString()} {unit} → {arips.toLocaleString()} ARIP · {appts ? Math.round((arips / appts) * 100) : 0}%</span>
  </div>);
}
// Per-VP table (team scope only): one row per VP, headline value for every metric.
// Compact strip of the metrics VP Focus doesn't already show (rendered above the per-VP breakout at VP scope).
function VpExtraStrip({ results }) {
  const ids = ["deals_closed", "avg_deal", "arip_dealreview", "rev_out_of_arip", "opps_deaded", "contract_reviews_attended"];
  return (<div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
    {ids.map((id) => { const r = results[id]; return <VpStat key={id} label={KPIS[id].label} value={r && r.value != null ? fmt(r.value, KPIS[id].format) : "—"} />; })}
  </div>);
}
// Per-VP breakout — TRANSPOSED for readability: metrics down the left (grouped), one column per VP across the
// top, so a few VPs fit without a wide horizontal scroll. Ratio metrics show their raw counts beneath.
function VpPerVpTable({ perVp, groups }) {
  const G = groups || [
    { g: "Funnel & ARIP", rows: [
      { h: "Opps Assigned", get: (m) => (m.extra.oppsAssigned ?? 0).toLocaleString() },
      { h: "Opps → ARIP", get: (m) => m.arips.toLocaleString() },
      { h: "Deals Out of ARIP", get: (m) => (m.extra.dealsOutArip ?? 0).toLocaleString() },
      { h: "Opps assigned → ARIP", get: (m) => ratio1inN(m.arips, m.assigned.count), sub: (m) => `${m.assigned.count} opps → ${m.arips}` },
      { h: "Appts attended → ARIP", get: (m) => ratio1inN(m.arips, m.attByType.overall.appts), sub: (m) => `${m.attByType.overall.appts} met → ${m.arips}` },
      { h: "ARIP → Deal Review", get: (m) => vpPct(m.aripToDR.rate) },
    ] },
    { g: "Appointments", rows: [
      { h: "Self-set appts", get: (m) => m.selfGroup.total.toLocaleString() },
      { h: "Show rate · self-set", get: (m) => vpPct(m.selfGroup.showOverall.rate) },
      { h: "Assigned appts", get: (m) => m.assignedGroup.total.toLocaleString() },
      { h: "Show rate · assigned", get: (m) => vpPct(m.assignedGroup.showOverall.rate) },
    ] },
    { g: "Activity", rows: [
      { h: "In-person attended", get: (m) => (m.extra.ipAttended ?? 0).toLocaleString() },
      { h: "Contract Reviews Attended", get: (m) => (m.extra.contractReviews ?? 0).toLocaleString() },
      { h: "Contracts Sent", get: (m) => m.contracts.toLocaleString() },
      { h: "Opps Deaded", get: (m) => (m.extra.oppsDeaded ?? 0).toLocaleString() },
      { h: "Avg ICP · Appt Set", get: (m) => fmt(m.extra.avgIcp, "decimal") },
    ] },
    { g: "VP to-dos", rows: [
      { h: "Past dues · open now", get: (m) => (m.todos.loaded ? m.todos.pastdue.open.toLocaleString() : "—") },
      { h: "Called in late · in range", get: (m) => (m.todos.loaded ? m.todos.callin.missed.toLocaleString() : "—"), sub: (m) => (m.todos.callin.total ? `${m.todos.callin.missed}/${m.todos.callin.total} missed` : "") },
      { h: "Feedback missing · open", get: (m) => (m.todos.loaded ? m.todos.feedback.open.toLocaleString() : "—") },
    ] },
    { g: "Revenue", rows: [
      { h: "Pipeline (forecast)", get: (m) => fmt(m.pipeline, "currency") },
      { h: "Revenue Out of ARIP", get: (m) => fmt(m.extra.revOutArip, "currency") },
      { h: "Deals Closed", get: (m) => (m.extra.dealsClosed ?? 0).toLocaleString() },
      { h: "Closed revenue", get: (m) => fmt(m.closedRev, "currency") },
      { h: "Avg Deal Size", get: (m) => fmt(m.extra.avgDeal, "currency") },
      { h: "Rev / assigned opp", get: (m) => (m.assigned.count ? fmt(m.closedRev / m.assigned.count, "currency") : "—") },
      { h: "Rev / appt", get: (m) => { const a = m.selfGroup.total + m.assignedGroup.total; return a ? fmt(m.closedRev / a, "currency") : "—"; } },
    ] },
  ];
  const nVp = perVp.length;
  const cell = { borderBottom: `1px solid ${T.border2}` };
  const METRIC_W = 200, COL_W = 130;
  // Frozen metric column (pinned on horizontal scroll) + frozen header row (pinned on vertical scroll).
  // Pinned cells are opaque (T.card) so scrolling values slide under them instead of bleeding through.
  const froze = { position: "sticky", left: 0, zIndex: 2, background: T.card, borderRight: `1px solid ${T.border2}` };
  return (<div className="lh-frozen">
    <table className="text-[13px]" style={{ borderCollapse: "separate", borderSpacing: 0, tableLayout: "fixed", width: "100%", minWidth: METRIC_W + nVp * COL_W }}>
      <colgroup><col style={{ width: METRIC_W }} />{perVp.map(({ vp }) => <col key={vp} />)}</colgroup>
      <thead><tr>
        <th className="py-2.5 px-3.5 text-left text-[11px] font-medium" style={{ ...cell, ...froze, top: 0, zIndex: 5, color: T.faint }}>Metric</th>
        {perVp.map(({ vp }) => <th key={vp} className="py-2.5 px-3.5 text-right whitespace-nowrap text-[13px]" style={{ ...cell, position: "sticky", top: 0, zIndex: 3, background: T.card, color: T.ink, fontWeight: 600 }}>{vp}</th>)}
      </tr></thead>
      <tbody>
        {G.map((group) => (
          <React.Fragment key={group.g}>
            <tr>
              <td className="pt-4 pb-1.5 px-3.5 text-[11px] font-semibold" style={{ ...froze, color: T.accent }}>{group.g}</td>
              <td colSpan={nVp} style={{ background: T.card }} />
            </tr>
            {group.rows.map((r, ri) => (
              <tr key={r.h} className="lh-row" style={{ color: T.ink, background: ri % 2 ? T.zebra : "transparent" }}>
                <td className="py-2.5 px-3.5" title={r.h} style={{ ...cell, ...froze, color: T.ink, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.h}</td>
                {perVp.map(({ vp, m }) => (
                  <td key={vp} className="py-2.5 px-3.5 text-right" style={{ ...cell, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                    <div style={{ fontWeight: 600 }}>{r.get(m)}</div>
                    {r.sub && <div className="text-[10px] mt-0.5" style={{ color: T.faint }}>{r.sub(m)}</div>}
                  </td>))}
              </tr>))}
          </React.Fragment>))}
      </tbody>
    </table>
  </div>);
}
// One appointment population (self-set OR assigned) shown with set-count-by-type and show-rate-by-type.
function VpApptGroupCard({ n, title, hint, g, noVirtualSet }) {
  const setTypes = noVirtualSet ? g.countByType.filter((t) => t.key !== "virtual") : g.countByType;
  return (<VpCard n={n} title={title} hint={hint}>
    <div className="flex flex-col gap-2">
      <div className="text-[10px] font-semibold uppercase" style={{ color: T.faint, letterSpacing: "0.06em" }}>Set · by type</div>
      <VpStatColumns items={[...setTypes.map((t) => ({ label: t.label, value: t.value.toLocaleString() })), { label: noVirtualSet ? "Total (all types)" : "Total", value: g.total.toLocaleString(), tone: "good" }]} />
    </div>
    <div className="flex flex-col gap-2 pt-3" style={{ borderTop: `1px solid ${T.border}` }}>
      <div className="text-[10px] font-semibold uppercase" style={{ color: T.faint, letterSpacing: "0.06em" }}>Show rate · by type</div>
      <VpStatColumns items={[...g.showByType.map((t) => ({ label: t.label, value: vpPct(t.rate), sub: `${t.met}/${t.sched} met` })), { label: "Overall", value: vpPct(g.showOverall.rate), sub: `${g.showOverall.met}/${g.showOverall.sched} met`, tone: "good" }]} />
    </div>
  </VpCard>);
}
function VpTodoCard({ n, title, headline, headLabel, sub, who }) {
  const ok = !headline;
  return (<VpCard n={n} title={title}>
    <div className="flex items-baseline gap-2">
      <span className="text-[32px] font-bold leading-none tracking-tight" style={{ color: ok ? T.good : T.bad, fontVariantNumeric: "tabular-nums" }}>{headline.toLocaleString()}{ok ? " ✓" : ""}</span>
      <span className="text-[11px]" style={{ color: T.faint }}>{headLabel}</span>
    </div>
    <div className="text-[11px]" style={{ color: T.sub }}>{sub}</div>
    {who && who.length > 0 && (<div className="flex flex-col gap-1 pt-2" style={{ borderTop: `1px solid ${T.border}` }}>
      {who.map((w) => (<div key={w.label} className="flex justify-between text-[12px]"><span style={{ color: T.ink }}>{w.label}</span><span style={{ color: T.bad, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{w.value}</span></div>))}
    </div>)}
  </VpCard>);
}
function VpFocus({ store, dir, org, range, rangeFwd, drillLabel, results }) {
  const vps = useMemo(() => [...(repsInScope(dir, org) || new Set())].sort(), [dir, org]);
  const b = useMemo(() => vpMetricsFor(store, dir, org, range, rangeFwd), [store, dir, org, range, rangeFwd]);
  const perVp = useMemo(() => (vps.length > 1 ? vps.map((vp) => ({ vp, m: vpMetricsFor(store, dir, { ...ALL_ORG, rep: vp }, range, rangeFwd) })) : []), [store, dir, vps, range, rangeFwd]);
  const rv = (id) => { const r = results && results[id]; return r && r.value != null ? fmt(r.value, KPIS[id].format) : "—"; };
  const setterExtra = b.assigned.setterRows.length > 7 ? <div className="text-[11px]" style={{ color: T.faint }}>+{b.assigned.setterRows.length - 7} more setters</div> : null;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2.5">
        <SubHead label="Results" note="ARIP flow, pipeline & revenue" />
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
          <VpStat label="Opps → ARIP" value={b.arips.toLocaleString()} sub="reached ARIP" />
          <VpStat label="Deals Out of ARIP" value={rv("arip_dealreview")} sub="advanced past ARIP" />
          <VpStat label="ARIP → Deal Review" value={vpPct(b.aripToDR.rate)} sub={b.aripToDR.cohort ? `${b.aripToDR.adv}/${b.aripToDR.cohort} advanced` : "no ARIP cohort"} tone="good" />
          <VpStat label="Revenue Out of ARIP" value={rv("rev_out_of_arip")} />
          <VpStat label="Pipeline (forecast)" value={fmt(b.pipeline, "currency")} />
          <VpStat label="Avg Deal Size" value={rv("avg_deal")} />
          <VpStat label="Deals Closed" value={rv("deals_closed")} tone="good" />
          <VpStat label="Closed Revenue" value={fmt(b.closedRev, "currency")} tone="good" />
        </div>
        <div className="text-[11px] px-0.5 leading-snug" style={{ color: T.faint }}><b style={{ color: T.sub }}>Opps → ARIP</b> = opps that reached ARIP · <b style={{ color: T.sub }}>Deals Out of ARIP</b> = opps that advanced past ARIP · <b style={{ color: T.sub }}>ARIP → Deal Review</b> = the % reaching Deal Review (measured on its own cohort, so it won't equal the two counts divided).</div>
      </div>

      <div className="flex flex-col gap-2.5">
        <SubHead label="Activity & other" note="assignments, calls, contracts & lead flow" />
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
          <VpStat label="Opps Assigned" value={(b.extra.oppsAssigned ?? 0).toLocaleString()} />
          <VpStat label="In-Person Attended" value={(b.extra.ipAttended ?? 0).toLocaleString()} sub="assigned VP · met" />
          <VpStat label="Contract Reviews Attended" value={(b.extra.contractReviews ?? 0).toLocaleString()} sub="assigned VP · met" />
          <VpStat label="Contracts Sent" value={b.contracts.toLocaleString()} />
          <VpStat label="Opps Deaded" value={rv("opps_deaded")} />
          <VpStat label="Avg ICP · Appt Set" value={fmt(b.extra.avgIcp, "decimal")} />
        </div>
      </div>

      <div className="flex items-center gap-2.5 pt-1" style={{ breakBefore: "page", pageBreakBefore: "always" }}>
        <div className="w-1 h-6 rounded-sm" style={{ background: T.accent }} />
        <div className="flex-1 min-w-0">
          <div className="text-[14px] font-bold" style={{ color: T.ink, letterSpacing: "-0.01em" }}>VP Focus · <span style={{ color: T.accent }}>{drillLabel}</span></div>
          <div className="text-[11px]" style={{ color: T.faint }}>Appointment funnel &amp; appointments{vps.length > 1 ? ` · ${vps.length} VPs blended (per-VP below)` : ""} · appts by Start · ARIP = the VP's opps entering ARIP in the same window</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <VpCard n="1" title="Opps assigned → ARIP" hint="opportunities assigned to the VP · ratio = opps ÷ ARIPs">
          <VpRatio arips={b.arips} appts={b.assigned.count} unit="opps" />
          <VpGroup label="Routing" rows={[
            { label: "Set for self", tag: "SELF", value: b.assigned.selfSet, right: vpShare(b.assigned.selfSet, b.assigned.count) },
            { label: "By others", value: b.assigned.byOthers, right: vpShare(b.assigned.byOthers, b.assigned.count) },
          ]} />
          <VpGroup label="Who created them · by others" rows={b.assigned.setterRows.slice(0, 7)} empty="No externally-created opportunities." extra={setterExtra} />
        </VpCard>

        <VpCard n="2" title="Appts attended → ARIP" hint="met appointments · ratio = appts ÷ ARIPs in window">
          <VpRatio arips={b.arips} appts={b.attByType.overall.appts} unit="met" />
          <VpGroup label="By type" rows={b.attByType.rows.map((t) => ({ label: t.label, value: t.appts, wide: true, right: t.appts ? `${ratio1inN(b.arips, t.appts)} · ${Math.round((b.arips / t.appts) * 100)}%` : "—" }))} />
          <VpGroup label="Routing" rows={[
            { label: "Set for self", tag: "SELF", value: b.attRouting.self, right: vpShare(b.attRouting.self, b.attByType.overall.appts) },
            { label: "By others", value: b.attRouting.others, right: vpShare(b.attRouting.others, b.attByType.overall.appts) },
          ]} />
        </VpCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <VpApptGroupCard n="3" title="Self-set appointments" hint="VP set it &amp; attended it" g={b.selfGroup} noVirtualSet />
        <VpApptGroupCard n="4" title="Assigned appointments" hint="set by others · VP attends" g={b.assignedGroup} noVirtualSet />
      </div>

      <div className="flex flex-col gap-2.5">
        <SubHead label="VP to-dos" note="Outstanding = open on the report now · Missed = dated in the selected range" />
        {!b.todos.loaded ? (<div className="text-[12px]" style={{ color: T.faint }}>VP to-do reports not loaded. Share the Claude Reports workbook as "Anyone with the link · Viewer".</div>) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <VpTodoCard n="5" title="Called in on time" headline={b.todos.callin.missed} headLabel="late call-ins in range"
            sub={b.todos.callin.total ? `${Math.round((b.todos.callin.missed / b.todos.callin.total) * 100)}% miss rate · ${b.todos.callin.missed}/${b.todos.callin.total} appts` : "no appointments in range"}
            who={vps.length > 1 ? whoHas(b.todos.callin.rows) : null} />
          <VpTodoCard n="6" title="Past dues" headline={b.todos.pastdue.open} headLabel="open now"
            sub={`${b.todos.pastdue.missed} with a callback date in range`} who={vps.length > 1 ? whoHas(b.todos.pastdue.rows) : null} />
          <VpTodoCard n="7" title="Appointment outcomes" headline={b.todos.feedback.open} headLabel="past appts with no feedback"
            sub={b.todos.feedback.total ? `${b.todos.feedback.missed}/${b.todos.feedback.total} in range missing feedback` : "no appointments in range"}
            who={vps.length > 1 ? whoHas(b.todos.feedback.rows) : null} />
        </div>)}
      </div>

      {perVp.length > 0 && (
        <VpCard title="Per-VP breakout" hint="every metric, by VP">
          <VpPerVpTable perVp={perVp} />
        </VpCard>)}
    </div>);
}

// Per-rep breakout groups for the AM / FU view (consumed by VpPerVpTable via its `groups` prop).
const amfuTypeVal = (m, key) => { const t = m.setGroup.countByType.find((x) => x.key === key); return t ? t.value : 0; };
const amfuTypeRate = (m, key) => { const t = m.setGroup.showByType.find((x) => x.key === key); return t ? t.rate : null; };
const AMFU_GROUPS = [
  { g: "Funnel & ARIP", rows: [
    { h: "Opps → ARIP", get: (m) => m.arips.toLocaleString() },
    { h: "Deals Out of ARIP", get: (m) => (m.extra.dealsOutArip ?? 0).toLocaleString() },
    { h: "Appts set → ARIP", get: (m) => ratio1inN(m.arips, m.setGroup.total), sub: (m) => `${m.setGroup.total} set → ${m.arips}` },
    { h: "Appts attended → ARIP", get: (m) => ratio1inN(m.arips, m.attByType.overall), sub: (m) => `${m.attByType.overall} met → ${m.arips}` },
    { h: "ARIP → Deal Review", get: (m) => vpPct(m.aripToDR.rate) },
  ] },
  { g: "Appointments", rows: [
    { h: "In Person set", get: (m) => amfuTypeVal(m, "ip").toLocaleString() },
    { h: "Virtual set", get: (m) => amfuTypeVal(m, "virtual").toLocaleString() },
    { h: "Follow Up set", get: (m) => amfuTypeVal(m, "fu").toLocaleString() },
    { h: "Appts set", get: (m) => m.setGroup.total.toLocaleString() },
    { h: "Show rate · blended", get: (m) => vpPct(m.setGroup.showOverall.rate) },
    { h: "Show rate · IP", get: (m) => vpPct(amfuTypeRate(m, "ip")) },
    { h: "Show rate · Virtual", get: (m) => vpPct(amfuTypeRate(m, "virtual")) },
    { h: "Show rate · Follow Up", get: (m) => vpPct(amfuTypeRate(m, "fu")) },
  ] },
  { g: "Activity", rows: [
    { h: "Talk Time", get: (m) => fmt(m.calls.minutes, "minutes") },
    { h: "QCs", get: (m) => m.calls.qcs.toLocaleString() },
    { h: "Opps Created", get: (m) => (m.extra.oppsCreated ?? 0).toLocaleString() },
    { h: "Leads Claimed", get: (m) => (m.extra.leadsClaimed ?? 0).toLocaleString() },
    { h: "Leads Deaded", get: (m) => (m.extra.leadsDeaded ?? 0).toLocaleString() },
    { h: "Avg ICP · Appt Set", get: (m) => fmt(m.extra.avgIcp, "decimal") },
  ] },
  { g: "Revenue", rows: [
    { h: "Pipeline (forecast)", get: (m) => fmt(m.pipeline, "currency") },
    { h: "Revenue Out of ARIP", get: (m) => fmt(m.extra.revOutArip, "currency") },
    { h: "Deals Closed", get: (m) => (m.extra.dealsClosed ?? 0).toLocaleString() },
    { h: "Closed revenue", get: (m) => fmt(m.closedRev, "currency") },
    { h: "Avg Deal Size", get: (m) => fmt(m.extra.avgDeal, "currency") },
  ] },
];
// ── AM / FU FOCUS (drilldown) ──────────────────────────────────────────────────────────────────────
// Consolidated section at the top of Sales whenever scope is the AM team, the FU team, the combined
// AMs+Follow-Up union, or a single AM/FU rep. Mirrors VP Focus but from the setter/opp-tag perspective:
// appts the rep SET, and ARIP/revenue/deals credited wherever the rep is tagged (AM1/AM2/FUS).
function AmFuFocus({ store, dir, org, range, rangeFwd, drillLabel, results }) {
  const reps = useMemo(() => [...(repsInScope(dir, org) || new Set())].sort(), [dir, org]);
  const b = useMemo(() => amFuMetricsFor(store, dir, org, range, rangeFwd), [store, dir, org, range, rangeFwd]);
  const rv = (id) => { const r = results && results[id]; return r && r.value != null ? fmt(r.value, KPIS[id].format) : "—"; };
  const roleOf = (rep) => String(dir.byRep[rep]?.role || "");
  const amReps = useMemo(() => reps.filter((r) => /acqu/i.test(roleOf(r))), [reps, dir]);
  const fuReps = useMemo(() => reps.filter((r) => /follow.?up/i.test(roleOf(r))), [reps, dir]);
  const allReps = useMemo(() => [...amReps, ...fuReps], [amReps, fuReps]); // AMs first, then Follow-Ups
  const perRep = useMemo(() => (allReps.length > 1 ? allReps.map((rep) => ({ vp: rep, m: amFuMetricsFor(store, dir, { ...ALL_ORG, rep }, range, rangeFwd) })) : []), [store, dir, allReps, range, rangeFwd]);
  const allAM = reps.length > 0 && reps.every((r) => /acqu/i.test(roleOf(r)));
  const allFU = reps.length > 0 && reps.every((r) => /follow.?up/i.test(roleOf(r)));
  const focusLabel = allFU ? "Follow-Up Focus" : allAM ? "AM Focus" : "AM / FU Focus";
  const ipN = b.attByType.ip, vfuN = b.attByType.virtfu, totN = b.attByType.overall;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2.5">
        <SubHead label="Revenue" note="pipeline forecast & closed — credited wherever the rep is tagged on the opp" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <VpHeroStat label="Pipeline (forecast)" value={fmt(b.pipeline, "currency")} sub="open opps · projected revenue" />
          <VpHeroStat label="Closed Revenue" value={fmt(b.closedRev, "currency")} sub="deals closed in the period" tone="good" />
        </div>
      </div>

      <div className="flex flex-col gap-2.5">
        <SubHead label="Results" note="ARIP flow & deal output" />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <VpStat label="Opps → ARIP" value={rv("opps_to_arip")} sub="reached ARIP" />
          <VpStat label="Deals Out of ARIP" value={rv("arip_dealreview")} sub="advanced past ARIP" />
          <VpStat label="ARIP → Deal Review" value={vpPct(b.aripToDR.rate)} sub={b.aripToDR.cohort ? `${b.aripToDR.adv}/${b.aripToDR.cohort} reached DR` : "no ARIP cohort"} tone="good" />
          <VpStat label="Revenue Out of ARIP" value={rv("rev_out_of_arip")} />
          <VpStat label="Avg Deal Size" value={rv("avg_deal")} />
          <VpStat label="Deals Closed" value={rv("deals_closed")} tone="good" />
        </div>
        <div className="text-[11px] px-0.5 leading-snug" style={{ color: T.faint }}>ARIP, revenue &amp; deals credit this rep wherever they're tagged on the opp — <b style={{ color: T.sub }}>AM 1, AM 2, or Follow-Up</b>. <b style={{ color: T.sub }}>Opps → ARIP</b> = the rep's opps that reached ARIP · <b style={{ color: T.sub }}>ARIP → Deal Review</b> = the % of ARIP opps reaching Deal Review (a window ratio, so it can top 100%).</div>
      </div>

      <div className="flex flex-col gap-2.5">
        <SubHead label="Activity & other" note="appointments, opps & lead flow" />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <VpStat label="Appointments Set" value={rv("appointments")} />
          <VpStat label="Opps Created" value={rv("opps_created")} />
          <VpStat label="Leads Claimed" value={rv("leads_claimed")} />
          <VpStat label="Leads Deaded" value={rv("leads_deaded")} />
          <VpStat label="Avg ICP · Appt Set" value={fmt(b.extra.avgIcp, "decimal")} />
        </div>
      </div>

      <div className="flex items-center gap-2.5 pt-1" style={{ breakBefore: "page", pageBreakBefore: "always" }}>
        <div className="w-1 h-6 rounded-sm" style={{ background: T.accent }} />
        <div className="flex-1 min-w-0">
          <div className="text-[14px] font-bold" style={{ color: T.ink, letterSpacing: "-0.01em" }}>{focusLabel} · <span style={{ color: T.accent }}>{drillLabel}</span></div>
          <div className="text-[11px]" style={{ color: T.faint }}>Appointments the rep set &amp; their conversion{reps.length > 1 ? ` · ${reps.length} reps blended (per-rep below)` : ""} · set counts by Created Date, show rate & attended→ARIP by Start · ARIP = the rep's opps entering ARIP in the same window</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <VpCard n="1" title="Appts attended → ARIP" hint="met appointments the rep set · ratio = appts ÷ ARIPs in window">
          <VpRatio arips={b.arips} appts={totN} unit="met" />
          <VpGroup label="By type" rows={[
            { label: "In Person", value: ipN, wide: true, right: ipN ? `${ratio1inN(b.arips, ipN)} · ${Math.round((b.arips / ipN) * 100)}%` : "—" },
            { label: "Virtual + Follow Up", value: vfuN, wide: true, right: vfuN ? `${ratio1inN(b.arips, vfuN)} · ${Math.round((b.arips / vfuN) * 100)}%` : "—" },
          ]} />
        </VpCard>
        <VpApptGroupCard n="2" title="Appointments set" hint="set counts by appointment Created Date Â· show rate by Start date" g={b.setGroup} />
      </div>

      {perRep.length > 0 && (() => {
        const rows = [...perRep].sort((a, b2) => (b2.m.aripToDR.rate ?? -1) - (a.m.aripToDR.rate ?? -1));
        const maxR = Math.max(0.001, ...rows.map((x) => x.m.aripToDR.rate || 0));
        return (
          <VpCard title="ARIP → Deal Review by rep" hint="opps reaching Deal Review ÷ opps entering ARIP · window ratio · credited by AM / Follow-Up tag">
            <div className="flex flex-col gap-2">
              {rows.map(({ vp, m }) => (
                <div key={vp} className="flex items-center gap-3">
                  <span className="text-[13px] whitespace-nowrap" style={{ color: T.sub, width: 150, overflow: "hidden", textOverflow: "ellipsis" }}>{vp}</span>
                  <span className="flex-1 h-2 rounded-full" style={{ background: T.track }}>
                    <span className="block h-2 rounded-full" style={{ width: `${Math.min(100, ((m.aripToDR.rate || 0) / maxR) * 100)}%`, background: T.accent }} />
                  </span>
                  <span className="text-[10px] tabular-nums whitespace-nowrap" style={{ color: T.faint, width: 48, textAlign: "right" }}>{m.aripToDR.cohort ? `${m.aripToDR.adv}/${m.aripToDR.cohort}` : "—"}</span>
                  <span className="text-[13px] font-semibold tabular-nums whitespace-nowrap" style={{ color: T.ink, width: 54, textAlign: "right" }}>{vpPct(m.aripToDR.rate)}</span>
                </div>))}
            </div>
          </VpCard>);
      })()}

      {perRep.length > 0 && (
        <VpCard title={allAM ? "Per-AM breakout" : allFU ? "Per-FU breakout" : "Per-rep breakout"} hint={allAM ? "every metric, by Acquisition Manager" : allFU ? "every metric, by Follow-Up Specialist" : "every metric, by rep — Acquisition Managers, then Follow-Up Specialists"}>
          <VpPerVpTable perVp={perRep} groups={AMFU_GROUPS} />
        </VpCard>)}
    </div>);
}

/* ── Marketing cost attribution (r81) ─────────────────────────────────────────────────────────────
 * Spend  = QuickBooks "Vendor Expenses by Month" pivot (PT2 Marketing · "Marketing Spend COGS x …"), mapped to
 *          lead source(s) by the "Vendor x Lead Source - Context" tab:
 *            · Software / Service vendors → charged straight to their listed source (even split if several).
 *            · Data vendors (shared)      → each month's bill split across its listed sources in proportion to each
 *              source's Software+Service spend over the trailing MKT_COST.weightMonths (3) months ending that month.
 *            · Unmapped vendors           → "Unattributed" (never dropped, so totals tie to QuickBooks).
 * Labor  = Rippling contractor ledger ("All Contractor Payments x …") → payee matched to the "Marketing Spend -
 *          Roster" employee by legal first + last name tokens → title keyword → source. Payees not on the roster
 *          are not marketing cost and are excluded. Each payment is spread over its pay period's business days.
 * All facts are kept at month (vendor) / pay-period (labor) grain and prorated by business days into any range,
 * so sub-month ranges are estimates and are labeled as such. */
const MKT_COST = {
  directType: /^(software|service)$/i,
  sharedType: /^data$/i,
  titleRules: [{ test: /call\s*center/i, source: "Call Center" }, { test: /texting|\bsms\b/i, source: "Text Message Campaign" }],
  weightMonths: 3, // trailing window for shared-cost weights: long enough to smooth lumpy dialer billing, short enough that a paused channel (e.g. Direct Mail, dormant Nov-25→Aug-26) stops absorbing shared data cost
  windows: { "Direct Mail Campaign": "lifetime" }, // per-source attribution window; anything else = "period"
  unattributed: "Unattributed",
  // Pre-Rippling (Wise) ledger lines: the memo is the payee's name, or a group label with no name. Group labels
  // are routed here; a named payee still goes through the roster. Anything else unnamed can't be attributed.
  wiseGroupRules: [{ test: /^tier\s*1$/i, source: "Call Center", label: "Tier 1 (unnamed Wise payments)" }],
  missingBillLookback: 3, // a vendor billed in each of the prior N months but not the current month → "no bill posted yet"
};
const MONTHS3 = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const monIdx = (s) => MONTHS3.indexOf(String(s || "").slice(0, 3).toLowerCase());
const srcLabel = (s) => String(s ?? "").trim() || "(No lead source)";
const srcKey = (s) => srcLabel(s).toLowerCase();
const mktVendorKey = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "").replace(/(llc|inc|corp)$/, "");
const nameTokens = (s) => String(s ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z ]/g, " ").split(/\s+/).filter(Boolean);
const ymKey = (d) => d.getFullYear() * 12 + d.getMonth();
const ymDate = (k) => new Date(Math.floor(k / 12), k % 12, 1);
// Pivot month header → first of that month. Handles "Jan 2026" / "January 2026" (Sheets FORMATTED_STRING),
// ISO / M/D/YYYY strings, and serial numbers (as number or numeric string). Anything else (Vendor, Total) → null.
function monthFromHeader(h) {
  if (h == null || h === "") return null;
  const s = String(h).trim();
  let m = s.match(/^([A-Za-z]{3,9})\.?[\s-]+(\d{4})$/);
  if (m && monIdx(m[1]) >= 0) return new Date(+m[2], monIdx(m[1]), 1);
  if (/^\d{5}(\.\d+)?$/.test(s)) { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(+s) * 86400000); return new Date(d.getUTCFullYear(), d.getUTCMonth(), 1); }
  if (/^\d{4}[-/]\d{1,2}([-/]\d{1,2})?$/.test(s) || /^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/.test(s)) { const d = parseDate(s.length <= 7 ? s + "-01" : s); return d ? new Date(d.getFullYear(), d.getMonth(), 1) : null; }
  return null;
}
// Share of a [pStart,pEnd] period that falls inside [rStart,rEnd], by business days (calendar days if the period has none).
function periodShare(pStart, pEnd, rStart, rEnd) {
  const s = pStart > rStart ? pStart : rStart, e = pEnd < rEnd ? pEnd : rEnd;
  if (sod(s) > sod(e)) return 0;
  const bd = businessDaysBetween(pStart, pEnd);
  if (bd > 0) return businessDaysBetween(s, e) / bd;
  const cal = Math.round((sod(pEnd) - sod(pStart)) / 86400000) + 1;
  return (Math.round((sod(e) - sod(s)) / 86400000) + 1) / cal;
}
// Parse a Rippling journal memo: "[Rippling] Commission - Amount for {Legal Name}. Payroll run: Jul 01 - Jul 16: …".
// Year comes from the posting date (a December period posted in January lands in December).
function parseRipplingMemo(memo, post) {
  const s = String(memo || "");
  const nm = s.match(/Amount for (.+?)\.\s*Payroll run/i); if (!nm) return null;
  const kind = (s.match(/\]\s*(.+?)\s+-\s+Amount for/i) || [])[1] || "Payment";
  let start = null, end = null;
  const pr = s.match(/Payroll run:?\s*([A-Za-z]{3,9})\.?\s+(\d{1,2})\s*-\s*([A-Za-z]{3,9})\.?\s+(\d{1,2})/i);
  if (pr && post && monIdx(pr[1]) >= 0 && monIdx(pr[3]) >= 0) {
    start = new Date(post.getFullYear(), monIdx(pr[1]), +pr[2]);
    if (start - post > 45 * 86400000) start.setFullYear(start.getFullYear() - 1);
    end = new Date(start.getFullYear(), monIdx(pr[3]), +pr[4]);
    if (end < start) end.setFullYear(end.getFullYear() + 1);
  }
  if (!start && post) { start = sod(post); end = sod(post); }
  return { payee: nm[1].replace(/\s+/g, " ").trim(), kind: kind.trim(), start, end };
}
// Pre-Rippling (Wise / Bill / Expense) lines: memo holds the payee's name, sometimes with " - Role" or "(Role)".
// No pay period is recorded, so the line is dated on its posting date.
function parseWiseLine(memo, post) {
  const raw = String(memo || "").trim(); if (!raw || /rippling/i.test(raw)) return null;
  const group = MKT_COST.wiseGroupRules.find((g) => g.test.test(raw));
  if (group) return { group, payee: raw, kind: "Wise payment", start: sod(post), end: sod(post) };
  const name = raw.replace(/\(.*?\)/g, " ").split(/\s+-\s+/)[0].replace(/\s+/g, " ").trim();
  if (!/^[A-Za-zÀ-ÿ'.\- ]+$/.test(name) || name.split(" ").length < 2 || name.split(" ").length > 6 || /^wise\b/i.test(name)) return { unnamed: true };
  return { payee: name, kind: "Wise payment", start: sod(post), end: sod(post) };
}
function mktEarliest(rows, field) { let min = null; (rows || []).forEach((r) => { const d = parseDate(r[field]); if (d && (!min || d < min)) min = d; }); return min; }

// Range-independent model: every spend dollar as a (source, month|pay-period, amount) fact, plus coverage + flags.
function buildMktCostModel(store) {
  const flags = [];
  const vmap = new Map(), conflicts = [];
  (store.mkt_vendor_map || []).forEach((r) => {
    const name = String(r.vendor ?? "").trim(); if (!name) return;
    const k = mktVendorKey(name);
    const sources = String(r.sources ?? "").split(/[,;]/).map((x) => x.trim()).filter(Boolean);
    const type = String(r.type ?? "").trim().toLowerCase();
    const e = { name, sources, type };
    const prev = vmap.get(k);
    if (prev) { if (prev.type !== type || prev.sources.map(srcKey).sort().join("|") !== sources.map(srcKey).sort().join("|")) conflicts.push(`${prev.name} / ${name}`); return; }
    vmap.set(k, e);
  });
  if (conflicts.length) flags.push({ tone: "warn", text: `Vendor rows disagree after name matching (first row used): ${conflicts.join("; ")}` });
  // ── vendor spend: unpivot, sum within a tab, first tab wins across tabs (so an "All Time" + "YTD" pair never double-counts)
  const cells = new Map(); // vkey|ym → { vendor, vkey, ym, amount, tab }
  (store.mkt_spend || []).forEach((row) => {
    const vendor = String(row.Vendor ?? "").trim();
    if (!vendor || /^total\b/i.test(vendor)) return;
    const vkey = mktVendorKey(vendor), tab = row.__tab || "";
    for (const h of Object.keys(row)) {
      const m = monthFromHeader(h); if (!m) continue;
      const amt = Number(row[h]); if (!amt) continue;
      const ck = `${vkey}|${ymKey(m)}`, cur = cells.get(ck);
      if (!cur) cells.set(ck, { vendor, vkey, ym: ymKey(m), amount: amt, tab });
      else if (cur.tab === tab) cur.amount += amt;
    }
  });
  const spend = [...cells.values()];
  // pass 1 — direct (software/service) spend per source per month, used as the weight basis for shared costs
  const directBy = new Map(); // srcKey → Map(ym → amt)
  const addDirect = (s, ym, a) => { const k = srcKey(s); if (!directBy.has(k)) directBy.set(k, new Map()); const m = directBy.get(k); m.set(ym, (m.get(ym) || 0) + a); };
  const unmapped = new Set(), untyped = new Set();
  spend.forEach((c) => {
    const e = vmap.get(c.vkey);
    if (!e || !e.sources.length) return;
    const isShared = MKT_COST.sharedType.test(e.type);
    if (!isShared) { if (!MKT_COST.directType.test(e.type)) untyped.add(e.name); e.sources.forEach((s) => addDirect(s, c.ym, c.amount / e.sources.length)); }
  });
  const trailingDirect = (s, ym) => { const m = directBy.get(srcKey(s)); if (!m) return 0; let t = 0; for (let k = ym - MKT_COST.weightMonths + 1; k <= ym; k++) t += m.get(k) || 0; return t; };
  const facts = [], evenSplitShared = new Set();
  spend.forEach((c) => {
    const e = vmap.get(c.vkey);
    const start = ymDate(c.ym), end = eod(new Date(start.getFullYear(), start.getMonth() + 1, 0));
    const base = { kind: "vendor", vendor: e ? e.name : c.vendor, vkey: c.vkey, ym: c.ym, start, end };
    if (!e || !e.sources.length) { unmapped.add(c.vendor); facts.push({ ...base, source: MKT_COST.unattributed, amount: c.amount, category: "unmapped", weight: 1 }); return; }
    if (MKT_COST.sharedType.test(e.type)) {
      const w = e.sources.map((s) => trailingDirect(s, c.ym)), W = w.reduce((a, b) => a + b, 0);
      if (!W && e.sources.length > 1) evenSplitShared.add(e.name);
      e.sources.forEach((s, i) => { const wt = W ? w[i] / W : 1 / e.sources.length; if (wt) facts.push({ ...base, source: s, amount: c.amount * wt, category: "shared", weight: wt }); });
    } else e.sources.forEach((s) => facts.push({ ...base, source: s, amount: c.amount / e.sources.length, category: "direct", weight: 1 / e.sources.length }));
  });
  if (unmapped.size) flags.push({ tone: "warn", text: `Vendors not in the Vendor x Lead Source tab (shown as Unattributed): ${[...unmapped].join(", ")}` });
  if (untyped.size) flags.push({ tone: "warn", text: `Vendor Type blank or unrecognized (treated as direct): ${[...untyped].join(", ")}` });
  if (evenSplitShared.size) flags.push({ tone: "info", text: `Shared vendors split evenly in months where no listed source had direct spend: ${[...evenSplitShared].join(", ")}` });
  // ── labor: ledger → roster employee → title keyword → source
  const roster = []; const seenEmp = new Set();
  [...(store.mkt_roster || []), ...(store.mkt_roster_add || [])].forEach((r) => { const id = String(r.empId ?? "").trim() || (r.first && r.last ? `manual:${String(r.first).trim()} ${String(r.last).trim()}`.toLowerCase() : ""); if (!id || seenEmp.has(id)) return; seenEmp.add(id);
    const title = String(r.title ?? "").trim(); const rule = MKT_COST.titleRules.find((x) => x.test.test(title));
    roster.push({ id, name: String(r.name ?? "").trim() || `${r.first} ${r.last}`, first: nameTokens(r.first), last: nameTokens(r.last), title, source: rule ? rule.source : MKT_COST.unattributed }); });
  const ambiguous = new Set(), badTitles = new Set(); let nonRoster = 0, unnamed = 0, laborStart = null, laborEnd = null, ripplingStart = null;
  (store.mkt_labor || []).forEach((r) => {
    const amt = Number(r.amount); if (!amt) return;
    const post = parseDate(r.postDate); if (!post) return;
    let p = parseRipplingMemo(r.memo, post);
    if (p) { if (!ripplingStart || p.start < ripplingStart) ripplingStart = p.start; }
    else {
      p = parseWiseLine(r.memo, post); if (!p) return;
      if (p.unnamed) { if (/^wise\b/i.test(String(r.payee ?? "").trim())) unnamed += amt; else nonRoster += amt; return; } // non-Wise bills (e.g. EOR vendors) aren't roster pay
      if (p.group) { if (!laborStart || p.start < laborStart) laborStart = p.start;
        facts.push({ kind: "labor", source: p.group.source, amount: amt, category: "labor", empId: `group:${p.group.label}`, employee: p.group.label, title: "Wise era", payKind: p.kind, start: p.start, end: eod(p.end) }); return; }
    }
    const tk = new Set(nameTokens(p.payee));
    const hits = roster.filter((e) => e.first.length && e.last.length && e.first.every((t) => tk.has(t)) && e.last.every((t) => tk.has(t)));
    if (!hits.length) { nonRoster += amt; return; }
    if (hits.length > 1 && new Set(hits.map((h) => h.title)).size > 1) { ambiguous.add(p.payee); return; }
    const e = hits[0];
    if (e.source === MKT_COST.unattributed) badTitles.add(e.title || "(blank)");
    if (!laborStart || p.start < laborStart) laborStart = p.start;
    if (!laborEnd || p.end > laborEnd) laborEnd = p.end;
    facts.push({ kind: "labor", source: e.source, amount: amt, category: "labor", empId: e.id, employee: e.name, title: e.title, payKind: p.kind, start: sod(p.start), end: eod(p.end) });
  });
  if (unnamed) flags.push({ tone: "info", text: `${mkt$0(unnamed)} of pre-Rippling contractor transfers carry no payee name (e.g. "WISE INC") and can't be attributed — excluded.` });
  if (ambiguous.size) flags.push({ tone: "warn", text: `Payees matching more than one roster employee with different titles (excluded): ${[...ambiguous].join(", ")}` });
  if (badTitles.size) flags.push({ tone: "warn", text: `Roster titles with no lead-source keyword (labor shown as Unattributed): ${[...badTitles].join(", ")}` });
  // ── outcome datasets (closed = YTD tab ∪ any historical tab, one row per Opportunity ID)
  const closedSeen = new Set(), closed = [];
  [...(store.closed_opps || []), ...(store.closed_opps_hist || [])].forEach((r) => { const id = String(r.id ?? "").trim(); const k = id || `${r.name}|${r.closeDate}`; if (closedSeen.has(k)) return; closedSeen.add(k); closed.push(r); });
  const coverage = {
    closed: mktEarliest(closed, "closeDate"), opps: mktEarliest(store.mkt_opps, "date"), arip: mktEarliest(store.arip_entered, "date"), revives: mktEarliest(store.mkt_revives, "date"),
    leadsBySource: (() => { const m = new Map(); (store.leads || []).forEach((r) => { const d = parseDate(r.date); const k = srcKey(r.source); if (d && (!m.has(k) || d < m.get(k))) m.set(k, d); }); return m; })(),
    labor: laborStart, laborEnd, rippling: ripplingStart,
  };
  // Labor run-rate per source over the last 30 days the ledger covers — used to estimate pay not yet posted.
  const laborRate = new Map();
  if (laborEnd) {
    const ws = sod(addDays(laborEnd, -29)), we = eod(laborEnd), bd = businessDaysBetween(ws, we) || 1;
    facts.forEach((f) => { if (f.kind !== "labor") return; const a = f.amount * periodShare(f.start, f.end, ws, we); if (!a) return;
      const k = srcKey(f.source); const x = laborRate.get(k) || { source: f.source, rate: 0 }; x.rate += a / bd; laborRate.set(k, x); });
  }
  const firstSpend = new Map(); facts.forEach((f) => { if (f.kind !== "vendor") return; const k = srcKey(f.source); if (!firstSpend.has(k) || f.start < firstSpend.get(k)) firstSpend.set(k, f.start); });
  const displayName = new Map(); const nameOf = (s) => { const k = srcKey(s); if (!displayName.has(k)) displayName.set(k, srcLabel(s)); return displayName.get(k); };
  facts.forEach((f) => nameOf(f.source));
  return { facts, flags, coverage, closed, firstSpend, nameOf, nonRoster, laborRate, rosterCount: roster.length, vendorsMapped: vmap.size, hasSpend: spend.length > 0 };
}

// Customer grouping: a back-end joins its front-end by Opportunity Name (after stripping "Back-End ~").
const custKey = (n) => String(n ?? "").replace(/^\s*back[\s-]*end\s*~\s*/i, "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 25);
const isListingRT = (r) => /listing/i.test(String(r.recordType ?? ""));
// Group closed deals into customers. Returns { core: [{src, rev}], listing: [{src, rev}], orphanBackRev }.
// core customer = a group with a non-back-end deal. Back-end-only groups add revenue but no new customer.
// ── Channel goals (Marketing › Lead Funnel) ─────────────────────────────────────────────────────────────
// Goals = Context › KPI_Targets_by_Role rows with Scope "Channel" (channel_leads / channel_opps / channel_arip /
// channel_closed_revenue), the channel in Scope Value and its Salesforce Lead Source(s) in the "Lead Source(s)"
// column. Goals scale like every other target (Monthly × business months of the forward range). Actuals use the
// same datasets as Spend & ROI: leads by Create Date, opps (All Opps) by Created Date, opps entering ARIP by Edit
// Date, closed revenue = Closed Opps (YTD ∪ history, one row per Opportunity ID) by Close Date, open pipeline =
// open opps closing from range start through period end (unweighted, past-due included). Forecast = closed + open.
// Channels that share the same Lead Source set merge into one row (SEO + PPC → Website) so nothing counts twice;
// a channel with no Lead Source shows its goal only. Every other source lands in "Other sources" so totals reconcile.
// channel_leads_call / _text and channel_opps_call / _text: optional goals for the Cadences Leads / Cadence Opps
// "Replied by call / by text" sub-rows (leads column on Cadences Leads, opps column on Cadence Opps).
const CHANNEL_KPIS = [["leads", "channel_leads"], ["opps", "channel_opps"], ["arip", "channel_arip"], ["rev", "channel_closed_revenue"],
  ["leadsCall", "channel_leads_call"], ["leadsText", "channel_leads_text"], ["oppsCall", "channel_opps_call"], ["oppsText", "channel_opps_text"]];
// ── Revenue for a set of opportunities (cadence + reactivated rows in Channel goals) ──
// Matches the same way the channel rows do, but by opportunity instead of Lead Source:
//   Realized = Closed Opps (YTD + All Time) with Close Date in the period, matched by Opportunity ID, or by name
//   Open     = open pipeline (YTD x Pipeline Forecast) closing in the period (same window as the channel rows), matched by name
//              (that report has no Opportunity ID column; an "Opportunity ID" column is used automatically if added)
//   Forecast = Realized + Open;  ARIP = opps that entered ARIP in the period (Opps - ARIP), by ID.
// A "Back-End ~ <address>" deal counts with its front-end of the same address.
const oppNameKey = (s) => String(s ?? "").toLowerCase().replace(/^\s*back[\s-]*end\s*[~:-]\s*/, "").replace(/[^a-z0-9]+/g, " ").trim();
function oppIdNameMap(store) { // 15-char Opportunity ID → name key, from every dataset that carries both
  const m = new Map();
  const add = (id, name) => { const k = sfId15(id), n = oppNameKey(name); if (k.startsWith("006") && n && !m.has(k)) m.set(k, n); };
  [store.closed_opps, store.closed_opps_hist, store.mkt_opps, store.opps_created, store.react_opps, store.arip_entered]
    .forEach((rows) => (rows || []).forEach((r) => add(r.id, r.name)));
  (store.cadence_replies || []).forEach((r) => add(r.whatId, r.whatName));
  return m;
}
// Lead → its converted opportunity, from the lead reports (oppId) and the Reactivated Leads report (Converted Opportunity ID).
function leadOppMap(store) {
  const m = new Map(), add = (lead, opp) => { const l = sfId15(lead), o = sfId15(opp); if (l && o.startsWith("006") && !m.has(l)) m.set(l, o); };
  (store.leads || []).forEach((r) => add(r.leadId, r.oppId));
  (store.react_leads || []).forEach((r) => add(r.leadId, r.convOppId));
  (store.lead_conversions || []).forEach((r) => add(r.leadId, r.convOppId));
  return m;
}
function oppOutcomes(store, ids, range, rangeFwd, idName) {
  const out = { opps: ids ? ids.size : 0, arip: 0, closed: 0, closedN: 0, open: 0, openN: 0, forecast: 0 };
  if (!ids || !ids.size) return out;
  const inR = (d) => { if (!range) return true; const t = parseDate(d); return !!t && t >= range.start && t <= range.end; };
  const fwdEnd = range ? (rangeFwd && rangeFwd.end > range.end ? rangeFwd.end : range.end) : null;
  const names = new Set(); ids.forEach((id) => { const n = (idName || oppIdNameMap(store)).get(id); if (n) names.add(n); });
  const hit = (r) => (r.id && ids.has(sfId15(r.id))) || names.has(oppNameKey(r.name));
  const seen = new Set();
  [...(store.closed_opps || []), ...(store.closed_opps_hist || [])].forEach((r) => {
    const id = String(r.id ?? "").trim(), k = id || `${r.name}|${r.closeDate}`; if (seen.has(k)) return; seen.add(k);
    if (!inR(r.closeDate) || !hit(r)) return; out.closed += num(r.revenue); out.closedN++; });
  (store.pipeline || []).forEach((r) => { if (!isOpen(r.stage) || !hit(r)) return;
    if (range) { const d = parseDate(r.closeDate); if (!d || d < range.start || d > fwdEnd) return; }
    out.open += num(r.forecast); out.openN++; });
  const ar = new Set(); (store.arip_entered || []).forEach((r) => { if (r.id && inR(r.date) && ids.has(sfId15(r.id))) ar.add(sfId15(r.id)); });
  out.arip = ar.size; out.forecast = out.closed + out.open; return out;
}
// ── Live transfers (Marketing › Channel goals: sub-row under Call Center and SMS) ──
// Gross live transfers = leads created in the period whose Live Transfer Attempted? is an attempt and Live Transfer
// Connected? = Yes (Lead x YTD (Live Transfer Attmpd/Connt) tab), by the lead's Lead Source from the Tier 1 Leads tab.
// Opps / ARIP / revenue follow those leads to their converted opportunity.
function liveTransfers(store, range, rangeFwd) {
  const rows = store.live_transfers || [], srcOf = new Map();
  const convOf = new Map();
  (store.tier1_leads || []).forEach((r) => { const id = sfId15(r.id); if (id) { srcOf.set(id, String(r.source ?? "").trim()); const o = sfId15(r.convOpp); if (o) convOf.set(id, o); } });
  const inR = (d) => { if (!range) return true; const t = parseDate(d); return !!t && t >= range.start && t <= range.end; };
  const blank = () => ({ attempted: 0, connected: 0, ids: new Set() }), by = { cc: blank(), sms: blank() }, seen = new Set();
  rows.forEach((r) => { const id = sfId15(r.leadId); if (!id || seen.has(id)) return; seen.add(id);
    const src = srcOf.get(id), k = src === "Call Center" ? "cc" : src === "Text Message Campaign" ? "sms" : null; if (!k || !inR(r.date)) return;
    const a = String(r.attempted ?? "").toLowerCase(), att = a.includes("attempt") && !a.includes("not attempt") || a === "connected" || a === "not connected";
    const conn = isYes(r.connected) || a === "connected"; if (!att && !conn) return;
    by[k].attempted++; if (conn) { by[k].connected++; by[k].ids.add(id); } });
  const l2o = leadOppMap(store), idName = oppIdNameMap(store);
  const fin = (b) => { const opps = new Set(); b.ids.forEach((id) => { const o = convOf.get(id) || l2o.get(id); if (o) opps.add(o); });
    const out = oppOutcomes(store, opps, range, rangeFwd, idName); return { attempted: b.attempted, connected: b.connected, opps: opps.size, ...out }; };
  return { loaded: rows.length > 0 && srcOf.size > 0, cc: fin(by.cc), sms: fin(by.sms) };
}
// ── Cadence replies (Marketing › Lead Funnel: Cadences Leads / Cadence Opps rows, tile, by-line panel) ──
// The cadence smrtPhone lines, 10-digit number → line name. A reply = a Task whose Subject starts "Incoming"
// (Incoming Sms / Incoming Call - …) sent TO one of these numbers.
// Only Joey's, Ray's and Sam's cadence inboxes plus All Cadence are reported (Dec 15, 2026). To add a line back,
// add it here AND to the Cadence Replies query.
const CADENCE_LINES = {
  "8623754356": "Joey · Joe Szal (Cadence New)", "8624150789": "Joey · Joey Szal 5",
  "8623907012": "Ray · Ray O'Donnell (Cadence New)", "9733181649": "Ray · Ray O'Donnell 2",
  "8624293709": "Sam · Samuel Dogbe (Cadence New)", "9738469751": "Sam · Samuel Dogbe 3",
  "9738461719": "All Cadence",
  // Left Main also sends cadence texts (Christmas lead texts, CNFU) from these two Tech Admin lines; added Dec 31, 2026
  "2013474337": "All Cadence 2 (201-347-4337)", "9734358351": "All Cadence 3 (973-435-8351)",
};
const CADENCE_OPT_OUT = /^\W*(stop|stop all|unsubscribe|remove( me)?|cancel|end|quit|opt ?out|do not (text|contact)|dont text|don't text|wrong number)\W*$/i;
const digits10 = (v) => String(v ?? "").replace(/\D/g, "").slice(-10);
const sfId15 = (v) => String(v ?? "").trim().slice(0, 15); // 15- and 18-char Salesforce IDs share the first 15
// Which record replied. What ID on an Opportunity (006…) → opp; otherwise a Who ID on a Lead (00Q…) or Contact (003…)
// → lead. Neither (no record, or an Account) → not linked: counted in the event totals only.
function cadenceKind(r) {
  const what = sfId15(r.whatId), who = sfId15(r.whoId);
  if (what.startsWith("006")) return { kind: "opp", key: what };
  if (who.startsWith("00Q") || who.startsWith("003")) return { kind: "lead", key: who };
  return { kind: null, key: null };
}
const cadenceVia = (r) => (/inbound/i.test(String(r.callType ?? "")) || /call/i.test(String(r.subject ?? "")) ? "call" : "text");
const isCadenceReply = (r) => { const s = String(r.subject ?? "").trim(); if (s && !/^incoming/i.test(s)) return false;
  const to = String(r.to ?? "").trim(); return !to || !!CADENCE_LINES[digits10(to)]; }; // no To column → trust the report
// Each lead / opp is credited to ONE of call or text: the way it first replied (same day → call), so the
// Replied by call + Replied by text sub-rows always add up to their row.
const firstVia = (m, key, r) => { const t = (parseDate(r.date) || { getTime: () => Infinity }).getTime(), via = cadenceVia(r), cur = m.get(key);
  if (!cur || t < cur.t || (t === cur.t && via === "call" && cur.via !== "call")) m.set(key, { t, via }); };
function cadenceSummary(rows) {
  const mk = () => ({ all: new Set(), call: new Set(), text: new Set() });
  const leads = mk(), opps = mk(), byLine = new Map(), first = { lead: new Map(), opp: new Map() }; let unlinked = 0, events = 0;
  rows.forEach((r) => { if (!isCadenceReply(r)) return; events++;
    const { kind, key } = cadenceKind(r);
    const line = CADENCE_LINES[digits10(r.to)] || "(line not in report)";
    if (!byLine.has(line)) byLine.set(line, new Set());
    if (!kind) { unlinked++; byLine.get(line).add(`__u${events}`); return; }
    const b = kind === "opp" ? opps : leads; b.all.add(key); firstVia(first[kind], key, r); byLine.get(line).add(`${kind}:${key}`); });
  first.lead.forEach((v, k) => leads[v.via].add(k)); first.opp.forEach((v, k) => opps[v.via].add(k));
  const sz = (b) => ({ all: b.all.size, call: b.call.size, text: b.text.size });
  return { events, unlinked, leads: sz(leads), opps: sz(opps), oppIds: opps.all, linked: leads.all.size + opps.all.size,
    byLine: [...byLine.entries()].map(([label, set]) => ({ label, count: set.size })).sort((a, b) => b.count - a.count) };
}
// Period view: replies by Created Date in the range. Deals to ARIP = replying opps that entered ARIP in the same range.
// Leads / opps columns count replies IN the period. ARIP and revenue use every opp that replied on or before the
// period's end (a reply usually comes weeks before the deal closes), then take ARIP / closes / pipeline in the period.
// Cadences Leads revenue goes through the lead's converted opportunity (leadOppMap) — replies from a lead that later
// converted normally move to the opp in Salesforce and already count under Cadence Opps.
// ── Cadence texts sent (Marketing › Lead Funnel › Cadence texts panel + the Cadences rows' subtitles) ──
// Texts to a Lead count for Cadences Leads, texts to an Opportunity for Cadence Opps (appointment reminders to
// Contacts are counted apart). Holiday cadences are flagged so they can be told apart from the monthly cadences.
const HOLIDAY_CADENCE = /(new year|groundhog|valentine|patrick|april fool|earth day|cinco de mayo|juneteenth|independence day|halloween|veterans|thanksgiving|christmas|xmas)/i;
const isHolidayCadence = (c) => HOLIDAY_CADENCE.test(String(c || ""));
// Template / text body → plain text: HTML paragraphs to line breaks, entities decoded (&#39; → ', &#127873; → 🎁).
function smsText(html) {
  let t = String(html ?? "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>\s*<p>/gi, "\n").replace(/<[^>]+>/g, "");
  t = t.replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(+n); } catch (e) { return ""; } })
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => { try { return String.fromCodePoint(parseInt(n, 16)); } catch (e) { return ""; } })
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  return t.replace(/\n{3,}/g, "\n\n").trim();
}
function cadenceSends(store, range) {
  const inR = (d) => { if (!range) return true; const t = parseDate(d); return !!t && t >= range.start && t <= range.end; };
  // Texts count only when sent FROM one of the reported cadence lines (CADENCE_LINES). The "completed vs actually sent"
  // check below compares by cadence against the cadence log, which has no line, so it uses every line.
  const everyLine = store.cadence_sent || [], all = everyLine.filter((r) => !!CADENCE_LINES[digits10(r.from)]), rows = all.filter((r) => inR(r.date));
  // available (not-DNC property) leads / opps, split into workable vs dead vs converted / closed
  const AL = store.avail_leads || [], AO = store.avail_opps || [];
  const cnt = (rows, f) => { const m = new Map(); rows.forEach((r) => { const k = String(r[f] ?? "").trim() || "(blank)"; m.set(k, (m.get(k) || 0) + 1); });
    return [...m.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count); };
  const leadBucket = (st) => (/^dead$/i.test(st) ? "dead" : /^convert/i.test(st) ? "converted" : "working");
  const oppBucket = (st) => (/^dead$/i.test(st) ? "dead" : /closed|deal secured|under contract|signed listing|active$/i.test(st) ? "closed" : "open");
  const lb = { working: 0, dead: 0, converted: 0 }, ob = { open: 0, dead: 0, closed: 0 };
  AL.forEach((r) => { lb[leadBucket(String(r.status ?? "").trim())]++; }); AO.forEach((r) => { ob[oppBucket(String(r.stage ?? "").trim())]++; });
  const availLeadIds = new Set(AL.map((r) => sfId15(r.id))), availOppIds = new Set(AO.map((r) => sfId15(r.id)));
  const avail = { loaded: AL.length > 0 || AO.length > 0, leads: AL.length, opps: AO.length, leadBuckets: lb, oppBuckets: ob,
    leadStatus: cnt(AL, "status"), oppStage: cnt(AO, "stage") };
  // replies (Cadence Replies tab) by record, to see who answered after being texted
  const replyDates = new Map();
  (store.cadence_replies || []).forEach((r) => { if (!isCadenceReply(r)) return; const { kind, key } = cadenceKind(r); if (!kind) return;
    const t = parseDate(r.date); if (!t) return; const k = `${kind}:${key}`; if (!replyDates.has(k)) replyDates.set(k, []); replyDates.get(k).push(t.getTime()); });
  const tgt = (r) => { const o = sfId15(r.oppId), l = sfId15(r.leadId);
    if (o.startsWith("006")) return { kind: "opp", key: o, name: r.oppName, status: r.oppStage };
    if (l.startsWith("00Q")) return { kind: "lead", key: l, name: r.leadName, status: r.leadStatus };
    return { kind: "other", key: sfId15(r.contactId) || String(r.to ?? ""), name: "", status: "" }; };
  const tmplBody = new Map((store.cadence_templates || []).map((t) => [sfId15(t.id), t]));
  const mk = () => ({ texts: 0, records: new Set(), first: new Map() });
  const tot = { lead: mk(), opp: mk(), other: mk() }, byCad = new Map(), byTmpl = new Map(), byMonth = new Map();
  rows.forEach((r) => { const g = tgt(r), t = parseDate(r.date), ts = t ? t.getTime() : 0, cad = String(r.cadence ?? "").trim() || "(no cadence)";
    const b = tot[g.kind]; b.texts++; b.records.add(g.key); if (!b.first.has(g.key) || ts < b.first.get(g.key)) b.first.set(g.key, ts);
    if (!byCad.has(cad)) byCad.set(cad, { cadence: cad, holiday: isHolidayCadence(cad), texts: 0, leads: 0, opps: 0, other: 0, ...mk() });
    const c = byCad.get(cad); c.texts++; c[g.kind === "lead" ? "leads" : g.kind === "opp" ? "opps" : "other"]++;
    if (g.kind !== "other") { const k = `${g.kind}:${g.key}`; c.records.add(k); if (!c.first.has(k) || ts < c.first.get(k)) c.first.set(k, ts); }
    const tid = sfId15(r.templateId) || `${cad}|${r.step}`;
    if (!byTmpl.has(tid)) { const tp = tmplBody.get(sfId15(r.templateId)); byTmpl.set(tid, { id: tid, cadence: cad, step: String(r.step ?? "").trim() || (tp && tp.name) || "",
      body: tp ? smsText(tp.body) : "", texts: 0, last: 0, ...mk() }); }
    const m = byTmpl.get(tid); m.texts++; if (ts > m.last) m.last = ts;
    if (g.kind !== "other") { const k = `${g.kind}:${g.key}`; m.records.add(k); if (!m.first.has(k) || ts < m.first.get(k)) m.first.set(k, ts); }
    if (t) { const mo = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`; if (!byMonth.has(mo)) byMonth.set(mo, { month: mo, leads: 0, opps: 0, other: 0 });
      byMonth.get(mo)[g.kind === "lead" ? "leads" : g.kind === "opp" ? "opps" : "other"]++; } });
  // a record "replied" when it called or texted a cadence line on or after the day it was first texted in the period
  const replied = (first) => { let n = 0; first.forEach((ts, k) => { const ds = replyDates.get(k); if (ds && ds.some((d) => d >= ts)) n++; }); return n; };
  const fin = (b, kind) => { const first = new Map(); b.first.forEach((ts, k) => first.set(`${kind}:${k}`, ts)); return { texts: b.texts, records: b.records.size, replied: replied(first) }; };
  const cadences = [...byCad.values()].map((c) => ({ cadence: c.cadence, holiday: c.holiday, texts: c.texts, leads: c.leads, opps: c.opps, other: c.other,
    records: c.records.size, replied: replied(c.first) })).sort((a, b) => b.texts - a.texts);
  const templates = [...byTmpl.values()].map((m) => ({ id: m.id, cadence: m.cadence, step: m.step, body: m.body, texts: m.texts, last: m.last,
    records: m.records.size, replied: replied(m.first), holiday: isHolidayCadence(m.cadence) })).sort((a, b) => b.texts - a.texts);
  const recent = rows.slice().sort((a, b) => String(b.sentAt ?? "").localeCompare(String(a.sentAt ?? ""))).slice(0, 15)
    .map((r) => ({ ...tgt(r), id: r.id, when: r.sentAt, cadence: String(r.cadence ?? ""), step: String(r.step ?? ""), from: r.from, line: CADENCE_LINES[digits10(r.from)] || "" }));
  // coverage: of the available records, how many got at least one text in the period
  let covL = 0, covO = 0; tot.lead.records.forEach((k) => { if (availLeadIds.has(k)) covL++; }); tot.opp.records.forEach((k) => { if (availOppIds.has(k)) covO++; });
  avail.texted = { leads: covL, opps: covO };
  // this year: what each cadence marked Completed (cadence log tabs) vs Sent SMS records that actually exist
  // Only months the Cadence Texts Sent tab fully covers are compared (it may hold just the last 90 days): the first,
  // partial month in the tab is left out, so a trimmed tab doesn't look like texts went missing.
  const yr = new Date().getFullYear(), ytd = new Map();
  let minT = null; everyLine.forEach((r) => { const t = parseDate(r.date); if (t && (!minT || t < minT)) minT = t; });
  const fromMonth = !minT ? 13 : minT.getFullYear() < yr ? 1 : (minT.getDate() === 1 ? minT.getMonth() + 1 : minT.getMonth() + 2);
  const Y = (c) => { const k = String(c ?? "").trim() || "(no cadence)"; if (!ytd.has(k)) ytd.set(k, { cadence: k, holiday: isHolidayCadence(k), logLeads: 0, logOpps: 0, sent: 0 }); return ytd.get(k); };
  (store.cadence_log_leads || []).forEach((r) => { if (num(r.month) >= fromMonth) Y(r.cadence).logLeads += num(r.sent); });
  (store.cadence_log_opps || []).forEach((r) => { if (num(r.month) >= fromMonth) Y(r.cadence).logOpps += num(r.sent); });
  const logLoaded = ((store.cadence_log_leads || []).length > 0 || (store.cadence_log_opps || []).length > 0) && fromMonth <= 12;
  everyLine.forEach((r) => { const t = parseDate(r.date); if (!t || t.getFullYear() !== yr || t.getMonth() + 1 < fromMonth) return; Y(r.cadence).sent++; });
  const ytdRows = [...ytd.values()].map((y) => ({ ...y, logged: y.logLeads + y.logOpps })).filter((y) => y.logged || y.sent).sort((a, b) => (b.logged || b.sent) - (a.logged || a.sent));
  const monthName = (m) => new Date(yr, m - 1, 1).toLocaleString("en-US", { month: "short" });
  return { loaded: everyLine.length > 0, avail, ytd: { loaded: logLoaded, rows: ytdRows, year: yr, from: fromMonth <= 12 ? `${monthName(fromMonth)} ${yr}` : "" }, leads: fin(tot.lead, "lead"), opps: fin(tot.opp, "opp"), other: tot.other.texts,
    texts: rows.length, cadences, templates, recent, months: [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month)) };
}
// ── Seller emails → Emails (Growth) / Emails (Life Cycle Opportunities) / Email (Life Cycle Leads) rows ──
// From the "Email Sends" tab (MassMailer emails logged as Tasks). Each email goes to one row:
//  · to an Opportunity (What ID 006…) → Life Cycle Opportunities (appointment confirmations / reminders, "has moved to"
//    stage notices and sale congratulations are transactional and left out);
//  · to a Lead in a blast (same subject from the same sender to EMAIL_BLAST_MIN+ leads in one day) → Growth;
//  · to a Lead otherwise (a rep's one-to-one follow-up) → Life Cycle Leads.
// Leads column = emailed records that came back in the period after their first email: called / texted a cadence line
// or were reactivated (status back to New Lead). Opps column (lead rows) = emailed leads whose converted opp was created
// in the period after the email. ARIP and revenue = those opps (Life Cycle Opportunities: every emailed opp), as on the
// cadence rows. Available = not-DNC leads (Growth: all; Life Cycle Leads: working) / open opps.
const EMAIL_TRANSACTIONAL = /appointment (confirmed|today|tomorrow)|reminder: appointment|has moved to|congrats on your home sale/i;
const EMAIL_BLAST_MIN = 100;
const emailSubject = (v) => String(v ?? "").replace(/^email:\s*/i, "").replace(/^massmailer email:\s*/i, "").replace(/ /g, " ").trim();
function emailRowKind(label) { const l = String(label || "").toLowerCase(); if (!/e-?mail/.test(l)) return null;
  if (/growth/.test(l)) return "growth"; if (/life ?cycle/.test(l)) return /opp/.test(l) ? "lco" : "lcl"; return null; }
function emailChannels(store, range, rangeFwd) {
  const raw = store.email_sends || [];
  if (!raw.length || !range) return { loaded: raw.length > 0 };
  const inR = (d) => { const t = parseDate(d); return !!t && t >= range.start && t <= range.end; };
  const byEnd = (d) => { const t = parseDate(d); return !!t && t <= range.end; };
  const blastN = new Map(), bk = (r) => `${emailSubject(r.subject).toLowerCase()}|${String(r.sender ?? "").trim()}|${r.date}`;
  raw.forEach((r) => blastN.set(bk(r), (blastN.get(bk(r)) || 0) + 1));
  const mk = () => ({ sent: 0, records: new Set(), first: new Map(), subjects: new Map() });
  const K = { growth: mk(), lco: mk(), lcl: mk() }; let transactional = 0, minT = null;
  raw.forEach((r) => {
    const what = sfId15(r.whatId), who = sfId15(r.whoId), subj = emailSubject(r.subject), t = Date.parse(r.sentAt) || 0;
    if (t && (!minT || t < minT)) minT = t;
    let kind = null, key = null;
    if (what.startsWith("006")) { if (EMAIL_TRANSACTIONAL.test(subj)) { if (inR(r.date)) transactional++; return; } kind = "lco"; key = what; }
    else if (who.startsWith("00Q")) { kind = (blastN.get(bk(r)) || 0) >= EMAIL_BLAST_MIN ? "growth" : "lcl"; key = who; }
    else return;
    const b = K[kind];
    if (byEnd(r.date) && (!b.first.has(key) || t < b.first.get(key))) b.first.set(key, t);
    if (inR(r.date)) { b.sent++; b.records.add(key); b.subjects.set(subj, (b.subjects.get(subj) || 0) + 1); }
  });
  // came back in the period: a call / text to a cadence line, or a reactivation, after the record's first email
  const back = { lead: new Map(), opp: new Map() }, mark = (m, k, t) => { if (!m.has(k) || t > m.get(k)) m.set(k, t); }; // latest event in the period
  (store.cadence_replies || []).forEach((r) => { if (!isCadenceReply(r) || !inR(r.date)) return; const { kind, key } = cadenceKind(r); if (!kind) return;
    mark(back[kind], key, Date.parse(r.sentAt) || 0); });
  (store.react_leads || []).forEach((r) => { if (r.leadId && isReactivation(r) && inR(r.date)) mark(back.lead, sfId15(r.leadId), parseDate(r.date).getTime()); });
  (store.react_opps || []).forEach((r) => { if (r.id && isReactivation(r) && inR(r.date)) mark(back.opp, sfId15(r.id), parseDate(r.date).getTime()); });
  const l2o = leadOppMap(store), oppCreated = new Map(); (store.mkt_opps || []).forEach((r) => { const id = sfId15(r.id); if (id && r.date) oppCreated.set(id, r.date); });
  const idName = oppIdNameMap(store);
  const AL = store.avail_leads || [], AO = store.avail_opps || [];
  const working = AL.filter((r) => !/^(dead|convert)/i.test(String(r.status ?? "").trim())).length;
  const openOpps = AO.filter((r) => { const st = String(r.stage ?? "").trim(); return !/^dead$/i.test(st) && !/closed|deal secured|under contract|signed listing|active$/i.test(st); }).length;
  const fin = (kind) => { const b = K[kind], isOpp = kind === "lco", m = isOpp ? back.opp : back.lead;
    let leads = 0; b.first.forEach((t0, k) => { const t = m.get(k); if (t != null && t > t0) leads++; }); // strictly after the email: a reactivation (dated by day) must fall on a later day, since reps often email a lead right after it's revived
    const conv = new Set(), cohort = new Set();
    if (isOpp) b.first.forEach((_, k) => cohort.add(k));
    else b.first.forEach((t0, k) => { const o = l2o.get(k); if (!o) return; const d = oppCreated.get(o), t = parseDate(d);
      if (t && t.getTime() + 86400000 >= t0) { cohort.add(o); if (inR(d)) conv.add(o); } });
    const out = oppOutcomes(store, cohort, range, rangeFwd, idName);
    return { sent: b.sent, records: b.records.size, emailed: b.first.size, leads, opps: isOpp ? null : conv.size, out,
      rate: b.records.size ? leads / b.records.size : null,
      avail: kind === "growth" ? AL.length : kind === "lcl" ? working : openOpps, availLoaded: kind === "lco" ? AO.length > 0 : AL.length > 0,
      subjects: [...b.subjects.entries()].sort((x, y) => y[1] - x[1]).slice(0, 3) }; };
  return { loaded: true, since: minT ? new Date(minT) : null, transactional, growth: fin("growth"), lco: fin("lco"), lcl: fin("lcl") };
}
function cadenceReplies(store, range, rangeFwd) {
  const inR = (d) => { if (!range) return true; const t = parseDate(d); return !!t && t >= range.start && t <= range.end; };
  const byEnd = (d) => { if (!range) return true; const t = parseDate(d); return !!t && t <= range.end; };
  const raw = store.cadence_replies || [];
  const sum = cadenceSummary(raw.filter((r) => inR(r.date)));
  const oppCohort = new Set(), leadCohort = new Set(), l2o = leadOppMap(store);
  const viaCo = { opps: { call: new Set(), text: new Set() }, leads: { call: new Set(), text: new Set() } }; // same cohorts, split by first reply
  const fo = new Map(), fl = new Map();
  raw.forEach((r) => { if (!isCadenceReply(r) || !byEnd(r.date)) return; const { kind, key } = cadenceKind(r);
    if (kind === "opp") { oppCohort.add(key); firstVia(fo, key, r); }
    else if (kind === "lead" && l2o.has(key)) { const o = l2o.get(key); leadCohort.add(o); firstVia(fl, o, r); } });
  fo.forEach((v, k) => viaCo.opps[v.via].add(k)); fl.forEach((v, k) => viaCo.leads[v.via].add(k));
  // Cadences Leads → Opps: leads that replied and then converted IN the period (converted opp's Created Date in range,
  // on or after the first reply). The cohort above is all-time, for revenue / ARIP only.
  const oppCreated = new Map(); (store.mkt_opps || []).forEach((r) => { const id = sfId15(r.id); if (id && r.date) oppCreated.set(id, r.date); });
  const conv = { all: new Set(), call: new Set(), text: new Set() };
  fl.forEach((v, o) => { const d = oppCreated.get(o), t = parseDate(d); if (!t || !inR(d) || v.t > t.getTime()) return; conv.all.add(o); conv[v.via].add(o); });
  const idName = oppIdNameMap(store), oc = (ids) => oppOutcomes(store, ids, range, rangeFwd, idName);
  const oppOut = oc(oppCohort), leadOut = oc(leadCohort);
  const viaOut = { opps: { call: oc(viaCo.opps.call), text: oc(viaCo.opps.text) }, leads: { call: oc(viaCo.leads.call), text: oc(viaCo.leads.text) } };
  // every reply in the period, newest first, with what they said (text) or the call recording (calls), matched to the
  // last cadence text that record got before replying (same lead / opp, else same phone number) from Cadence Texts Sent
  const tmplById = new Map((store.cadence_templates || []).map((t) => [sfId15(t.id), t]));
  const byRec = new Map(), byPhone = new Map(), push = (m, k, v) => { if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  (store.cadence_sent || []).forEach((t) => { const ts = Date.parse(t.sentAt); if (!ts) return;
    const tp = tmplById.get(sfId15(t.templateId));
    const v = { ts, cadence: String(t.cadence ?? "").trim(), step: String(t.step ?? "").trim() || (tp ? String(tp.name ?? "") : ""), body: tp ? smsText(tp.body) : "", line: CADENCE_LINES[digits10(t.from)] || "" };
    const o = sfId15(t.oppId), l = sfId15(t.leadId);
    if (o.startsWith("006")) push(byRec, `opp:${o}`, v); if (l.startsWith("00Q")) push(byRec, `lead:${l}`, v); push(byPhone, digits10(t.to), v); });
  const lastBefore = (arr, ts) => { let best = null; (arr || []).forEach((v) => { if (v.ts <= ts && (!best || v.ts > best.ts)) best = v; }); return best; };
  const sentLoaded = (store.cadence_sent || []).length > 0;
  const seenT = new Set(), list = [];
  raw.forEach((r) => { if (!isCadenceReply(r) || !inR(r.date)) return; const tid = String(r.taskId ?? "").trim(); if (tid) { if (seenT.has(tid)) return; seenT.add(tid); }
    const { kind, key } = cadenceKind(r), via = cadenceVia(r), body = String(r.body ?? "").trim();
    const rts = Date.parse(r.sentAt) || Infinity;
    const prior = (kind ? lastBefore(byRec.get(`${kind}:${key}`), rts) : null) || lastBefore(byPhone.get(digits10(r.from)), rts);
    list.push({ id: tid, when: r.sentAt, kind, prior, recordId: kind === "opp" ? String(r.whatId ?? "").trim() : String(r.whoId ?? "").trim(),
      name: String((kind === "opp" ? r.whatName : r.whoName) ?? "").trim() || String(r.whoName ?? r.whatName ?? "").trim(),
      line: CADENCE_LINES[digits10(r.to)] || "", via, subject: String(r.subject ?? "").replace(/^incoming\s*(call|sms)?\s*-?\s*/i, "").trim(),
      body, recording: String(r.recording ?? "").trim(), duration: num(r.duration), optOut: via === "text" && CADENCE_OPT_OUT.test(body) }); });
  list.sort((a, b) => String(b.when ?? "").localeCompare(String(a.when ?? "")));
  return { loaded: raw.length > 0, ...sum, list, sentLoaded, hasBodies: raw.some((r) => String(r.body ?? "").trim()), hasRecordings: raw.some((r) => String(r.recording ?? "").trim()), oppArip: oppOut.arip, oppOut, leadOut, viaOut, leadOppsLinked: leadCohort.size,
    leadConv: { loaded: oppCreated.size > 0, all: conv.all.size, call: conv.call.size, text: conv.text.size } };
}
// Reactivations → channel (Marketing › Lead Funnel sub-rows and the Call Center / Texting tiles).
// A row counts when the value moves to "New" / "New Lead" from any other non-blank value; a blank old value is the
// record being created, not revived. Secondary Lead Attribution = Text Message Campaign → SMS; every other value,
// blank included, → Call Center. Leads count unique Lead IDs, opps unique Opportunity IDs, by Edit Date in the range.
// Opps can only be split once the opportunity report carries Secondary Lead Attribution; until then opps are null ("—").
const REACT_SMS = "text message campaign";
const isReactivation = (r) => { const o = String(r.oldValue ?? "").trim(), n = String(r.newValue ?? "").trim();
  return !!o && /^new( lead)?$/i.test(n) && o.toLowerCase() !== n.toLowerCase(); };
const reactChannel = (r) => (String(r.secondary ?? "").trim().toLowerCase() === REACT_SMS ? "sms" : "cc");
// Channel goal row / conversion row → reactivation channel, by its Lead Source(s).
const reactChanOfKeys = (keys) => (keys || []).includes(srcKey("Text Message Campaign")) ? "sms"
  : (keys || []).includes(srcKey("Call Center")) ? "cc" : null;
function reactByChannel(store, range, rangeFwd, withOutcomes) {
  const inR = (d) => { if (!range) return true; const t = parseDate(d); return !!t && t >= range.start && t <= range.end; };
  const acc = { sms: { leads: new Set(), opps: new Set() }, cc: { leads: new Set(), opps: new Set() } };
  const lr = store.react_leads || [], or = store.react_opps || [];
  lr.forEach((r) => { if (r.leadId && isReactivation(r) && inR(r.date)) acc[reactChannel(r)].leads.add(String(r.leadId).trim()); });
  const oppsAttributed = or.some((r) => String(r.secondary ?? "").trim() !== "");
  if (oppsAttributed) or.forEach((r) => { if (r.id && isReactivation(r) && inR(r.date)) acc[reactChannel(r)].opps.add(String(r.id).trim()); });
  const fin = (c) => ({ leads: c.leads.size, opps: oppsAttributed ? c.opps.size : null });
  const res = { loaded: lr.length > 0, oppsLoaded: or.length > 0, oppsAttributed, sms: fin(acc.sms), cc: fin(acc.cc) };
  if (withOutcomes) { // revenue cohort: reactivated on or before the period's end (opps directly + leads via their converted opp)
    const byEnd = (d) => { if (!range) return true; const t = parseDate(d); return !!t && t <= range.end; };
    const co = { sms: new Set(), cc: new Set() }, l2o = leadOppMap(store);
    if (oppsAttributed) or.forEach((r) => { if (r.id && isReactivation(r) && byEnd(r.date)) co[reactChannel(r)].add(sfId15(r.id)); });
    lr.forEach((r) => { const o = l2o.get(sfId15(r.leadId)); if (o && isReactivation(r) && byEnd(r.date)) co[reactChannel(r)].add(o); });
    const idName = oppIdNameMap(store);
    res.sms.out = oppOutcomes(store, co.sms, range, rangeFwd, idName); res.cc.out = oppOutcomes(store, co.cc, range, rangeFwd, idName);
    res.leadsLinked = lr.some((r) => l2o.has(sfId15(r.leadId)));
  }
  return res;
}
// Which records count as reactivated, and for which channel ("sms" / "cc"), for the Channel goals table.
//   leadsInPeriod: leads reactivated in the period → their channel (removed from New leads)
//   oppsInPeriod:  opps reactivated in the period → their channel (removed from New opps)
//   cohort / byName: every opp reactivated on or before the period's end (opps directly, leads via their converted opp),
//     by Opportunity ID and by name → channel; its ARIP, closes and pipeline in the period go to Reactivated.
// A record reactivated more than once keeps its latest channel.
function reactAssign(store, range) {
  const inR = (d) => { if (!range) return true; const t = parseDate(d); return !!t && t >= range.start && t <= range.end; };
  const byEnd = (d) => { if (!range) return true; const t = parseDate(d); return !!t && t <= range.end; };
  const lr = store.react_leads || [], or = store.react_opps || [];
  const oppsAttributed = or.some((r) => String(r.secondary ?? "").trim() !== "");
  const leadsInPeriod = new Map(), oppsInPeriod = new Map(), cohort = new Map(), l2o = leadOppMap(store);
  lr.forEach((r) => { if (!r.leadId || !isReactivation(r)) return; const ch = reactChannel(r), id = sfId15(r.leadId);
    if (inR(r.date)) leadsInPeriod.set(id, ch);
    const o = l2o.get(id); if (o && byEnd(r.date)) cohort.set(o, ch); });
  if (oppsAttributed) or.forEach((r) => { if (!r.id || !isReactivation(r)) return; const ch = reactChannel(r), id = sfId15(r.id);
    if (inR(r.date)) oppsInPeriod.set(id, ch);
    if (byEnd(r.date)) cohort.set(id, ch); });
  const idName = oppIdNameMap(store), byName = new Map();
  cohort.forEach((ch, id) => { const n = idName.get(id); if (n) byName.set(n, ch); });
  return { leadsInPeriod, oppsInPeriod, cohort, byName, oppsAttributed, loaded: lr.length > 0 };
}
// ── PPL spend (Marketing › Channel goals › PPL) ───────────────────────────────────────────────────────────
// Property Leads PPL leads, dated by Created Date (Eastern day). Gross = Σ Lead Cost; a lead whose PPL Refund
// Received is "Yes" is refunded in full (its cost comes off the month the lead was created); blank / "No" keeps
// the cost. Net = gross − refunds, against a fixed monthly budget. The period budget is prorated by calendar days.
const PPL_SPEND = { monthlyBudget: 7500, label: "Property Leads", chartMonths: 12 };
const isPplLead = (r) => /pay\s*per\s*lead|^ppl$/i.test(String(r.source ?? "").trim()) || /^property\s*leads?$/i.test(String(r.source ?? "").trim());
const pplProvider = (r) => String(r.detail ?? "").trim() || (/^property\s*leads?$/i.test(String(r.source ?? "").trim()) ? "Property Leads" : "(no provider)");
const pplKey = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const isPropertyLeadsPpl = (r) => { const s = String(r.source ?? "").trim(), d = String(r.detail ?? "").trim();
  return (/pay\s*per\s*lead|^ppl$/i.test(s) && /property\s*leads?/i.test(d)) || /^property\s*leads?$/i.test(s); };
const moneyNum = (v) => (typeof v === "number" ? v : Number(String(v ?? "").replace(/[$,\s]/g, "")) || 0);
const pplYes = (v) => v === true || /^(yes|true)$/i.test(String(v ?? "").trim());
// QuickBooks spend for the PPL vendors: vendors the "Vendor x Lead Source" tab maps to Pay Per Lead, month by month.
// pl = the Property Leads vendor (matched by Lead Source Detail or name); byVendor = every PPL vendor. lastYm = the latest
// month any vendor has a bill (the import's posting cutoff); spend QuickBooks lumped into "Other" (months past its column
// limit) can't be dated and is reported as otherAmt.
function pplQuickBooks(store) {
  const map = new Map(); (store.mkt_vendor_map || []).forEach((r) => { const v = String(r.vendor ?? "").trim(); if (!v) return;
    if (/pay\s*per\s*lead/i.test(String(r.sources ?? ""))) map.set(mktVendorKey(v), { name: v, detail: String(r.detail ?? "").trim() || v }); });
  const pl = new Map(), all = new Map(), names = new Map(), byVendor = new Map(), inQb = new Set(); let lastYm = null, otherAmt = 0; const seen = new Set();
  (store.mkt_spend || []).forEach((row) => { const vendor = String(row.Vendor ?? "").trim(); if (!vendor || /^total\b/i.test(vendor)) return;
    const vk = mktVendorKey(vendor), e = map.get(vk); if (e) inQb.add(pplKey(e.detail)); const tabKey = `${vk}|${row.__tab || ""}`; if (e && seen.has(vk) && !seen.has(tabKey)) return; seen.add(vk); seen.add(tabKey);
    for (const h of Object.keys(row)) { const amt = moneyNum(row[h]); if (!amt) continue;
      if (/^other$/i.test(String(h).trim())) { if (e) otherAmt += amt; continue; }
      const m = monthFromHeader(h); if (!m) continue; const k = ymKey(m); if (lastYm == null || k > lastYm) lastYm = k;
      if (!e) continue; const pk = pplKey(e.detail); names.set(pk, e.detail); if (!byVendor.has(pk)) byVendor.set(pk, new Map()); byVendor.get(pk).set(k, (byVendor.get(pk).get(k) || 0) + amt);
      all.set(k, (all.get(k) || 0) + amt); if (/property\s*leads?/i.test(e.detail)) pl.set(k, (pl.get(k) || 0) + amt); } });
  return { loaded: lastYm != null && map.size > 0, lastYm, otherAmt, pl, all, names, byVendor, inQb, vendors: [...map.values()].map((x) => x.detail),
    lastLabel: lastYm != null ? ymDate(lastYm).toLocaleDateString("en-US", { month: "short", year: "numeric" }) : null };
}
function pplSpend(store, range, rangeFwd, now = new Date()) {
  const rows = (store.ppl_spend || []).filter(isPplLead);
  if (!rows.length) return { loaded: false };
  const B = PPL_SPEND.monthlyBudget;
  const blank = () => ({ gross: 0, refunds: 0, net: 0, n: 0, refundN: 0, noCost: 0 });
  const addTo = (b, r) => { const c = moneyNum(r.cost), rf = pplYes(r.refundReceived) ? c : 0;
    b.n++; b.gross += c; b.refunds += rf; b.net += c - rf; if (rf) b.refundN++; if (!(c > 0)) b.noCost++; };
  const byYm = new Map(); let first = null;
  const per = blank(), noCostRows = [];
  // per provider (Lead Source Detail): the period's leads / gross / refunds / SF net, and SF net by month for the paid fallback
  const prov = new Map(), provOf = (r) => { const nm = pplProvider(r), k = pplKey(nm); if (!prov.has(k)) prov.set(k, { key: k, name: nm, ...blank(), netYm: new Map() }); return prov.get(k); };
  rows.forEach((r) => { const d = parseDate(r.date); if (!d) return; const k = ymKey(d), p = provOf(r);
    if (!byYm.has(k)) byYm.set(k, blank()); addTo(byYm.get(k), r); if (first == null || k < first) first = k;
    if (!range || (d >= range.start && d <= range.end)) { addTo(per, r); addTo(p, r); if (!(moneyNum(r.cost) > 0)) noCostRows.push(r);
      const c = moneyNum(r.cost); p.netYm.set(k, (p.netYm.get(k) || 0) + c - (pplYes(r.refundReceived) ? c : 0)); } });
  // budget for the period: each month it touches × the share of that month's days in the period (whole months = $7,500)
  const dim = (k) => new Date(Math.floor(k / 12), (k % 12) + 1, 0).getDate();
  const curK = ymKey(now);
  let budget = 0;
  if (range) { const bs = range.start, be = rangeFwd && rangeFwd.end > range.end ? rangeFwd.end : range.end;
    for (let k = ymKey(bs); k <= ymKey(be); k++) { const ms = ymDate(k), me = eom(ms), s0 = bs > ms ? bs : ms, e0 = be < me ? be : me;
      const days = Math.round((sod(e0) - sod(s0)) / 86400000) + 1; if (days > 0) budget += B * Math.min(1, days / dim(k)); } }
  else if (first != null) budget = B * (curK - first + 1);
  const cur = byYm.get(curK) || blank(), dom = now.getDate(), D = dim(curK);
  // What we actually paid = QuickBooks vendor spend (PT2 Marketing, "Marketing Spend COGS x All Time"), for every vendor the
  // Vendor x Lead Source tab maps to Pay Per Lead. A month counts as posted when any vendor has a bill in it or later; an
  // unposted month falls back to Salesforce net (gross − refunds), flagged est.
  const qb = pplQuickBooks(store), posted = (k) => qb.loaded && k <= qb.lastYm;
  const paidOf = (k, b) => (posted(k) ? { paid: qb.all.get(k) || 0, est: false } : { paid: b.net, est: true });
  const months = []; for (let k = Math.max(first ?? curK, curK - PPL_SPEND.chartMonths + 1); k <= curK; k++) { const b = byYm.get(k) || blank(), pd = paidOf(k, b);
    months.push({ ym: k, label: ymDate(k).toLocaleDateString("en-US", { month: "short", year: "2-digit" }), ...b, ...pd, paidQb: pd.est ? 0 : pd.paid, paidEst: pd.est ? pd.paid : 0,
      budget: B, current: k === curK }); }
  // period paid by provider: posted months = QuickBooks × the share of the month's days in the period; unposted = that provider's SF net
  (qb.byVendor || new Map()).forEach((m, k) => { if (!prov.has(k)) prov.set(k, { key: k, name: qb.names.get(k) || k, ...blank(), netYm: new Map() }); });
  prov.forEach((p) => { p.paid = 0; p.paidEst = 0; });
  if (range) { for (let k = ymKey(range.start); k <= ymKey(range.end); k++) { const ms = ymDate(k), me = eom(ms), s0 = range.start > ms ? range.start : ms, e0 = range.end < me ? range.end : me;
      const sh = Math.min(1, (Math.round((sod(e0) - sod(s0)) / 86400000) + 1) / dim(k));
      prov.forEach((p) => { if (posted(k)) { const vm = qb.byVendor.get(p.key); p.paid += ((vm && vm.get(k)) || 0) * sh; }
        else { const n = p.netYm.get(k) || 0; p.paid += n; p.paidEst += n; } }); } }
  const providers = [...prov.values()].filter((p) => p.n || p.paid > 0.5).map((p) => ({ ...p, cpl: p.n ? p.paid / p.n : null, inQb: !!(qb.inQb && qb.inQb.has(p.key)) }))
    .sort((a, b) => b.paid - a.paid || b.gross - a.gross);
  const paid = providers.reduce((s, p) => s + p.paid, 0), paidEst = providers.reduce((s, p) => s + p.paidEst, 0);
  const cp = paidOf(curK, cur);
  return { loaded: true, budget: B, qb, period: { ...per, budget, paid, paidEst, left: budget - paid, providers }, noCostRows,
    cur: { ...cur, ...cp, label: ymDate(curK).toLocaleDateString("en-US", { month: "long", year: "numeric" }), left: B - cp.paid,
      daysLeft: D - dom, daysIn: D, pace: dom ? (cp.paid / dom) * D : 0 }, months };
}
// ── Google search (Marketing › Channel goals › SEO) ─────────────────────────────────────────────────────
// Search Console daily totals for lvghomes.com: clicks, impressions, CTR = clicks ÷ impressions, average position
// weighted by impressions (lower is better). The period is compared with the same number of days just before it.
// Search Console runs ~2 days behind, so the latest day is shown. Clicks are not linked to leads (no person-level data).
// Search Console runs ~2 days behind and GA4 ~1 day, so a daily period (Today, Yesterday) can start after the last day
// with data. Then the same number of days ending on that last day is shown instead, flagged as shifted.
function lagWindow(range, last) {
  if (!range || !last || range.start <= last) return range ? { start: range.start, end: range.end, shifted: false } : null;
  const len = Math.round((sod(range.end) - sod(range.start)) / 86400000) + 1;
  return { start: sod(new Date(sod(last).getTime() - (len - 1) * 86400000)), end: eod(last), shifted: true };
}
const shortDay = (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
const winLabel = (w) => (sod(w.start).getTime() === sod(w.end).getTime() ? shortDay(w.start) : `${shortDay(w.start)} – ${shortDay(w.end)}`);
function gscSearch(store, range, now = new Date()) {
  const rows = (store.gsc_daily || []).map((r) => ({ d: parseDate(r.date), clicks: num(r.clicks), imp: num(r.impressions), pos: num(r.position) })).filter((r) => r.d);
  if (!rows.length) return { loaded: false };
  const agg = (a, b) => { const o = { clicks: 0, imp: 0, posW: 0, days: 0, best: null };
    rows.forEach((r) => { if ((a && r.d < a) || (b && r.d > b)) return; o.clicks += r.clicks; o.imp += r.imp; o.posW += r.pos * r.imp; o.days++;
      if (!o.best || r.clicks > o.best.clicks) o.best = r; });
    o.ctr = o.imp ? o.clicks / o.imp : null; o.pos = o.imp ? o.posW / o.imp : null; return o; };
  const last = rows.reduce((m, r) => (r.d > m ? r.d : m), rows[0].d);
  // the period stops at the last day with data (Search Console lag), and the prior period is the same length;
  // a period that starts after the last day (Today, Yesterday) shows the latest days instead
  const win = lagWindow(range, last);
  if (win) range = { start: win.start, end: win.end };
  const end = range ? (range.end < last ? range.end : eod(last)) : null;
  const per = range ? agg(range.start, end) : agg(null, null);
  let prev = null;
  if (range && end >= range.start) { const len = Math.round((sod(end) - sod(range.start)) / 86400000) + 1, pe = new Date(sod(range.start).getTime() - 1), ps = sod(new Date(sod(range.start).getTime() - len * 86400000));
    prev = agg(ps, pe); if (!prev.days) prev = null; }
  const curK = ymKey(now), firstK = ymKey(rows.reduce((m, r) => (r.d < m ? r.d : m), rows[0].d));
  const months = []; for (let k = Math.max(firstK, curK - 11); k <= curK; k++) { const s0 = ymDate(k), o = agg(s0, eom(s0));
    months.push({ ym: k, label: s0.toLocaleDateString("en-US", { month: "short", year: "2-digit" }), clicks: o.clicks, imp: o.imp, ctr: o.ctr, pos: o.pos, days: o.days, current: k === curK }); }
  return { loaded: true, per, prev, months, last, shifted: !!(win && win.shifted), shownLabel: win ? winLabel({ start: win.start, end: end || win.end }) : null };
}
// ── SEO / PPC targets (Marketing Metrics/Planning sheet C13 = Website SEO, C14 = PPC; set Dec 2026) ──────────
// Monthly goals are prorated to the period by calendar days (goal × days ÷ 30.44). Rates are compared as is.
const SEO_TARGETS = { nonBrandedClicksMo: 15, sellerCtr: 0.01, siteConv: 0.01, townConv: 0.05, blogPostsMo: 8, budgetMo: 500 }; // defaults; live values come from C13 via seoTargetsFromPlan
// C13 is free text; read each SEO target from it so edits to the sheet flow through. Anything C13 doesn't state keeps the default above.
const pcT = (v) => (v == null ? "—" : `${+(v * 100).toFixed(2)}%`);
const seoNbLabel = (tg) => `${+tg.nonBrandedClicksMo} / mo${tg.nbBy ? ` by ${tg.nbBy}` : ""}${tg.nbStretch ? ` · ${+tg.nbStretch} stretch` : ""}`;
const seoTownLabel = (tg) => `${pcT(tg.townConv)}${tg.townBy ? ` by ${tg.townBy}` : ""}`;
function seoTargetsFromPlan(store) {
  const row = (store.mkt_plan || []).find((r) => /seo/i.test(String(r.channel ?? "")));
  const txt = String(row?.targets ?? ""), note = String(row?.note ?? "");
  const num = (re, src = txt) => { const m = src.match(re); return m ? parseFloat(m[1].replace(/,/g, "")) : null; };
  const nb = num(/(?:clicks from people who don.t know us|non-?branded[^:\d]*)[:\s]*([\d.]+)/i);
  const stretch = num(/\(([\d.]+)\s*stretch\)/i);
  const nbBy = (txt.match(/(?:know us|non-?branded)[^\n]*?\bby\s+([A-Z][a-z]+)/i) || [])[1] || null;
  const blog = num(/([\d.]+)\s*blog posts?\s*(?:a|per|\/)\s*mo/i);
  const budget = num(/budget[:\s]*\$([\d,.]+)/i);
  const site = num(/website to lead[:\s]*([\d.]+)%\s*site/i);
  const town = num(/([\d.]+)%\s*on town pages/i);
  const townBy = (txt.match(/on town pages\s+by\s+([A-Z][a-z]+)/i) || [])[1] || null;
  const ctr = num(/click rate on seller searches\s*([\d.]+)%/i) ?? num(/click rate on seller searches\s*([\d.]+)%/i, note);
  const t = { ...SEO_TARGETS, fromSheet: !!txt, nbStretch: stretch, nbBy, townBy };
  if (nb != null) t.nonBrandedClicksMo = nb;
  if (blog != null) t.blogPostsMo = blog;
  if (budget != null) t.budgetMo = budget;
  if (site != null) t.siteConv = site / 100;
  if (town != null) t.townConv = town / 100;
  if (ctr != null) t.sellerCtr = ctr / 100;
  return t;
}
const PPC_TARGETS = { ctr: 0.06, lpConv: 0.25, cplMax: 300, budgetMo: 3000, launch: "Jan 4, 2027 (fallback Jan 11)" };
const BRANDED_QUERY = /leverage|lvg|david choi|dogbe|choi real/i;
const SELLER_QUERY = /sell(ing)?\b.*\b(house|home|property)|we buy (houses|homes)|cash (home |house )?buyers?|cash for (houses|homes)|cash offers?|buy(s)? my (house|home)|house buyers|home buyers/i;
const TOWN_PAGE = /^\/areas-we-serve\/./i;
const BLOG_PAGE = /^\/(resources|blog)\/./i; // lvghomes.com blog posts live under /resources/<slug>
const money = (v) => { const n = parseFloat(String(v ?? "").replace(/[$,\s]/g, "")); return isFinite(n) ? n : 0; };
// Search Console (queries) + GA4 (sessions, Ads) + Salesforce website leads for the period, against C13 / C14.
// Website leads = Lead Source "Website" (any detail); PPC leads = Lead Source Detail PPC. Conversion = leads ÷ GA4 sessions.
function seoPpcTargets(store, range, rangeFwd) {
  if (!range) return null;
  const gR = rangeFwd || range, gDays = Math.max(1, Math.round((sod(gR.end) - sod(gR.start)) / 86400000) + 1);
  const inR = (d) => { const t = parseDate(d); return !!t && t >= range.start && t <= range.end; };
  const days = Math.max(1, Math.round((sod(range.end) - sod(range.start)) / 86400000) + 1);
  // Search Console runs ~2 days behind: stop the period at the last day it has, and prorate goals to those days
  const qRows = store.gsc_queries || [];
  const qLast = qRows.reduce((m, r) => { const t = parseDate(r.date); return t && (!m || t > m) ? t : m; }, null);
  const qWin = lagWindow(range, qLast), qStart = qWin.start;
  const qEnd = qLast && qLast < qWin.end ? eod(qLast) : qWin.end, qDays = Math.max(1, Math.round((sod(qEnd) - sod(qStart)) / 86400000) + 1);
  // GA4 runs ~1 day behind: same treatment for sessions and Ads
  const gLast = [...(store.ga4_pages || []), ...(store.ga4_ads || [])].reduce((m, r) => { const t = parseDate(r.date); return t && (!m || t > m) ? t : m; }, null);
  const gWin = lagWindow(range, gLast), inG = (d) => { const t = parseDate(d); return !!t && t >= gWin.start && t <= gWin.end; };
  const q = { clicks: 0, imp: 0, nbClicks: 0, nbImp: 0, sellClicks: 0, sellImp: 0, townClicks: 0, townImp: 0 };
  qRows.forEach((r) => { const t = parseDate(r.date); if (!t || t < qStart || t > qEnd) return;
    const c = num(r.clicks), i = num(r.impressions), qs = String(r.query ?? ""), br = BRANDED_QUERY.test(qs);
    q.clicks += c; q.imp += i; if (!br) { q.nbClicks += c; q.nbImp += i; if (SELLER_QUERY.test(qs)) { q.sellClicks += c; q.sellImp += i; } }
    let path = ""; try { path = new URL(String(r.page ?? "")).pathname; } catch (e) { path = String(r.page ?? ""); }
    if (TOWN_PAGE.test(path)) { q.townClicks += c; q.townImp += i; } });
  const g = { all: 0, organic: 0, organicEngaged: 0, town: 0, townOrganic: 0, ppc: 0, ppcEngaged: 0, thankYou: 0, formSubmit: 0, ppcPages: new Map() };
  const pRows = (store.ga4_pages || []).filter((r) => inG(r.date));
  pRows.forEach((r) => { const s = num(r.sessions), ch = String(r.channel ?? ""), sm = String(r.sourceMedium ?? "").toLowerCase(), pg = String(r.page ?? "");
    g.all += s; g.thankYou += num(r.thankYou); g.formSubmit += num(r.formSubmit);
    if (/organic search/i.test(ch)) { g.organic += s; g.organicEngaged += num(r.engaged); if (TOWN_PAGE.test(pg)) g.townOrganic += s; }
    if (TOWN_PAGE.test(pg)) g.town += s;
    if (/^google \/ cpc$/.test(sm) || /paid search/i.test(ch)) { g.ppc += s; g.ppcEngaged += num(r.engaged); g.ppcPages.set(pg || "(not set)", (g.ppcPages.get(pg || "(not set)") || 0) + s); } });
  // Blog posts: a /resources/<slug> page counts as published on the first day it shows up in GA4 or Search Console
  // (an estimate: a post with no visits yet isn't counted until it gets one).
  const firstSeen = new Map(), seen = (path, d) => { const t = parseDate(d); if (!t || !BLOG_PAGE.test(path)) return;
    const k = path.replace(/\/+$/, ""); if (!firstSeen.has(k) || t < firstSeen.get(k)) firstSeen.set(k, t); };
  (store.ga4_pages || []).forEach((r) => seen(String(r.page ?? ""), r.date));
  qRows.forEach((r) => { let path = ""; try { path = new URL(String(r.page ?? "")).pathname; } catch (e) { path = ""; } seen(path, r.date); });
  const allPosts = [...firstSeen.entries()].map(([path, d]) => ({ path, d })).sort((x, y) => y.d - x.d);
  const posts = allPosts.filter((x) => x.d >= range.start && x.d <= range.end);
  const a = { clicks: 0, imp: 0, cost: 0 }; (store.ga4_ads || []).forEach((r) => { if (!inG(r.date)) return; a.clicks += num(r.clicks); a.imp += num(r.impressions); a.cost += money(r.cost); });
  const adsLinked = (store.ga4_ads || []).some((r) => num(r.impressions) > 0 || num(r.clicks) > 0);
  const leadsIn = (store.leads || []).filter((r) => inR(r.date));
  const webLeads = leadsIn.filter((r) => /^website$/i.test(String(r.source ?? "").trim()));
  const ppcLeads = webLeads.filter((r) => /\bppc\b/i.test(String(r.detail ?? ""))).length;
  const ppcEver = (store.leads || []).some((r) => /\bppc\b/i.test(String(r.detail ?? ""))); // no PPC-tagged lead yet = can't measure
  const seoTagged = webLeads.filter((r) => /\bseo\b/i.test(String(r.detail ?? ""))).length;
  // conversion compares leads with GA4 sessions over the same days (GA4's window when the period was shifted)
  const webLeadsG = gWin.shifted ? (store.leads || []).filter((r) => inG(r.date) && /^website$/i.test(String(r.source ?? "").trim())) : webLeads;
  const ppcLeadsG = gWin.shifted ? webLeadsG.filter((r) => /\bppc\b/i.test(String(r.detail ?? ""))).length : ppcLeads;
  // goals cover the whole period, like the channel rows above (This Month = the full month's goal)
  const pr = (mo) => (mo * gDays) / 30.44, prQ = pr, ST = seoTargetsFromPlan(store);
  return {
    days, gDays, gLabel: `${gR.start.toLocaleDateString("en-US", { month: "short", day: "numeric" })} – ${gR.end.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`, qDays, qLast, qShifted: !!(qLast && qWin.shifted), qShown: winLabel({ start: qStart, end: qEnd }), gShifted: !!(gLast && gWin.shifted), gShown: gWin ? winLabel(gWin) : null, qLoaded: qRows.length > 0, pLoaded: (store.ga4_pages || []).length > 0, adsLoaded: (store.ga4_ads || []).length > 0, adsLinked,
    seo: { qClicks: q.clicks, nbClicks: q.nbClicks, nbGoal: prQ(ST.nonBrandedClicksMo), tg: ST, brandClicks: q.clicks - q.nbClicks, sellClicks: q.sellClicks, sellImp: q.sellImp,
      sellCtr: q.sellImp ? q.sellClicks / q.sellImp : null, townClicks: q.townClicks, townImp: q.townImp,
      sessions: g.all, organic: g.organic, organicEngaged: g.organicEngaged, town: g.town, townOrganic: g.townOrganic,
      webLeads: webLeads.length, seoTagged, siteConv: g.all ? webLeadsG.length / g.all : null,
      leadEvents: g.thankYou + g.formSubmit, budgetGoal: pr(ST.budgetMo), blogGoal: pr(ST.blogPostsMo),
      posts, lastPost: allPosts[0] || null, blogLoaded: allPosts.length > 0 },
    ppc: { clicks: a.clicks, imp: a.imp, ctr: a.imp ? a.clicks / a.imp : null, cost: a.cost, budgetGoal: pr(PPC_TARGETS.budgetMo),
      leads: ppcLeads, ppcEver, cpl: ppcLeads ? a.cost / ppcLeads : null, sessions: g.ppc, engaged: g.ppcEngaged,
      lpConv: g.ppc ? ppcLeadsG / g.ppc : null, pages: [...g.ppcPages.entries()].sort((x, y) => y[1] - x[1]).slice(0, 5) },
  };
}
// Channel goals from Marketing Metrics/Planning (read only). Each plan row's monthly Leads / Opps / Deals / Closed Revenue
// replaces that channel's goals; a blank cell means no goal. Lead Source mapping still comes from KPI_Targets_by_Role
// (matched by channel name; "Website SEO" = SEO). A plan channel with no mapping shows as goal only; a KPI channel that
// isn't in the plan is dropped. Call / text sub-goals keep their KPI split, scaled to the plan's total.
const planKey = (s) => String(s ?? "").toLowerCase().replace(/^website\s+/, "").replace(/[^a-z0-9]/g, "");
const planNum = (v) => { const m = String(v ?? "").replace(/[$,]/g, "").match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : null; };
function applyPlanGoals(store, chans, tRange) {
  const plan = (store.mkt_plan || []).filter((r) => String(r.channel ?? "").trim() && [r.leads, r.opps, r.arip, r.rev].some((v) => planNum(v) != null));
  if (!plan.length) return false;
  const byKey = new Map([...chans.values()].map((c) => [planKey(c.name), c]));
  const sc = targetScaleFactor("Monthly", { targetType: "volume" }, tRange), out = new Map();
  plan.forEach((r) => { const name = String(r.channel).trim(), k = planKey(name);
    const c = byKey.get(k) || { name, sources: new Map(), goals: {} }, old = { ...c.goals };
    c.goals = {}; c.fromPlan = true;
    // Leading indicator "1/exts sent per month…", "10/emails sent per month…": messages owed per available record each month
    // (cadence and email rows only), turned into a sent goal on the row (available × per month × the period's share of a month).
    const li = String(r.lead ?? ""), lm = /\bsent\b|\bmessage/i.test(li) ? li.match(/^\s*(\d+(?:\.\d+)?)\s*\//) : null;
    c.sentPerMonth = lm ? +lm[1] : null; c.sentScale = sc;
    { const st = tRange.start.getTime(), en = tRange.end.getTime() + 86400000, now = Date.now(); c.sentElapsed = Math.max(0, Math.min(1, (now - st) / Math.max(1, en - st))); }
    ["leads", "opps", "arip", "rev"].forEach((f) => { const v = planNum(r[f]); if (v != null && v > 0) c.goals[f] = v * sc; });
    [["leads", "leadsCall", "leadsText"], ["opps", "oppsCall", "oppsText"]].forEach(([f, a, b]) => {
      const tot = (old[a] || 0) + (old[b] || 0); if (!tot || !c.goals[f]) return;
      c.goals[a] = (c.goals[f] * (old[a] || 0)) / tot; c.goals[b] = (c.goals[f] * (old[b] || 0)) / tot; });
    out.set(c.name, c); });
  chans.clear(); out.forEach((c, n) => chans.set(n, c)); return true;
}
function channelGoals(store, range, rangeFwd) {
  const tRows = (store.targets || []).filter((t) => /^channel$/i.test(String(t.scope ?? "").trim()) && CHANNEL_KPIS.some(([, k]) => k === t.kpiId));
  if (!tRows.length || !range) return null;
  const tRange = rangeFwd || range;
  const chans = new Map();
  tRows.forEach((t) => {
    const name = String(t.scopeValue ?? "").trim(); if (!name) return;
    const c = chans.get(name) || { name, sources: new Map(), goals: {} };
    // Lead Source(s) + optional Lead Source Detail column → "Website: SEO". "Website: SEO" typed in Lead Source(s) works too.
    const dets = String(t.leadDetail ?? "").split(/[;,|]/).map((x) => x.trim()).filter(Boolean);
    String(t.leadSources ?? "").split(/[;,|]/).map((x) => x.trim()).filter(Boolean).forEach((x) => {
      if (!dets.length) { c.sources.set(srcKey(x), srcLabel(x)); return; }
      dets.forEach((d) => { const v = `${x}: ${d}`; c.sources.set(srcKey(v), srcLabel(v)); }); });
    const f = CHANNEL_KPIS.find(([, k]) => k === t.kpiId)[0];
    if (num(t.value)) c.goals[f] = (c.goals[f] || 0) + num(t.value) * targetScaleFactor(t.period, { targetType: "volume" }, tRange);
    chans.set(name, c);
  });
  const fromPlan = applyPlanGoals(store, chans, tRange);
  // Count goals (leads, opps, deals) are whole records: a prorated goal like 0.6 deals for one week is shown and
  // judged as 1. Rounded UP so a channel with a small monthly goal still owes at least one in a short period.
  // Revenue goals stay exact.
  const COUNT_GOALS = ["leads", "opps", "arip", "leadsCall", "leadsText", "oppsCall", "oppsText"];
  chans.forEach((c) => COUNT_GOALS.forEach((f) => { const v = c.goals[f]; if (v != null && v > 0) c.goals[f] = Math.ceil(v - 1e-9); }));
  // actuals by source key. A channel can be mapped to "Lead Source: Lead Source Detail" in the goals sheet
  // (e.g. SEO = "Website: SEO", PPC = "Website: PPC"); a record with that source AND detail goes to that channel,
  // anything else stays on its plain Lead Source. Closed Opps carry no detail column, so they borrow it by
  // Opportunity ID (or name) from All Opps / Opps - ARIP / the pipeline.
  const plannedAll = new Set(); chans.forEach((c) => c.sources.forEach((_, k) => plannedAll.add(k)));
  const detOf = new Map(), detByName = new Map();
  [store.mkt_opps, store.arip_entered, store.pipeline].forEach((rows) => (rows || []).forEach((r) => { const d = String(r.detail ?? "").trim(); if (!d) return;
    const id = sfId15(r.id); if (id && !detOf.has(id)) detOf.set(id, d); const n = oppNameKey(r.name); if (n && !detByName.has(n)) detByName.set(n, d); }));
  const detailOf = (r) => String(r.detail ?? "").trim() || detOf.get(sfId15(r.id)) || detByName.get(oppNameKey(r.name)) || "";
  const keyOf = (r) => { const d = detailOf(r); if (d) { const dk = srcKey(`${srcLabel(r.source)}: ${d}`); if (plannedAll.has(dk)) return [dk, `${srcLabel(r.source)}: ${d}`]; } return [srcKey(r.source), srcLabel(r.source)]; };
  const inR = (d) => { const t = parseDate(d); return !!t && t >= range.start && t <= range.end; };
  const fwdEnd = rangeFwd && rangeFwd.end > range.end ? rangeFwd.end : range.end;
  const act = new Map(), names = new Map();
  const blank = () => ({ leads: new Set(), opps: new Set(), arip: new Set(), closed: 0, closedN: 0, open: 0, openN: 0 });
  const A = (r) => { const [k, label] = keyOf(r); if (!act.has(k)) { act.set(k, blank()); names.set(k, label); } return act.get(k); };
  // Reactivated business is carved OUT of its Lead Source row and into the Call Center / SMS "Reactivated" bucket
  // (by Secondary Lead Attribution), so every record lands in exactly one place: parent row = New + Reactivated,
  // and the Total is unchanged. See reactAssign.
  const RA = reactAssign(store, range), R = { sms: blank(), cc: blank() };
  const CH_KEY = { sms: srcKey("Text Message Campaign"), cc: srcKey("Call Center") };
  const reCh = (r) => RA.cohort.get(sfId15(r.id)) || RA.byName.get(oppNameKey(r.name)) || null; // revenue / ARIP cohort
  (store.leads || []).forEach((r) => { if (r.leadId && inR(r.date) && !RA.leadsInPeriod.has(sfId15(r.leadId))) A(r).leads.add(r.leadId); });
  RA.leadsInPeriod.forEach((ch, id) => R[ch].leads.add(id));
  (store.mkt_opps || []).forEach((r) => { if (r.id && inR(r.date) && !RA.oppsInPeriod.has(sfId15(r.id))) A(r).opps.add(r.id); });
  RA.oppsInPeriod.forEach((ch, id) => R[ch].opps.add(id));
  (store.arip_entered || []).forEach((r) => { if (r.id && inR(r.date)) { const ch = reCh(r); (ch ? R[ch] : A(r)).arip.add(sfId15(r.id)); } });
  const seen = new Set();
  [...(store.closed_opps || []), ...(store.closed_opps_hist || [])].forEach((r) => {
    const id = String(r.id ?? "").trim(), k = id || `${r.name}|${r.closeDate}`; if (seen.has(k)) return; seen.add(k);
    if (!inR(r.closeDate)) return; const ch = reCh(r), a = ch ? R[ch] : A(r); a.closed += num(r.revenue); a.closedN++; });
  (store.pipeline || []).forEach((r) => { if (!isOpen(r.stage)) return; const d = parseDate(r.closeDate); if (!d || d < range.start || d > fwdEnd) return;
    const ch = reCh(r), a = ch ? R[ch] : A(r); a.open += num(r.forecast); a.openN++; });
  const addB = (o, a) => { if (!a) return; o.leads += a.leads.size; o.opps += a.opps.size; o.arip += a.arip.size; o.closed += a.closed; o.closedN += a.closedN; o.open += a.open; o.openN += a.openN; };
  const zero = () => ({ leads: 0, opps: 0, arip: 0, closed: 0, closedN: 0, open: 0, openN: 0 });
  const fin = (o) => { o.forecast = o.closed + o.open; return o; };
  const reactOf = (keys) => { const o = zero(); Object.keys(CH_KEY).forEach((ch) => { if (keys.includes(CH_KEY[ch])) addB(o, R[ch]); }); return fin(o); };
  const newOf = (keys) => { const o = zero(); keys.forEach((k) => addB(o, act.get(k))); return fin(o); };
  const sumOf = (keys) => { const o = zero(); keys.forEach((k) => addB(o, act.get(k))); Object.keys(CH_KEY).forEach((ch) => { if (keys.includes(CH_KEY[ch])) addB(o, R[ch]); }); return fin(o); };
  // group channels sharing a Lead Source set
  const groups = new Map();
  chans.forEach((c) => {
    const key = c.sources.size ? [...c.sources.keys()].sort().join("|") : `__${c.name}`;
    const g = groups.get(key) || { key, names: [], sources: c.sources, goals: {}, parts: [] };
    g.names.push(c.name); g.parts.push(c);
    CHANNEL_KPIS.forEach(([f]) => { if (c.goals[f] != null) g.goals[f] = (g.goals[f] || 0) + c.goals[f]; });
    groups.set(key, g);
  });
  const planned = new Set();
  const rows = [...groups.values()].map((g) => {
    const tracked = g.sources.size > 0; g.sources.forEach((_, k) => planned.add(k));
    const keys = [...g.sources.keys()];
    return { key: g.key, label: g.names.join(" + "), sourceLabel: [...g.sources.values()].join(", "), srcKeys: keys, tracked, merged: g.parts.length > 1,
      parts: g.parts.map((c) => ({ name: c.name, goals: c.goals })), goals: g.goals, actual: tracked ? sumOf(keys) : null,
      newActual: tracked ? newOf(keys) : null, reactActual: tracked ? reactOf(keys) : null,
      sentPerMonth: g.parts.length === 1 ? g.parts[0].sentPerMonth ?? null : null, sentScale: g.parts[0].sentScale ?? null, sentElapsed: g.parts[0].sentElapsed ?? null };
  });
  const otherKeys = [...act.keys()].filter((k) => !planned.has(k));
  const other = sumOf(otherKeys);
  Object.keys(CH_KEY).forEach((ch) => { if (!planned.has(CH_KEY[ch])) { addB(other, R[ch]); fin(other); } }); // no Call Center / SMS row → keep it in Other
  const otherRow = (other.leads || other.opps || other.arip || other.closed || other.open)
    ? { key: "__other", label: "Other sources (not in plan)", sourceLabel: otherKeys.map((k) => names.get(k)).join(", "), tracked: true, other: true, parts: [], goals: {}, actual: other,
      // one sub-row per Lead Source inside Other, biggest first (leads, then forecast); together they add up to the Other row
      breakdown: otherKeys.map((k) => { const o = zero(); addB(o, act.get(k)); return { key: k, label: names.get(k), actual: fin(o) }; })
        .filter((b) => b.actual.leads || b.actual.opps || b.actual.arip || b.actual.closed || b.actual.open)
        .sort((a, b) => b.actual.leads - a.actual.leads || b.actual.forecast - a.actual.forecast) } : null;
  const total = { goals: {}, actual: sumOf([...new Set([...act.keys(), ...Object.values(CH_KEY)])]) }; // each source once, plus both Reactivated buckets
  CHANNEL_KPIS.forEach(([f]) => { const v = rows.reduce((s, r) => s + (r.goals[f] || 0), 0); total.goals[f] = v || null; });
  return { rows: otherRow ? [...rows, otherRow] : rows, total, untracked: rows.filter((r) => !r.tracked).map((r) => r.label) };
}
function mktCustomers(rows) {
  const groups = new Map(), listing = [];
  rows.forEach((r) => {
    const rev = num(r.revenue);
    if (isListingRT(r)) { listing.push({ src: r.source, rev }); return; }
    const k = custKey(r.name) || String(r.id); if (!groups.has(k)) groups.set(k, { src: null, rev: 0, front: false, back: false, other: false });
    const g = groups.get(k); g.rev += rev;
    if (isBackEndRT(r)) g.back = true;
    else { g.front = true; if (!isFrontEndRT(r)) g.other = true; if (g.src == null || !isFrontEndRT(r)) g.src = r.source; }
  });
  const core = [], backOnly = [];
  groups.forEach((g) => { if (g.front) core.push(g); else backOnly.push(g); });
  // A Purchase front-end with no back-end yet and $0 fee is unrealized (the fee lands at back-end sale):
  // it counts as an acquired customer for CAC but stays out of the LTV average until the back-end closes.
  core.forEach((g) => { g.unrealized = !g.back && !g.other && g.rev === 0; });
  return { core, listing, backOnly };
}

// Everything the efficiency panel shows for one range. Range-dependent; model is range-independent.
function mktEfficiency(model, store, range, rangeFwd, opts, now = new Date()) {
  const withLabor = !!opts.withLabor;
  const today = eod(now), rEnd = range.end < today ? range.end : today;
  const flags = [];
  const monthAligned = range.start.getDate() === 1 && eod(range.end).getTime() === eom(range.end).getTime();
  if (!monthAligned) flags.push({ tone: "info", text: "Estimated — spend is monthly (vendors) / per pay period (labor), prorated by business days into this range." });
  // per-source window
  const windowFor = (s) => {
    const k = srcKey(s);
    const mode = Object.entries(MKT_COST.windows).find(([n]) => srcKey(n) === k)?.[1];
    // The main row always follows the selected period; a lifetime source also gets a "since first spend" row,
    // where each metric turns on only once its own dataset reaches back to that first spend (see lifeFor).
    return { start: range.start, mode: "period", lifetime: mode === "lifetime" ? model.firstSpend.get(k) || null : null };
  };
  const inWin = (d, w) => { const t = parseDate(d); return !!t && t >= w.start && t <= rEnd; };
  // estimates for costs not posted yet (current month only; opts.estimate !== false)
  const curYm = ymKey(now), est = [], estNotes = [];
  const billed = new Map(); model.facts.forEach((f) => { if (f.kind !== "vendor") return; if (!billed.has(f.vendor)) billed.set(f.vendor, new Set()); billed.get(f.vendor).add(f.ym); });
  const missingBills = rEnd >= som(now) ? [...billed.entries()].filter(([, s]) => !s.has(curYm) && Array.from({ length: MKT_COST.missingBillLookback }, (_, i) => curYm - 1 - i).every((k) => s.has(k))).map(([v]) => v) : [];
  if (opts.estimate !== false) {
    const mS = som(now), mE = eom(now), L = MKT_COST.missingBillLookback;
    missingBills.forEach((v) => {
      const agg = new Map(); let tot = 0;
      model.facts.forEach((f) => { if (f.kind !== "vendor" || f.vendor !== v || f.ym < curYm - L || f.ym > curYm - 1) return;
        const k = `${srcKey(f.source)}|${f.category}`; const x = agg.get(k) || { ...f, amount: 0 }; x.amount += f.amount / L; agg.set(k, x); tot += f.amount / L; });
      agg.forEach((x) => est.push({ ...x, ym: curYm, start: mS, end: mE, estimated: true }));
      estNotes.push(`${v} ${mkt$0(tot)} (avg of prior ${L} months)`);
    });
    const le = model.coverage.laborEnd;
    if (withLabor && le && rEnd > eod(le)) {
      const s0 = sod(addDays(le, 1)), bd = businessDaysBetween(s0, today);
      model.laborRate.forEach((x) => { if (x.rate > 0 && bd > 0) est.push({ kind: "labor", source: x.source, amount: x.rate * bd, category: "labor", empId: "__est", employee: "Unposted pay (estimate)", title: `run-rate ${mkt$0(x.rate)}/business day`, start: s0, end: today, estimated: true }); });
    }
  }
  const allFacts = est.length ? model.facts.concat(est) : model.facts;
  // cost
  const srcs = new Map(); // srcKey → bucket
  const vendorTot = new Map(); // shared vendor key → its total in range (all sources), for the drill-down share %
  const bucket = (s) => { const k = srcKey(s); if (!srcs.has(k)) srcs.set(k, { key: k, name: model.nameOf(s), win: windowFor(s), cost: 0, vendor: 0, labor: 0, est: 0, parts: new Map() }); return srcs.get(k); };
  allFacts.forEach((f) => {
    if (f.kind === "labor" && !withLabor) return;
    const b = bucket(f.source); const sh = periodShare(f.start, f.end, b.win.start, rEnd); if (!sh) return;
    const a = f.amount * sh; b.cost += a; if (f.kind === "labor") b.labor += a; else b.vendor += a; if (f.estimated) b.est += a;
    const pk = (f.kind === "labor" ? `L|${f.empId}` : `${f.category}|${f.vkey}`) + (f.estimated ? "|est" : "");
    const p = b.parts.get(pk) || { label: f.kind === "labor" ? f.employee : f.vendor, sub: (f.kind === "labor" ? f.title : f.category === "shared" ? "shared data" : f.category === "unmapped" ? "unmapped vendor" : "direct") + (f.estimated && f.kind !== "labor" ? ` · estimated, ${MKT_COST.missingBillLookback}-mo avg` : ""), kind: f.kind, estimated: !!f.estimated, amount: 0 };
    p.amount += a; if (f.category === "shared") { p.vkey = f.vkey; vendorTot.set(f.vkey, (vendorTot.get(f.vkey) || 0) + a); } b.parts.set(pk, p);
  });
  srcs.forEach((b) => b.parts.forEach((p) => { if (p.vkey && vendorTot.get(p.vkey)) p.share = p.amount / vendorTot.get(p.vkey); }));
  // outcomes
  const leadsBy = new Map(), blendBy = new Map(), oppsBy = new Map(), aripBy = new Map(), closedBy = new Map(), openBy = new Map();
  const addSet = (m, s, id) => { const k = srcKey(s); if (!m.has(k)) m.set(k, new Set()); m.get(k).add(id); };
  (store.leads || []).forEach((r) => { if (!r.leadId) return; const b = bucket(r.source); if (inWin(r.date, b.win)) { addSet(leadsBy, r.source, r.leadId); addSet(blendBy, r.source, r.leadId); } });
  (store.mkt_revives || []).forEach((r) => { if (!r.leadId || !/^dead$/i.test(String(r.oldValue ?? "").trim())) return; const b = bucket(r.source); if (inWin(r.date, b.win)) addSet(blendBy, r.source, r.leadId); });
  (store.mkt_opps || []).forEach((r) => { if (!r.id) return; const b = bucket(r.source); if (inWin(r.date, b.win)) addSet(oppsBy, r.source, r.id); });
  (store.arip_entered || []).forEach((r) => { if (!r.id) return; const b = bucket(r.source); if (inWin(r.date, b.win)) addSet(aripBy, r.source, r.id); });
  model.closed.forEach((r) => { const b = bucket(r.source); if (inWin(r.closeDate, b.win)) { const k = srcKey(r.source); if (!closedBy.has(k)) closedBy.set(k, []); closedBy.get(k).push(r); } });
  const fwdEnd = rangeFwd && rangeFwd.end > rEnd ? rangeFwd.end : rEnd; let pastDue = 0;
  (store.pipeline || []).forEach((r) => { if (!isOpen(r.stage)) return; const b = bucket(r.source); const d = parseDate(r.closeDate); if (!d || d < b.win.start || d > fwdEnd) return;
    const k = srcKey(r.source); const o = openBy.get(k) || { rev: 0, n: 0, pastDue: 0 }; o.rev += num(r.forecast); o.n++; if (d < sod(now)) { o.pastDue++; pastDue++; } openBy.set(k, o); });
  // LTV constant: trailing 12 months when closed history reaches back that far, else YTD (as of today)
  const t12Start = sod(addDays(now, -364)), ytdStart = new Date(now.getFullYear(), 0, 1);
  const ltvMode = model.coverage.closed && model.coverage.closed <= addDays(t12Start, 31) ? "T12" : "YTD";
  const ltvStart = ltvMode === "T12" ? t12Start : ytdStart;
  const ltvRows = model.closed.filter((r) => { const d = parseDate(r.closeDate); return d && d >= ltvStart && d <= today; });
  const ltvCust = mktCustomers(ltvRows).core.filter((g) => !g.unrealized);
  const ltvCompany = ltvCust.length ? ltvCust.reduce((s, g) => s + g.rev, 0) / ltvCust.length : null;
  const ltvBySrc = new Map(); ltvCust.forEach((g) => { const k = srcKey(g.src); const x = ltvBySrc.get(k) || { rev: 0, n: 0 }; x.rev += g.rev; x.n++; ltvBySrc.set(k, x); });
  const ltvUnrealized = mktCustomers(ltvRows).core.length - ltvCust.length;
  const div = (a, b) => (b ? a / b : null);
  const cdiv = (c, n) => (c > 0.005 && n ? c / n : null); // cost-per metrics are blank (not $0) when there's no spend
  const covOk = (d, fs) => !!d && d - fs <= 31 * 86400000;
  const cohortMode = opts.attribution === "cohort";
  const cohortFor = (k, start) => {
    const ids = new Set(); let converted = 0, linked = 0, convertedLinked = 0;
    (store.leads || []).forEach((r) => { if (!r.leadId || srcKey(r.source) !== k) return; const t = parseDate(r.date); if (!t || t < start || t > rEnd) return;
      const conv = /convert/i.test(String(r.status ?? "")), id = id15(r.oppId);
      if (conv) converted++; if (id) { linked++; ids.add(id); if (conv) convertedLinked++; } });
    const closed = [], seenBack = new Set();
    ids.forEach((id) => { const c = cohortIdx.closedById.get(id); if (c) closed.push(c);
      const nk = cohortIdx.oppName.get(id) || (c ? custKey(c.name) : null);
      if (nk && !seenBack.has(nk)) { seenBack.add(nk); (cohortIdx.backByKey.get(nk) || []).forEach((b2) => closed.push(b2)); } });
    return { opps: ids.size, arips: [...ids].filter((id) => cohortIdx.aripIds.has(id)).length, closed, converted, linked, convertedLinked };
  };
  const lifeFor = (b) => {
    const fs = b.win.lifetime; if (!fs) return null;
    const k = b.key, cv = model.coverage, inL = (d) => { const t = parseDate(d); return !!t && t >= fs && t <= rEnd; };
    let cost = 0; allFacts.forEach((f) => { if ((f.kind === "labor" && !withLabor) || srcKey(f.source) !== k) return; cost += f.amount * periodShare(f.start, f.end, fs, rEnd); });
    const L = { key: `${k}|life`, isLife: true, name: `↳ Lifetime since ${fs.toLocaleDateString(undefined, { month: "short", year: "numeric" })}`, cost, pending: new Set() };
    const uniq = (rows, idF, srcF, dateF) => { const x = new Set(); (rows || []).forEach((r) => { if (r[idF] && srcKey(r[srcF]) === k && inL(r[dateF])) x.add(r[idF]); }); return x; };
    if (covOk(cv.leadsBySource.get(k), fs)) { const ld = uniq(store.leads, "leadId", "source", "date"); L.leads = ld.size; L.cpl = cdiv(cost, ld.size);
      if (covOk(cv.revives, fs)) { const bl = new Set(ld); (store.mkt_revives || []).forEach((r) => { if (r.leadId && /^dead$/i.test(String(r.oldValue ?? "").trim()) && srcKey(r.source) === k && inL(r.date)) bl.add(r.leadId); }); L.blended = bl.size; L.cplBlended = cdiv(cost, bl.size); } else L.pending.add("revives");
    } else L.pending.add("leads");
    const lc = cohortMode && !L.pending.has("leads") ? cohortFor(k, fs) : null;
    if (lc) { L.opps = lc.opps; L.cpo = cdiv(cost, L.opps); L.arips = lc.arips; L.cpa = cdiv(cost, L.arips); }
    else {
      if (covOk(cv.opps, fs)) { L.opps = uniq(store.mkt_opps, "id", "source", "date").size; L.cpo = cdiv(cost, L.opps); } else L.pending.add("opps");
      if (covOk(cv.arip, fs)) { L.arips = uniq(store.arip_entered, "id", "source", "date").size; L.cpa = cdiv(cost, L.arips); } else L.pending.add("arip");
    }
    if (lc || covOk(cv.closed, fs)) {
      const cl = lc ? lc.closed : model.closed.filter((r) => srcKey(r.source) === k && inL(r.closeDate)); const cu = mktCustomers(cl);
      L.closedRev = cl.reduce((a, r) => a + num(r.revenue), 0); L.core = cu.core.length; L.listing = cu.listing.length;
      let open = 0; (store.pipeline || []).forEach((r) => { if (!isOpen(r.stage) || srcKey(r.source) !== k) return; const d = parseDate(r.closeDate); if (d && d >= fs && d <= fwdEnd) open += num(r.forecast); });
      if (lc) open = 0; L.openRev = open; L.cac = cdiv(cost, L.core); L.cacBlended = cdiv(cost, L.core + L.listing); L.roas = div(L.closedRev, cost); L.roasFc = lc ? null : div(L.closedRev + open, cost);
    } else L.pending.add("closed");
    return L;
  };
  // Lead-cohort attribution: follow the leads created in the window (by Lead Create Date) through the Opportunity ID
  // on the lead row to their opps, ARIPs and closed deals — whenever those happened (through today). A back-end joins
  // its front-end by name (same rule as customers). Coverage = converted leads that carry an Opp ID.
  const id15 = (v) => String(v ?? "").trim().slice(0, 15);
  const cohortIdx = cohortMode ? (() => {
    const oppName = new Map(); (store.mkt_opps || []).forEach((r) => { if (r.id) oppName.set(id15(r.id), custKey(r.name)); });
    const aripIds = new Set(); (store.arip_entered || []).forEach((r) => { const d = parseDate(r.date); if (r.id && d && d <= today) aripIds.add(id15(r.id)); });
    const closedById = new Map(), backByKey = new Map();
    model.closed.forEach((r) => { const d = parseDate(r.closeDate); if (!d || d > today) return;
      if (isBackEndRT(r)) { const k2 = custKey(r.name); if (!backByKey.has(k2)) backByKey.set(k2, []); backByKey.get(k2).push(r); }
      else if (r.id) closedById.set(id15(r.id), r); });
    return { oppName, aripIds, closedById, backByKey };
  })() : null;
  // rows
  const rows = [...srcs.values()].map((b) => {
    const k = b.key, co = cohortMode ? cohortFor(k, b.win.start) : null, cl = co ? co.closed : closedBy.get(k) || [];
    const cu = mktCustomers(cl);
    const closedRev = cl.reduce((s, r) => s + num(r.revenue), 0), open = co ? { rev: 0, n: 0, pastDue: 0 } : openBy.get(k) || { rev: 0, n: 0, pastDue: 0 };
    const hasLeadTab = model.coverage.leadsBySource.has(k); // no new-lead report for this source → no CPL / blended CPL
    const leads = (leadsBy.get(k) || new Set()).size, blended = hasLeadTab ? (blendBy.get(k) || new Set()).size : 0;
    const opps = co ? co.opps : (oppsBy.get(k) || new Set()).size, arips = co ? co.arips : (aripBy.get(k) || new Set()).size;
    const core = cu.core.length, listing = cu.listing.length;
    const sl = ltvBySrc.get(k); const ltvSrc = sl && sl.n ? sl.rev / sl.n : null;
    const ltv = opts.ltvBasis === "source" ? ltvSrc : ltvCompany;
    const cac = cdiv(b.cost, core);
    return { ...b, parts: [...b.parts.values()].sort((x, y) => y.amount - x.amount), leads, blended, opps, arips, core, listing, closedRev, openRev: open.rev, openN: open.n, openPastDue: open.pastDue,
      cpl: cdiv(b.cost, leads), cplBlended: cdiv(b.cost, blended), cpo: cdiv(b.cost, opps), cpa: cdiv(b.cost, arips), cac, cacBlended: cdiv(b.cost, core + listing),
      ltv, ltvN: opts.ltvBasis === "source" ? (sl ? sl.n : 0) : ltvCust.length, ltvCac: ltv != null && cac ? ltv / cac : null,
      roas: div(closedRev, b.cost), roasFc: co ? null : div(closedRev + open.rev, b.cost), life: lifeFor(b), cohort: co };
  });
  rows.forEach((r) => { if (r.life && r.life.core != null) { r.life.ltv = r.ltv; r.life.ltvN = r.ltvN; r.life.ltvCac = r.ltv != null && r.life.cac ? r.ltv / r.life.cac : null; } });
  // a lifetime source stays listed even in a period with no spend of its own, so its lifetime row is always visible
  const paid = rows.filter((r) => (r.cost > 0.005 || (r.life && r.life.cost > 0.005)) && r.key !== srcKey(MKT_COST.unattributed)).sort((a, b) => b.cost - a.cost);
  const unattr = rows.find((r) => r.key === srcKey(MKT_COST.unattributed) && r.cost > 0.005) || null;
  const unpaid = rows.filter((r) => !(r.cost > 0.005) && !(r.life && r.life.cost > 0.005) && r.key !== srcKey(MKT_COST.unattributed) && (r.closedRev || r.openRev)).sort((a, b) => (b.closedRev + b.openRev) - (a.closedRev + a.openRev));
  const sum = (f) => paid.reduce((s, r) => s + (r[f] || 0), 0);
  const tCost = sum("cost") + (unattr ? unattr.cost : 0), tCore = sum("core"), tRev = sum("closedRev"), tOpen = sum("openRev");
  const total = { cost: tCost, est: sum("est") + (unattr ? unattr.est : 0), vendor: sum("vendor") + (unattr ? unattr.vendor : 0), labor: sum("labor") + (unattr ? unattr.labor : 0), leads: sum("leads"), blended: sum("blended"), opps: sum("opps"), arips: sum("arips"), core: tCore, listing: sum("listing"), closedRev: tRev, openRev: tOpen, openN: sum("openN"),
    cpl: div(tCost, sum("leads")), cplBlended: div(tCost, sum("blended")), cpo: div(tCost, sum("opps")), cpa: div(tCost, sum("arips")), cac: div(tCost, tCore), cacBlended: div(tCost, tCore + sum("listing")),
    ltv: ltvCompany, ltvN: ltvCust.length, ltvCac: ltvCompany != null && tCore && tCost ? ltvCompany / (tCost / tCore) : null, roas: div(tRev, tCost), roasFc: cohortMode ? null : div(tRev + tOpen, tCost) };
  // flags: costs not posted yet (estimated, or understated when estimates are off)
  const mon = now.toLocaleDateString(undefined, { month: "short" });
  const le = model.coverage.laborEnd, leTxt = le ? le.toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "";
  if (missingBills.length) flags.push(opts.estimate !== false
    ? { tone: "info", text: `Estimated — no ${mon} bill posted yet, filled with the vendor's average: ${estNotes.join("; ")}. Replaced automatically once the bill posts.` }
    : { tone: "warn", text: `No ${mon} bill posted yet for ${missingBills.join(", ")} — billed each of the prior ${MKT_COST.missingBillLookback} months, so this month's cost for their source is understated.` });
  const laborGap = withLabor && le && rEnd > eod(le);
  if (laborGap && opts.estimate !== false) flags.push({ tone: "info", text: `Estimated — contractor pay is recorded through ${leTxt}; later days use each source's run-rate from the last 30 recorded days (${[...model.laborRate.values()].filter((x) => x.rate > 0).map((x) => `${model.nameOf(x.source)} ${mkt$0(x.rate)}/business day`).join(", ")}). Replaced as payroll posts.` });
  else if (laborGap) flags.push({ tone: "warn", text: `Labor recorded through ${leTxt} — pay for later days in this range isn't in the ledger yet, so labor is understated.` });
  if (withLabor && model.coverage.rippling && range.start < model.coverage.rippling && rEnd > (model.coverage.labor || model.coverage.rippling)) flags.push({ tone: "warn", text: `Labor before ${model.coverage.rippling.toLocaleDateString(undefined, { month: "short", year: "numeric" })} (Wise era) is partial — it covers only people on the roster today plus "Tier 1" payments (→ Call Center); former staff aren't on the Rippling roster, and Wise lines are dated on payment date, not pay period.` });
  if (withLabor && model.coverage.labor && range.start < model.coverage.labor) flags.push({ tone: "info", text: `Labor unavailable before ${model.coverage.labor.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })} — earlier contractor pay (Wise era) carries no pay period and mostly goes to people not on the roster, so earlier dates are vendor spend only.` });
  const PEND = { leads: "leads", revives: "revives (blended CPL)", opps: "opportunities (cost / opp)", arip: "ARIPs (cost / ARIP)", closed: "closed deals (CAC, LTV:CAC, ROAS)" };
  const covTxt = { leads: null, revives: model.coverage.revives, opps: model.coverage.opps, arip: model.coverage.arip, closed: model.coverage.closed };
  paid.forEach((r) => { if (r.life && r.life.pending.size) flags.push({ tone: "info", text: `${r.name} lifetime row: ${["leads", "revives", "opps", "arip", "closed"].filter((x) => !r.life.pending.has(x) && x !== "revives").map((x) => PEND[x].split(" (")[0]).join(", ") || "nothing"} live since first spend; pending history for ${[...r.life.pending].map((x) => `${PEND[x]}${covTxt[x] ? ` — data starts ${covTxt[x].toLocaleDateString(undefined, { month: "short", year: "numeric" })}` : ""}`).join("; ")}.` }); });
  if (cohortMode) {
    const cov = paid.filter((r) => r.cohort && r.cohort.converted).map((r) => `${r.name} ${r.cohort.convertedLinked}/${r.cohort.converted} (${Math.round((r.cohort.convertedLinked / r.cohort.converted) * 100)}%)`);
    const tc = paid.reduce((a, r) => a + (r.cohort ? r.cohort.converted : 0), 0), tl = paid.reduce((a, r) => a + (r.cohort ? r.cohort.convertedLinked : 0), 0);
    flags.unshift({ tone: tc && tl / tc >= 0.9 ? "info" : "warn", text: `Lead cohort view — outcomes follow the leads created in this range via the Opportunity ID on each lead. Converted leads carrying an Opp ID: ${cov.join(" · ") || "none"}.${tc && tl / tc < 0.9 ? " Opps, ARIPs, customers and ROAS are understated until the lead reports are refreshed with Opp IDs." : ""} Forecast ROAS isn't available in this view (the pipeline report has no Opportunity ID).` });
  }
  if (pastDue && !cohortMode) flags.push({ tone: "info", text: `Forecast ROAS includes ${pastDue} open deal${pastDue === 1 ? "" : "s"} whose Close Date has passed but hasn't closed yet.` });
  const lead = cohortMode ? flags.splice(0, 1) : []; // the cohort coverage banner leads the list
  return { paid, unattr, unpaid, total, flags: [...lead, ...model.flags, ...flags], ltvMode, ltvStart, ltvCompany, ltvN: ltvCust.length, ltvUnrealized, monthAligned };
}

const mkt$ = (v) => (v == null || !isFinite(v) ? "—" : (v < 0 ? "-$" : "$") + Math.abs(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const mkt$0 = (v) => (v == null || !isFinite(v) ? "—" : fmt(v, "currency"));
const mktX = (v) => (v == null || !isFinite(v) ? "—" : (v >= 100 ? Math.round(v) : v.toFixed(1)) + "x");
const mktN = (v) => (v ? v.toLocaleString() : "—");
function MktSeg({ value, onChange, options, label }) {
  return (<div className="flex items-center gap-2">
    <span className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>{label}</span>
    <div className="inline-flex rounded-xl p-0.5" style={{ background: T.track }}>
      {options.map(([v, l]) => (
        <button key={String(v)} onClick={() => onChange(v)} className="text-[12px] font-medium px-3 py-1 rounded-md transition-colors whitespace-nowrap"
          style={{ background: value === v ? T.card : "transparent", color: value === v ? T.ink : T.sub, boxShadow: value === v ? "0 1px 2px rgba(0,0,0,0.06)" : "none" }}>{l}</button>))}
    </div></div>);
}
function MktTable({ cols, rows, total, openKey, setOpenKey, withLabor }) {
  const th = { borderBottom: `1px solid ${T.border}` }, td = { borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums" };
  const line = (r, isTotal) => (
    <tr key={r.key || "total"} className={isTotal ? "" : "lh-row"} onClick={isTotal ? undefined : () => setOpenKey(openKey === r.key ? null : r.key)}
      style={{ color: T.ink, cursor: isTotal ? "default" : "pointer", fontWeight: isTotal ? 700 : 400 }}>
      <td className="py-2 px-2 whitespace-nowrap" style={{ ...td, fontWeight: 600 }}>
        {!isTotal && <span style={{ color: T.faint, display: "inline-block", width: 12 }}>{openKey === r.key ? "▾" : "▸"}</span>}{r.name}
        {r.life && r.life.pending.has("closed") && <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full" style={{ background: T.warnSoft, color: T.warn }} title="Long response lag — the period's revenue comes largely from earlier spend; see the lifetime row">lag ⚠</span>}
      </td>
      {cols.map((c) => <td key={c.key} className="py-2 px-2 text-right whitespace-nowrap" style={{ ...td, color: c.muted ? T.sub : T.ink }}>{c.f(r)}</td>)}
    </tr>);
  return (<div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
    <table className="w-full text-[13px]" style={{ borderCollapse: "collapse", minWidth: 760 }}>
      <thead><tr className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>
        <th className="py-2 px-2 text-left" style={th}>Lead source</th>
        {cols.map((c) => <th key={c.key} className="py-2 px-2 text-right whitespace-nowrap" style={th} title={c.tip}>{c.label}</th>)}
      </tr></thead>
      <tbody>
        {rows.map((r) => (<React.Fragment key={r.key}>
          {line(r)}
          {r.life && (<tr style={{ color: T.sub }}>
            <td className="py-1.5 px-2 whitespace-nowrap text-[12px]" style={{ ...td, paddingLeft: 22, fontStyle: "italic" }}>{r.life.name}</td>
            {cols.map((c) => <td key={c.key} className="py-1.5 px-2 text-right whitespace-nowrap text-[12px]" style={{ ...td, color: T.sub }}>
              {c.need && c.need.some((n) => r.life.pending.has(n)) ? <span style={{ color: T.faint }}>pending</span> : c.f(r.life)}</td>)}
          </tr>)}
          {openKey === r.key && (<tr><td colSpan={cols.length + 1} className="px-3 py-2" style={{ background: T.zebra, borderBottom: `1px solid ${T.border}` }}>
            <div className="text-[11px] mb-1" style={{ color: T.faint }}>Cost components in this range{withLabor ? "" : " (labor off)"} — {mkt$0(r.cost)} total{r.labor ? ` · vendor ${mkt$0(r.vendor)} + labor ${mkt$0(r.labor)}` : ""}</div>
            <div className="grid gap-x-6 gap-y-0.5" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
              {r.parts.map((p) => (<div key={p.label + p.sub} className="flex justify-between text-[12px]" style={{ color: T.ink }}>
                <span style={{ fontStyle: p.estimated ? "italic" : "normal" }}>{p.label} <span style={{ color: T.faint }}>· {p.sub}{p.share != null ? ` · ${Math.round(p.share * 1000) / 10}% of its bill` : ""}</span></span>
                <span style={{ fontVariantNumeric: "tabular-nums" }}>{mkt$0(p.amount)}</span></div>))}
            </div></td></tr>)}
        </React.Fragment>))}
        {total && line({ ...total, name: "All paid sources" }, true)}
      </tbody>
    </table></div>);
}
function MarketingEfficiency({ store, range, rangeFwd }) {
  const [withLabor, setWithLabor] = useState(true);
  const [ltvBasis, setLtvBasis] = useState("company");
  const [estimate, setEstimate] = useState(true); // fill not-yet-posted bills / payroll with averages
  const [attribution, setAttribution] = useState("event"); // "event" = each outcome on its own date · "cohort" = follow the period's leads
  const [openKey, setOpenKey] = useState(null);
  const model = useMemo(() => buildMktCostModel(store), [store]);
  const res = useMemo(() => (model.hasSpend ? mktEfficiency(model, store, range, rangeFwd, { withLabor, ltvBasis, estimate, attribution }) : null), [model, store, range, rangeFwd, withLabor, ltvBasis, estimate, attribution]);
  if (!res) return (<Panel title="Spend & ROI"><div className="text-[13px]" style={{ color: T.sub }}>No marketing spend loaded — the PT2 Marketing workbook ("Marketing Spend COGS …" tab) didn't return rows.</div></Panel>);
  const rows = res.unattr ? [...res.paid, { ...res.unattr, name: "Unattributed" }] : res.paid;
  const costLabel = (withLabor ? "Costs: Vendor + Labor" : "Costs: Vendor only") + (estimate && res.total.est > 0.5 ? " · incl. estimates" : "") + (attribution === "cohort" ? " · lead cohort" : "");
  const ltvLabel = `LTV: ${ltvBasis === "source" ? "each source's own" : "company"} avg fee · ${res.ltvMode === "T12" ? "trailing 12 mo" : "YTD"} (fixed)`;
  const funnelCols = [
    { key: "cost", label: "Spend", f: (r) => mkt$0(r.cost) },
    { key: "leads", label: "Leads", f: (r) => mktN(r.leads), muted: true, need: ["leads"] },
    { key: "cpl", label: "CPL", need: ["leads"], f: (r) => mkt$(r.cpl), tip: "Spend ÷ new leads (Lead Create Date)" },
    { key: "cplB", label: "Blended CPL", need: ["leads", "revives"], f: (r) => mkt$(r.cplBlended), tip: "Spend ÷ (new leads + Dead → New Lead revives), each lead once" },
    { key: "opps", label: "Opps", f: (r) => mktN(r.opps), muted: true, need: ["opps"] },
    { key: "cpo", label: "Cost / opp", f: (r) => mkt$(r.cpo), need: ["opps"] },
    { key: "arips", label: "ARIPs", f: (r) => mktN(r.arips), muted: true, need: ["arip"] },
    { key: "cpa", label: "Cost / ARIP", f: (r) => mkt$0(r.cpa), need: ["arip"] },
  ];
  const unitCols = [
    { key: "cost", label: "Spend", f: (r) => mkt$0(r.cost) },
    { key: "cust", label: "Customers", need: ["closed"], f: (r) => (r.core || r.listing ? `${r.core}${r.listing ? ` + ${r.listing} L` : ""}` : "—"), muted: true, tip: "Core sellers (Wholesale / Purchase, a front-end + back-end = one) + Listing sellers" },
    { key: "cac", label: "CAC", need: ["closed"], f: (r) => mkt$0(r.cac), tip: "Spend ÷ core customers" },
    { key: "cacB", label: "Blended CAC", need: ["closed"], f: (r) => mkt$0(r.cacBlended), tip: "Spend ÷ (core + Listing customers)" },
    { key: "ltv", label: "LTV", need: ["closed"], f: (r) => (r.ltv == null ? "—" : `${mkt$0(r.ltv)}${ltvBasis === "source" ? ` (n=${r.ltvN})` : ""}`), muted: ltvBasis !== "source" },
    { key: "ltvcac", label: "LTV:CAC", need: ["closed"], f: (r) => mktX(r.ltvCac) },
    { key: "rev", label: "Closed rev", need: ["closed"], f: (r) => mkt$0(r.closedRev), muted: true },
    { key: "roas", label: "ROAS actual", need: ["closed"], f: (r) => mktX(r.roas), tip: "Closed revenue (incl. Listing) ÷ spend" },
    { key: "open", label: "Open pipeline", need: ["closed"], f: (r) => (r.openRev ? `${mkt$0(r.openRev)}` : "—"), muted: true, tip: "Open deals, Total Forecasted Revenue, Close Date through the end of the selected period (unweighted)" },
    { key: "roasF", label: "ROAS forecast", need: ["closed"], f: (r) => mktX(r.roasFc), tip: "(Closed + open pipeline) ÷ spend" },
  ];
  const t = res.total;
  return (<Panel title={`Spend & ROI — ${costLabel}`}>
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mb-3">
      <MktSeg label="Include labor" value={withLabor} onChange={setWithLabor} options={[[true, "On"], [false, "Off"]]} />
      <MktSeg label="LTV basis" value={ltvBasis} onChange={setLtvBasis} options={[["company", "Company avg"], ["source", "By source"]]} />
      <MktSeg label="Attribution" value={attribution} onChange={setAttribution} options={[["event", "By event date"], ["cohort", "By lead cohort"]]} />
      <MktSeg label="Unposted costs" value={estimate} onChange={setEstimate} options={[[true, "Estimate"], [false, "Actuals only"]]} />
    </div>
    <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
      {[["Attributed spend", mkt$0(t.cost), (withLabor && t.labor ? `vendor ${mkt$0(t.vendor)} · labor ${mkt$0(t.labor)}` : "vendor spend") + (t.est > 0.5 ? ` · ${mkt$0(t.est)} est.` : "")],
        ["Blended CPL", mkt$(t.cpl), `${mktN(t.leads)} new leads · paid sources`],
        ["ROAS actual", mktX(t.roas), `${mkt$0(t.closedRev)} closed`],
        ["ROAS forecast", mktX(t.roasFc), attribution === "cohort" ? "n/a in cohort view" : `+ ${mkt$0(t.openRev)} open pipeline`],
        ["LTV (avg fee)", mkt$0(res.ltvCompany), `${res.ltvMode} · ${res.ltvN} customers, fixed`]].map(([l, v, sub]) => (
        <div key={l} className="rounded-xl p-3" style={{ background: T.track }}>
          <div className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>{l}</div>
          <div className="text-[22px] font-bold leading-tight" style={{ color: T.ink, fontVariantNumeric: "tabular-nums" }}>{v}</div>
          <div className="text-[11px]" style={{ color: T.faint }}>{sub}</div></div>))}
    </div>
    <SubHead label="Cost per funnel stage" note={attribution === "cohort" ? "lead cohort · leads created in the range, followed through their Opp ID to opps / ARIPs / closed deals to date" : "each count on its own date · new leads by Create Date · opps by Created Date · ARIPs by ARIP entry"} />
    <div className="mt-2 mb-5"><MktTable cols={funnelCols} rows={rows} total={t} openKey={openKey} setOpenKey={setOpenKey} withLabor={withLabor} /></div>
    <SubHead label="Unit economics & ROAS" note={ltvLabel} />
    <div className="mt-2"><MktTable cols={unitCols} rows={rows} total={t} openKey={openKey} setOpenKey={setOpenKey} withLabor={withLabor} /></div>
    {res.unpaid.length > 0 && (<div className="text-[12px] mt-3" style={{ color: T.sub }}>
      <b>No attributed spend:</b> {res.unpaid.map((r) => `${r.name} ${mkt$0(r.closedRev)} closed${r.openRev ? ` + ${mkt$0(r.openRev)} open` : ""}`).join(" · ")}</div>)}
    {res.flags.length > 0 && (<div className="flex flex-col gap-1 mt-3">
      {res.flags.map((f, i) => (<div key={i} className="text-[11px] rounded-md px-2 py-1" style={{ background: f.tone === "warn" ? T.warnSoft : T.track, color: f.tone === "warn" ? T.warn : T.sub }}>{f.tone === "warn" ? "⚠ " : "ⓘ "}{f.text}</div>))}
    </div>)}
    <div className="text-[11px] mt-3 leading-relaxed" style={{ color: T.faint }}>
      Spend is QuickBooks vendor spend mapped by the <b>Vendor x Lead Source</b> tab — Software/Service vendors go straight to their source; <b>Data</b> vendors are split by each source's Software+Service spend over the trailing {MKT_COST.weightMonths} months. Labor is Rippling contractor pay for <b>Marketing Spend - Roster</b> employees (title "Call Center" → Call Center, "Texting" → Text Message Campaign), spread over each pay period.
      Customers merge a front-end with its back-end; a back-end whose front-end closed earlier adds revenue but no new customer. LTV is the average fee per core customer, fixed at the {res.ltvMode === "T12" ? "trailing-12-month" : "year-to-date"} value; Listing is excluded from LTV but its revenue counts in ROAS. $0 front-ends awaiting their back-end are left out of LTV{res.ltvUnrealized ? ` (${res.ltvUnrealized} now)` : ""}. Click a row for its cost components.
    </div>
  </Panel>);
}

// ── Manager passcode gate. Compares a SHA-256 of the entered passcode with MANAGER_PASS_SHA256 (or the
// VITE_MANAGER_PASS_SHA256 build variable). A deterrent only: the page and its sheets are public, so anyone
// who reads the code can get around it. Unlock lasts for the browser tab session.
const MANAGER_PASS_SHA256 =
  (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_MANAGER_PASS_SHA256) ||
  "31d0a3b194fadad9f6bd1b8a5e72d01919dbb10db257fa5fcc117bb2889675e3";
async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function PasscodeGate({ children }) {
  const KEY = "lh-manager-unlocked";
  const [ok, setOk] = useState(() => { try { return sessionStorage.getItem(KEY) === MANAGER_PASS_SHA256; } catch (e) { return false; } });
  const [val, setVal] = useState(""), [err, setErr] = useState("");
  if (ok) return children;
  const submit = async () => {
    try { const h = await sha256Hex(val.trim());
      if (h === MANAGER_PASS_SHA256) { try { sessionStorage.setItem(KEY, h); } catch (e) { /* storage off: unlock for this view only */ } setOk(true); }
      else setErr("That passcode doesn't match. Try again.");
    } catch (e) { setErr("This browser can't check the passcode (needs https)."); }
  };
  return (<div className="lh-card rounded-2xl p-6 flex flex-col gap-3 self-start" style={{ background: T.card, border: `1px solid ${T.border}`, boxShadow: T.shadow, maxWidth: 380, width: "100%" }}>
    <div className="text-[15px] font-bold" style={{ color: T.ink }}>Manager view is locked</div>
    <div className="text-[12px]" style={{ color: T.sub }}>Enter the manager passcode to open the daily audit.</div>
    <input type="password" value={val} autoFocus aria-label="Manager passcode" onChange={(e) => { setVal(e.target.value); setErr(""); }}
      onKeyDown={(e) => { if (e.key === "Enter") submit(); }} className="rounded-lg px-3 py-2 text-[14px]"
      style={{ background: T.bg || T.card, border: `1px solid ${err ? T.bad : T.border}`, color: T.ink, outlineColor: T.accent }} />
    {err && <div className="text-[12px]" style={{ color: T.bad }}>{err}</div>}
    <button onClick={submit} className="rounded-lg px-3 py-2 text-[13px] font-semibold self-start" style={{ background: T.accent, color: "#fff" }}>Unlock</button>
  </div>);
}
// ───────────────────────── Sales › Manager (daily audit) ─────────────────────────
// Fixed to the last working day: yesterday, or Friday + Saturday when viewed on a Monday. Ignores the page
// date filter and shows raw numbers (no targets). Every cell runs the same computeKpi as the tiles, so a row
// matches the dashboard with that person selected and the same dates. CHECK = zero appointments set AND zero
// attended in the audit window. Follow-ups come from the VP to-do reports (Claude Reports workbook).
// Business days left in the current month, today included (Mon–Fri, less any COMP_HOLIDAYS).
function businessDaysLeft(now = new Date()) {
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { left: compBizDays(t, end), total: compBizDays(new Date(now.getFullYear(), now.getMonth(), 1), end),
    month: now.toLocaleDateString("en-US", { month: "long" }) };
}
function auditWindow(now = new Date()) {
  const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = (n) => { const d = new Date(d0); d.setDate(d.getDate() + n); return d; };
  const end = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
  if (d0.getDay() === 1) return { start: day(-3), end: end(day(-2)), label: "Friday + Saturday" };
  return { start: day(-1), end: end(day(-1)), label: "Yesterday" };
}
const fmtDay = (d) => d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const AUDIT_COLS = {
  vp: [
    { k: "closed_revenue", h: "Closed Rev", f: "currency" }, { k: "arip_dealreview", h: "Deals Out of ARIP" },
    { k: "rev_out_of_arip", h: "Rev Out of ARIP", f: "currency" }, { k: "opps_to_arip", h: "Opps → ARIP" },
    { k: "vp_attended", h: "Appts Attended" }, { k: "vp_show", h: "Show Rate", f: "percent" },
    { k: "ip_appts_set", h: "IP Set" }, { k: "vp_ip_appts_attended", h: "IP Attended" },
    { k: "contract_reviews_attended", h: "Contract Reviews" },
  ],
  am: [
    { k: "closed_revenue", h: "Closed Rev", f: "currency" }, { k: "arip_dealreview", h: "Deals Out of ARIP" },
    { k: "rev_out_of_arip", h: "Rev Out of ARIP", f: "currency" }, { k: "opps_to_arip", h: "Opps → ARIP" },
    { k: "appointments", h: "Appts Set" }, { k: "show_rate", h: "Show Rate", f: "percent" }, { k: "ip_appts_set", h: "IP Set" },
  ],
};
function auditRow(store, dir, rep, win, isVp) {
  const org = { ...ALL_ORG, rep };
  const v = (id) => computeKpi(KPIS[id], store, dir, org, win, win);
  const row = { rep, cells: {}, show: { met: 0, sched: 0 } };
  ["closed_revenue", "arip_dealreview", "rev_out_of_arip", "opps_to_arip", "ip_appts_set", "appointments"].forEach((id) => { row.cells[id] = v(id).value || 0; });
  if (isVp) {
    const appts = (store.appointments_attended || []).filter((r) => !r.lpAssigned && String(r.rep ?? "").trim() === rep && (() => { const t = parseDate(r.date); return t && t >= win.start && t <= win.end; })());
    const sr = apptSrOf(appts);
    row.cells.vp_attended = sr.met; row.cells.vp_show = sr.rate; row.show = { met: sr.met, sched: sr.sched };
    row.cells.vp_ip_appts_attended = v("vp_ip_appts_attended").value || 0;
    row.cells.contract_reviews_attended = v("contract_reviews_attended").value || 0;
    row.attendedAny = sr.met;
  } else {
    const rows = applyFilters(store.appointments_attended || [], DATASETS.appointments_attended, org, win, dir).filter((r) => !r.lpAssigned);
    const sr = apptSrOf(rows);
    row.cells.show_rate = sr.rate; row.show = { met: sr.met, sched: sr.sched }; row.attendedAny = sr.met;
  }
  row.check = !row.cells.appointments && !row.attendedAny; // nothing set and nothing attended
  return row;
}
function AuditTable({ title, cols, rows }) {
  const sub = { rep: `Subtotal · ${rows.length}`, cells: {} };
  cols.forEach((c) => { sub.cells[c.k] = c.f === "percent" ? null : rows.reduce((s, r) => s + (r.cells[c.k] || 0), 0); });
  const met = rows.reduce((s, r) => s + r.show.met, 0), sched = rows.reduce((s, r) => s + r.show.sched, 0);
  cols.filter((c) => c.f === "percent").forEach((c) => { sub.cells[c.k] = sched ? met / sched : null; }); // pooled, not averaged
  const show = (c, v) => (v == null ? "—" : c.f === "percent" ? `${Math.round(v * 100)}%` : fmt(v, c.f || "number"));
  const cell = { borderBottom: `1px solid ${T.border}` };
  return (<Panel title={title}>
    <div className="overflow-x-auto"><table className="w-full text-[12.5px]" style={{ borderCollapse: "collapse", minWidth: 120 + cols.length * 96 }}>
      <thead><tr style={{ color: T.faint }}>
        <th className="text-left font-medium py-2 pr-3" style={cell}>Rep</th>
        {cols.map((c) => <th key={c.k} className="text-right font-medium py-2 px-2" style={cell}>{c.h}</th>)}
      </tr></thead>
      <tbody>
        {rows.map((r) => (<tr key={r.rep}>
          <td className="py-2 pr-3 whitespace-nowrap" style={{ ...cell, color: T.ink, fontWeight: 600 }}>{r.rep}
            {r.check && <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] font-bold" style={{ background: `${T.bad}1f`, color: T.bad }}>CHECK</span>}</td>
          {cols.map((c) => { const v = r.cells[c.k]; const zero = c.f === "percent" ? (r.show.sched > 0 && !v) : !v;
            return <td key={c.k} className="py-2 px-2 text-right" style={{ ...cell, fontVariantNumeric: "tabular-nums", color: zero ? T.bad : T.ink, background: zero ? `${T.bad}0f` : "transparent" }}>{show(c, v)}</td>; })}
        </tr>))}
        <tr style={{ background: T.track }}>
          <td className="py-2 pr-3 font-semibold" style={{ color: T.sub }}>{sub.rep}</td>
          {cols.map((c) => <td key={c.k} className="py-2 px-2 text-right font-semibold" style={{ color: T.ink, fontVariantNumeric: "tabular-nums" }}>{show(c, sub.cells[c.k])}</td>)}
        </tr>
      </tbody>
    </table></div>
  </Panel>);
}
function FollowUpBox({ title, note, rows, onOpen, loaded = true }) {
  const who = whoHas(rows); const ok = !rows.length;
  const edge = !loaded ? T.border : ok ? T.good : T.bad;
  return (<div className="lh-card rounded-2xl p-4 flex flex-col gap-2" style={{ background: T.card, border: `1px solid ${edge}`, boxShadow: T.shadow }}>
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-[13px] font-semibold" style={{ color: T.ink }}>{title}</span>
      <span className="text-[24px] font-bold leading-none" style={{ color: !loaded ? T.faint : ok ? T.good : T.bad, fontVariantNumeric: "tabular-nums" }}>{!loaded ? "—" : `${rows.length}${ok ? " ✓" : ""}`}</span>
    </div>
    <span className="text-[11px]" style={{ color: T.faint }}>{note}</span>
    {who.map((w) => <div key={w.label} className="flex justify-between text-[12px]"><span style={{ color: T.ink }}>{w.label}</span><span style={{ color: T.bad, fontWeight: 600 }}>{w.value}</span></div>)}
    {onOpen && !ok && <button onClick={onOpen} className="self-start text-[12px] font-semibold mt-1" style={{ color: T.accent }}>Open call list</button>}
  </div>);
}
function PastDueList({ rows }) {
  const sorted = [...rows].sort((a, b) => (parseDateTime(a.callback) || parseDate(a.date) || 0) - (parseDateTime(b.callback) || parseDate(b.date) || 0));
  const cell = { borderBottom: `1px solid ${T.border}`, verticalAlign: "top" };
  return (<Panel title={`Past dues · call list (${rows.length}) · most overdue first`}>
    <div className="overflow-x-auto"><table className="w-full text-[12.5px]" style={{ borderCollapse: "collapse", minWidth: 980 }}>
      <thead><tr style={{ color: T.faint }}>{["Callback", "Seller", "Phone", "Property", "Stage", "VP", "AM notes", ""].map((h) => <th key={h} className="text-left font-medium py-2 pr-3" style={cell}>{h}</th>)}</tr></thead>
      <tbody>{sorted.map((r, i) => (<tr key={i}>
        <td className="py-2 pr-3 whitespace-nowrap" style={{ ...cell, color: T.bad, fontWeight: 600 }}>{String(r.callback ?? "")}</td>
        <td className="py-2 pr-3" style={{ ...cell, color: T.ink }}>{String(r.contact ?? "")}</td>
        <td className="py-2 pr-3 whitespace-nowrap" style={cell}>{r.phone ? <a href={`tel:${String(r.phone).replace(/[^\d+]/g, "")}`} style={{ color: T.accent }}>{String(r.phone)}</a> : "—"}</td>
        <td className="py-2 pr-3" style={{ ...cell, color: T.ink }}>{String(r.name ?? "")}</td>
        <td className="py-2 pr-3 whitespace-nowrap" style={{ ...cell, color: T.sub }}>{String(r.stage ?? "")}</td>
        <td className="py-2 pr-3 whitespace-nowrap" style={{ ...cell, color: T.ink }}>{String(r.rep ?? "")}</td>
        <td className="py-2 pr-3" style={{ ...cell, color: T.sub, maxWidth: 340 }}>{String(r.notes ?? "").slice(0, 220)}</td>
        <td className="py-2 whitespace-nowrap" style={cell}>{r.url ? <a href={String(r.url)} target="_blank" rel="noreferrer" style={{ color: T.accent, fontWeight: 600 }}>Salesforce</a> : ""}</td>
      </tr>))}</tbody>
    </table></div>
  </Panel>);
}
function ManagerSummary({ store, dir, org, win, vpRows, amRows, loaded, pastDue, late, calls, noFb, fbTotal }) {
  const v = (id) => computeKpi(KPIS[id], store, dir, org, win, win).value || 0;
  const sum = (rows, k) => rows.reduce((s, r) => s + (r.cells[k] || 0), 0);
  const met = [...vpRows, ...amRows].reduce((s, r) => s + r.show.met, 0), sched = [...vpRows, ...amRows].reduce((s, r) => s + r.show.sched, 0);
  const tiles = [
    { l: "Closed revenue", v: fmt(v("closed_revenue"), "currency") },
    { l: "Deals out of ARIP", v: v("arip_dealreview").toLocaleString() },
    { l: "Opps → ARIP", v: v("opps_to_arip").toLocaleString() },
    { l: "Appts set (AMs)", v: sum(amRows, "appointments").toLocaleString() },
    { l: "In-person set", v: v("ip_appts_set").toLocaleString() },
    { l: "Appts attended (VPs)", v: sum(vpRows, "vp_attended").toLocaleString() },
    { l: "Show rate", v: sched ? `${Math.round((met / sched) * 100)}%` : "—", sub: sched ? `${met}/${sched} met` : "no appointments" },
    { l: "Contract reviews", v: sum(vpRows, "contract_reviews_attended").toLocaleString() },
  ];
  const todo = [ // same names and order as the follow-up boxes below
    { l: "Past dues", n: pastDue, sub: "open now" },
    { l: "Called in late or missed", n: late, sub: calls ? `${late} of ${calls} appointments` : "no appointments" },
    { l: "Appt feedback missing", n: noFb, sub: fbTotal ? `${noFb} of ${fbTotal} appointments` : "no appointments" },
  ];
  return (<Panel title={`Summary · ${win.label.toLowerCase()}`}>
    <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
      {tiles.map((t) => (<div key={t.l} className="flex flex-col gap-1">
        <span className="text-[11.5px]" style={{ color: T.faint }}>{t.l}</span>
        <span className="text-[22px] font-bold leading-none" style={{ color: T.ink, fontVariantNumeric: "tabular-nums" }}>{t.v}</span>
        {t.sub && <span className="text-[11px]" style={{ color: T.faint }}>{t.sub}</span>}</div>))}
    </div>
    <div className="grid gap-3 mt-4 pt-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", borderTop: `1px solid ${T.border}` }}>
      {todo.map((t) => (<div key={t.l} className="flex flex-col gap-1">
        <span className="text-[11.5px]" style={{ color: T.faint }}>{t.l}</span>
        <span className="text-[26px] font-bold leading-none" style={{ color: !loaded ? T.faint : t.n ? T.bad : T.good, fontVariantNumeric: "tabular-nums" }}>{!loaded ? "—" : `${t.n}${t.n ? "" : " ✓"}`}</span>
        <span className="text-[11px]" style={{ color: T.faint }}>{!loaded ? "report not loaded" : t.sub}</span></div>))}
    </div>
  </Panel>);
}
function ManagerAudit({ store, dir, org }) {
  const [showList, setShowList] = useState(false);
  const win = useMemo(() => auditWindow(), []);
  const scope = repsInScope(dir, org);
  const people = (dir.people || []).filter((p) => !scope || scope.has(String(p.rep).trim()));
  const vps = people.filter((p) => isVpRole(p.role || roleFromTeam(p.team))).map((p) => String(p.rep).trim()).sort();
  const ams = people.filter((p) => /acqu/i.test(String(p.role || roleFromTeam(p.team)))).map((p) => String(p.rep).trim()).sort();
  const vpRows = useMemo(() => vps.map((r) => auditRow(store, dir, r, win, true)), [store, dir, win, vps.join("|")]);
  const amRows = useMemo(() => ams.map((r) => auditRow(store, dir, r, win, false)), [store, dir, win, ams.join("|")]);
  const inWin = (d) => { const t = parseDate(d); return !!(t && t >= win.start && t <= win.end); };
  const inS = (r) => !scope || scope.has(String(r.rep ?? "").trim());
  const loaded = ["vp_callin", "vp_pastdue", "vp_feedback"].some((k) => (store[k] || []).length);
  const pastDue = (store.vp_pastdue || []).filter(inS);
  const callins = (store.vp_callin || []).filter(inS).filter((r) => inWin(r.date) && apptHappened(r));
  const lateCalls = callins.filter((r) => !calledInOnTime(r));
  const fbWin = (store.vp_feedback || []).filter(inS).filter((r) => inWin(r.date));
  const noFeedback = fbWin.filter((r) => !String(r.feedback ?? "").trim());
  const span = win.start.toDateString() === new Date(win.end).toDateString() ? fmtDay(win.start) : `${fmtDay(win.start)} – ${fmtDay(win.end)}`;
  return (<div className="flex flex-col gap-4">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <div className="text-[15px] font-bold" style={{ color: T.ink }}>Manager audit · {win.label} · {span}</div>
      <div className="text-[11px]" style={{ color: T.faint }}>Raw numbers, no targets · fixed window (the date filter doesn't apply) · red = zero · CHECK = nothing set and nothing attended</div>
    </div>
    <ManagerSummary store={store} dir={dir} org={org} win={win} vpRows={vpRows} amRows={amRows}
      loaded={loaded} pastDue={pastDue.length} late={lateCalls.length} calls={callins.length} noFb={noFeedback.length} fbTotal={fbWin.length} />
    {vps.length > 0 && <AuditTable title="Vice Presidents" cols={AUDIT_COLS.vp} rows={vpRows} />}
    {ams.length > 0 && <AuditTable title="Acquisition Managers" cols={AUDIT_COLS.am} rows={amRows} />}
    {!vps.length && !ams.length && <div className="text-[13px]" style={{ color: T.faint }}>No VPs or AMs in the current Team/Rep filter.</div>}
    <SubHead label="Follow-ups" note="from the VP to-do reports" />
    {!loaded && (<div className="text-[12px]" style={{ color: T.bad }}>VP to-do reports aren't loading: the Claude Reports workbook isn't shared. Share it as "Anyone with the link · Viewer".</div>)}
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <FollowUpBox title="Past dues" note="open now" rows={pastDue} loaded={loaded} onOpen={() => setShowList((x) => !x)} />
      <FollowUpBox title="Called in late or missed" note={`outside 5 min before to 5 min after start · ${span}`} rows={lateCalls} loaded={loaded} />
      <FollowUpBox title="Appt feedback missing" note={`no feedback logged · ${span}`} rows={noFeedback} loaded={loaded} />
    </div>
    {showList && pastDue.length > 0 && <PastDueList rows={pastDue} />}
    <Accountability store={store} dir={dir} org={org} />
  </div>);
}

// ───────────────────────── Sales › Compensation ─────────────────────────
// Replaces the hand-entered "Acquisition Manager Compensation Calculator" sheet, one plan per calculator tab.
// Result = the same KPI the Sales tab shows (computeKpi for that rep over the selected Period). Targets,
// weights, cash weights, caps, payout tiers, enrolled reps and notes come from the plan MONTH: the month the
// selected Period ends in. A month with no plan of its own carries forward the latest earlier month.
// Context › Comp_Plans can override any of it (optional Month + Target columns); COMP_MONTHS is the fallback.
// Rules: Talk Time = all call durations; Leads Claimed = unique leads; split ARIP deals credit both AMs in
// full; Opps to ARIP % to goal uncapped; other KPIs capped at 120%.
// Business days = Mon–Fri, computed from each month (Nov 2026 = 21, Dec 23, Jan 21 …). Per-day targets are
// multiplied by that count, so every month adjusts on its own. Add "YYYY-MM-DD" dates here to skip holidays.
const COMP_HOLIDAYS = new Set([]);
const compYmd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function compBizDays(start, end) {
  const s = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const e = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  let n = 0;
  while (s <= e) { const d = s.getDay(); if (d !== 0 && d !== 6 && !COMP_HOLIDAYS.has(compYmd(s))) n++; s.setDate(s.getDate() + 1); }
  return n;
}
const compKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const compMonthStart = (k) => { const [y, m] = k.split("-").map(Number); return new Date(y, m - 1, 1); };
const compMonthEnd = (k) => { const [y, m] = k.split("-").map(Number); return new Date(y, m, 0); };
const compMonthDays = (k) => compBizDays(compMonthStart(k), compMonthEnd(k));
const compMonthLabel = (k) => compMonthStart(k).toLocaleDateString("en-US", { month: "short", year: "numeric" });
// "2026-12", "Dec 2026", "December 2026" or a date → "2026-12".
function compNormMonth(v) {
  if (v == null || v === "") return null;
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})(?:$|-)/); if (m) return `${m[1]}-${m[2].padStart(2, "0")}`;
  m = s.match(/^([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{4})$/);
  if (m) { const i = MONTHS3.indexOf(m[1].toLowerCase()); if (i >= 0) return `${m[2]}-${String(i + 1).padStart(2, "0")}`; }
  const d = parseDate(s); return d ? compKey(d) : null;
}
// Months a Period touches, each with its business-day share. A Period that starts on the 1st and ends in the
// same month scores against the FULL month target (the calculator tab compares month-to-date to the month).
function compMonthsInRange(range) {
  const s = range.start, e = range.end;
  if (s.getDate() === 1 && s.getFullYear() === e.getFullYear() && s.getMonth() === e.getMonth()) return [{ key: compKey(s), share: 1 }];
  const out = []; let y = s.getFullYear(), m = s.getMonth();
  while (y < e.getFullYear() || (y === e.getFullYear() && m <= e.getMonth())) {
    const key = `${y}-${String(m + 1).padStart(2, "0")}`, ms = compMonthStart(key), me = compMonthEnd(key);
    const days = compMonthDays(key);
    out.push({ key, share: days ? compBizDays(s > ms ? s : ms, e < me ? e : me) / days : 0 });
    m++; if (m > 11) { m = 0; y++; }
  }
  return out;
}
// Current-month progress: { elapsed, total } when the Period is the month in progress (starts on the 1st,
// ends today), else null. Elapsed counts today.
function compInProgress(range, now = new Date()) {
  const s = range.start, e = range.end;
  if (s.getDate() !== 1 || compKey(s) !== compKey(now) || compKey(e) !== compKey(now)) return null;
  if (sod(e) < sod(now)) return null;
  const k = compKey(now), elapsed = compBizDays(compMonthStart(k), now), total = compMonthDays(k);
  return elapsed > 0 && total > 0 ? { elapsed, total, key: k } : null;
}
// ── Plans by month (from the calculator tabs) ──
const AM_PAY = [[1.10, "7%"], [0.95, "6%"], [0.80, "5%"], [0.60, "4%"], [0, "3%"]];
const AM_CASH = [[1.10, 750], [0.95, 500], [0, 0]];
const AM_REPS_6 = ["Nick Miller", "Billy Liapis", "Rodney Malloy", "Francis Qhobosheane", "Erick Bonilla", "Brian Chacon"];
const AM_REPS_8 = [...AM_REPS_6, "Adam Yoo", "Kevin Aycardi"];
const AM_KPIS_JUL = [
  { id: "opps_to_arip", label: "Opps to ARIP", target: 8, w: 0.30, cashW: 0, cap: null },
  { id: "opps_created", label: "Opps Created", target: 80, w: 0.125, cashW: 0.17857, cap: 1.2 },
  { id: "leads_claimed", label: "Leads Claimed", target: 240, w: 0.10, cashW: 0.14286, cap: 1.2 },
  { id: "talk_time", label: "Talk Time", target: 2400, w: 0.075, cashW: 0.10714, cap: 1.2, format: "minutes" },
  { id: "qcs", label: "QCs", target: 140, w: 0.075, cashW: 0.10714, cap: 1.2 },
  { id: "appointments", label: "Appts Set", target: 80, w: 0.125, cashW: 0.17857, cap: 1.2 },
  { id: "appts_attended", label: "Appts Attended", target: 52, w: 0.20, cashW: 0.28571, cap: 1.2 },
];
// From Nov 2026: per-business-day targets (× the month's business days), ARIP flat 8. "Good" has no field in
// the data yet, so Appts Attended - Good counts every Appointment Met (provisional).
const AM_KPIS_NOV = [
  { id: "opps_to_arip", label: "Opps to ARIP", target: 8, w: 0.35, cashW: 0, cap: null },
  { id: "opps_created", label: "Opps Created", perDay: 4, w: 0.085, cashW: 0.17857, cap: 1.2 },
  { id: "leads_claimed", label: "Leads Claimed", perDay: 12, w: 0.085, cashW: 0.14286, cap: 1.2 },
  { id: "talk_time", label: "Talk Time", perDay: 120, w: 0.05, cashW: 0.10714, cap: 1.2, format: "minutes" },
  { id: "qcs", label: "QCs", perDay: 7, w: 0.05, cashW: 0.10714, cap: 1.2 },
  { id: "appointments", label: "Appts Set", perDay: 3, w: 0.13, cashW: 0.17857, cap: 1.2 },
  { id: "appts_attended", label: "Appts Attended - Good", perDay: 2.4, w: 0.25, cashW: 0.28571, cap: 1.2, provisional: true },
  // 0%-weight tracking columns (no target in the calculator → tiles keep their Context targets).
  { id: "ip_appts_set", label: "In Person Set", w: 0, cashW: 0, cap: 1.2, track: true },
  { id: "ip_appts_attended", label: "In Person Attended - Good", w: 0, cashW: 0, cap: 1.2, track: true, provisional: true },
  { id: "virtual_appts_set", label: "Virtuals Set", w: 0, cashW: 0, cap: 1.2, track: true },
  { id: "virtual_appts_attended", label: "Virtuals Attended - Good", w: 0, cashW: 0, cap: 1.2, track: true, provisional: true },
];
const FUS_PAY = [[1.10, "20% raise"], [0.95, "15% raise"], [0.80, "Standard"], [0.60, "10% comp decrease"], [0, "15% comp decrease"]];
const FUS_REPS = ["Oscar Malik", "Irish Manoguid"];
const fusKpis = (arip, set, att, attLabel, prov) => [
  { id: "opps_to_arip", label: "Opps to ARIP", target: arip, w: 0.35, cap: null },
  { id: "talk_time", label: "Talk Time", target: 2400, w: 0.10, cap: 1.2, format: "minutes" },
  { id: "qcs", label: "QCs", target: 140, w: 0.10, cap: 1.2 },
  { id: "appointments", label: "Appts Set", target: set, w: 0.20, cap: 1.2 },
  { id: "appts_attended", label: attLabel, target: att, w: 0.25, cap: 1.2, provisional: prov },
];
const FUS_KPIS_JUN = fusKpis(5, 80, 52, "Appts Attended", false);
const FUS_KPIS_NOV = fusKpis(4, 60, 48, "Appts Attended - Good", true);
// Vice Presidents (assumed rule, not yet confirmed by Bhavin → provisional): equal weights, per business day.
const VP_KPIS = [
  { id: "ip_appts_set", label: "In-Person Set", perDay: 1, w: 1 / 3, cap: 1.2, ctx: true },
  { id: "vp_ip_appts_attended", label: "In-Person Attended", perDay: 2, w: 1 / 3, cap: 1.2, ctx: true },
  { id: "contract_reviews_attended", label: "Contract Reviews", perDay: 1, w: 1 / 3, cap: 1.2, ctx: true },
];
const COMP_BASE = {
  am: { label: "Acquisition Managers", roleTest: /acqu/i, payLabel: "Commission", payTiers: AM_PAY, cashTiers: AM_CASH },
  fus: { label: "Follow-Up Specialists", roleTest: /follow.?up/i, payLabel: "Comp", payTiers: FUS_PAY, cashTiers: null },
  vp: { label: "Vice Presidents", roleTest: /vice\s*president|\bvp\b/i, payLabel: null, payTiers: null, cashTiers: null, provisional: true, dirReps: true },
};
const NOV_AM = { kpis: AM_KPIS_NOV, reps: AM_REPS_8, notes: {} };
const COMP_MONTHS = {
  am: {
    "2026-07": { kpis: AM_KPIS_JUL, reps: AM_REPS_6, notes: {} },
    "2026-08": { kpis: AM_KPIS_JUL, reps: AM_REPS_6, notes: { "Billy Liapis": { text: "Cash bonus dismissed", noCash: true } } },
    "2026-09": { kpis: AM_KPIS_JUL, reps: AM_REPS_8, notes: { "Brian Chacon": { text: "6-month grace period" } } },
    "2026-10": { kpis: AM_KPIS_JUL, reps: AM_REPS_8, notes: { "Billy Liapis": { text: "Cash bonus cancelled", noCash: true }, "Brian Chacon": { text: "6-month grace period" } } },
    "2026-11": NOV_AM,
    "2026-12": { ...NOV_AM, basis: "2026-11" }, "2027-01": { ...NOV_AM, basis: "2026-11" }, "2027-02": { ...NOV_AM, basis: "2026-11" },
    "2027-03": { ...NOV_AM, basis: "2026-11" }, "2027-04": { ...NOV_AM, basis: "2026-11" }, "2027-05": { ...NOV_AM, basis: "2026-11" },
    "2027-06": { ...NOV_AM, basis: "2026-11" },
  },
  fus: {
    "2026-06": { kpis: FUS_KPIS_JUN, reps: FUS_REPS, notes: {} }, "2026-07": { kpis: FUS_KPIS_JUN, reps: FUS_REPS, notes: {} },
    "2026-08": { kpis: FUS_KPIS_JUN, reps: FUS_REPS, notes: {} }, "2026-09": { kpis: FUS_KPIS_JUN, reps: FUS_REPS, notes: {} },
    "2026-10": { kpis: FUS_KPIS_JUN, reps: FUS_REPS, notes: {} }, "2026-11": { kpis: FUS_KPIS_NOV, reps: FUS_REPS, notes: {} },
  },
  vp: { "2026-11": { kpis: VP_KPIS, reps: null, notes: {} } },
};
// Pick the built-in month for a plan: the month itself, else the latest earlier month (carried forward),
// else the earliest month on record.
function compPickMonth(planKey, key) {
  const keys = Object.keys(COMP_MONTHS[planKey] || {}).sort();
  if (!keys.length) return null;
  if (keys.includes(key)) return { key, carried: false };
  const earlier = keys.filter((k) => k < key);
  return earlier.length ? { key: earlier[earlier.length - 1], carried: true } : { key: keys[0], carried: false, before: true };
}
const compKpiTarget = (k, key) => (k.perDay != null ? Math.round(k.perDay * compMonthDays(key) * 100) / 100 : k.target != null ? k.target : null);
function compBuiltIn(planKey, key) {
  const pick = compPickMonth(planKey, key); const def = COMP_MONTHS[planKey][pick.key];
  return { ...COMP_BASE[planKey], key: planKey, month: key, source: pick.key, basis: def.basis || null, carried: pick.carried,
    kpis: def.kpis.map((k) => ({ ...k, target: compKpiTarget(k, key) })), reps: def.reps, notes: def.notes, fromSheet: false };
}
// Context › Comp_Plans rows (Row Type = KPI | Tier | Cash Tier | Rep; optional Month + Target). Rows without a
// Month apply to every month; rows with one apply from that month until a later Month. Sheet KPI rows replace
// the built-in KPI list for that month; tiers and reps likewise.
function compPlansFrom(store, key) {
  const rows = store.comp_plans || [];
  const out = {};
  Object.keys(COMP_BASE).forEach((planKey) => {
    const base = compBuiltIn(planKey, key);
    const mine0 = rows.filter((r) => String(r.plan ?? "").trim().toLowerCase() === planKey);
    const dated = [...new Set(mine0.map((r) => compNormMonth(r.month)).filter((m) => m && m <= key))].sort();
    const at = dated.length ? dated[dated.length - 1] : null;
    const mine = mine0.filter((r) => { const m = compNormMonth(r.month); return !m || m === at; });
    if (!mine.length) { out[planKey] = base; return; }
    const type = (r) => String(r.rowType ?? "").trim().toLowerCase();
    const n = (v) => (v === "" || v == null || isNaN(Number(v)) ? null : Number(v));
    const pickRows = (t) => { const r = mine.filter((x) => type(x) === t); const d = r.filter((x) => compNormMonth(x.month)); return d.length ? d : r; };
    const kpis = pickRows("kpi").filter((r) => KPIS[String(r.key).trim()]).map((r) => {
      const id = String(r.key).trim(); const b = base.kpis.find((k) => k.id === id) || {};
      const t = n(r.target);
      return { ...b, id, label: r.label || b.label || KPIS[id].label, w: n(r.weight) ?? b.w ?? 0, cashW: n(r.cashWeight) ?? b.cashW ?? 0,
        cap: r.cap === "" || r.cap == null ? (b.cap === undefined ? null : b.cap) : n(r.cap), target: t != null ? t : (b.target ?? null),
        perDay: t != null ? null : b.perDay, format: KPIS[id].format === "minutes" ? "minutes" : undefined };
    });
    const tiers = (t) => pickRows(t).map((r) => [Number(r.tierMin) || 0, t === "cash tier" ? Number(r.payout) || 0 : String(r.payout)]).sort((a, b) => b[0] - a[0]);
    const pay = tiers("tier"), cash = tiers("cash tier");
    const repRows = pickRows("rep");
    const notes = {}; repRows.forEach((r) => { if (r.note || isYes(r.noCash)) notes[String(r.key).trim()] = { text: String(r.note || ""), noCash: isYes(r.noCash) }; });
    out[planKey] = { ...base, fromSheet: true, kpis: kpis.length ? kpis : base.kpis, payTiers: base.payTiers ? (pay.length ? pay : base.payTiers) : null,
      cashTiers: base.cashTiers ? (cash.length ? cash : base.cashTiers) : null,
      reps: repRows.length ? repRows.map((r) => String(r.key).trim()) : base.reps, notes: repRows.length ? notes : base.notes };
  });
  return out;
}
// Everything a Period needs: the plan per touched month and the end month's plan (weights, tiers, reps).
function compContext(store, range) {
  const months = compMonthsInRange(range).map((m) => ({ ...m, plans: compPlansFrom(store, m.key) }));
  const endKey = months[months.length - 1].key;
  return { months, endKey, plans: months[months.length - 1].plans, progress: months.length === 1 ? compInProgress(range) : null };
}
// Enrolled reps for a plan (VP plan = every directory VP).
function compReps(plan, dir) {
  if (plan.dirReps) return (dir.people || []).filter((p) => plan.roleTest.test(String(p.role || roleFromTeam(p.team)))).map((p) => String(p.rep).trim()).sort();
  return plan.reps || [];
}
// A rep's target for one KPI over the Period: Σ month target × business-day share. VP KPIs (ctx) use the
// rep's Context target when one exists, else the plan's per-day target.
function compRepTarget(cc, planKey, kpiId, rep, store, dir, range) {
  const endK = cc.plans[planKey] && cc.plans[planKey].kpis.find((k) => k.id === kpiId);
  if (endK && endK.ctx) {
    const t = resolveTarget(KPIS[kpiId], store, { ...ALL_ORG, rep }, range, dir);
    if (t != null) return { target: t, fromContext: true };
  }
  let sum = 0, any = false;
  cc.months.forEach((m) => { const k = m.plans[planKey].kpis.find((x) => x.id === kpiId);
    if (k && k.target != null) { sum += k.target * m.share; any = true; } });
  return { target: any ? sum : null, fromContext: false };
}
const compTier = (score, tiers) => (tiers.find(([min]) => score >= min) || tiers[tiers.length - 1])[1];
const compTone = (p) => (p >= 0.95 ? T.good : p >= 0.8 ? T.warn : T.bad);
const COMP_GRADES = [[1.10, "A+"], [0.95, "A"], [0.80, "B"], [0.60, "C"], [0.40, "D"], [0, "F"]];
const compGrade = (s) => compTier(s, COMP_GRADES);
const compPct = (value, target, cap) => { const raw = target ? value / target : 0; return cap ? Math.min(raw, cap) : raw; };
function scoreRep(cc, planKey, rep, store, dir, range) {
  const plan = cc.plans[planKey], prog = cc.progress;
  const org = { ...ALL_ORG, rep };
  const rows = plan.kpis.map((k) => {
    const value = computeKpi(KPIS[k.id], store, dir, org, range, range).value || 0;
    const { target, fromContext } = compRepTarget(cc, planKey, k.id, rep, store, dir, range);
    const pct = compPct(value, target, k.cap);
    const projValue = prog ? (value / prog.elapsed) * prog.total : null;
    const projPct = prog ? compPct(projValue, target, k.cap) : null;
    return { ...k, value, target, fromContext, pct, wc: pct * k.w, wb: pct * (k.cashW || 0), projValue, projPct,
      pwc: prog ? projPct * k.w : null, pwb: prog ? projPct * (k.cashW || 0) : null };
  });
  const sum = (f) => rows.reduce((s, r) => s + (r[f] || 0), 0);
  const score = sum("wc"), cashScore = sum("wb");
  const note = plan.notes[rep];
  const payOf = (sc) => plan.payTiers ? compTier(sc, plan.payTiers) : null;
  const cashOf = (cs) => plan.cashTiers ? (note && note.noCash ? 0 : compTier(cs, plan.cashTiers)) : null;
  const proj = prog ? { score: sum("pwc"), cashScore: sum("pwb") } : null;
  if (proj) { proj.tier = payOf(proj.score); proj.cash = cashOf(proj.cashScore); }
  // Grade: on pace mid-month, final for closed months. Where to improve: the scored KPI costing the most
  // weighted points, with the per-day pace still needed to close it.
  const gradeScore = proj ? proj.score : score;
  let improve = null;
  rows.filter((r) => r.w > 0 && r.target).forEach((r) => {
    const basis = prog ? r.projPct : r.pct; const lost = r.w * Math.max(0, 1 - basis);
    if (lost > 0.0005 && (!improve || lost > improve.lost)) improve = { ...r, lost };
  });
  if (improve) {
    const left = prog ? Math.max(1, prog.total - prog.elapsed) : null;
    improve.needPerDay = prog ? Math.max(0, improve.target - improve.value) / left : null;
    improve.daysLeft = left;
  }
  return { rep, rows, score, cashScore, tier: payOf(score), cash: cashOf(cashScore), note, proj, grade: compGrade(gradeScore), gradeScore, improve };
}
// Best rep on a plan over a range (used for AM / FUS / VP of the Month and of the Week).
function compLeader(store, dir, planKey, range, scope) {
  const cc = compContext(store, range); const plan = cc.plans[planKey];
  const reps = compReps(plan, dir).filter((r) => !scope || scope.has(r));
  let best = null;
  reps.forEach((rep) => { const x = scoreRep(cc, planKey, rep, store, dir, range); if (!best || x.score > best.score) best = x; });
  return best && best.score > 0 ? best : null;
}
// Month = 1st → end of the selected Period; week = Mon–Sun of the week the Period ends in.
function compAwardRanges(range, now = new Date()) {
  const end = range.end;
  const month = { start: som(end), end: eod(end) }, week = { start: sow(end), end: eow(end) };
  return { month, week, monthLive: eom(end) > now, weekLive: week.end > now };
}
// Plan targets for a Sales tile: a rep gets their own target, a team the sum across its reps, the overview the
// sum across every plan. null → the tile keeps its Context target.
const COMP_TILE_KPIS = new Set(["opps_to_arip", "opps_created", "leads_claimed", "talk_time", "qcs", "appointments", "appts_attended",
  "ip_appts_set", "ip_appts_attended", "virtual_appts_set", "virtual_appts_attended", "vp_ip_appts_attended", "contract_reviews_attended"]);
function compTileTargets(store, dir, org, range) {
  const cc = compContext(store, range);
  const scope = org.rep !== "All" ? new Set([String(org.rep).trim()]) : repsInScope(dir, org);
  const out = {}, perRep = {}, gap = {};
  Object.keys(cc.plans).forEach((planKey) => {
    const plan = cc.plans[planKey];
    compReps(plan, dir).forEach((rep) => {
      plan.kpis.forEach((k) => {
        if (!COMP_TILE_KPIS.has(k.id)) return;
        const { target } = compRepTarget(cc, planKey, k.id, rep, store, dir, range);
        const inScope = !scope || scope.has(rep);
        if (target == null || !(target > 0)) { if (inScope) gap[k.id] = true; return; } // a tracking column with no target
        (perRep[k.id] = perRep[k.id] || {})[rep] = target;
        if (!inScope) return;
        out[k.id] = (out[k.id] || 0) + target;
      });
    });
  });
  Object.keys(gap).forEach((id) => { delete out[id]; }); // partial coverage → keep the Context target
  return { totals: out, perRep };
}
function CompPctCell({ pct, muted }) {
  const c = muted ? T.faint : compTone(pct);
  return (<div className="flex items-center justify-end gap-2">
    <span style={{ color: c, fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>{Math.round(pct * 100)}%</span>
    <span className="hidden md:inline-block rounded-full" style={{ width: 38, height: 5, background: T.track, position: "relative", overflow: "hidden" }}>
      <span style={{ position: "absolute", inset: 0, width: `${Math.min(pct / 1.2, 1) * 100}%`, background: c, borderRadius: 99 }} /></span>
  </div>);
}
function ProvisionalTag({ title }) {
  return <span title={title || "Rule not yet confirmed by Bhavin"} className="ml-1 px-1.5 py-0.5 rounded text-[9.5px] font-semibold align-middle whitespace-nowrap"
    style={{ background: `${T.warn}1f`, color: T.warn }}>provisional</span>;
}
function CompensationView({ store, dir, org, range }) {
  const cc = useMemo(() => compContext(store, range), [store, range]);
  const plans = cc.plans;
  const [planKey, setPlanKey] = useState("am");
  const [open, setOpen] = useState(null);
  const plan = plans[planKey];
  const prog = cc.progress;
  const scope = repsInScope(dir, org);
  const results = useMemo(() => compReps(plan, dir).filter((r) => !scope || scope.has(r)).map((r) => scoreRep(cc, planKey, r, store, dir, range)).sort((a, b) => b.score - a.score),
    [cc, planKey, store, dir, range, scope && [...scope].join("|")]);
  const top = results[0];
  const cashTotal = results.reduce((s, x) => s + (x.cash || 0), 0);
  const projCash = prog ? results.reduce((s, x) => s + ((x.proj && x.proj.cash) || 0), 0) : null;
  const multi = cc.months.length > 1;
  const kpis = plan.kpis.filter((k) => !k.track), track = plan.kpis.filter((k) => k.track); // tracking columns sit at the far right
  const header = multi
    ? `${compMonthLabel(cc.months[0].key)} – ${compMonthLabel(cc.endKey)} · ${cc.months.length} plan months summed · weights from ${compMonthLabel(cc.endKey)}`
    : plan.carried ? `${compMonthLabel(cc.endKey)} · ${compMonthLabel(plan.source)} plan carried forward`
    : plan.basis ? `${compMonthLabel(cc.endKey)} plan · same as ${compMonthLabel(plan.basis)}` : `${compMonthLabel(cc.endKey)} plan`;
  const stat = (label, value, sub, color) => (<div className="flex flex-col gap-1" style={{ minWidth: 140 }}>
    <span className="text-[12px]" style={{ color: T.faint }}>{label}</span>
    <span className="text-[26px] font-bold leading-none tracking-tight" style={{ color: color || T.ink, fontVariantNumeric: "tabular-nums" }}>{value}</span>
    {sub && <span className="text-[11px]" style={{ color: T.faint }}>{sub}</span>}</div>);
  const cell = { borderBottom: `1px solid ${T.border}` };
  const payCol = !!plan.payTiers;
  const colCount = kpis.length + track.length + 4 + (payCol ? 1 : 0) + 1;
  const fmtImprove = (x) => {
    const im = x.improve; if (!im) return <span style={{ color: T.good }}>On track across every scored KPI</span>;
    const f = im.format || "number";
    if (prog) return (<span><b style={{ color: T.ink }}>{im.label}</b> · {fmt(im.value, f)} of {fmt(im.target, f)}{im.needPerDay > 0
      ? ` · needs ${im.needPerDay >= 10 ? Math.round(im.needPerDay).toLocaleString() : im.needPerDay.toFixed(1)}${f === "minutes" ? " min" : ""}/day over ${im.daysLeft} business day${im.daysLeft === 1 ? "" : "s"}` : ""}</span>);
    return (<span><b style={{ color: T.ink }}>{im.label}</b> · {Math.round(im.pct * 100)}% of target ({fmt(im.value, f)} of {fmt(im.target, f)}) · cost {(im.lost * 100).toFixed(1)} pts</span>);
  };
  return (<div className="flex flex-col gap-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="inline-flex rounded-xl p-0.5" style={{ background: T.track }}>
        {Object.entries(plans).map(([k, p]) => (
          <button key={k} onClick={() => { setPlanKey(k); setOpen(null); }} className="text-[13px] px-3 py-1.5 rounded-md whitespace-nowrap"
            style={{ background: planKey === k ? T.card : "transparent", color: planKey === k ? T.ink : T.sub, fontWeight: planKey === k ? 600 : 500 }}>{p.label}{p.provisional && <ProvisionalTag title="VP ranking rule assumed (equal-weight 1 / 2 / 1 per business day); not yet confirmed by Bhavin" />}</button>))}
      </div>
      <div className="flex flex-col items-end gap-0.5">
        <span className="text-[13px] font-semibold" style={{ color: T.ink }}>{header}</span>
        <span className="text-[11px]" style={{ color: T.faint }}>{prog ? `Month in progress · day ${prog.elapsed} of ${prog.total} · scored against full-month targets` : multi ? "Targets = each month's target × its business-day share" : "Closed or partial period · actuals are final"} · plan rules from {plan.fromSheet ? "Context › Comp_Plans" : "built-in calculator plans"}</span>
      </div>
    </div>
    <div className="rounded-2xl p-4 flex flex-wrap gap-x-10 gap-y-4" style={{ background: T.card, border: `1px solid ${T.border}`, boxShadow: T.shadow }}>
      {stat("Reps on plan", results.length)}
      {top && stat("Top performer", top.rep.split(" ")[0], `${Math.round(top.score * 100)}%${payCol ? ` · ${plan.payLabel} ${top.tier}` : ` · grade ${top.grade}`}`)}
      {stat("At or above 95%", results.filter((x) => x.score >= 0.95).length)}
      {plan.cashTiers && stat("Cash bonuses earned", fmt(cashTotal, "currency"), `${results.filter((x) => x.cash > 0).length} reps`)}
      {plan.cashTiers && prog && stat("Projected cash bonuses", fmt(projCash, "currency"), `${results.filter((x) => x.proj && x.proj.cash > 0).length} reps at current pace`)}
      {(() => { const b = businessDaysLeft(); return stat(`Business days left · ${b.month}`, `${b.left}`, `of ${b.total} · Mon–Fri, today included`); })()}
    </div>
    <Panel title="Scorecard · % to goal by KPI · click a rep for results, targets and weights">
      <div className="overflow-x-auto">
        <table className="w-full text-[12.5px]" style={{ borderCollapse: "collapse", minWidth: 900 + (kpis.length + track.length) * 40 }}>
          <thead><tr style={{ color: T.faint }}>
            <th className="text-left font-medium py-2 pr-3" style={cell}>Rep</th>
            {kpis.map((k) => <th key={k.id} className="text-right font-medium px-2 py-2" style={cell}>{k.label}{k.provisional && <ProvisionalTag title="No field defines a good attended appointment yet, so this counts every Appointment Met" />}<div className="text-[10px]" style={{ fontWeight: 400 }}>{`${Math.round(k.w * 1000) / 10}% wt`}</div></th>)}
            <th className="text-right font-medium px-2 py-2" style={cell}>Score</th>
            <th className="text-center font-medium px-2 py-2" style={cell}>Grade</th>
            {payCol && <th className="text-right font-medium pl-2 py-2" style={cell}>{plan.payLabel}{plan.cashTiers ? " · Cash" : ""}</th>}
            <th className="text-right font-medium px-2 py-2" style={cell}>Projected<div className="text-[10px]" style={{ fontWeight: 400 }}>{prog ? `month end at current pace · day ${prog.elapsed} of ${prog.total}` : multi ? "multi-month ranges don't project" : "period closed · actuals are final"}</div></th>
            <th className="text-left font-medium pl-4 py-2" style={{ ...cell, minWidth: 260 }}>Where to improve</th>
            {track.map((k) => <th key={k.id} className="text-right font-medium px-2 py-2" style={{ ...cell, opacity: 0.7 }}>{k.label}{k.provisional && <ProvisionalTag title="No field defines a good attended appointment yet, so this counts every Appointment Met" />}<div className="text-[10px]" style={{ fontWeight: 400 }}>tracking · 0% wt</div></th>)}
          </tr></thead>
          <tbody>{results.map((x, i) => (<React.Fragment key={x.rep}>
            <tr className="lh-row" onClick={() => setOpen(open === x.rep ? null : x.rep)} style={{ cursor: "pointer" }}>
              <td className="py-2.5 pr-3" style={cell}><div className="flex items-center gap-2"><span className="text-[11px] w-4" style={{ color: T.faint }}>{i + 1}</span>
                <div><div style={{ color: T.ink, fontWeight: 600, whiteSpace: "nowrap" }}>{x.rep}</div>{x.note && x.note.text && <div className="text-[10.5px]" style={{ color: T.faint }}>{x.note.text}</div>}</div></div></td>
              {x.rows.filter((r) => !r.track).map((r) => <td key={r.id} className="px-2 py-2.5" style={cell}>{r.target ? <CompPctCell pct={r.pct} /> : <div className="text-right" style={{ color: T.faint, fontVariantNumeric: "tabular-nums" }}>{fmt(r.value, r.format || "number")}</div>}</td>)}
              <td className="px-2 py-2.5 text-right" style={cell}><span className="text-[15px] font-bold" style={{ color: compTone(x.score), fontVariantNumeric: "tabular-nums" }}>{(x.score * 100).toFixed(1)}%</span></td>
              <td className="px-2 py-2.5 text-center" style={cell}><span className="px-2 py-0.5 rounded-md text-[12px] font-bold" style={{ background: `${compTone(x.gradeScore)}1f`, color: compTone(x.gradeScore) }} title={prog ? "Graded on pace" : "Final"}>{x.grade}</span></td>
              {payCol && <td className="pl-2 py-2.5 text-right whitespace-nowrap" style={cell}>
                <span className="px-2 py-0.5 rounded-full text-[11.5px] font-semibold" style={{ background: `${compTone(x.score)}1f`, color: compTone(x.score) }}>{x.tier}</span>
                {plan.cashTiers && <span className="ml-2 text-[12px]" style={{ color: x.cash ? T.good : T.faint, textDecoration: x.note && x.note.noCash ? "line-through" : "none" }}>
                  {x.note && x.note.noCash ? fmt(compTier(x.cashScore, plan.cashTiers), "currency") : fmt(x.cash, "currency")}</span>}</td>}
              <td className="px-2 py-2.5 text-right whitespace-nowrap" style={cell}>{x.proj ? (<div className="flex flex-col items-end leading-tight">
                <span className="text-[13px] font-semibold" style={{ color: compTone(x.proj.score), fontVariantNumeric: "tabular-nums" }}>{(x.proj.score * 100).toFixed(1)}%</span>
                <span className="text-[11px]" style={{ color: T.sub }}>{payCol ? x.proj.tier : ""}{plan.cashTiers ? ` · ${fmt(x.proj.cash, "currency")}` : ""}</span></div>) : <span style={{ color: T.faint }}>—</span>}</td>
              <td className="pl-4 py-2.5 text-[11.5px]" style={{ ...cell, color: T.sub }}>{fmtImprove(x)}</td>
              {x.rows.filter((r) => r.track).map((r) => <td key={r.id} className="px-2 py-2.5 text-right" style={{ ...cell, color: T.faint, fontVariantNumeric: "tabular-nums" }}>{r.target ? `${Math.round(r.pct * 100)}%` : fmt(r.value, r.format || "number")}</td>)}
            </tr>
            {open === x.rep && (<tr><td colSpan={colCount} className="px-3 py-3" style={{ background: T.track, ...cell }}>
              <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))" }}>
                {x.rows.map((r) => (<div key={r.id} className="rounded-xl p-2.5" style={{ background: T.card, border: `1px solid ${T.border}`, opacity: r.track ? 0.8 : 1 }}>
                  <div className="text-[11px]" style={{ color: T.faint }}>{r.label}</div>
                  <div className="text-[18px] font-bold" style={{ color: T.ink, fontVariantNumeric: "tabular-nums" }}>{fmt(r.value, r.format || "number")}</div>
                  <div className="text-[11px]" style={{ color: T.sub }}>{r.target ? <>of {fmt(r.target, r.format || "number")} · <span style={{ color: compTone(r.pct) }}>{Math.round(r.pct * 100)}%</span>{r.fromContext ? " · Context target" : ""}</> : "no target · tracking only"}</div>
                  {r.projValue != null && r.target ? <div className="text-[11px]" style={{ color: T.sub }}>On pace for {fmt(r.projValue, r.format || "number")} · {Math.round(r.projPct * 100)}%</div> : null}
                  <div className="text-[11px]" style={{ color: T.faint }}>{r.track ? "0% weight" : `Weighted ${(r.wc * 100).toFixed(1)}%${plan.cashTiers && r.cashW ? ` · cash ${(r.wb * 100).toFixed(1)}%` : ""}`}</div>
                </div>))}
              </div>
              {plan.cashTiers && <div className="text-[11px] mt-2" style={{ color: T.sub }}>Cash-bonus score {(x.cashScore * 100).toFixed(1)}%{x.proj ? ` · projected ${(x.proj.cashScore * 100).toFixed(1)}%` : ""} (excludes ARIP, weights rescaled)</div>}
            </td></tr>)}
          </React.Fragment>))}
          {!results.length && <tr><td colSpan={colCount} className="py-6 text-center" style={{ color: T.faint }}>No reps on this plan in the current Team/Rep filter.</td></tr>}
          </tbody>
        </table>
      </div>
    </Panel>
    <div className="text-[11.5px] leading-relaxed" style={{ color: T.sub }}>Result = the same KPI shown on the Sales tab, for that rep, over the selected Period. % to goal = Result ÷ the plan month's target (capped at 120% except Opps to ARIP); from Nov 2026 AM targets are per business day × the month's business days (Mon–Fri). Score = Σ % to goal × weight. Projected = month-end at the current pace (results ÷ business days elapsed × business days in the month), same caps and tiers. Grade: A+ ≥110% · A 95–109% · B 80–94% · C 60–79% · D 40–59% · F under 40%, on pace mid-month and final for closed months. <b>Provisional:</b> "Attended - Good" counts every Appointment Met until Good is defined; the Vice Presidents plan uses an assumed equal-weight 1 / 2 / 1 per business day rule (Context targets when set).</div>
  </div>);
}

// ───────────────────────── Accountability checks (Sales › Manager, and rep views on Overview) ─────────────
// Six checks, each following the Team/Rep filter. Thresholds live here.
const MGR = { behindPace: 0.8, agingDays: 14, backlogBizDays: 5, contractReviewBizDays: 5, rebookHours: 48, lookbackDays: 30 };
// Stages an opp can "age" in: Appointment Set onward, still open (closed / dead stages are off-ladder).
const AGING_STAGES = new Set(STAGE_ORDER.slice(STAGE_ORDER.indexOf("Appointment Set")));
const daysAgo = (d, now = new Date()) => Math.floor((sod(now) - sod(d)) / 86400000);
const bizDaysSince = (d, now = new Date()) => Math.max(0, compBizDays(d, now) - 1); // days after d, through today
const inScopeAny = (row, fields, scope) => !scope || fields.some((f) => scope.has(String(row[f] ?? "").trim()));
const repsOn = (row, fields) => [...new Set(fields.map((f) => String(row[f] ?? "").trim()).filter(Boolean))];
// Latest stage entry per opp, kept only when that entry is still the opp's current stage.
function currentStageEntries(store) {
  const best = new Map();
  (store.stage_history || []).forEach((r) => { const id = String(r.id ?? "").trim(); if (!id) return;
    const t = parseDate(r.date); if (!t) return; const cur = best.get(id); if (!cur || t >= cur.t) best.set(id, { r, t }); });
  const out = [];
  best.forEach(({ r, t }) => { const nv = String(r.newValue ?? "").trim(), st = String(r.stage ?? "").trim();
    if (nv && st && nv === st) out.push({ ...r, entered: t, stageNow: st }); });
  return out;
}
const SH_FIELDS = ["owner", "acqManager", "acqManager2", "followUp"];
function agingOpps(store, scope, now = new Date()) {
  return currentStageEntries(store).filter((r) => AGING_STAGES.has(r.stageNow) && daysAgo(r.entered, now) >= MGR.agingDays && inScopeAny(r, SH_FIELDS, scope))
    .map((r) => ({ name: r.name, stage: r.stageNow, days: daysAgo(r.entered, now), reps: repsOn(r, SH_FIELDS) }))
    .sort((a, b) => b.days - a.days);
}
function aripBacklog(store, scope, now = new Date()) {
  return currentStageEntries(store).filter((r) => /^arip$/i.test(r.stageNow) && bizDaysSince(r.entered, now) >= MGR.backlogBizDays && inScopeAny(r, SH_FIELDS, scope))
    .map((r) => ({ name: r.name, stage: "ARIP", days: bizDaysSince(r.entered, now), unit: "business days", reps: repsOn(r, SH_FIELDS) }))
    .sort((a, b) => b.days - a.days);
}
// Contract Sent 5+ business days ago (last 30 days) with no Contract Review appointment on the same opp since.
function contractsNoReview(store, scope, now = new Date()) {
  const crByName = {};
  [...(store.appointments_attended || []), ...(store.appointments || [])].forEach((r) => { if (!isContractReview(r)) return;
    const k = normName(r.name); const t = parseDate(r.date); if (k && t) (crByName[k] = crByName[k] || []).push(t); });
  const since = addDays(sod(now), -MGR.lookbackDays);
  return (store.contracts_sent || []).filter((r) => isContractSent(r) && inScopeAny(r, ["owner"], scope)).map((r) => ({ r, t: parseDate(r.date) }))
    .filter(({ r, t }) => t && t >= since && bizDaysSince(t, now) >= MGR.contractReviewBizDays && !(crByName[normName(r.name)] || []).some((x) => sod(x) >= sod(t)))
    .map(({ r, t }) => ({ name: r.name || r.account, stage: "Contract sent", days: bizDaysSince(t, now), unit: "business days", reps: repsOn(r, ["owner"]) }))
    .sort((a, b) => b.days - a.days);
}
// No-show / missed appointments (Start in the last 30 days, 48h+ ago) with no new appointment on the same opp
// created within 48 hours. Credited to the setter (Created By).
function noShowsNotRebooked(store, scope, now = new Date()) {
  const created = {};
  (store.appointments || []).forEach((r) => { const k = normName(r.name); const t = parseDateTime(r.date) || parseDate(r.date); if (k && t) (created[k] = created[k] || []).push(t); });
  const since = addDays(sod(now), -MGR.lookbackDays), ms = MGR.rebookHours * 3600000;
  return (store.appointments_attended || []).filter((r) => /no show|missed/i.test(String(r.outcome ?? "")) && !r.lpAssigned && inScopeAny(r, ["createdBy"], scope))
    .map((r) => ({ r, t: parseDateTime(r.start) || parseDateTime(r.date) || parseDate(r.date) }))
    .filter(({ t }) => t && t >= since && now - t >= ms)
    .filter(({ r, t }) => !(created[normName(r.name)] || []).some((c) => { const dateOnly = !(c.getHours() || c.getMinutes());
      return dateOnly ? (eod(c) > t && sod(c) - t <= ms) : (c > t && c - t <= ms); }))
    .map(({ r, t }) => ({ name: r.name, stage: String(r.outcome ?? "").trim(), days: daysAgo(t, now), reps: repsOn(r, ["createdBy"]) }))
    .sort((a, b) => a.days - b.days);
}
// Behind pace this month: scored KPIs under 80% of pace, with the biggest fix.
function behindPace(store, dir, scope, now = new Date()) {
  const range = { start: som(now), end: eod(now) };
  const cc = compContext(store, range); const prog = cc.progress; if (!prog) return [];
  const out = [];
  Object.keys(cc.plans).forEach((planKey) => {
    compReps(cc.plans[planKey], dir).filter((r) => !scope || scope.has(r)).forEach((rep) => {
      const x = scoreRep(cc, planKey, rep, store, dir, range);
      const behind = x.rows.filter((r) => r.w > 0 && r.target && r.projPct != null && r.projValue / r.target < MGR.behindPace);
      if (behind.length) out.push({ rep, plan: cc.plans[planKey].label, behind: behind.map((r) => `${r.label} ${Math.round((r.projValue / r.target) * 100)}%`), fix: x.improve, grade: x.grade });
    });
  });
  return out.sort((a, b) => b.behind.length - a.behind.length);
}
// Grade movement: last full week vs this week to date.
function gradeMovement(store, dir, scope, now = new Date()) {
  const thisW = { start: sow(now), end: eod(now) }, lastW = { start: addDays(sow(now), -7), end: eod(addDays(sow(now), -1)) };
  const ccT = compContext(store, thisW), ccL = compContext(store, lastW);
  const rank = (g) => COMP_GRADES.findIndex(([, l]) => l === g);
  const out = [];
  Object.keys(ccT.plans).forEach((planKey) => {
    compReps(ccT.plans[planKey], dir).filter((r) => !scope || scope.has(r)).forEach((rep) => {
      const a = scoreRep(ccL, planKey, rep, store, dir, lastW), b = scoreRep(ccT, planKey, rep, store, dir, thisW);
      const ga = compGrade(a.score), gb = compGrade(b.score);
      out.push({ rep, plan: ccT.plans[planKey].label, last: ga, now: gb, move: rank(ga) - rank(gb), lastScore: a.score, nowScore: b.score });
    });
  });
  return out.sort((x, y) => x.move - y.move);
}
function AcctCard({ title, note, rows, render, empty, ok }) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, 6);
  const bad = !ok && rows.length > 0;
  return (<div className="lh-card rounded-2xl p-4 flex flex-col gap-2" style={{ background: T.card, border: `1px solid ${bad ? T.bad : T.good}`, boxShadow: T.shadow }}>
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-[13px] font-semibold" style={{ color: T.ink }}>{title}</span>
      <span className="text-[24px] font-bold leading-none" style={{ color: bad ? T.bad : T.good, fontVariantNumeric: "tabular-nums" }}>{rows.length}{bad ? "" : " ✓"}</span>
    </div>
    <span className="text-[11px]" style={{ color: T.faint }}>{note}</span>
    {rows.length === 0 && <span className="text-[12px]" style={{ color: T.sub }}>{empty}</span>}
    {shown.map((r, i) => <div key={i} className="text-[12px] leading-snug py-1" style={{ borderTop: i ? `1px solid ${T.border}` : "none" }}>{render(r)}</div>)}
    {rows.length > 6 && <button onClick={() => setAll((x) => !x)} className="self-start text-[12px] font-semibold" style={{ color: T.accent }}>{all ? "Show fewer" : `Show all ${rows.length}`}</button>}
  </div>);
}
const acctItem = (r) => (<div className="flex justify-between gap-3">
  <span style={{ color: T.ink }}>{r.name || "(no opportunity name)"}<span style={{ color: T.faint }}> · {r.stage}{r.reps && r.reps.length ? ` · ${r.reps.join(", ")}` : ""}</span></span>
  <span className="shrink-0 font-semibold" style={{ color: T.bad, fontVariantNumeric: "tabular-nums" }}>{r.days} {r.unit === "business days" ? "bd" : "d"}</span></div>);
function AgingOppsCard({ store, scope }) {
  const rows = useMemo(() => agingOpps(store, scope), [store, scope && [...scope].join("|")]);
  return <AcctCard title="Aging opps" note={`${MGR.agingDays}+ days in the same stage (Appointment Set onward, still open) · from stage history`} rows={rows} render={acctItem} empty="No opps stuck in a stage." />;
}
function NoShowsCard({ store, scope }) {
  const rows = useMemo(() => noShowsNotRebooked(store, scope), [store, scope && [...scope].join("|")]);
  return <AcctCard title="No-shows not rebooked" note={`no new appointment on the opp within ${MGR.rebookHours} hours · last ${MGR.lookbackDays} days · credited to the setter`} rows={rows} render={acctItem} empty="Every no-show was rebooked in time." />;
}
function Accountability({ store, dir, org }) {
  const scope = repsInScope(dir, org);
  const key = scope ? [...scope].join("|") : "all";
  const pace = useMemo(() => behindPace(store, dir, scope), [store, dir, key]);
  const moves = useMemo(() => gradeMovement(store, dir, scope), [store, dir, key]);
  const backlog = useMemo(() => aripBacklog(store, scope), [store, key]);
  const contracts = useMemo(() => contractsNoReview(store, scope), [store, key]);
  const down = moves.filter((m) => m.move < 0);
  return (<div className="flex flex-col gap-3">
    <SubHead label="Accountability" note="follows the Team/Rep filter · thresholds in MGR" />
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      <AcctCard title="Behind pace this month" note={`scored comp KPIs under ${Math.round(MGR.behindPace * 100)}% of pace · biggest fix per rep`} rows={pace} empty="Everyone is at or above pace."
        render={(r) => (<div className="flex flex-col gap-0.5"><div className="flex justify-between gap-2"><span style={{ color: T.ink, fontWeight: 600 }}>{r.rep}</span><span style={{ color: T.faint }}>{r.plan} · {r.grade}</span></div>
          <span style={{ color: T.bad }}>{r.behind.join(" · ")}</span>
          {r.fix && <span style={{ color: T.sub }}>Fix: {r.fix.label}{r.fix.needPerDay > 0 ? ` · ${r.fix.needPerDay >= 10 ? Math.round(r.fix.needPerDay) : r.fix.needPerDay.toFixed(1)}/day needed` : ""}</span>}</div>)} />
      <AcctCard title="Grade movement" note="last week vs this week to date · drops listed first" rows={moves} ok={!down.length} empty="No reps on a plan in this filter."
        render={(r) => (<div className="flex justify-between gap-2"><span style={{ color: T.ink }}>{r.rep}<span style={{ color: T.faint }}> · {r.plan}</span></span>
          <span className="font-semibold shrink-0" style={{ color: r.move < 0 ? T.bad : r.move > 0 ? T.good : T.sub }}>{r.last} → {r.now}</span></div>)} />
      <AgingOppsCard store={store} scope={scope} />
      <AcctCard title="ARIP → Deal Review backlog" note={`in ARIP ${MGR.backlogBizDays}+ business days with no move to Deal Review`} rows={backlog} render={acctItem} empty="Nothing waiting in ARIP." />
      <AcctCard title="Contracts sent, no contract review" note={`sent ${MGR.contractReviewBizDays}+ business days ago (last ${MGR.lookbackDays} days) · no Contract Review on the opp since`} rows={contracts} render={acctItem} empty="Every contract sent has a review." />
      <NoShowsCard store={store} scope={scope} />
    </div>
  </div>);
}

// ───────────────────────── Year projection (YTD actual + forecast) ─────────────────────────
// Yearly view = closed revenue so far this calendar year + open pipeline forecast closing by Dec 31.
// No fixed annual target: the year is what has closed plus what is still forecast to close.
// Actual: Closed Opps YTD (Total Forecasted Revenue), close date in the current year.
// Forecast: Pipeline Forecast rows in an open stage with a close date from today through Dec 31, plus
// past-due Pre Closing deals (still expected to fund). Stale past-due listings and dead deals are left out.
// Full value, not stage-weighted. Honors Team/Rep scope; ignores the page date filter (calendar-year lens).
const YP_CLOSED = /closed|escrow|owned/i;
const YP_DEAD = /dead|lost|cancel/i;
function yearProjection(store, dir, org, today = new Date()) {
  const y = today.getFullYear();
  const t0 = new Date(y, today.getMonth(), today.getDate());
  const yEnd = new Date(y, 11, 31, 23, 59, 59);
  const closed = applyFilters(store.closed_opps || [], DATASETS.closed_opps, org, null, dir)
    .map((r) => ({ ...r, d: parseDate(r.closeDate) })).filter((r) => r.d && r.d.getFullYear() === y);
  const quarters = [0, 1, 2, 3].map((q) => {
    const rs = closed.filter((r) => Math.floor(r.d.getMonth() / 3) === q);
    return { q: q + 1, deals: rs.length, value: rs.reduce((s, r) => s + num(r.revenue), 0) };
  });
  const open = applyFilters(store.pipeline || [], DATASETS.pipeline, org, null, dir).filter((r) => {
    const st = String(r.stage || "");
    if (!st || YP_CLOSED.test(st) || YP_DEAD.test(st)) return false;
    const d = parseDate(r.closeDate);
    if (!d || d > yEnd) return false;
    return d >= t0 || /pre\s*closing/i.test(st);
  });
  const byStage = groupSum(open, (r) => String(r.stage).trim(), (r) => num(r.forecast))
    .map((s) => ({ ...s, deals: open.filter((r) => String(r.stage).trim() === s.label).length }))
    .sort((a, b) => b.value - a.value);
  const actual = quarters.reduce((s, q) => s + q.value, 0);
  const forecast = open.reduce((s, r) => s + num(r.forecast), 0);
  return { year: y, quarters, actualDeals: closed.length, actual, forecastDeals: open.length, forecast,
    projected: actual + forecast, byStage, currentQ: Math.floor(today.getMonth() / 3) + 1 };
}

function YearProjection({ store, dir, org }) {
  const p = useMemo(() => yearProjection(store, dir, org), [store, dir, org]);
  if (!(store.closed_opps || []).length && !(store.pipeline || []).length) return null;
  const total = Math.max(p.projected, 1);
  const actPct = Math.max(0, Math.min(1, p.actual / total)) * 100;
  const stat = (label, value, sub, color) => (<div className="flex flex-col gap-1" style={{ minWidth: 150 }}>
    <span className="text-[12px]" style={{ color: T.faint }}>{label}</span>
    <span className="text-[26px] font-bold leading-none tracking-tight" style={{ color: color || T.ink, fontVariantNumeric: "tabular-nums" }}>{fmt(value, "currency")}</span>
    <span className="text-[11px]" style={{ color: T.faint }}>{sub}</span></div>);
  return (<Panel title={`${p.year} projection · closed so far + forecast through Dec 31`}>
    <div className="flex flex-wrap gap-x-10 gap-y-4">
      {stat("Closed year to date", p.actual, `${p.actualDeals} deals`, T.good)}
      {stat("Forecast to close by Dec 31", p.forecast, `${p.forecastDeals} open deals · full value`, T.accent)}
      {stat(`Projected ${p.year}`, p.projected, "closed + forecast")}
    </div>
    <div className="mt-4 rounded-full overflow-hidden flex" style={{ height: 10, background: T.track }}
      role="img" aria-label={`Closed ${fmt(p.actual, "currency")} of projected ${fmt(p.projected, "currency")}`}>
      <span style={{ width: `${actPct}%`, background: T.good }} />
      <span style={{ width: `${100 - actPct}%`, background: T.accent, opacity: 0.55 }} />
    </div>
    <div className="mt-4 grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
      <div>
        <div className="text-[12px] font-semibold mb-1.5" style={{ color: T.sub }}>Closed by quarter</div>
        <table className="w-full text-[12.5px]" style={{ borderCollapse: "collapse" }}><tbody>
          {p.quarters.filter((q) => q.q <= p.currentQ).map((q) => (<tr key={q.q}>
            <td className="py-1" style={{ color: T.ink, borderBottom: `1px solid ${T.border}` }}>Q{q.q}{q.q === p.currentQ ? " (to date)" : ""}</td>
            <td className="py-1 text-right" style={{ color: T.faint, borderBottom: `1px solid ${T.border}` }}>{q.deals} deals</td>
            <td className="py-1 text-right font-semibold" style={{ color: T.ink, borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums" }}>{fmt(q.value, "currency")}</td></tr>))}
        </tbody></table>
      </div>
      <div>
        <div className="text-[12px] font-semibold mb-1.5" style={{ color: T.sub }}>Forecast by stage</div>
        {p.byStage.length ? (<table className="w-full text-[12.5px]" style={{ borderCollapse: "collapse" }}><tbody>
          {p.byStage.map((s) => (<tr key={s.label}>
            <td className="py-1" style={{ color: T.ink, borderBottom: `1px solid ${T.border}` }}>{s.label}</td>
            <td className="py-1 text-right" style={{ color: T.faint, borderBottom: `1px solid ${T.border}` }}>{s.deals} deals</td>
            <td className="py-1 text-right font-semibold" style={{ color: T.ink, borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums" }}>{fmt(s.value, "currency")}</td></tr>))}
        </tbody></table>) : <div className="text-[12.5px]" style={{ color: T.faint }}>No open deals forecast to close this year.</div>}
      </div>
    </div>
    <div className="text-[11px] mt-3" style={{ color: T.faint }}>Calendar-year view: ignores the date filter, follows Team/Rep. Forecast counts open deals at full value with a close date from today through Dec 31, plus past-due Pre Closing deals.</div>
  </Panel>);
}

// Conversion funnel: each step with its % of the prior step (same KPI results as the tiles above).
const FUNNEL_STEPS = [["leads_claimed", "Leads Claimed"], ["opps_created", "Opps Created"], ["appointments", "Appts Set"],
  ["appts_attended", "Appts Attended - Good"], ["opps_to_arip", "Opps → ARIP"], ["arip_dealreview", "Deal Review"], ["deals_closed", "Deals Closed"]];
function ConversionFunnel({ results, drillLabel }) {
  const steps = FUNNEL_STEPS.map(([id, label]) => ({ id, label, v: results[id] && !results[id].unattributable ? results[id].value : null }));
  const max = Math.max(1, ...steps.map((x) => x.v || 0));
  return (<Panel title={`Conversion funnel — ${drillLabel}`}>
    <div className="flex flex-col gap-2">
      {steps.map((x, i) => { const prev = i ? steps[i - 1].v : null; const pct = prev ? (x.v || 0) / prev : null;
        return (<div key={x.id} className="flex items-center gap-3">
          <span className="text-[12.5px] shrink-0" style={{ width: 160, color: T.sub }}>{x.label}{x.id === "appts_attended" && <ProvisionalTag title="Counts every Appointment Met until Good is defined" />}</span>
          <div className="flex-1 h-2.5 rounded-full overflow-hidden" style={{ background: T.track }}><div style={{ width: `${Math.round(((x.v || 0) / max) * 100)}%`, height: "100%", background: T.chart[i % T.chart.length] }} /></div>
          <span className="text-[13px] font-semibold text-right shrink-0" style={{ width: 64, color: T.ink, fontVariantNumeric: "tabular-nums" }}>{x.v == null ? "—" : Math.round(x.v).toLocaleString()}</span>
          <span className="text-[11.5px] text-right shrink-0" style={{ width: 72, color: T.faint, fontVariantNumeric: "tabular-nums" }}>{i === 0 ? "" : pct == null ? "—" : `${(pct * 100).toFixed(pct < 0.1 ? 1 : 0)}% of prior`}</span>
        </div>); })}
    </div>
    <div className="text-[11px] mt-3" style={{ color: T.faint }}>Each step is the same number as its tile for this scope and Period, so a step can exceed the one before it (different date axes: claims and opps by created date, appointments attended by Start, ARIP and Deal Review by stage-change date, deals by close date). Scoped to <b>{drillLabel}</b>.</div>
  </Panel>);
}
function AmAttributionPanel({ rows, drillLabel }) {
  const th = (l, left) => <th className={`py-2 px-2 ${left ? "text-left" : "text-right"}`} style={{ borderBottom: `1px solid ${T.border}` }}>{l}</th>;
  const td = (v, extra) => <td className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums", ...extra }}>{v}</td>;
  const money = (v) => (v == null ? <span style={{ color: T.faint }}>—</span> : fmt(v, "currency"));
  const maxRev = Math.max(1, ...rows.map((r) => r.rev));
  return (<Panel title={`Revenue attributed by AM — ${drillLabel}`}>
    <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
      <table className="w-full text-[13px]" style={{ borderCollapse: "collapse", minWidth: 720 }}>
        <thead><tr style={{ color: T.faint }} className="text-[11px] uppercase tracking-wide">{th("Rep", true)}{th("Opps Created")}{th("Appts Set")}{th("Closed Revenue")}{th("Deals")}{th("Rev / Deal")}{th("Rev / Appt Set")}{th("Rev / Opp Created")}</tr></thead>
        <tbody>{rows.map((r) => (<tr key={r.rep} style={{ color: T.ink }}>
          <td className="py-2 px-2" style={{ borderBottom: `1px solid ${T.border}`, fontWeight: 600, whiteSpace: "nowrap" }}>{r.rep}</td>
          {td(r.oc.toLocaleString())}{td(r.as.toLocaleString())}{td(fmt(r.rev, "currency"), { fontWeight: 700, ...(heatBg(r.rev, maxRev, false) || {}) })}
          {td(r.deals.toLocaleString(), { color: T.sub })}{td(money(r.perDeal))}{td(money(r.perAppt))}{td(money(r.perOpp))}
        </tr>))}</tbody>
      </table>
    </div>
    <div className="text-[11px] mt-3" style={{ color: T.faint }}>Each figure is the same KPI as that rep's tiles: opps and appointments by created date, closed revenue and deals by close date. A deal is credited to everyone tagged on it (AM 1, AM 2, Follow-Up), so a deal with two AMs credits both and rows don't add up to the team total. Scoped to <b>{drillLabel}</b>.</div>
  </Panel>);
}
function ExecutiveDashboard({ store, dir, org: rawOrg, range, rangeFwd, view }) {
  // Marketing & Speed-to-Lead hide Team/Rep, so they compute company-wide regardless of what was selected elsewhere.
  const org = useMemo(() => scopeOrgForView(rawOrg, view), [rawOrg, view]);
  const [txStageMetric, setTxStageMetric] = useState("arip_close"); // which stage transition the per-rep table shows
  const [txExclFlips, setTxExclFlips] = useState(false); // Transactions stage panels: pull out front/back-end + Fix & Flip
  const [txRmFront, setTxRmFront] = useState(false); // TX flow tiles: drop Purchase ~ Front-End record type
  const [txRmBack, setTxRmBack] = useState(false);   // TX flow tiles: drop Purchase ~ Back-End record type
  const [stageLens, setStageLens] = useState("close"); // merged stage panel: "close" (resolved rate) | "advance"
  const [txTimeTab, setTxTimeTab] = useState("bystage"); // merged timing panel: "bystage" | "byrep" (ARIP → Close is the first By stage row)
  const [apptTab, setApptTab] = useState("showrate"); // merged Sales appointments panel: showrate | funnel | outcomes | breakout
  const [oneOnOne, setOneOnOne] = useState(false); // "1-on-1 format" toggle: the consolidated Focus view. Off by default.
  const [txSub, setTxSub] = useState("coordination"); // Transactions view sub-tabs: coordination | dispositions
  const [mktSub, setMktSub] = useState("funnel");
  const [salesSub, setSalesSub] = useState("overview"); // Sales sub-tabs: overview | manager | compensation // Marketing view sub-tabs: funnel (lead funnel) | spend (Spend & ROI)
  const isMktView = view === "marketing";
  const isTxView = view === "transactions";
  const inDir = useMemo(() => directorySet(dir), [dir]); // directory membership gate for per-rep tables
  const orgFiltered = org.company !== "All" || org.department !== "All" || org.team !== "All" || org.role !== "All" || org.rep !== "All";
  const showVpMetrics = !orgFiltered || isVpScope(dir, org); // VP-only KPIs: company roll-up (All) + VP drilldowns; hidden for AM/Follow-Up scopes
  // "1-on-1 format" is an opt-in layout: when the toggle is on AND the scope is a VP or AM/FU team/rep, the
  // consolidated Focus section replaces the default grids. Off by default, so every scope shows the classic
  // grids/panels unless the user switches to the 1-on-1 view.
  const focusEligible = !isMktView && !isTxView && (isVpScope(dir, org) || isAmFuScope(dir, org));
  const vpDrill = oneOnOne && focusEligible && isVpScope(dir, org);
  const amFuDrill = oneOnOne && focusEligible && isAmFuScope(dir, org);
  const VP_SECTION_IDS = new Set(["appts_attended", "show_rate", "contracts_sent", "calls", "talk_time", "qcs", "pipeline_forecast", "closed_revenue"]);
  const dropVp = (id) => vpDrill && VP_SECTION_IDS.has(id);
  const showAmFuMetrics = !orgFiltered || isAmFuScope(dir, org); // AM/Follow-Up-only KPIs: company roll-up + AM/FU drilldowns; hidden for VP scopes
  const allCards = ["closed_revenue", "deals_closed", "avg_deal", "pipeline_forecast", "opps_created", "appointments", "appts_attended", "show_rate", "ip_appts_set", "ip_appts_attended", "ip_show_rate", "vp_ip_appts_attended", "virtual_appts_set", "virtual_appts_attended", "virtual_show_rate", "contract_reviews_attended", "opps_to_arip", "arip_dealreview", "arip_pullthrough", "rev_out_of_arip", "rev_to_buyer_arip", "rev_to_under_contract", "contracts_sent", "leads", "leads_claimed", "leads_deaded", "leads_call_center", "leads_texting", "leads_website", "leads_direct_mail", "leads_ppl", "reactivated_leads", "cadence_replies", "mkt_opps_created", "avg_lead_icp", "opps_deaded", "avg_icp_per_appt", "calls", "talk_time", "qcs", "live_transfers_attempted", "live_transfers_connected"];
  const cards = isTxView ? ["deals_closed", "closed_revenue", "avg_deal", "pipeline_forecast", "arip_pullthrough", "rev_out_of_arip", "rev_to_buyer_arip", "rev_to_under_contract"]
    : allCards.filter((id) => {
        if (isMktView) return KPIS[id].domain === "marketing" && id !== "cadence_replies"; // Cadence Replies lives on Marketing › Cadences
        if (KPIS[id].domain === "marketing") return false;
        if (KPIS[id].txOnly) return false; // Transactions-tab-only tiles
        if (KPIS[id].vpOnly && !showVpMetrics) return false; // VP-only metrics: shown at company level + VP scope only
        if (KPIS[id].amFuOnly && !showAmFuMetrics) return false; // AM/Follow-Up-only metrics
        return true;
      });
  const vpScopeNow = isVpScope(dir, org);
  const INDIVIDUAL_ONLY = new Set(["leads_deaded", "opps_deaded", "avg_icp_per_appt"]); // shown only with one rep selected
  const gridOk = (id) => KPIS[id] && (!KPIS[id].vpOnly || showVpMetrics) && (!KPIS[id].amFuOnly || showAmFuMetrics) && !dropVp(id) && !(KPIS[id].notForVp && vpScopeNow)
    && !(INDIVIDUAL_ONLY.has(id) && org.rep === "All");
  const salesLagging = CARD_TIERS.lagging.filter(gridOk);
  const salesLeading = CARD_TIERS.leading.filter(gridOk);
  const CALL_IDS = ["calls", "talk_time", "qcs"];
  const salesLeadingActivity = salesLeading.filter((id) => !CALL_IDS.includes(id));
  const salesLeadingCall = salesLeading.filter((id) => CALL_IDS.includes(id));
  // Rows feeding the two "revenue moved into stage" tiles. Apply the front-/back-end record-type toggles,
  // then for Buyer ARIP impute an entry for every opp that reached Under Contract WITHOUT ever logging a
  // Buyer ARIP transition (front-end purchases legitimately skip it; wholesale skips are usually stage-hygiene)
  // — the imputed row carries the opp's UC date + forecast so it lands in the same window and counts once
  // (dedupeLatest collapses any multi-UC opp). UC tile gets the plain record-type-filtered rows.
  const txStageRows = useMemo(() => {
    const uc = (store.stage_history || []).filter((r) => !(txRmFront && isFrontEndRT(r)) && !(txRmBack && isBackEndRT(r)));
    const nvById = {};
    uc.forEach((r) => { const id = r.id; if (id) (nvById[id] = nvById[id] || new Set()).add(String(r.newValue ?? "").trim()); });
    const imputed = [];
    uc.forEach((r) => { if (String(r.newValue ?? "").trim() !== "Under Contract") return; const id = r.id;
      if (id && nvById[id] && !nvById[id].has("Buyer ARIP")) imputed.push({ ...r, newValue: "Buyer ARIP", __imputed: true }); });
    return { uc, ba: uc.concat(imputed) };
  }, [store, txRmFront, txRmBack]);
  const storeFor = (id) => id === "rev_to_buyer_arip" ? { ...store, stage_history: txStageRows.ba }
    : id === "rev_to_under_contract" ? { ...store, stage_history: txStageRows.uc } : store;
  // Comp-plan KPIs take their tile targets from the calculator plans (rep = own target, team = sum of its reps,
  // overview = sum across plans); everything else keeps its Context target.
  const compTiles = useMemo(() => (isMktView || isTxView) ? null : compTileTargets(store, dir, org, rangeFwd), [store, dir, org, rangeFwd, isMktView, isTxView]);
  const pace = useMemo(() => compInProgress(range), [range]); // month in progress → "On pace for X of Y"
  const results = useMemo(() => Object.fromEntries(allCards.map((id) => {
    const kpi = KPIS[id];
    let res = computeKpi(kpi, storeFor(id), dir, org, kpi.forwardDate ? rangeFwd : range, rangeFwd);
    const ct = compTiles && COMP_TILE_KPIS.has(id) ? compTiles.totals[id] : null;
    if (ct > 0 && !res.unattributable && res.value != null) {
      const v = res.value, progress = v / ct;
      res = { ...res, target: ct, progress, variance: kpi.higherIsBetter ? progress - 1 : ct / v - 1, targetFrom: "comp",
        status: progress >= 1 ? "good" : progress >= 0.70 ? "warn" : "bad" };
    }
    if (pace && kpi.targetType === "volume" && !kpi.forwardDate && res.target > 0 && res.value != null && !res.unattributable)
      res = { ...res, pace: { value: (res.value / pace.elapsed) * pace.total, target: res.target } };
    return [id, res];
  })), [store, dir, org, range, rangeFwd, txStageRows, compTiles, pace]);
  const teamOf = (rep) => dir.byRep[String(rep ?? "").trim()]?.team || null;
  const breakouts = useMemo(() => {
    const out = {};
    const LAGGING = new Set(CARD_TIERS.lagging);
    const tRows = store.targets || [];
    const repTarget = (kpi, label) => {
      const ct = compTiles && compTiles.perRep[kpi.id] && compTiles.perRep[kpi.id][String(label).trim()];
      if (ct > 0) return ct;
      if (!kpi.targetKey) return null;
      const rows = tRows.filter((t) => t.kpiId === kpi.targetKey);
      // Prefer an explicit per-rep row; else fall back to the rep's ROLE target (the sheet keys targets by
      // role), so each rep's bar is measured against their role goal. Role rows use directory team-labels →
      // canonicalize both sides via roleFromTeam. Blank/0 rows are skipped so the "/ target" line just drops.
      const role = dir.byRep[String(label).trim()]?.role;
      let hit = rows.find((t) => t.scope === "Rep" && String(t.scopeValue).trim() === label && num(t.value));
      if (!hit && role) hit = rows.find((t) => t.scope === "Per Rep" && roleFromTeam(t.scopeValue) === role && num(t.value));
      if (!hit && role) hit = rows.find((t) => t.scope === "Role" && roleFromTeam(t.scopeValue) === role && num(t.value));
      if (!hit) return null;
      return num(hit.value) * targetScaleFactor(hit.period, kpi, rangeFwd);
    };
    cards.forEach((id) => {
      const kpi = KPIS[id], ds = DATASETS[kpi.dataset], res = results[id];
      if (!res || res.unattributable) { out[id] = null; return; }
      // Always-on custom breakout (e.g. avg talk time split by inbound channel) — not rep-based, shows at every scope.
      if (kpi.customBreakout) { const items = kpi.customBreakout(res.rows).filter((x) => x.value > 0); out[id] = items.length ? { items, custom: true } : null; return; }
      if (kpi.breakoutBy && org.rep !== "All") { // single-rep only (e.g. QC 3+/5+/10+ tiers). At team/All scope, fall through to the per-person breakout below.
        const custom = kpi.breakoutBy(res.rows).filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
        if (custom.length) { out[id] = { items: custom, custom: true }; return; }
      }
      if (ds.companyScope || !(ds.repField || ds.repFields)) { out[id] = null; return; }
      if (org.rep !== "All") { out[id] = null; return; } // single rep: the mini-bar just repeats the headline number — drop it (custom breakouts above still render)
      let primary = kpi.breakoutRep || ds.repField || (ds.repFields && ds.repFields[0]);
      if (!primary) { out[id] = null; return; }
      // When a team/role/rep is filtered and the dataset carries the role fields, break out by
      // THAT role's field so the split shows the selected team's people — VPs under a VP filter
      // (owner), AMs under an AM filter (acqManager), Follow-Up under theirs — instead of the
      // hardcoded axis. Bars are also restricted to reps actually in scope (see gate below).
      const scope = repsInScope(dir, org);
      if (orgFiltered && ds.repFields) {
        let rf = null;
        if (org.team !== "All" || org.role !== "All") rf = creditRole(org).field;
        else if (org.rep !== "All") {
          const rl = String(dir.byRep[String(org.rep).trim()]?.role || "");
          rf = /vice\s*president|\bvp\b/i.test(rl) ? "owner" : /acqu/i.test(rl) ? "acqManager" : /follow.?up/i.test(rl) ? "followUp" : null;
        }
        if (rf && ds.repFields.includes(rf)) primary = rf;
      }
      // On the unfiltered All view, EVERY rep-attributed tile gets a TEAM-sectioned breakout: reps are
      // grouped under their Context-directory team. Multi-credit datasets (repFields) credit each deal to
      // everyone who touched it — those sections overlap and don't sum to the headline (noted in-card);
      // single-credit datasets tie out, with any blank/off-roster remainder folded into one line.
      // Contract Review counts in the hero total, but a rep's bar keeps it only when the rep (Created By) is
      // a VP — every non-VP rep (AM, Follow-Up, Listing Partner, off-roster) has it dropped. No-op elsewhere.
      const crFilter = (rep, rows) => (kpi.crExcludeNonVp && !/vice\s*president|\bvp\b/i.test(String(dir.byRep[rep]?.role || ""))) ? rows.filter((r) => !isContractReview(r)) : rows;
      if (!orgFiltered) {
        const multi = !!ds.repFields;
        const FIELDS = ds.repFields || [primary]; // primary = breakoutRep || repField
        const valOf = (rows) => kpi.compute ? kpi.compute(rows) : kpi.agg(kpi.qualify ? rows.filter(kpi.qualify) : rows);
        const buckets = {}; // rep -> rows[] (dedupe roles within one row for multi-credit)
        res.rows.forEach((row) => {
          new Set(FIELDS.map((f) => String(row[f] ?? "").trim()).filter(Boolean)).forEach((r) => (buckets[r] = buckets[r] || []).push(row));
        });
        const OFF = "Off-roster / former members"; // reps not in the Context directory: de-identified + aggregated
        const grouped = {};
        const offRows = new Set(), offReps = new Set();
        Object.entries(buckets).forEach(([rep, rows]) => {
          const team = dir.byRep[rep]?.team;
          if (!team) { offReps.add(rep); rows.forEach((r) => offRows.add(r)); return; } // aggregate, don't name
          const value = valOf(crFilter(rep, rows));
          if (!(value > 0)) return;
          (grouped[team] = grouped[team] || []).push({ label: rep, value, target: repTarget(kpi, rep) });
        });
        const offArr = [...offRows];
        const offValue = offArr.length ? valOf(kpi.crExcludeNonVp ? offArr.filter((r) => !isContractReview(r)) : offArr) : 0; // off-roster = non-VP → drop CR
        if (offValue > 0) { const n = offReps.size; grouped[OFF] = [{ label: `${n} ${n === 1 ? "person" : "people"}`, value: offValue }]; }
        // Section order: alphabetical by team, Off-roster last.
        const secLabels = Object.keys(grouped).sort((a, b) => (a === OFF ? 1 : b === OFF ? -1 : a.localeCompare(b)));
        const sections = secLabels.map((label) => ({ label, items: grouped[label].sort((x, y) => y.value - x.value) }));
        // Additive single-credit metrics must tie to the headline — fold any blank-attribution remainder in.
        const additive = kpi.agg && !kpi.compute && ["number", "currency", "minutes", "duration"].includes(kpi.format);
        if (!multi && additive && !kpi.crExcludeNonVp && res.value != null) { // CR-excluded tiles: parts intentionally < hero, don't fold a fake remainder
          const shown = sections.reduce((s, sec) => s + sec.items.reduce((a, x) => a + x.value, 0), 0);
          const rem = res.value - shown;
          if (rem > 0.5) sections.push({ label: "Unassigned", items: [{ label: "No rep on record", value: rem }] });
        }
        out[id] = sections.length ? { sections, custom: false, overlapNote: multi } : null;
        return;
      }
      const groups = {};
      const inScope = (r) => scope ? scope.has(r) : !(inDir && !inDir.has(r));
      res.rows.forEach((row) => {
        if (ds.repFields) { // multi-role: credit the row to every scoped rep it touches, matching the headline's OR-match
          new Set(ds.repFields.map((f) => String(row[f] ?? "").trim()).filter(Boolean))
            .forEach((r) => { if (inScope(r)) (groups[r] = groups[r] || []).push(row); });
        } else {
          const r = String(row[primary] ?? "").trim();
          if (r && inScope(r)) (groups[r] = groups[r] || []).push(row);
        }
      });
      const items = Object.entries(groups).map(([label, rows0]) => { const rows = crFilter(label, rows0);
        return { label, value: kpi.compute ? kpi.compute(rows) : kpi.agg(kpi.qualify ? rows.filter(kpi.qualify) : rows), target: repTarget(kpi, label) }; })
        .filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
      // On the All view, additive count/sum breakouts must tie to the headline. Rows whose breakout
      // rep is blank or off-roster are dropped from the named bars above, so fold that leftover into
      // one de-identified remainder line — the parts then sum to the total.
      const additive = kpi.agg && !kpi.compute && ["number", "currency", "minutes"].includes(kpi.format);
      if (!orgFiltered && additive && res.value != null) {
        const shown = items.reduce((s, x) => s + x.value, 0);
        const rem = res.value - shown;
        if (rem > 0.5) items.push({ label: "Off-roster / unassigned", value: rem });
      }
      out[id] = items.length ? { items, custom: false } : null;
    });
    return out;
  }, [cards, results, store, range, rangeFwd, dir, inDir, orgFiltered, compTiles]);
  const sparks = useMemo(() => {
    const out = {};
    cards.forEach((id) => {
      const kpi = KPIS[id], ds = DATASETS[kpi.dataset];
      if (!kpi.agg || ds.companyScope || !ds.dateField) { out[id] = null; return; }
      const src0 = id === "rev_to_buyer_arip" ? txStageRows.ba : id === "rev_to_under_contract" ? txStageRows.uc : (store[kpi.dataset] || []);
      const rows = applyFilters(src0, ds, org, null, dir);
      const src = kpi.qualify ? rows.filter(kpi.qualify) : rows;
      const m = {}; src.forEach((r) => { const k = monthKey(r[ds.dateField]); if (k) (m[k] = m[k] || []).push(r); });
      const series = Object.entries(m).sort().map(([label, rs]) => ({ label, value: kpi.agg(rs) })).slice(-12); // trailing 12 mo, preset-independent
      out[id] = series.length >= 2 ? series : null;
    });
    return out;
  }, [cards, store, org, dir, txStageRows]);
  // Month-over-month direction from the trailing spark series (last point vs the one before).
  const trendOf = (id) => { const s = sparks[id]; if (!s || s.length < 2) return null;
    const a = s[s.length - 2].value, b = s[s.length - 1].value; return b > a ? 1 : b < a ? -1 : 0; };
  const apptFunnel = useMemo(() => {
    const scoped = applyFilters(store.appt_funnel || [], DATASETS.appt_funnel, org, null, dir); // org gate only; each leg dated separately below
    const inR = (d) => { if (!range) return true; const t = parseDate(d); return !!(t && t >= range.start && t <= range.end); };
    const hasApptDate = scoped.some((r) => r.date); // appointment Created Date present in the sync?
    // Appointment leg — dated by appointment Created Date; falls back to all-time if that column isn't synced.
    const apptRows = hasApptDate ? scoped.filter((r) => inR(r.date)) : scoped;
    const byType = {}; const opps = new Set();
    apptRows.forEach((r) => { const t = String(r.apptType || "").trim() || "(unset)"; byType[t] = (byType[t] || 0) + 1; if (r.name) opps.add(r.name); });
    // ARIP leg — dated by Arip Date.
    const aripOpps = new Set();
    scoped.forEach((r) => { if (Number(r.flag) === 1 && r.name && inR(r.aripDate)) aripOpps.add(r.name); });
    const total = apptRows.length || 1;
    const items = Object.entries(byType).map(([label, count]) => ({ label, count, pct: count / total })).sort((a, b) => b.count - a.count);
    return { appts: apptRows.length, uniqueOpps: opps.size, arips: aripOpps.size, conv: opps.size ? aripOpps.size / opps.size : 0, items, dated: hasApptDate };
  }, [store, org, range, dir]);

  const byMonth = useMemo(() => { const m = {};
    applyFilters(store.closed_opps || [], DATASETS.closed_opps, org, null, dir)
      .forEach((o) => { const k = monthKey(o.closeDate); if (k) m[k] = (m[k] || 0) + num(o.revenue); });
    return Object.entries(m).sort().map(([k, v]) => ({ label: k, value: v })).slice(-12); }, [store, org, dir]);
  const byStage = useMemo(() => { const m = {};
    const SHORT = { "Closed in Accounting Reconciliation": "Closed · Acct Recon", "Investment Committee (IC)": "Investment Cmte", "Closed Won": "Closed Won", "Buyer ARIP": "Buyer ARIP", "Pre Closing": "Pre Closing", "Deals w/ Issues": "Deals w/ Issues" };
    applyFilters(store.pipeline || [], DATASETS.pipeline, org, null, dir)
      .forEach((o) => { const s = String(o.stage || "").trim(); if (s) m[s] = (m[s] || 0) + num(o.forecast); });
    let arr = Object.entries(m).map(([label, value]) => ({ label: SHORT[label] || label, value })).sort((a, b) => b.value - a.value);
    if (arr.length > 9) { const head = arr.slice(0, 9), tail = arr.slice(9); head.push({ label: `Other (${tail.length})`, value: tail.reduce((s, x) => s + x.value, 0) }); arr = head; }
    return arr; }, [store, org, dir]);
  const byCloseMonth = useMemo(() => { const m = {};
    applyFilters(store.pipeline || [], DATASETS.pipeline, org, null, dir)
      .forEach((o) => { const k = monthKey(o.closeDate); if (k) m[k] = (m[k] || 0) + num(o.forecast); });
    return Object.entries(m).sort().map(([k, v]) => ({ label: k, value: v })).slice(-12); }, [store, org, dir]);
  const drillLabel = org.rep !== "All" ? org.rep : org.team !== "All" ? org.team : org.company !== "All" ? org.company : "All reps";
  const leaderboard = useMemo(() => {
    const scope = repsInScope(dir, org);
    const RF = DATASETS.closed_opps.repFields; // owner/VP + AM + AM2 + follow-up
    const by = {};
    results.closed_revenue.rows.forEach((o) => {
      new Set(RF.map((f) => String(o[f] ?? "").trim()).filter(Boolean)).forEach((k) => { // dedupe roles within one deal
        if (scope ? !scope.has(k) : (inDir && !inDir.has(k))) return; // scope when filtered; else directory gate
        (by[k] = by[k] || { owner: k, rev: 0, deals: 0 }); by[k].rev += num(o.revenue); by[k].deals += 1;
      });
    });
    return Object.values(by).map((x) => ({ ...x, team: dir.byRep[x.owner]?.team, avg: x.deals ? x.rev / x.deals : 0 })).sort((a, b) => b.rev - a.rev);
  }, [results.closed_revenue.rows, dir, org, inDir]);
  const scorecard = useMemo(() => {
    const oppRows  = applyFilters(store.opps_created || [], DATASETS.opps_created, ALL_ORG, range, dir);
    const callRows = applyFilters(store.calls || [],        DATASETS.calls,        ALL_ORG, range, dir);
    const apptSetRows = applyFilters(store.appointments || [], DATASETS.appointments, ALL_ORG, range, dir);            // Set → Created Date
    const apptAttRows = applyFilters(store.appointments_attended || [], DATASETS.appointments_attended, ALL_ORG, range, dir); // Attended/Show Rate → Start
    const assignedRows = applyFilters(store.opps_assigned || [], DATASETS.opps_assigned, ALL_ORG, range, dir);
    const deadedRows = applyFilters(store.opps_deaded || [], DATASETS.opps_deaded, ALL_ORG, range, dir);
    const aripRows = applyFilters(store.arip || [], DATASETS.arip, ALL_ORG, range, dir);
    const enteredRows = applyFilters(store.arip_entered || [], DATASETS.arip_entered, ALL_ORG, range, dir);
    const key = (v) => String(v ?? "").trim();
    const M = {};
    const ensure = (k) => (M[k] = M[k] || { rep: k, oppsCreated: 0, oppsAssigned: 0, oppsDeaded: 0, oppsArip: 0, aripReview: 0, minutes: 0, qcs: 0, apptsSet: 0, setMet: 0, setSched: 0, apptsAssigned: 0, attended: 0, attSched: 0 });
    oppRows.forEach((r) => { const k = key(r.createdBy); if (k) ensure(k).oppsCreated += 1; });
    assignedRows.forEach((r) => { const k = key(r.rep); if (k) ensure(k).oppsAssigned += 1; });
    deadedRows.forEach((r) => { const k = key(r.rep); if (k) ensure(k).oppsDeaded += 1; });
    enteredRows.forEach((r) => { const roles = new Set([r.owner, r.acqManager, r.acqManager2, r.followUp].map(key).filter(Boolean)); roles.forEach((k) => ensure(k).oppsArip += 1); });
    aripRows.forEach((r) => { if (String(r.newValue).trim() === "Deal Review" && Number(r.outArip) === 1) { const k = key(r.rep); if (k) ensure(k).aripReview += 1; } });
    callRows.forEach((r) => { const k = key(r.rep); if (!k) return; const e = ensure(k); e.minutes += num(r.durationMin); if (isQC(r)) e.qcs += 1; });
    apptSetRows.forEach((r) => { const s = key(r.createdBy); if (s) ensure(s).apptsSet += 1; });        // Set = created in window (all outcomes)
    apptAttRows.forEach((r) => {
      if (r.lpAssigned) return;                                                                          // LP-routed appts are pulled out of AM/VP rate
      const sched = !apptExcluded(r.outcome), att = apptAttended(r.outcome);                             // Start in window
      const s = key(r.createdBy); if (s) { const e = ensure(s); if (sched) e.setSched += 1; if (att) e.setMet += 1; }
      const a = key(r.rep);       if (a) { const e = ensure(a); e.apptsAssigned += 1; if (sched) e.attSched += 1; if (att) e.attended += 1; }
    });
    const scope = repsInScope(dir, org);
    const isVP = (role) => /vice\s*president|\bvp\b/i.test(String(role || ""));
    return Object.values(M)
      .filter((x) => scope ? scope.has(x.rep) : (!inDir || inDir.has(x.rep)))
      .map((x) => { const role = dir.byRep[x.rep]?.role, vp = isVP(role);
        const attendeePrimary = vp || (x.apptsSet === 0 && x.apptsAssigned > 0);
        const denom = attendeePrimary ? x.attSched : x.setSched, numer = attendeePrimary ? x.attended : x.setMet;
        return { ...x, team: dir.byRep[x.rep]?.team, role, vp, attendeePrimary, shownAttended: attendeePrimary ? x.attended : x.setMet, rate: denom ? numer / denom : null }; })
      .sort((a, b) => b.oppsCreated - a.oppsCreated || b.minutes - a.minutes);
  }, [store, dir, org, range, inDir]);
  const outcomeMix = useMemo(() => {
    const rows = applyFilters(store.appointments_attended || [], DATASETS.appointments_attended, org, range, dir);
    const m = {}; rows.forEach((r) => { const o = String(r.outcome || "").trim() || "(blank)"; m[o] = (m[o] || 0) + 1; });
    const total = rows.length || 1;
    return { total: rows.length, items: Object.entries(m).map(([label, count]) => ({ label, count, pct: count / total })).sort((a, b) => b.count - a.count) };
  }, [store, org, range, dir]);
  // Avg ICP of appointments SET, broken out by appointment type (Event Type) and by subject. Scoped by
  // org + period (Created Date) like the tile; only appts carrying a numeric ISA ICP count. Subjects are
  // normalized (trailing " - Name" stripped) so near-duplicates collapse into real consultation types.
  const apptIcp = useMemo(() => {
    const rows = applyFilters(store.appointments || [], DATASETS.appointments, org, range, dir)
      .filter((r) => r.icp != null && r.icp !== "" && !isNaN(Number(r.icp)));
    const grp = (keyFn) => { const m = {}; rows.forEach((r) => { const k = keyFn(r); (m[k] = m[k] || []).push(Number(r.icp)); });
      return Object.entries(m).map(([label, arr]) => ({ label, value: mean(arr), n: arr.length })).sort((a, b) => b.n - a.n); };
    const normSub = (s) => { const x = String(s ?? "").trim().replace(/\s*-\s*[^-]+$/, ""); return x || "(unspecified)"; };
    return { byType: grp((r) => String(r.eventType ?? "").trim() || "(unspecified)"),
      bySubject: grp((r) => normSub(r.subject)).slice(0, 8),
      overall: rows.length ? mean(rows.map((r) => Number(r.icp))) : null, n: rows.length };
  }, [store, org, range, dir]);
  const mktLeadsBySource  = useMemo(() => breakdown(applyFilters(store.leads || [], DATASETS.leads, org, range, dir), (r) => r.source), [store, org, range, dir]);
  const mktLeadsBySegment = useMemo(() => breakdown(applyFilters(store.leads || [], DATASETS.leads, org, range, dir), (r) => r.segment), [store, org, range, dir]);
  const mktOppsBySource   = useMemo(() => breakdown(applyFilters(store.mkt_opps || [], DATASETS.mkt_opps, org, range, dir), (r) => r.source), [store, org, range, dir]);
  const mktOppsBySegment  = useMemo(() => breakdown(applyFilters(store.mkt_opps || [], DATASETS.mkt_opps, org, range, dir), (r) => r.segment), [store, org, range, dir]);
  const apptsSegBySource = useMemo(() => breakdown(applyFilters(store.appts_seg || [], DATASETS.appts_seg, org, range, dir), (r) => r.source), [store, org, range, dir]);
  const apptsSegBySegment = useMemo(() => {
    const rows = applyFilters(store.appts_seg || [], DATASETS.appts_seg, org, range, dir);
    const order = ["Core", "Secondary", "Exploratory"]; const m = { Core: 0, Secondary: 0, Exploratory: 0 }; let blank = 0;
    rows.forEach((r) => { const s = String(r.segment || "").trim(); if (order.includes(s)) m[s] += 1; else blank += 1; });
    const named = order.reduce((a, k) => a + m[k], 0) || 1;
    return { items: order.map((k) => ({ label: k, value: m[k], pct: m[k] / named })), blank, total: rows.length };
  }, [store, org, range, dir]);
  const oppsSegPct = useMemo(() => {
    const rows = applyFilters(store.mkt_opps || [], DATASETS.mkt_opps, org, range, dir);
    const order = ["Core", "Secondary", "Exploratory"]; const m = { Core: 0, Secondary: 0, Exploratory: 0 }; let blank = 0;
    rows.forEach((r) => { const s = String(r.segment || "").trim(); if (order.includes(s)) m[s] += 1; else blank += 1; });
    const named = order.reduce((a, k) => a + m[k], 0) || 1;
    return { items: order.map((k) => ({ label: k, value: m[k], pct: m[k] / named })), blank, total: rows.length };
  }, [store, org, range, dir]);
  // Lead-conversion by lead source and by marketing segmentation. Period ratios (count-in-period ÷
  // leads-in-period), each leg on its own date axis: leads by Create Date, opps (mkt_opps) & appts
  // (appts_seg) by Created Date, ARIP by Edit Date. Denominator = leads bucketed by their own source/
  // segment. ARIP carries neither field, so each unique ARIP opp is attributed via an Opportunity-ID →
  // source/segment map unioned across the opp-keyed tabs that do (mkt_opps, arip_out) — same join the ICP
  // funnel uses. Coverage (share of ARIP opps that resolved a source/segment) is surfaced in the panels.
  // Opportunity ID → source / segment, unioned across the opp-keyed tabs that carry them (arip_entered
  // has neither), first non-blank wins — same join the ICP funnel uses. Depends only on the loaded store,
  // so it's built once and reused; Team/Period changes below don't rebuild it.
  const mktOppMaps = useMemo(() => {
    const srcById = new Map(), segById = new Map();
    const addMap = (rows) => (rows || []).forEach((r) => { const id = String(r.id ?? "").trim(); if (!id) return;
      const sv = String(r.source ?? "").trim(); if (sv && !srcById.has(id)) srcById.set(id, sv);
      const gv = String(r.segment ?? "").trim(); if (gv && !segById.has(id)) segById.set(id, gv); });
    addMap(store.mkt_opps); addMap(store.arip_out);
    return { srcById, segById };
  }, [store]);
  const mktConversion = useMemo(() => {
    const f = (rows, ds) => applyFilters(rows || [], ds, org, range, dir);
    const leadRows = f(store.leads, DATASETS.leads);
    const oppRows  = f(store.mkt_opps, DATASETS.mkt_opps);
    const apptRows = f(store.appts_seg, DATASETS.appts_seg);
    const aripRows = f(store.arip_entered, DATASETS.arip_entered); // dedupeInPeriod → unique opps in window
    const { srcById, segById } = mktOppMaps;
    const cnt = (rows, keyOf) => { const m = {}; rows.forEach((r) => { const k = keyOf(r); if (k) m[k] = (m[k] || 0) + 1; }); return m; };
    const build = (keyOf, aripMap, fixedKeys, sortByLeads) => {
      const L = cnt(leadRows, keyOf), O = cnt(oppRows, keyOf), A = cnt(apptRows, keyOf);
      const R = {}; let arMapped = 0;
      aripRows.forEach((o) => { const k = aripMap.get(String(o.id ?? "").trim()); if (k) { R[k] = (R[k] || 0) + 1; arMapped++; } });
      let keys = fixedKeys || [...new Set([...Object.keys(L), ...Object.keys(O), ...Object.keys(A), ...Object.keys(R)])];
      if (sortByLeads) keys = keys.filter((k) => L[k] || O[k] || A[k] || R[k]).sort((a, b) => (L[b] || 0) - (L[a] || 0) || (O[b] || 0) - (O[a] || 0));
      const mk = (k, leads, opps, appts, arips) => ({ key: k, leads, opps, appts, arips,
        toOpp: leads ? opps / leads : null, toAppt: leads ? appts / leads : null, toArip: leads ? arips / leads : null });
      const rows = keys.map((k) => mk(k, L[k] || 0, O[k] || 0, A[k] || 0, R[k] || 0));
      const sum = (arr, g) => arr.reduce((s, x) => s + g(x), 0);
      const total = mk("All", sum(rows, (x) => x.leads), sum(rows, (x) => x.opps), sum(rows, (x) => x.appts), sum(rows, (x) => x.arips));
      return { rows, total, aripCoverage: aripRows.length ? arMapped / aripRows.length : null };
    };
    const SEG = ["Core", "Secondary", "Exploratory"];
    const srcKey = (r) => String(r.source ?? "").trim();
    const segKey = (r) => { const s = String(r.segment ?? "").trim(); return SEG.includes(s) ? s : ""; };
    // ARIP id→segment map, restricted to the three canonical segments (mirrors how leads/opps segment views drop others)
    const segAripMap = new Map(); segById.forEach((v, id) => { if (SEG.includes(v)) segAripMap.set(id, v); });
    return { bySource: build(srcKey, srcById, null, true), bySegment: build(segKey, segAripMap, SEG, false) };
  }, [store, org, range, dir, mktOppMaps]);
  const inClose = (d) => { if (!range) return true; const t = parseDate(d); return !!(t && t >= range.start && t <= range.end); };
  const inCloseFwd = (d) => { if (!rangeFwd) return true; const t = parseDate(d); return !!(t && t >= rangeFwd.start && t <= rangeFwd.end); };
  const txByType = useMemo(() => {
    const rows = applyFilters(store.pipeline || [], DATASETS.pipeline, org, null, dir).filter((o) => inCloseFwd(o.closeDate));
    const m = {};
    rows.forEach((o) => { const t = String(o.txType || "").trim() || "(unset)"; const closed = /closed|escrow|owned/i.test(String(o.stage || ""));
      const e = m[t] = m[t] || { type: t, deals: 0, forecast: 0, net: 0, closed: 0, open: 0 };
      e.deals += 1; e.forecast += num(o.forecast); e.net += num(o.netRev); closed ? e.closed++ : e.open++; });
    const arr = Object.values(m).sort((a, b) => b.forecast - a.forecast);
    const totDeals = arr.reduce((s, x) => s + x.deals, 0) || 1, totFc = arr.reduce((s, x) => s + x.forecast, 0) || 1, totNet = arr.reduce((s, x) => s + x.net, 0);
    return { rows: arr.map((x) => ({ ...x, avg: x.deals ? x.forecast / x.deals : 0, pctDeals: x.deals / totDeals, pctFc: x.forecast / totFc })),
      totals: { deals: totDeals, forecast: totFc, net: totNet, avg: totFc / totDeals } };
  }, [store, org, rangeFwd, dir]);
  // Opportunity ID → Record Type, from Stage History (used when the duration report has no record type column).
  const txRtById = useMemo(() => { const m = new Map();
    (store.stage_history || []).forEach((r) => { const id = String(r.id ?? "").trim(); if (id && r.recordType && !m.has(id)) m.set(id, String(r.recordType).trim()); });
    return m; }, [store]);
  // Median duration for every TX_STAGE_DURATIONS transition × transaction type, over deals that CLOSED in
  // the selected period. Each cell is computed only over rows where both endpoint dates are present, so a
  // deal contributes to one transition and not another depending on which stage dates it has. Transitions
  // with no data anywhere in scope are dropped so the table stays tight.
  const txStageMatrix = useMemo(() => {
    const scoped = applyFilters(store.tx_duration || [], DATASETS.tx_duration, org, null, dir).map(txImputeStages); // org gate only, no period
    const rows = scoped.filter((r) => inClose(r.closeDate)); // period-filtered — drives values/counts
    // Columns = Transaction Type × Record Type, from every combo this scope has (period-independent), so a
    // combo with no closes in the selected period still shows its column (all "—") instead of disappearing.
    const { types, keyOf } = txSegments(scoped, txRtById);
    const cell = (subset, m) => { const vals = subset.map((r) => daysBetween(r[m.from], r[m.to])).filter((n) => n != null);
      return { median: vals.length ? median(vals) : null, avg: vals.length ? mean(vals) : null, n: vals.length }; };
    const byType = {}; types.forEach((t) => { byType[t.key] = rows.filter((r) => keyOf(r) === t.key); });
    const metrics = TX_STAGE_DURATIONS.map((m) => ({ ...m, all: cell(rows, m),
      cells: Object.fromEntries(types.map((t) => [t.key, cell(byType[t.key], m)])) })).filter((m) => m.all.n > 0);
    return { types, metrics, total: rows.length, ucImputed: rows.filter((r) => r.__ucImputed).length, baImputed: rows.filter((r) => r.__baImputed).length };
  }, [store, org, range, dir, txRtById]);
  // Same stage-transition durations, but broken out per rep × transaction type for every transition, so the
  // Transactions view can show a cross-rep comparison for one transition at a time (picker-driven). A deal is
  // credited to every rep who touched it (owner/VP, AM, AM2, follow-up) — matching the leaderboard/scorecard —
  // so a rep's median is over the deals they were on. Reps restricted to the current directory scope.
  const txStageByRep = useMemo(() => {
    const scoped = applyFilters(store.tx_duration || [], DATASETS.tx_duration, org, null, dir).map(txImputeStages);
    const rows = scoped.filter((r) => inClose(r.closeDate));
    const { types, keyOf } = txSegments(scoped, txRtById);
    const RF = DATASETS.tx_duration.repFields; // owner/VP + AM + AM2 + follow-up
    const scope = repsInScope(dir, org);
    const inScopeRep = (r) => scope ? scope.has(r) : (!inDir || inDir.has(r));
    const perRep = {}; // rep -> rows[] (multi-credit; dedupe roles within a deal)
    rows.forEach((row) => { new Set(RF.map((f) => String(row[f] ?? "").trim()).filter(Boolean))
      .forEach((rep) => { if (inScopeRep(rep)) (perRep[rep] = perRep[rep] || []).push(row); }); });
    const cell = (subset, m) => { const vals = subset.map((r) => daysBetween(r[m.from], r[m.to])).filter((n) => n != null);
      return { median: vals.length ? median(vals) : null, avg: vals.length ? mean(vals) : null, n: vals.length }; };
    const byTransition = {};
    TX_STAGE_DURATIONS.forEach((m) => {
      byTransition[m.id] = Object.entries(perRep).map(([rep, rs]) => ({ rep, role: dir.byRep[rep]?.role,
        all: cell(rs, m), cells: Object.fromEntries(types.map((t) => [t.key, cell(rs.filter((r) => keyOf(r) === t.key), m)])) }))
        .filter((x) => x.all.n > 0).sort((a, b) => (a.all.median ?? 1e9) - (b.all.median ?? 1e9) || b.all.n - a.all.n);
    });
    return { types, byTransition, total: rows.length };
  }, [store, org, range, dir, inDir, txRtById]);
  // Stage conversion / probability — Report A (resolved close rate), Report B (adjacent advance %), and the
  // per-VP close-rate matrix. All anchored on first entry into a stage within the selected period; org/rep/dir
  // scoping is applied at load (range=null) and the period window is applied on the entry date inside the engine.
  const stageConv = useMemo(() => {
    const all = applyFilters(store.stage_history || [], DATASETS.stage_history, org, null, dir);
    const rows = txExclFlips ? all.filter((r) => !isExcludedRecord(r)) : all;
    const closedSet = new Set((store.closed_opps || []).map((r) => String(r.id ?? "").trim()).filter(Boolean)); // deals your Closed Opps report confirms as closed
    const agg = stageOppAgg(rows, closedSet);
    return { A: stageReportA(agg, range), B: stageReportB(agg, range), byVP: stageReportByVP(agg, range, dir), opps: agg.size };
  }, [store, org, range, dir, txExclFlips]);
  // Period movement (stage flow) — entries/exits and advance/revert/dead by core stage, keyed on transition
  // date so it reads cleanly on any window (even This Month), unlike the maturity-bound cohort close rates.
  const stageFlowData = useMemo(() => {
    const all = applyFilters(store.stage_history || [], DATASETS.stage_history, org, null, dir);
    const rows = txExclFlips ? all.filter((r) => !isExcludedRecord(r)) : all;
    return stageFlow(rows, range);
  }, [store, org, range, dir, txExclFlips]);
  // Total forecasted revenue of deals that moved to Under Contract in the period. Under-Contract entries come
  // from the stage-history (skip toggle respected); forecast $ is joined by Opportunity Name from the pipeline
  // forecast tab, falling back to closed-opp forecast. Deals not present in either forecast source contribute $0.
  const ucForecast = useMemo(() => {
    // Same source + logic as the "Forecasted Rev → Under Contract" tile: stage-history rows whose New Value
    // is Under Contract, dated by Edit Date within the window, deduped to the latest entry per opp, summing
    // the Total Forecasted Revenue column. (This panel additionally respects the front-end toggle, so at
    // "Exclude front-end" it can read below the tile, which always shows all record types.)
    const all = applyFilters(store.stage_history || [], DATASETS.stage_history, org, null, dir);
    const rows = (txExclFlips ? all.filter((r) => !isExcludedRecord(r)) : all)
      .filter((r) => String(r.newValue ?? "").trim() === "Under Contract");
    const inR = (d) => { if (!range) return true; const t = parseDate(d); return !!(t && t >= range.start && t <= range.end); };
    const dd = dedupeLatest(rows.filter((r) => inR(r.date)), "id", "date");
    return { total: dd.reduce((s, r) => s + num(r.forecast), 0), n: dd.length };
  }, [store, org, range, dir, txExclFlips]);
  // Revenue attributed to each VP, two ways: per assigned opp and per appointment. All from already-loaded
  // datasets. Opps assigned + closed revenue carry Opportunity Owner (the VP) directly; appointments are
  // attributed to a VP by joining the appt's Opportunity Name to that opp's owner (name→owner map built from
  // the full stage-history, ~99% match). Each source is date-filtered on its own date within the selected range.
  const vpAttribution = useMemo(() => {
    const isVP = (n) => /president|vp\b/i.test(dir?.byRep?.[n]?.role || "");
    const inR = (d) => { if (!range) return true; const t = parseDate(d); return !!(t && t >= range.start && t <= range.end); };
    const name2owner = {};
    [store.opps_created, store.pipeline, store.closed_opps, store.arip_entered, store.stage_history].forEach((dsRows) => {
      (dsRows || []).forEach((r) => { const nm = String(r.name ?? "").trim(), ow = String(r.owner ?? "").trim(); if (nm && ow && !(nm in name2owner)) name2owner[nm] = ow; });
    });
    const oppsAssigned = {}, seen = {};
    (store.opps_assigned || []).forEach((r) => { const ow = String(r.owner ?? "").trim(); if (!isVP(ow) || !inR(r.date)) return;
      const k = ow + "|" + r.id; if (r.id && seen[k]) return; if (r.id) seen[k] = 1; oppsAssigned[ow] = (oppsAssigned[ow] || 0) + 1; });
    const rev = {}, deals = {};
    (store.closed_opps || []).forEach((r) => { const ow = String(r.owner ?? "").trim(); if (!isVP(ow) || !inR(r.closeDate)) return;
      rev[ow] = (rev[ow] || 0) + num(r.revenue); deals[ow] = (deals[ow] || 0) + 1; });
    const apptN = {};
    (store.appointments || []).forEach((r) => { const ow = name2owner[String(r.name ?? "").trim()]; if (ow && isVP(ow) && inR(r.date)) apptN[ow] = (apptN[ow] || 0) + 1; });
    const vps = [...new Set([...Object.keys(oppsAssigned), ...Object.keys(rev), ...Object.keys(apptN)])].filter(isVP);
    return vps.map((vp) => ({ vp, oppsAssigned: oppsAssigned[vp] || 0, appts: apptN[vp] || 0, rev: rev[vp] || 0, deals: deals[vp] || 0,
      revPerAppt: apptN[vp] ? (rev[vp] || 0) / apptN[vp] : null, revPerAssigned: oppsAssigned[vp] ? (rev[vp] || 0) / oppsAssigned[vp] : null }))
      .sort((a, b) => b.rev - a.rev);
  }, [store, range, dir]);
  // Which Sales view this is: overview (Team = All, Rep = All), a team view (Rep = All) or one rep.
  const teamRole = org.team !== "All" && org.rep === "All" ? roleFromTeam(org.team) : null;
  const repRole = org.rep !== "All" ? String(dir.byRep[String(org.rep).trim()]?.role || "") : "";
  const fusView = /follow.?up/i.test(teamRole || "") || /follow.?up/i.test(repRole);
  // Revenue attributed windows: by VP on the Vice Presidents team view (or one VP's own row); by AM on the
  // Acquisition Managers team view (or one AM / Follow-Up Specialist's own row).
  const attrVps = useMemo(() => {
    if (isMktView || isTxView) return null;
    if (teamRole === "Vice President") { const sc = repsInScope(dir, org); return vpAttribution.filter((v) => !sc || sc.has(v.vp)); }
    if (org.rep !== "All" && isVpRole(repRole)) { const me = String(org.rep).trim();
      return [vpAttribution.find((v) => v.vp === me) || { vp: me, oppsAssigned: 0, appts: 0, rev: 0, deals: 0, revPerAppt: null, revPerAssigned: null }]; }
    return null;
  }, [vpAttribution, teamRole, repRole, org, dir, isMktView, isTxView]);
  const attrAms = useMemo(() => {
    if (isMktView || isTxView) return null;
    let reps = null;
    if (teamRole === "Acquisition Manager") reps = [...(repsInScope(dir, org) || [])].filter((r) => /acqu/i.test(String(dir.byRep[r]?.role || "")));
    else if (org.rep !== "All" && /acqu|follow.?up/i.test(repRole)) reps = [String(org.rep).trim()];
    if (!reps) return null;
    return reps.map((rep) => { const o = { ...ALL_ORG, rep }; const v = (id) => computeKpi(KPIS[id], store, dir, o, range, range).value || 0;
      const oc = v("opps_created"), as = v("appointments"), rev = v("closed_revenue"), deals = v("deals_closed");
      return { rep, oc, as, rev, deals, perDeal: deals ? rev / deals : null, perAppt: as ? rev / as : null, perOpp: oc ? rev / oc : null }; })
      .sort((a, b) => b.rev - a.rev);
  }, [store, dir, org, range, teamRole, repRole, isMktView, isTxView]);
  // AM / VP / FUS of the Month and Week, appended to the summary row on the overview and the team views.
  const awards = useMemo(() => {
    if (isMktView || isTxView) return [];
    const plan = !orgFiltered ? [["am", "AM", "month"], ["vp", "VP", "month"]]
      : teamRole === "Acquisition Manager" ? [["am", "AM", "month"], ["am", "AM", "week"]]
      : teamRole === "Vice President" ? [["vp", "VP", "month"], ["vp", "VP", "week"]]
      : teamRole === "Follow-Up Specialist" ? [["fus", "FUS", "month"], ["fus", "FUS", "week"]] : [];
    if (!plan.length) return [];
    const ar = compAwardRanges(range); const scope = orgFiltered ? repsInScope(dir, org) : null;
    return plan.map(([pk, short, per]) => {
      const best = compLeader(store, dir, pk, per === "month" ? ar.month : ar.week, scope);
      const live = per === "month" ? ar.monthLive : ar.weekLive;
      return { label: `${short} of the ${per === "month" ? "Month" : "Week"}`, text: best ? best.rep : "—", provisional: pk === "vp",
        sub: best ? `${Math.round(best.score * 100)}% ${pk === "vp" ? "avg of target" : "comp score"}${live ? " · leading" : ""}` : "no scores yet" };
    });
  }, [store, dir, org, range, orgFiltered, teamRole, isMktView, isTxView]);
  const isClosedStage = (s) => /closed|escrow|owned/i.test(String(s || ""));
  const chGoals = useMemo(() => (isMktView ? channelGoals(store, range, rangeFwd) : null), [store, range, rangeFwd, isMktView]);
  const mktLt = useMemo(() => (isMktView ? liveTransfers(store, range, rangeFwd) : null), [store, range, rangeFwd, isMktView]);
  const mktReact = useMemo(() => (isMktView ? reactByChannel(store, range, rangeFwd, true) : null), [store, range, rangeFwd, isMktView]);
  const mktCadence = useMemo(() => (isMktView ? cadenceReplies(store, range, rangeFwd) : null), [store, range, rangeFwd, isMktView]);
  const mktCopyIcp = useMemo(() => (isMktView ? cadenceCopyIcp(store, range) : null), [store, range, isMktView]);
  const mktSends = useMemo(() => (isMktView ? cadenceSends(store, range) : null), [store, range, isMktView]);
  const mktEmail = useMemo(() => (isMktView ? emailChannels(store, range, rangeFwd) : null), [store, range, rangeFwd, isMktView]);
  const mktEmailTrack = useMemo(() => (isMktView ? emailTracking(store, range) : null), [store, range, isMktView]);
  const mktMM = useMemo(() => (isMktView ? massMailerEmail(store, range) : null), [store, range, isMktView]);
  const mktPpl = useMemo(() => (isMktView ? pplSpend(store, range, rangeFwd) : null), [store, range, rangeFwd, isMktView]);
  const mktGsc = useMemo(() => (isMktView ? gscSearch(store, range) : null), [store, range, isMktView]);
  const mktSeoPpc = useMemo(() => (isMktView ? seoPpcTargets(store, range, rangeFwd) : null), [store, range, rangeFwd, isMktView]);
  const chPeriod = range ? (() => { const f = (d) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" }); const e = rangeFwd && rangeFwd.end > range.end ? rangeFwd.end : range.end;
    return `${f(range.start)} – ${f(e)}`; })() : "all time";
  const mktPipeByChannel = useMemo(() => groupSum(applyFilters(store.pipeline || [], DATASETS.pipeline, org, null, dir).filter((o) => !isClosedStage(o.stage) && inCloseFwd(o.closeDate)),
    (r) => String(r.source || "").trim() || "(unset)", (r) => num(r.forecast)).sort((a, b) => b.value - a.value), [store, org, rangeFwd, dir]);
  const mktClosedByChannel = useMemo(() => groupSum(applyFilters(store.pipeline || [], DATASETS.pipeline, org, null, dir).filter((o) => isClosedStage(o.stage) && inClose(o.closeDate)),
    (r) => String(r.source || "").trim() || "(unset)", (r) => num(r.forecast)).sort((a, b) => b.value - a.value), [store, org, range, dir]);
  // ICP score → funnel-stage matrix (Marketing). ISA ICP isn't on stage_history, so join it from opps_created
  // by Opportunity ID, stamp onto each opp in the stage aggregation, then bucket by score. Company-wide (org
  // is already stripped to company scope on the Marketing view); the period is applied per stage inside the engine.
  const icpFunnel = useMemo(() => {
    const rows = applyFilters(store.stage_history || [], DATASETS.stage_history, org, null, dir);
    const closedSet = new Set((store.closed_opps || []).map((r) => String(r.id ?? "").trim()).filter(Boolean));
    const closeById = new Map();
    (store.closed_opps || []).forEach((r) => { const id = String(r.id ?? "").trim(); if (id && !closeById.has(id)) closeById.set(id, r); });
    // ISA ICP lookup, unioned across every opp-keyed tab that already carries it (first non-blank per
    // Opportunity ID), so a long-cycle opp missing from opps_created still gets its score instead of landing
    // in Unscored. Same join key, no duplicated columns anywhere. Note mkt_opps stores ISA ICP under its own
    // field (isaIcp) — its `icp` is Total ICP Score, a different scale — so read isaIcp there.
    const icpById = new Map();
    const addIcp = (rows, field) => (rows || []).forEach((r) => { const id = String(r.id ?? "").trim(); const v = r[field];
      if (id && !icpById.has(id) && v != null && String(v).trim() !== "") icpById.set(id, v); });
    addIcp(store.opps_created, "icp");
    addIcp(store.arip_entered, "icp");
    addIcp(store.arip_out, "icp");
    addIcp(store.mkt_opps, "isaIcp");
    const agg = stageOppAgg(rows, closedSet);
    agg.forEach((o, id) => { o.icp = icpById.get(id); });
    return icpScoreFunnel(agg, range, closeById);
  }, [store, org, range, dir]);

  if (view === "underwriting") return <UnderwritingView store={store} range={range} dir={dir} org={org} />;
  if (view === "speedtolead") return <SpeedToLeadView store={store} range={range} dir={dir} />;
  const lpName = lpScopeName(dir, org); // single Listing Partner selected → swap to their card set
  if (lpName) return <ListingPartnerView store={store} dir={dir} range={range} lp={lpName} />;

  const txSubToggle = isTxView ? (
    <div className="inline-flex rounded-xl p-0.5 self-start" style={{ background: T.track }}>
      {[["coordination", "Coordination"], ["dispositions", "Dispositions"], ["fieldops", "Field Operations"]].map(([v, l]) => (
        <button key={v} onClick={() => setTxSub(v)} className="text-[13px] font-medium px-3 py-1.5 rounded-md transition-colors whitespace-nowrap"
          style={{ background: txSub === v ? T.card : "transparent", color: txSub === v ? T.ink : T.sub, boxShadow: txSub === v ? "0 1px 2px rgba(0,0,0,0.06)" : "none" }}>{l}</button>))}
    </div>) : null;

  const mktSubToggle = isMktView ? (
    <div className="inline-flex rounded-xl p-0.5 self-start" style={{ background: T.track }}>
      {[["funnel", "Lead Funnel"], ["cadences", "Cadences"], ["email", "Email"], ["spend", "Spend & ROI"]].map(([v, l]) => (
        <button key={v} onClick={() => setMktSub(v)} className="text-[13px] font-medium px-3 py-1.5 rounded-md transition-colors whitespace-nowrap"
          style={{ background: mktSub === v ? T.card : "transparent", color: mktSub === v ? T.ink : T.sub, boxShadow: mktSub === v ? "0 1px 2px rgba(0,0,0,0.06)" : "none" }}>{l}</button>))}
    </div>) : null;

  if (isMktView && mktSub === "cadences") return (
    <div className="flex flex-col gap-5">{mktSubToggle}
      <SummaryStrip items={[
        { label: "Cadence replies", value: results.cadence_replies ? results.cadence_replies.value : null, format: "number", trend: trendOf("cadence_replies") },
        ...(mktSends && mktSends.avail && mktSends.avail.loaded ? [
          { label: "Leads available to text", value: mktSends.avail.leads, format: "number" },
          { label: "Opps available to text", value: mktSends.avail.opps, format: "number" }] : []),
        ...(mktSends && mktSends.loaded ? [
          { label: "Texts to leads", value: mktSends.leads.texts, format: "number" },
          { label: "Texts to opps", value: mktSends.opps.texts, format: "number" }] : [])]} />
      {mktSends && (mktSends.loaded || mktSends.avail.loaded) && <CadenceTextsPanel s={mktSends} label={drillLabel} />}
      {mktCadence && mktCadence.loaded && (() => { const c = mktCadence, tot = (a) => a.reduce((s, x) => s + x.count, 0) || 1;
        const lines = c.byLine.map((x) => ({ ...x, pct: x.count / tot(c.byLine) }));
        const who = [{ label: "Leads & contacts", count: c.leads.all }, { label: "Opportunities", count: c.opps.all }, { label: "Not linked to a record", count: c.unlinked }];
        const whoT = tot(who);
        return (<div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <Panel title={`Cadence replies by line — ${drillLabel}`}>{lines.length ? <Bars items={lines} tint={T.chart[2]} /> : <div className="text-[13px] py-4 text-center" style={{ color: T.sub }}>No cadence replies in this period.</div>}
            <div className="text-[11px] mt-3" style={{ color: T.faint }}>Unique leads, contacts and opps that called or texted each cadence line (unlinked replies count once each).</div></Panel>
          <Panel title={`Who replied to cadences — ${drillLabel}`}><Bars items={who.map((x) => ({ ...x, pct: x.count / whoT }))} tint={T.chart[3]} />
            <div className="text-[11px] mt-3" style={{ color: T.faint }}>Opportunity = What ID on an opp; lead / contact = Who ID only; not linked = neither. {c.events.toLocaleString()} incoming calls and texts in the period.</div></Panel>
        </div>); })()}
      {mktCopyIcp && mktCopyIcp.loaded && <CopyIcpPanel d={mktCopyIcp} label={drillLabel} />}
      {mktCadence && mktCadence.loaded && <CadenceRepliesList c={mktCadence} label={drillLabel} />}
      {!(mktSends && (mktSends.loaded || mktSends.avail.loaded)) && !(mktCadence && mktCadence.loaded) && <Panel title="Cadences"><div className="text-[13px] py-4 text-center" style={{ color: T.sub }}>No cadence data loaded yet.</div></Panel>}
      <div className="text-[11px]" style={{ color: T.faint }}>Cadence goals (Cadences Leads / Cadence Opps rows) stay in Lead Funnel › Channel goals.</div>
    </div>);

  if (isMktView && mktSub === "email") return (
    <div className="flex flex-col gap-5">{mktSubToggle}<EmailTab mm={mktMM} email={mktEmail} track={mktEmailTrack} label={drillLabel} /></div>);

  if (isMktView && mktSub === "spend") return (
    <div className="flex flex-col gap-5">{mktSubToggle}<MarketingEfficiency store={store} range={range} rangeFwd={rangeFwd} /></div>);

  if (isTxView && txSub === "dispositions") return (
    <div className="flex flex-col gap-5">{txSubToggle}<DispositionsView store={store} range={range} dir={dir} /></div>);

  if (isTxView && txSub === "fieldops") return (
    <div className="flex flex-col gap-5">{txSubToggle}<ComingSoon title="Field Operations" note="Field Operations KPIs are coming soon — the sub-tab is scaffolded and will fill in once its metrics and data source are defined." /></div>);

  const salesSubToggle = (
    <div className="inline-flex rounded-xl p-0.5 self-start" style={{ background: T.track }}>
      {[["overview", "Overview"], ["compensation", "Compensation"], ["manager", "Manager"], ["tier1", "Tier One"]].map(([v, l]) => (
        <button key={v} onClick={() => setSalesSub(v)} className="text-[13px] font-medium px-3 py-1.5 rounded-md transition-colors whitespace-nowrap"
          style={{ background: salesSub === v ? T.card : "transparent", color: salesSub === v ? T.ink : T.sub, boxShadow: salesSub === v ? "0 1px 2px rgba(0,0,0,0.06)" : "none" }}>{l}</button>))}
    </div>);
  if (!isTxView && !isMktView && salesSub === "manager") return (
    <div className="flex flex-col gap-5">{salesSubToggle}<PasscodeGate><ManagerAudit store={store} dir={dir} org={org} /></PasscodeGate></div>);
  if (!isTxView && !isMktView && salesSub === "tier1") return (
    <div className="flex flex-col gap-5">{salesSubToggle}<TierOneView store={store} range={range} /></div>);
  if (!isTxView && !isMktView && salesSub === "compensation") return (
    <div className="flex flex-col gap-5">{salesSubToggle}<CompensationView store={store} dir={dir} org={org} range={range} /></div>);

  return (<div className="flex flex-col gap-5">
    {txSubToggle}{mktSubToggle}{(!isTxView && !isMktView) ? salesSubToggle : null}
    {(!isTxView && !isMktView) ? (<>
      {focusEligible && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] font-medium uppercase" style={{ color: T.faint, letterSpacing: "0.05em" }}>Format</span>
          <div className="inline-flex rounded-lg p-0.5" style={{ background: T.track, border: `1px solid ${T.border}` }}>
            {[["default", "Default"], ["one", "1-on-1 format"]].map(([v, l]) => {
              const on = (v === "one") === oneOnOne;
              return (<button key={v} onClick={() => setOneOnOne(v === "one")} className="lh-tab rounded-md text-[12px] font-semibold" style={{ padding: "4px 12px", background: on ? T.accentSoft : "transparent", color: on ? T.accent : T.sub }}>{l}</button>);
            })}
          </div>
          {oneOnOne && <span className="text-[11px]" style={{ color: T.faint }}>consolidated one-on-one review · classic grids hidden</span>}
        </div>)}
      <YearProjection store={store} dir={dir} org={org} />
      {vpDrill && <VpFocus store={store} dir={dir} org={org} range={range} rangeFwd={rangeFwd} drillLabel={drillLabel} results={results} />}
      {amFuDrill && <AmFuFocus store={store} dir={dir} org={org} range={range} rangeFwd={rangeFwd} drillLabel={drillLabel} results={results} />}
      {!vpDrill && !amFuDrill && <SummaryStrip items={[...["closed_revenue", "pipeline_forecast", "deals_closed", "show_rate"].map((id) => ({
        label: KPIS[id].label, value: results[id] && results[id].value, format: KPIS[id].format, trend: trendOf(id) })), ...awards]} />}
      {!vpDrill && !amFuDrill && (<>
      <SubHead label="Lagging indicators" note="results — what the team is ultimately measured on" />
      <CardGrid big ids={salesLagging} results={results} breakouts={breakouts} sparks={sparks} />
      <SubHead label="Leading indicators" note="activities that drive those results" />
      <CardGrid ids={salesLeadingActivity} results={results} breakouts={breakouts} sparks={sparks} />
      {salesLeadingCall.length > 0 && (<>
        <SubHead label="Call activity" note="talk time & quality conversations" />
        <CardGrid ids={salesLeadingCall} results={results} breakouts={breakouts} sparks={sparks} />
      </>)}
      {!vpScopeNow && <ConversionFunnel results={results} drillLabel={drillLabel} />}
      </>)}
      {!oneOnOne && attrVps && attrVps.length > 0 && (() => {
        const vpAttribution = attrVps;
        const maxRev = Math.max(1, ...vpAttribution.map((v) => v.rev));
        const maxRPA = Math.max(1, ...vpAttribution.map((v) => v.revPerAppt || 0));
        const maxRAO = Math.max(1, ...vpAttribution.map((v) => v.revPerAssigned || 0));
        return (
          <Panel title={`Revenue attributed by VP — ${drillLabel}`}>
            <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
              <table className="w-full text-[13px]" style={{ borderCollapse: "collapse", minWidth: 680 }}>
                <thead><tr style={{ color: T.faint }} className="text-[11px] uppercase tracking-wide">
                  <th className="py-2 px-2 text-left" style={{ borderBottom: `1px solid ${T.border}` }}>VP</th>
                  <th className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}` }}>Opps Assigned</th>
                  <th className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}` }}>Appointments</th>
                  <th className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}` }}>Closed Revenue</th>
                  <th className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}` }}>Deals</th>
                  <th className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}` }}>Rev / Appt</th>
                  <th className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}` }}>Rev / Assigned Opp</th>
                </tr></thead>
                <tbody>{vpAttribution.map((v) => (
                  <tr key={v.vp} style={{ color: T.ink }}>
                    <td className="py-2 px-2" style={{ borderBottom: `1px solid ${T.border}`, fontWeight: 600, whiteSpace: "nowrap" }}>{v.vp}</td>
                    <td className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums" }}>{v.oppsAssigned.toLocaleString()}</td>
                    <td className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums" }}>{v.appts.toLocaleString()}</td>
                    <td className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums", fontWeight: 700, ...(heatBg(v.rev, maxRev, false) || {}) }}>{fmt(v.rev, "currency")}</td>
                    <td className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, color: T.sub, fontVariantNumeric: "tabular-nums" }}>{v.deals}</td>
                    <td className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums", ...(heatBg(v.revPerAppt, maxRPA, false) || {}) }}>{v.revPerAppt == null ? <span style={{ color: T.faint }}>—</span> : fmt(v.revPerAppt, "currency")}</td>
                    <td className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums", ...(heatBg(v.revPerAssigned, maxRAO, false) || {}) }}>{v.revPerAssigned == null ? <span style={{ color: T.faint }}>—</span> : fmt(v.revPerAssigned, "currency")}</td>
                  </tr>))}
              </tbody>
            </table>
          </div>
          <div className="text-[11px] mt-3" style={{ color: T.faint }}><b>Revenue</b> is closed (realized) Total Forecasted Revenue on each VP's won deals in the period. <b>Rev / Appt</b> = that revenue ÷ the appointments on the VP's deals (each appointment tied to a VP by the deal it's on). <b>Rev / Assigned Opp</b> = that revenue ÷ opps assigned under the VP. Together they show how efficiently a VP turns assignments and appointments into closed revenue. Opps assigned &amp; appointments date on their own created dates; revenue on close date. Scoped to <b>{drillLabel}</b>.</div>
          </Panel>);
      })()}
      {!oneOnOne && attrAms && attrAms.length > 0 && <AmAttributionPanel rows={attrAms} drillLabel={drillLabel} />}
      {org.rep !== "All" && !vpDrill && !amFuDrill && <AgingOppsCard store={store} scope={new Set([String(org.rep).trim()])} />}
      {fusView && !amFuDrill && <NoShowsCard store={store} scope={repsInScope(dir, org)} />}
    </>) : isTxView ? (<>
      <CardGrid ids={cards.filter((id) => !TX_FLOW_TILES.includes(id))} results={results} breakouts={breakouts} sparks={sparks} />
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3 flex-wrap px-1">
          <span className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>Revenue moved into stage · record-type filters</span>
          <div className="flex gap-2">
            {[["Remove front-end", txRmFront, setTxRmFront], ["Remove back-end", txRmBack, setTxRmBack]].map(([label, on, set]) => (
              <button key={label} onClick={() => set((v) => !v)} className="text-[12px] font-medium px-3 py-1 rounded-md transition-colors whitespace-nowrap"
                style={{ background: on ? T.accentSoft : "transparent", color: on ? T.accent : T.sub, border: `1px solid ${on ? T.accent : T.border}` }}>{label}</button>))}
          </div>
        </div>
        <CardGrid ids={TX_FLOW_TILES} results={results} breakouts={breakouts} sparks={sparks} />
      </div>
    </>) : isMktView ? (<>
      <ChannelGoalsPanel data={chGoals} periodLabel={chPeriod} react={mktReact} cadence={mktCadence} ppl={mktPpl} gsc={mktGsc} sends={mktSends} seoPpc={mktSeoPpc} email={mktEmail} lt={mktLt} emailTrack={mktEmailTrack} />
      <ContactRatePanel store={store} range={range} />
      <TileCarousel ids={cards} results={results} breakouts={breakouts} sparks={sparks} />
    </>) : (
      <CardGrid ids={cards} results={results} breakouts={breakouts} sparks={sparks} />
    )}
    {isTxView ? (<>
      <Panel title={`Pipeline YTD · forecast by stage — ${drillLabel}`}>{byStage.length ? (<><div style={{ height: Math.max(300, byStage.length * 38) }}><ResponsiveContainer>
        <BarChart data={byStage} layout="vertical" margin={{ top: 0, right: 60, left: 10, bottom: 0 }} barCategoryGap={10}>
          <XAxis type="number" tick={{ fontSize: 11, fill: T.faint }} axisLine={false} tickLine={false} tickFormatter={(v) => "$" + Math.round(v / 1000) + "k"} />
          <YAxis type="category" dataKey="label" tick={{ fontSize: 12, fill: T.sub }} axisLine={false} tickLine={false} width={168} interval={0} />
          <Tooltip formatter={(v) => fmt(v, "currency")} cursor={{ fill: T.track }} contentStyle={{ border: `1px solid ${T.border}`, borderRadius: 10, fontSize: 12, background: T.card, color: T.ink, boxShadow: T.shadow }} />
          <Bar dataKey="value" radius={[0, 4, 4, 0]} fill={T.accent} maxBarSize={22}><LabelList dataKey="value" position="right" formatter={(v) => "$" + Math.round(v / 1000) + "k"} style={{ fontSize: 11, fill: T.sub }} /></Bar>
        </BarChart></ResponsiveContainer></div>
        <div className="text-[11px] mt-2" style={{ color: T.faint }}>From the "YTD x Pipeline Forecast" report — Total Forecasted Revenue by stage (open + closed). Scoped to <b>{drillLabel}</b>.</div></>) : <div className="text-[13px] py-8 text-center" style={{ color: T.sub }}>No open pipeline for this scope in the selected period.</div>}
      </Panel>
      <Panel title={`Time between stages — ${drillLabel}`}>
        <div className="flex rounded-xl p-0.5 mb-3" style={{ background: T.track, border: `1px solid ${T.border}`, width: "fit-content" }}>
          {[["bystage", "By stage"], ["byrep", "By rep"]].map(([v, l]) => (
            <button key={v} onClick={() => setTxTimeTab(v)} className="text-[12px] font-medium px-3 py-1 rounded-md transition-colors whitespace-nowrap"
              style={{ background: txTimeTab === v ? T.card : "transparent", color: txTimeTab === v ? T.ink : T.sub, boxShadow: txTimeTab === v ? "0 1px 2px rgba(0,0,0,0.06)" : "none" }}>{l}</button>))}
        </div>
        {txTimeTab === "bystage" ? (<>
          {txStageMatrix.metrics.length ? (
            <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
              <table className="w-full text-[13px]" style={{ borderCollapse: "collapse", minWidth: Math.max(640, 260 + 110 * txStageMatrix.types.length) }}>
                <thead><tr style={{ color: T.faint }} className="text-[11px] uppercase tracking-wide">
                  <th className="py-2 px-2 text-left" style={{ borderBottom: `1px solid ${T.border}` }}>Stage transition</th>
                  <th className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}` }}>All</th>
                  {txStageMatrix.types.map((t) => <th key={t.key} className="py-2 px-2 text-right whitespace-nowrap align-bottom" style={{ borderBottom: `1px solid ${T.border}` }}>{txSegHead(t)}</th>)}
                </tr></thead>
                <tbody>{txStageMatrix.metrics.map((m) => (
                  <tr key={m.id} style={{ color: T.ink }}>
                    <td className="py-2 px-2" style={{ borderBottom: `1px solid ${T.border}`, fontWeight: 600, whiteSpace: "nowrap" }}>{m.label}</td>
                    <td className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums" }}>{txDurCell(m.all)}</td>
                    {txStageMatrix.types.map((t) => (
                      <td key={t.key} className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, color: T.sub, fontVariantNumeric: "tabular-nums" }}>{txDurCell(m.cells[t.key])}</td>))}
                  </tr>))}
                </tbody>
              </table>
            </div>
          ) : <div className="text-[13px] py-4 text-center" style={{ color: T.sub }}>No closed deals with stage dates for this scope in the selected period.</div>}
          <div className="text-[11px] mt-3" style={{ color: T.faint }}>Each cell shows the <b>median</b> days between the two stage dates, with the <b>average</b> and deal count beneath, for deals that <b>closed in the selected period</b> (still-open deals excluded). Each metric is measured only over deals that have <b>both</b> stage dates populated, so the deal count varies by row. Fix &amp; Flip is split by opportunity record type into Front-End and Back-End (separate records, so a flip is not merged end to end). Deals that skip a stage are assumed to have passed through it: no Under Contract date → under contract at close; no Buyer ARIP date → Buyer ARIP at Under Contract{(txStageMatrix.ucImputed || txStageMatrix.baImputed) ? ` (this period: ${txStageMatrix.baImputed} Buyer ARIP, ${txStageMatrix.ucImputed} Under Contract filled)` : ""}. Scoped to <b>{drillLabel}</b>.</div>
        </>) : (<>
          {org.rep !== "All" ? (<div className="text-[13px] py-6 text-center" style={{ color: T.sub }}>Clear the Rep filter to <b>All reps</b> to compare time between stages per rep.</div>
          ) : (() => {
            const opts = TX_STAGE_DURATIONS.filter((m) => (txStageByRep.byTransition[m.id] || []).length);
            if (!opts.length) return <div className="text-[13px] py-4 text-center" style={{ color: T.sub }}>No closed deals with stage dates for this scope.</div>;
            const sel = opts.some((m) => m.id === txStageMetric) ? txStageMetric : opts[0].id;
            const reps = txStageByRep.byTransition[sel] || [];
            const selLabel = (TX_STAGE_DURATIONS.find((m) => m.id === sel) || {}).label;
            return (<>
              <div className="flex items-center gap-2 mb-3 flex-wrap">
                <span className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>Transition</span>
                <select value={sel} onChange={(e) => setTxStageMetric(e.target.value)} className="text-sm rounded-md px-2.5 py-1.5 outline-none"
                  style={{ background: T.card, border: `1px solid ${T.border}`, color: T.ink }}>
                  {opts.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
              </div>
              {reps.length ? (
                <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
                  <table className="w-full text-[13px]" style={{ borderCollapse: "collapse", minWidth: 640 }}>
                    <thead><tr style={{ color: T.faint }} className="text-[11px] uppercase tracking-wide">
                      <th className="py-2 px-2 text-left" style={{ borderBottom: `1px solid ${T.border}` }}>Rep</th>
                      <th className="py-2 px-2 text-left" style={{ borderBottom: `1px solid ${T.border}` }}>Role</th>
                      <th className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}` }}>All</th>
                      {txStageByRep.types.map((t) => <th key={t.key} className="py-2 px-2 text-right whitespace-nowrap align-bottom" style={{ borderBottom: `1px solid ${T.border}` }}>{txSegHead(t)}</th>)}
                    </tr></thead>
                    <tbody>{reps.map((r) => (
                      <tr key={r.rep} style={{ color: T.ink }}>
                        <td className="py-2 px-2" style={{ borderBottom: `1px solid ${T.border}`, fontWeight: 600, whiteSpace: "nowrap" }}>{r.rep}</td>
                        <td className="py-2 px-2" style={{ borderBottom: `1px solid ${T.border}`, color: T.sub, whiteSpace: "nowrap" }}>{r.role || "—"}</td>
                        <td className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums" }}>{txDurCell(r.all)}</td>
                        {txStageByRep.types.map((t) => (
                          <td key={t.key} className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, color: T.sub, fontVariantNumeric: "tabular-nums" }}>{txDurCell(r.cells[t.key])}</td>))}
                      </tr>))}
                    </tbody>
                  </table>
                </div>
              ) : <div className="text-[13px] py-4 text-center" style={{ color: T.sub }}>No closed deals with these stage dates for this scope.</div>}
              <div className="text-[11px] mt-3" style={{ color: T.faint }}><b>{selLabel}</b> — median days (average &amp; deal count beneath) per rep, sorted fastest first, for deals that <b>closed in the selected period</b>. Skipped Under Contract / Buyer ARIP stages are filled the same way as By stage. A deal is credited to everyone who touched it (owner/VP, AM &amp; follow-up), so a rep appears in every deal they were on. Pick another transition above. Scoped to <b>{drillLabel}</b>.</div>
            </>);
          })()}
        </>)}
      </Panel>
      <Panel title="Stage conversion & probability — how to read this">
        <ul className="flex flex-col gap-2 text-[12.5px] leading-snug" style={{ color: T.sub }}>
          <li><b style={{ color: T.ink }}>Resolved close rate</b> answers: of the deals that reached a stage, what share ended up closing? It counts only deals that have <i>finished playing out</i> — they either closed (a <b style={{ color: T.ink }}>Won</b>) or died / slid back to an earlier stage (a <b style={{ color: T.ink }}>Miss</b>). Deals still moving forward are set aside as <b style={{ color: T.ink }}>In-flight</b> and don't count yet. So "ARIP → Close 30%" means: of the ARIP deals that have resolved, 30% closed.</li>
          <li><b style={{ color: T.ink }}>Advance probability</b> answers: at each step, what share of deals made it to the next stage? Read top-to-bottom to see where deals fall out — the <b style={{ color: T.ink }}>lowest number is your biggest leak</b>. Switch between Close rate and Advance probability with the toggle on the panel.</li>
          <li><b style={{ color: T.ink }}>Forecast → Under Contract</b> (top-right) is the total forecasted revenue of deals that moved into Under Contract in the period — how much dollar value reached the contract stage.</li>
          <li>Every number is based on deals that <b style={{ color: T.ink }}>first entered a stage inside the date range selected up top</b>. A narrow range (like This Month) shows fewer deals — widen it for a fuller picture.</li>
        </ul>
      </Panel>
      <div className="flex items-center gap-3 flex-wrap px-1 -mt-1">
        <span className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>Record types</span>
        <div className="flex rounded-xl p-0.5" style={{ background: T.track, border: `1px solid ${T.border}` }}>
          {[["all", "All record types"], ["excl", "Exclude front-end"]].map(([v, l]) => {
            const active = (v === "excl") === txExclFlips;
            return (<button key={v} onClick={() => setTxExclFlips(v === "excl")} className="text-[12px] font-medium px-3 py-1 rounded-md transition-colors whitespace-nowrap"
              style={{ background: active ? T.card : "transparent", color: active ? T.ink : T.sub, boxShadow: active ? "0 1px 2px rgba(0,0,0,0.06)" : "none" }}>{l}</button>); })}
        </div>
        <span className="text-[11px]" style={{ color: T.faint }}>Deals that skip to Under Contract are assumed to have passed through Buyer ARIP.</span>
      </div>
      <Panel title={`Stage conversion — ${drillLabel}`}>
        <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
          <div className="flex rounded-xl p-0.5" style={{ background: T.track, border: `1px solid ${T.border}` }}>
            {[["close", "Close rate"], ["advance", "Advance probability"]].map(([v, l]) => (
              <button key={v} onClick={() => setStageLens(v)} className="text-[12px] font-medium px-3 py-1 rounded-md transition-colors whitespace-nowrap"
                style={{ background: stageLens === v ? T.card : "transparent", color: stageLens === v ? T.ink : T.sub, boxShadow: stageLens === v ? "0 1px 2px rgba(0,0,0,0.06)" : "none" }}>{l}</button>))}
          </div>
          <div className="text-right">
            <div className="text-[10px] uppercase tracking-wide" style={{ color: T.faint }}>Forecast → Under Contract</div>
            <div className="text-[18px] font-bold leading-none" style={{ color: T.ink, fontVariantNumeric: "tabular-nums" }}>{fmt(ucForecast.total, "currency")} <span className="text-[11px] font-normal" style={{ color: T.faint }}>· {ucForecast.n} {ucForecast.n === 1 ? "deal" : "deals"}</span></div>
          </div>
        </div>
        {stageLens === "close" ? (<>
          {stageConv.A.length ? (
            <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
              <table className="w-full text-[13px]" style={{ borderCollapse: "collapse", minWidth: 560 }}>
                <thead><tr style={{ color: T.faint }} className="text-[11px] uppercase tracking-wide">
                  <th className="py-2 px-2 text-left" style={{ borderBottom: `1px solid ${T.border}` }}>Stage → Close</th>
                  <th className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}` }}>Cohort</th>
                  <th className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}` }}>Won</th>
                  <th className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}` }}>Miss</th>
                  <th className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}` }}>In-flight</th>
                  <th className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}` }}>Close %</th>
                </tr></thead>
                <tbody>{stageConv.A.map((m) => (
                  <tr key={m.id} style={{ color: T.ink }}>
                    <td className="py-2 px-2" style={{ borderBottom: `1px solid ${T.border}`, fontWeight: 600, whiteSpace: "nowrap" }}>{m.label}</td>
                    <td className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums" }}>{m.cohort}</td>
                    <td className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums" }}>{m.win}</td>
                    <td className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, color: T.sub, fontVariantNumeric: "tabular-nums" }}>{m.miss}</td>
                    <td className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, color: T.faint, fontVariantNumeric: "tabular-nums" }}>{m.inflight}</td>
                    <td className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums", fontWeight: 700, ...(heatBg(m.rate, 1, false) || {}) }}>{m.rate == null ? "—" : Math.round(m.rate * 100) + "%"}</td>
                  </tr>))}
                </tbody>
              </table>
            </div>
          ) : <div className="text-[13px] py-4 text-center" style={{ color: T.sub }}>No opps entered these stages in the selected period for this scope.</div>}
          <div className="text-[11px] mt-3" style={{ color: T.faint }}><b>Close %</b> = Won ÷ (Won + Miss) — resolved deals only. <b>In-flight</b> deals (currently at or ahead of the entry stage) are excluded from the %; a deal that reverted below where it entered, or is Dead, is a <b>Miss</b>. Closed Won / With Escrow / in Accounting Reconciliation all count as Won. Cohort = opps that <b>entered</b> the stage in the selected period (anchored on first entry). Widen the date range for fuller cohorts. Scoped to <b>{drillLabel}</b>.</div>
        </>) : (<>
          {stageConv.B.length ? (<div className="flex flex-col gap-3 pt-1">
            {stageConv.B.map((s) => (
              <div key={s.id} className="flex items-center gap-3">
                <div className="text-[14px] flex-1 min-w-0 truncate" style={{ color: T.ink }}>{s.from} → {s.to} <span style={{ color: T.faint }}>({s.adv}/{s.base})</span></div>
                <div className="hidden sm:block flex-1 h-3 rounded-full overflow-hidden" style={{ background: T.track, maxWidth: 260 }}><div style={{ width: `${Math.round((s.rate || 0) * 100)}%`, height: "100%", background: T.chart[1] }} /></div>
                <div className="text-[18px] font-bold text-right shrink-0" style={{ width: 64, fontVariantNumeric: "tabular-nums", color: T.ink }}>{s.rate == null ? "—" : Math.round(s.rate * 100) + "%"}</div>
              </div>))}
          </div>) : <div className="text-[13px] py-4 text-center" style={{ color: T.sub }}>No opps entered these stages in the selected period for this scope.</div>}
          <div className="text-[11px] mt-3" style={{ color: T.faint }}>Of opps that reached each stage, the share that <b>ever reached the next core stage</b> (advancing or beyond) — the step-by-step probability of moving down the funnel. Anchored on entries in the selected period. Scoped to <b>{drillLabel}</b>.</div>
        </>)}
      </Panel>
      {(() => { const maxAdv = Math.max(0.0001, ...stageFlowData.map((s) => s.advPct || 0));
        const anyFlow = stageFlowData.some((s) => s.entered || s.left);
        return (
      <Panel title={`Stage flow this period · movement & leaks — ${drillLabel}`}>
        {anyFlow ? (
          <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
            <table className="w-full text-[13px]" style={{ borderCollapse: "collapse", minWidth: 600 }}>
              <thead><tr style={{ color: T.faint }} className="text-[11px] uppercase tracking-wide">
                <th className="py-2 px-2 text-left" style={{ borderBottom: `1px solid ${T.border}` }}>Stage</th>
                <th className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}` }}>Entered</th>
                <th className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}` }}>Left</th>
                <th className="py-2 px-2 text-right whitespace-nowrap" style={{ borderBottom: `1px solid ${T.border}` }}>Advanced</th>
                <th className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}` }}>Reverted</th>
                <th className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}` }}>Dead</th>
              </tr></thead>
              <tbody>{stageFlowData.map((s) => (
                <tr key={s.stage} style={{ color: T.ink }}>
                  <td className="py-2 px-2" style={{ borderBottom: `1px solid ${T.border}`, fontWeight: 600, whiteSpace: "nowrap" }}>{s.label}</td>
                  <td className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums" }}>{s.entered}</td>
                  <td className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, color: T.sub, fontVariantNumeric: "tabular-nums" }}>{s.left}</td>
                  <td className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums", fontWeight: 700, ...(heatBg(s.advPct, maxAdv, false) || {}) }}>{s.left ? <>{s.adv}<span className="text-[10px]" style={{ color: T.faint }}> · {Math.round(s.advPct * 100)}%</span></> : <span style={{ color: T.faint }}>—</span>}</td>
                  <td className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums", color: s.rev ? T.warn : T.faint }}>{s.left ? <>{s.rev}<span className="text-[10px]" style={{ color: T.faint }}> · {Math.round(s.revPct * 100)}%</span></> : "—"}</td>
                  <td className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums", color: s.dead ? T.bad : T.faint }}>{s.left ? <>{s.dead}<span className="text-[10px]" style={{ color: T.faint }}> · {Math.round(s.deadPct * 100)}%</span></> : "—"}</td>
                </tr>))}
              </tbody>
            </table>
          </div>
        ) : <div className="text-[13px] py-4 text-center" style={{ color: T.sub }}>No stage movement in the selected period for this scope.</div>}
        <div className="text-[11px] mt-3" style={{ color: T.faint }}>This is <b>movement during the selected period</b>, not outcomes — so it reads cleanly on any window, even This Month. <b>Entered</b> = deals that moved into the stage; <b>Left</b> = deals that moved out. Of those that left: <b>Advanced</b> = moved forward or closed; <b>Reverted</b> = slipped back to an earlier stage; <b>Dead</b> = died. The stage with the highest Reverted/Dead is where deals are leaking <b>right now</b>. Counts stage transitions dated in the window. Scoped to <b>{drillLabel}</b>.</div>
      </Panel>); })()}
      <Panel title={`Transaction summary — ${drillLabel}`}>
        <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}><table className="w-full text-[13px]" style={{ borderCollapse: "collapse", minWidth: 760 }}>
          <thead><tr style={{ color: T.faint, textAlign: "right" }}>
            {["Transaction type", "Deals", "Open", "Closed", "Forecasted rev", "Net rev", "Avg (forecast)", "% deals", "% rev"].map((h, i) => (
              <th key={h} className="py-2 px-2 px-2" style={{ textAlign: i === 0 ? "left" : "right", borderBottom: `1px solid ${T.border}` }}>{h}</th>))}
          </tr></thead>
          <tbody>
            {txByType.rows.map((x) => (
              <tr key={x.type} style={{ color: T.ink }}>
                <td className="py-2 px-2 px-2" style={{ borderBottom: `1px solid ${T.border}`, fontWeight: 600 }}>{x.type}</td>
                <td className="py-2 px-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums" }}>{x.deals}</td>
                <td className="py-2 px-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, color: T.sub, fontVariantNumeric: "tabular-nums" }}>{x.open}</td>
                <td className="py-2 px-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, color: T.sub, fontVariantNumeric: "tabular-nums" }}>{x.closed}</td>
                <td className="py-2 px-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums" }}>{fmt(x.forecast, "currency")}</td>
                <td className="py-2 px-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, color: T.sub, fontVariantNumeric: "tabular-nums" }}>{fmt(x.net, "currency")}</td>
                <td className="py-2 px-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums" }}>{fmt(x.avg, "currency")}</td>
                <td className="py-2 px-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, color: T.sub, fontVariantNumeric: "tabular-nums" }}>{(x.pctDeals * 100).toFixed(0)}%</td>
                <td className="py-2 px-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, color: T.sub, fontVariantNumeric: "tabular-nums" }}>{(x.pctFc * 100).toFixed(0)}%</td>
              </tr>))}
            <tr style={{ color: T.ink, fontWeight: 700 }}>
              <td className="py-2 px-2 px-2">Total</td>
              <td className="py-2 px-2 px-2 text-right" style={{ fontVariantNumeric: "tabular-nums" }}>{txByType.totals.deals}</td>
              <td className="py-2 px-2 px-2 text-right" style={{ color: T.sub, fontVariantNumeric: "tabular-nums" }}>{txByType.rows.reduce((s, x) => s + x.open, 0)}</td>
              <td className="py-2 px-2 px-2 text-right" style={{ color: T.sub, fontVariantNumeric: "tabular-nums" }}>{txByType.rows.reduce((s, x) => s + x.closed, 0)}</td>
              <td className="py-2 px-2 px-2 text-right" style={{ fontVariantNumeric: "tabular-nums" }}>{fmt(txByType.totals.forecast, "currency")}</td>
              <td className="py-2 px-2 px-2 text-right" style={{ color: T.sub, fontVariantNumeric: "tabular-nums" }}>{fmt(txByType.totals.net, "currency")}</td>
              <td className="py-2 px-2 px-2 text-right" style={{ fontVariantNumeric: "tabular-nums" }}>{fmt(txByType.totals.avg, "currency")}</td>
              <td className="py-2 px-2 px-2 text-right" style={{ color: T.sub }}>100%</td>
              <td className="py-2 px-2 px-2 text-right" style={{ color: T.sub }}>100%</td>
            </tr>
          </tbody>
        </table></div>
        <div className="text-[11px] mt-3" style={{ color: T.faint }}>Deals with a <b>Close Date in the selected period</b>. Revenue uses <b>Total Forecasted Revenue</b>. Scoped to <b>{drillLabel}</b> — a single <b>rep</b> filter narrows this; team filters touch most deals (each has both an AM and a VP).</div>
      </Panel>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Panel title={`Deals by transaction type — ${drillLabel}`}><div style={{ height: 190 }}><ResponsiveContainer>
          <BarChart data={txByType.rows.map((x) => ({ label: x.type, value: x.deals }))} layout="vertical" margin={{ top: 0, right: 32, left: 10, bottom: 0 }}>
            <XAxis type="number" tick={{ fontSize: 10, fill: T.faint }} axisLine={false} tickLine={false} allowDecimals={false} />
            <YAxis type="category" dataKey="label" tick={{ fontSize: 10, fill: T.sub }} axisLine={false} tickLine={false} width={120} />
            <Tooltip cursor={{ fill: T.track }} contentStyle={{ border: `1px solid ${T.border}`, borderRadius: 10, fontSize: 12, background: T.card, color: T.ink, boxShadow: T.shadow }} />
            <Bar dataKey="value" radius={[0, 3, 3, 0]}><LabelList dataKey="value" position="right" style={{ fontSize: 10, fill: T.sub }} />{txByType.rows.map((_, i) => <Cell key={i} fill={T.chart[i % T.chart.length]} />)}</Bar>
          </BarChart></ResponsiveContainer></div></Panel>
        <Panel title={`Forecasted revenue by transaction type — ${drillLabel}`}><div style={{ height: 190 }}><ResponsiveContainer>
          <BarChart data={txByType.rows.map((x) => ({ label: x.type, value: x.forecast }))} layout="vertical" margin={{ top: 0, right: 44, left: 10, bottom: 0 }}>
            <XAxis type="number" tick={{ fontSize: 10, fill: T.faint }} axisLine={false} tickLine={false} tickFormatter={(v) => "$" + Math.round(v / 1000) + "k"} />
            <YAxis type="category" dataKey="label" tick={{ fontSize: 10, fill: T.sub }} axisLine={false} tickLine={false} width={120} />
            <Tooltip formatter={(v) => fmt(v, "currency")} cursor={{ fill: T.track }} contentStyle={{ border: `1px solid ${T.border}`, borderRadius: 10, fontSize: 12, background: T.card, color: T.ink, boxShadow: T.shadow }} />
            <Bar dataKey="value" radius={[0, 3, 3, 0]}><LabelList dataKey="value" position="right" formatter={(v) => "$" + Math.round(v / 1000) + "k"} style={{ fontSize: 9, fill: T.sub }} />{txByType.rows.map((_, i) => <Cell key={i} fill={T.accent} />)}</Bar>
          </BarChart></ResponsiveContainer></div></Panel>
      </div>
    </>) : isMktView ? (<>
      <SubHead label="Lead conversion" note="of leads in the period, the share that became an opp / appointment / ARIP · each leg on its own date axis · company-wide" />
      <div className="flex flex-col gap-5">
        <Panel title="Lead conversion by source">
          <MktConvTable data={mktConversion.bySource} labelHead="Lead source" react={mktReact} />
          <div className="text-[11px] mt-3" style={{ color: T.faint }}>Each cell = numerator ÷ leads of that source, with the raw numerator beside the %. <b>Lead → Opp</b> and <b>Lead → Appt</b> match on the record's own Lead Source; <b>Opp → ARIP</b> = ARIP opps ÷ opps of that source, the rate for sources that start at the opportunity (Deals &amp; Dollars / RPEC, Direct to Agent). <b>Lead → ARIP</b> joins each ARIP opp to its source by Opportunity ID{mktConversion.bySource.aripCoverage != null ? <> — <b>{Math.round(mktConversion.bySource.aripCoverage * 100)}%</b> of in-period ARIP opps resolved a source</> : null}. Blended in the <b>All</b> row. Company-wide; moves with the Period filter. <b>Reactivated</b> rows (shaded) = leads whose status went back to New Lead in the period from any other status, by Edit Date, unique leads, from the Reactivated Leads / Reactivated Opportunity reports: Secondary Lead Attribution Text Message Campaign → SMS, anything else → Call Center. They are not in the parent row or the All row, and ARIP / revenue isn't linked to them.{mktReact && !mktReact.oppsAttributed ? <> Reactivated opps show "—" until the Reactivated Opportunity report has a Secondary Lead Attribution column.</> : null}</div>
        </Panel>
        <Panel title="Lead conversion by segmentation">
          <MktConvTable data={mktConversion.bySegment} labelHead="Segment" />
          <div className="text-[11px] mt-3" style={{ color: T.faint }}>Core / Secondary / Exploratory only (unsegmented records excluded, so the <b>All</b> row covers segmented leads){mktConversion.bySegment.aripCoverage != null ? <> · <b>{Math.round(mktConversion.bySegment.aripCoverage * 100)}%</b> of ARIP opps resolved a segment</> : null}. ARIP is joined by Opportunity ID; Opp &amp; Appt match on the record's own Marketing Segmentation.</div>
        </Panel>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Panel title="Leads by source"><Bars items={mktLeadsBySource.items} /></Panel>
        <Panel title="Leads by marketing segmentation"><Bars items={mktLeadsBySegment.items} tint={T.chart[1]} /></Panel>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Panel title="Opps created by source"><Bars items={mktOppsBySource.items} tint={T.chart[3]} /></Panel>
        <Panel title={`Opps created % by segment — ${drillLabel}`}><SegPctBars data={oppsSegPct} noun="opps" /></Panel>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Panel title={`Appts created by source — ${drillLabel}`}>{apptsSegBySource.items.length ? <Bars items={apptsSegBySource.items} tint={T.chart[2]} /> : <div className="text-[13px] py-4 text-center" style={{ color: T.sub }}>No appointments for this scope.</div>}</Panel>
        <Panel title={`Appts created % by segment — ${drillLabel}`}><SegPctBars data={apptsSegBySegment} noun="appts" /></Panel>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Panel title={`Forecasted pipeline by channel — ${drillLabel}`}>{mktPipeByChannel.length ? <MoneyBars items={mktPipeByChannel} tint={T.accent} fmtVal={(v) => fmt(v, "currency")} /> : <div className="text-[13px] py-4 text-center" style={{ color: T.sub }}>No open pipeline for this scope.</div>}</Panel>
        <Panel title={`Closed revenue by channel — ${drillLabel}`}>{mktClosedByChannel.length ? <MoneyBars items={mktClosedByChannel} tint={T.good} fmtVal={(v) => fmt(v, "currency")} /> : <div className="text-[13px] py-4 text-center" style={{ color: T.sub }}>No closed revenue for this scope.</div>}</Panel>
      </div>
      <Panel title="ICP score → funnel stage — company">
        {icpFunnel.rows.length ? (() => {
          const cols = ICP_FUNNEL_STAGES;
          const maxOf = {}; cols.forEach((c) => { maxOf[c.key] = Math.max(1, ...icpFunnel.rows.map((r) => r[c.key])); });
          return (<>
            <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
              <table className="w-full text-[13px]" style={{ borderCollapse: "collapse", minWidth: 560 }}>
                <thead><tr style={{ color: T.faint }} className="text-[11px] uppercase tracking-wide">
                  <th className="py-2 px-2 text-left" style={{ borderBottom: `1px solid ${T.border}` }}>ICP score</th>
                  {cols.map((c) => <th key={c.key} className="py-2 px-2 text-right whitespace-nowrap" style={{ borderBottom: `1px solid ${T.border}` }}>{c.label}</th>)}
                  <th className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}` }}>Total</th>
                </tr></thead>
                <tbody>{icpFunnel.rows.map((r) => (
                  <tr key={r.key} style={{ color: T.ink }}>
                    <td className="py-2 px-2" style={{ borderBottom: `1px solid ${T.border}`, fontWeight: 600, whiteSpace: "nowrap", color: r.key === "__ns" ? T.faint : T.ink }}>{r.label}</td>
                    {cols.map((c) => (
                      <td key={c.key} className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums", ...(heatBg(r[c.key], maxOf[c.key], false) || {}) }}>{r[c.key] ? r[c.key].toLocaleString() : <span style={{ color: T.faint }}>—</span>}</td>))}
                    <td className="py-2 px-2 text-right" style={{ borderBottom: `1px solid ${T.border}`, fontVariantNumeric: "tabular-nums", color: T.sub, fontWeight: 600 }}>{r.total.toLocaleString()}</td>
                  </tr>))}
                  <tr style={{ color: T.ink, fontWeight: 700 }}>
                    <td className="py-2 px-2">Total</td>
                    {cols.map((c) => <td key={c.key} className="py-2 px-2 text-right" style={{ fontVariantNumeric: "tabular-nums" }}>{icpFunnel.totals[c.key].toLocaleString()}</td>)}
                    <td className="py-2 px-2 text-right" style={{ fontVariantNumeric: "tabular-nums" }}>{icpFunnel.totals.total.toLocaleString()}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="text-[11px] mt-3" style={{ color: T.faint }}>Each cell = opportunities that <b>reached that stage within the selected period</b> (Closed = confirmed won with a close date in the window), split by <b>ISA ICP Total Score</b>. ISA ICP is joined from the Opportunities workbook by Opportunity ID — stage history carries no ICP{icpFunnel.coverage != null ? <> · <b>{Math.round(icpFunnel.coverage * 100)}%</b> of these opps carry a synced ICP</> : null}. The <b>Unscored</b> row is opps with no ICP yet. Company-wide; moves with the Period filter.</div>
          </>);
        })() : <div className="text-[13px] py-8 text-center" style={{ color: T.sub }}>No opportunities reached these stages in the selected period.</div>}
      </Panel>
      <Panel title="Marketing view">
        <div className="text-[12px]" style={{ color: T.sub }}>Company-level lead-funnel metrics — leads and opps carry no individual rep, so only the Period filter applies. "Avg Lead ICP" is the mean Total Tier 1 ICP (0–7) across leads in the period. Cost per lead, CAC and ROAS are on the <b>Spend &amp; ROI</b> sub-tab (PT2 Marketing workbook).</div>
      </Panel>
    </>) : (<>
    {!vpDrill && !amFuDrill && (<Panel collapsible title="Appointments">
      <div className="flex rounded-xl p-0.5 mb-3" style={{ background: T.track, border: `1px solid ${T.border}`, width: "fit-content" }}>
        {[["showrate", "Show Rate"], ["funnel", "Appt → ARIP"], ["outcomes", "Outcomes"], ["breakout", "Breakout"]].map(([v, l]) => (
          <button key={v} onClick={() => setApptTab(v)} className="text-[12px] font-medium px-3 py-1 rounded-md transition-colors whitespace-nowrap"
            style={{ background: apptTab === v ? T.card : "transparent", color: apptTab === v ? T.ink : T.sub, boxShadow: apptTab === v ? "0 1px 2px rgba(0,0,0,0.06)" : "none" }}>{l}</button>))}
      </div>
      {apptTab === "showrate" ? (<>
        <div className="text-[11px] mb-3" style={{ color: T.faint }}>Setters (AMs) are scored on the appointments they <b>set</b> that were met, broken out per closer; VPs on appointments <b>assigned</b> to them, broken out per setter. On the All view both groups are shown side by side.</div>
        <ApptRoleSection store={store} dir={dir} org={org} range={range} part="rate" />
      </>) : apptTab === "funnel" ? (<>
        <Bars items={apptFunnel.items} tint={T.chart[2]} />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-3 pt-3" style={{ borderTop: `1px solid ${T.border}` }}>
          {[["Appts set", apptFunnel.appts.toLocaleString()], ["Unique opps", apptFunnel.uniqueOpps.toLocaleString()], ["ARIPs (in period)", apptFunnel.arips.toLocaleString()], ["Appt → ARIP", (apptFunnel.conv * 100).toFixed(1) + "%"]].map(([l, v]) => (
            <div key={l}><div className="text-[11px] uppercase tracking-wide" style={{ color: T.faint }}>{l}</div>
              <div className="text-[22px] font-bold leading-tight" style={{ color: T.ink, fontVariantNumeric: "tabular-nums" }}>{v}</div></div>))}
        </div>
        <div className="text-[11px] mt-2" style={{ color: T.faint }}>Scoped to <b>{drillLabel}</b>. {apptFunnel.dated ? <>Appts respect the period by <b>appointment Created Date</b>; ARIPs by <b>Arip Date</b>.</> : "Appointments carry no date in the export, so appt counts are all-time; ARIPs respect the selected period."}</div>
      </>) : apptTab === "outcomes" ? (<>
        <div className="text-[11px] mb-3" style={{ color: T.faint }}>{outcomeMix.total.toLocaleString()} appointments · Created Date in the selected period</div>
        <div className="flex flex-col gap-2">{outcomeMix.items.map((o) => (
          <div key={o.label} className="flex items-center gap-3">
            <div className="text-[12px] shrink-0" style={{ width: 150, color: T.sub }}>{o.label}</div>
            <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ background: T.track }}><div style={{ width: `${Math.round(o.pct * 100)}%`, height: "100%", background: /met/i.test(o.label) ? T.good : /no show|missed/i.test(o.label) ? T.bad : T.chart[3] }} /></div>
            <div className="text-[12px] text-right shrink-0" style={{ width: 110, fontVariantNumeric: "tabular-nums", color: T.ink }}>{o.count.toLocaleString()} · {(o.pct * 100).toFixed(1)}%</div>
          </div>))}</div>
      </>) : (<div className="flex flex-col gap-4">
        <SubHead label="Avg ICP per appointment set" note={`ISA ICP Total Score · scored appts · Created Date in period${apptIcp.overall != null ? ` · overall ${apptIcp.overall.toFixed(1)}` : ""}`} />
        <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
          <div className="rounded-2xl p-4 flex flex-col gap-3" style={{ background: T.card, border: `1px solid ${T.border}` }}>
            <span className="text-[12px] font-medium" style={{ color: T.sub }}>By appointment type</span>
            <AvgIcpBars items={apptIcp.byType} />
          </div>
          <div className="rounded-2xl p-4 flex flex-col gap-3" style={{ background: T.card, border: `1px solid ${T.border}` }}>
            <span className="text-[12px] font-medium" style={{ color: T.sub }}>By subject</span>
            <AvgIcpBars items={apptIcp.bySubject} />
          </div>
        </div>
        <ApptRoleSection store={store} dir={dir} org={org} range={range} part="breakout" />
      </div>
      )}
    </Panel>)}
    {org.rep !== "All" && <Panel collapsible title={`Revenue & pipeline — ${drillLabel}`}>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div>
          <div className="text-[12px] font-semibold mb-2" style={{ color: T.sub }}>Close Date × Projected Rev</div>
          <div style={{ height: 260 }}><ResponsiveContainer>
        <BarChart data={byCloseMonth} margin={{ top: 16, right: 10, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={T.track} vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: T.faint }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fontSize: 11, fill: T.faint }} axisLine={false} tickLine={false} tickFormatter={(v) => "$" + Math.round(v / 1000) + "k"} width={48} />
          <Tooltip formatter={(v) => fmt(v, "currency")} cursor={{ fill: T.track }} contentStyle={{ border: `1px solid ${T.border}`, borderRadius: 10, fontSize: 12, background: T.card, color: T.ink, boxShadow: T.shadow }} />
          <Bar dataKey="value" radius={[4, 4, 0, 0]}><LabelList dataKey="value" position="top" formatter={(v) => "$" + Math.round(v / 1000) + "k"} style={{ fontSize: 10, fill: T.sub }} />{byCloseMonth.map((d, i) => <Cell key={i} fill={T.accent} />)}</Bar>
        </BarChart></ResponsiveContainer></div>
        </div>
        <div>
          <div className="text-[12px] font-semibold mb-2" style={{ color: T.sub }}>Stage × Projected Rev</div>
          <div style={{ height: 260 }}><ResponsiveContainer>
        <BarChart data={byStage} layout="vertical" margin={{ top: 0, right: 44, left: 10, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={T.track} horizontal={false} />
          <XAxis type="number" tick={{ fontSize: 11, fill: T.faint }} axisLine={false} tickLine={false} tickFormatter={(v) => "$" + Math.round(v / 1000) + "k"} />
          <YAxis type="category" dataKey="label" tick={{ fontSize: 11, fill: T.sub }} axisLine={false} tickLine={false} width={132} />
          <Tooltip formatter={(v) => fmt(v, "currency")} cursor={{ fill: T.track }} contentStyle={{ border: `1px solid ${T.border}`, borderRadius: 10, fontSize: 12, background: T.card, color: T.ink, boxShadow: T.shadow }} />
          <Bar dataKey="value" radius={[0, 4, 4, 0]}><LabelList dataKey="value" position="right" formatter={(v) => "$" + Math.round(v / 1000) + "k"} style={{ fontSize: 10, fill: T.sub }} />{byStage.map((_, i) => <Cell key={i} fill={T.chart[i % T.chart.length]} />)}</Bar>
        </BarChart></ResponsiveContainer></div>
        </div>
      </div>
      <div className="mt-5">
        <div className="text-[12px] font-semibold mb-2" style={{ color: T.sub }}>Closed revenue by month · Total Forecasted Revenue (YTD)</div>
        <div style={{ height: 200 }}><ResponsiveContainer>
      <BarChart data={byMonth} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={T.track} vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 11, fill: T.faint }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 11, fill: T.faint }} axisLine={false} tickLine={false} tickFormatter={(v) => "$" + Math.round(v / 1000) + "k"} width={48} />
        <Tooltip formatter={(v) => fmt(v, "currency")} cursor={{ fill: T.track }} contentStyle={{ border: `1px solid ${T.border}`, borderRadius: 10, fontSize: 12, background: T.card, color: T.ink, boxShadow: T.shadow }} />
        <Bar dataKey="value" radius={[4, 4, 0, 0]}>{byMonth.map((d, i) => <Cell key={i} fill={d.value < 0 ? T.bad : T.good} />)}</Bar>
      </BarChart></ResponsiveContainer></div>
      </div>
    </Panel>}
    {!vpDrill && !amFuDrill && (<>
    <Panel collapsible title={`Team leaderboard (closed revenue) — ${drillLabel}`}>
      <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}><table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 520 }}>
        <thead><tr style={{ color: T.faint }} className="text-left text-[11px] uppercase tracking-wide">
          <th className="pb-2 px-2 whitespace-nowrap font-medium">Rep</th><th className="pb-2 px-2 whitespace-nowrap font-medium">Team</th>
          <th className="pb-2 px-2 whitespace-nowrap font-medium text-right">Closed Revenue</th><th className="pb-2 px-2 whitespace-nowrap font-medium text-right">Deals</th><th className="pb-2 px-2 whitespace-nowrap font-medium text-right">Avg Deal</th></tr></thead>
        <tbody>{leaderboard.length ? (() => { const mRev = Math.max(0, ...leaderboard.map((r) => r.rev)), mDeals = Math.max(0, ...leaderboard.map((r) => r.deals)); return leaderboard.map((row) => (<tr key={row.owner} className="lh-row" style={{ borderTop: `1px solid ${T.border}`, color: T.ink }}>
          <td className="py-2 px-2 font-medium">{row.owner}</td><td className="py-2 px-2" style={{ color: T.sub }}>{row.team || "—"}</td>
          <td className="py-2 px-2 text-right" style={{ fontVariantNumeric: "tabular-nums", color: row.rev < 0 ? T.bad : T.ink, ...heatBg(row.rev, mRev) }}>{fmt(row.rev, "currency")}</td>
          <td className="py-2 px-2 text-right" style={{ fontVariantNumeric: "tabular-nums", ...heatBg(row.deals, mDeals) }}>{row.deals}</td>
          <td className="py-2 px-2 text-right" style={{ fontVariantNumeric: "tabular-nums" }}>{fmt(row.avg, "currency")}</td></tr>)); })()
          : (<tr><td colSpan={5} className="py-4 text-center text-[13px]" style={{ color: T.sub }}>No closed deals in this scope.</td></tr>)}</tbody>
      </table></div></Panel>
    <Panel collapsible title="Rep scorecard">
      <div className="text-[11px] mb-3" style={{ color: T.faint }}>Show Rate is role-aware — VPs &amp; closers (anyone who runs appointments) are scored on appointments attended ÷ appointments assigned to them; setters on appointments they set that were met ÷ appointments they set. The Attended column follows the same rule. Both AMs and VPs are listed. <span style={{ opacity: 0.8 }}>Cell shading is relative to the column high.</span></div>
      <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}><table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 760 }}>
        <thead><tr style={{ color: T.faint }} className="text-left text-[11px] uppercase tracking-wide">
          <th className="pb-2 px-2 whitespace-nowrap font-medium">Rep</th><th className="pb-2 px-2 whitespace-nowrap font-medium">Role</th>
          <th className="pb-2 px-2 whitespace-nowrap font-medium text-right">Opps Created</th><th className="pb-2 px-2 whitespace-nowrap font-medium text-right">Opps→ARIP</th><th className="pb-2 px-2 whitespace-nowrap font-medium text-right">ARIP→Review</th><th className="pb-2 px-2 whitespace-nowrap font-medium text-right">Appts Set</th>
          <th className="pb-2 px-2 whitespace-nowrap font-medium text-right">Attended</th><th className="pb-2 px-2 whitespace-nowrap font-medium text-right">Show Rate</th></tr></thead>
        <tbody>{(() => { const mx = (k) => Math.max(0, ...scorecard.map((r) => r[k] || 0)); const M = { oppsCreated: mx("oppsCreated"), oppsArip: mx("oppsArip"), aripReview: mx("aripReview"), oppsAssigned: mx("oppsAssigned"), oppsDeaded: mx("oppsDeaded"), minutes: mx("minutes"), qcs: mx("qcs"), apptsSet: mx("apptsSet"), shownAttended: mx("shownAttended"), rate: Math.max(0, ...scorecard.map((r) => r.rate || 0)) };
          const R = "py-2 px-2 text-right"; return scorecard.map((row) => (<tr key={row.rep} className="lh-row" style={{ borderTop: `1px solid ${T.border}`, color: T.ink }}>
          <td className="py-2 px-2 font-medium">{row.rep}</td>
          <td className="py-2 px-2" style={{ color: T.sub }}>{row.role || "—"}</td>
          <td className={R} style={{ fontVariantNumeric: "tabular-nums", ...heatBg(row.oppsCreated, M.oppsCreated) }}>{row.oppsCreated.toLocaleString()}</td>
          <td className={R} style={{ fontVariantNumeric: "tabular-nums", ...heatBg(row.oppsArip, M.oppsArip) }}>{row.oppsArip.toLocaleString()}</td>
          <td className={R} style={{ fontVariantNumeric: "tabular-nums", ...heatBg(row.aripReview, M.aripReview) }}>{row.aripReview.toLocaleString()}</td>
          <td className={R} style={{ fontVariantNumeric: "tabular-nums", ...heatBg(row.apptsSet, M.apptsSet) }}>{row.apptsSet.toLocaleString()}</td>
          <td className={R} style={{ fontVariantNumeric: "tabular-nums", ...heatBg(row.shownAttended, M.shownAttended) }}>{row.shownAttended.toLocaleString()}</td>
          <td className={R} style={{ fontVariantNumeric: "tabular-nums", color: row.rate == null ? T.faint : T.ink, ...(row.rate == null ? {} : heatBg(row.rate, M.rate)) }}>{row.rate == null ? "—" : fmt(row.rate, "percent")}</td></tr>)); })()}</tbody>
      </table></div></Panel>
    </>)}
    </>)}
  </div>);
}

function LoadingScreen({ progress }) {
  const [waitNote, setWaitNote] = useState(null);
  useEffect(() => { const t = setInterval(() => setWaitNote(sheetsWaitNote), 1000); return () => clearInterval(t); }, []);
  const total = progress && progress.total ? progress.total : 0;
  const done = progress && progress.done ? progress.done : 0;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const label = (progress && progress.label) || "";
  const phase = !total ? "Connecting to Google Sheets" : pct >= 100 ? "Assembling your dashboard" : `Reading ${label || "workbooks"}`;
  return (
    <div className="flex flex-col items-center justify-center gap-7" style={{ minHeight: "60vh" }}>
      <style>{`@keyframes lhShimmer{0%{transform:translateX(-100%)}100%{transform:translateX(320%)}}@keyframes lhPulse{0%,100%{opacity:.5}50%{opacity:1}}`}</style>
      <div className="flex flex-col items-center gap-1">
        <div className="text-[14px] font-semibold" style={{ color: T.ink }}>Loading your dashboard</div>
        <div className="text-[12px]" style={{ color: T.faint, animation: "lhPulse 1.6s ease-in-out infinite" }}>{phase}…</div>
      </div>
      <div className="text-[52px] font-bold leading-none tracking-tight" style={{ color: T.accent, fontVariantNumeric: "tabular-nums" }}>{pct}%</div>
      <div style={{ width: "min(560px, 82vw)" }}>
        <div className="rounded-full overflow-hidden" style={{ height: 12, background: T.track }}>
          <div className="h-full rounded-full relative overflow-hidden" style={{ width: `${Math.max(5, pct)}%`, background: T.accent, transition: "width .5s cubic-bezier(.4,0,.2,1)" }}>
            <div style={{ position: "absolute", inset: 0, background: "linear-gradient(90deg, transparent, rgba(255,255,255,.45), transparent)", animation: "lhShimmer 1.4s linear infinite" }} />
          </div>
        </div>
        <div className="flex items-center justify-between mt-2.5">
          <span className="text-[12px]" style={{ color: T.sub }}>{total ? `Reading ${label}…` : "Starting up…"}</span>
          <span className="text-[12px]" style={{ color: T.faint, fontVariantNumeric: "tabular-nums" }}>{total ? `${done} of ${total} sources` : ""}</span>
        </div>
        {waitNote ? <div className="text-[12px] mt-3 text-center" style={{ color: T.warn }}>{waitNote}</div> : null}
      </div>
    </div>);
}

// Embed mode — a headless-screenshot target for the hourly Slack ping. `?view=stl-embed`
// renders only the Speed-to-Lead hero cards on a plain background at fixed width, period pinned
// via `&period=` (default today), with no nav / filters / notes / footer. Generic on purpose:
// any other tile can get its own embed later by adding a branch here and in the embed return.
function readEmbed() {
  if (typeof window === "undefined") return null;
  const p = new URLSearchParams(window.location.search);
  if (p.get("view") !== "stl-embed") return null;
  return { tile: "stl", period: p.get("period") || "today" };
}

export default function App() {
  const embed = readEmbed();
  const [st, setSt] = useState({ loading: true, error: null, store: null, dir: null, diagnostics: [], mode: "mock", progress: { done: 0, total: 0, label: "" } });
  const [org, setOrg] = useState({ company: "All", department: "All", team: "All", role: "All", rep: "All" });
  const [view, setView] = useState("sales");
  const [mode, setMode] = useState(() => embed ? "light" : ((typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light"));
  T = THEMES[mode];
  const [density, setDensity] = useState("comfortable");
  D = DENSITIES[density] || DENSITIES.comfortable;
  const [date, setDate] = useState({ preset: embed ? embed.period : "this_month", start: "2026-01-01", end: iso(new Date()) });
  const range = useMemo(() => resolveRange(date.preset, date, new Date()), [date]);
  const rangeFwd = useMemo(() => resolveRange(date.preset, date, new Date(), true), [date]); // pipeline forecast spans the full selected period (deals close in the future)

  useEffect(() => { let alive = true;
    (async () => { try { const { store, diagnostics, mode } = await loadAll((p) => { if (alive) setSt((s) => ({ ...s, progress: p })); });
      if (alive) { const dir = buildDirectory(store); tagApptRoles(store, dir); setSt({ loading: false, error: null, store, dir, diagnostics, mode }); } }
      catch (e) { if (alive) setSt((s) => ({ ...s, loading: false, error: String(e.message || e) })); } })();
    return () => { alive = false; }; }, []);

  // When the tab changes, drop any Team/Rep selection that doesn't belong to the new tab's department(s),
  // so a filter carried over from another tab never lingers as a stale (and now unlisted) value.
  useEffect(() => {
    const dir = st.dir; if (!dir || !dir.people) return;
    const allow = VIEW_DEPARTMENTS[view]; if (!allow) return;
    setOrg((o) => {
      const teamOK = o.team === "All" || (o.team === TEAM_AMFU ? allow.includes("Sales") : dir.people.some((p) => p.team === o.team && allow.includes(p.department)));
      const repOK = o.rep === "All" || dir.people.some((p) => p.rep === o.rep && allow.includes(p.department));
      if (teamOK && repOK) return o;
      return { ...o, team: teamOK ? o.team : "All", rep: repOK ? o.rep : "All" };
    });
  }, [view, st.dir]);

  // Self-labeling subtitle: show the active rep/team scope so a printed/exported page is unambiguous.
  // Marketing & Speed-to-Lead ignore Team/Rep (company-wide), so we don't show a rep scope there.
  const scopeText = viewUsesRepFilter(view)
    ? (org.rep !== "All" ? org.rep : org.team !== "All" ? org.team : "All reps")
    : "Company";
  const periodText = (DATE_PRESETS.find(([v]) => v === date.preset) || [null, date.preset])[1];
  const shell = (body) => (<div className="min-h-screen w-full" style={{ backgroundColor: T.canvas, backgroundImage: `linear-gradient(${T.gridLine} 1px, transparent 1px), linear-gradient(90deg, ${T.gridLine} 1px, transparent 1px)`, backgroundSize: "44px 44px", ...FONT, "--lh-accent": T.accent, "--lh-border-strong": T.border2, "--lh-row-hover": T.rowHover, "--lh-hover-shadow": T.hoverShadow, "--lh-card": T.card }}>
    <style>{`
      .lh-card{transition:box-shadow .16s ease,border-color .16s ease}
      .lh-card:hover{border-color:var(--lh-border-strong);box-shadow:var(--lh-hover-shadow)}
      .lh-row{transition:background-color .12s ease}
      .lh-row:hover>td{background:var(--lh-row-hover)}
      .lh-frozen{max-height:70vh;overflow:auto;position:relative;-webkit-overflow-scrolling:touch}
      @media screen and (min-width:1024px){
        .lh-mkt div[style*="overflow-x: auto"]:not(.lh-frozen){overflow:visible!important}
        .lh-mkt div:not(.lh-frozen)>table>thead>tr>th{position:sticky;top:var(--lh-pin,0px);z-index:4;background:var(--lh-card);box-shadow:inset 0 -1px 0 var(--lh-border-strong)}
      }
      @media print{.lh-carousel{flex-wrap:wrap!important;overflow:visible!important}.lh-carousel-item{flex:1 1 240px!important}.lh-carousel-btn{display:none!important}}
      @media print{.lh-frozen{max-height:none!important;overflow:visible!important}.lh-frozen thead th,.lh-frozen tbody td{position:static!important}}
      .lh-tab{transition:background-color .16s ease,color .16s ease}
      .lh-tab:hover{color:var(--lh-accent)}
      select{transition:border-color .15s ease,box-shadow .15s ease}
      select:hover{border-color:var(--lh-border-strong)}
      details>summary{transition:color .15s ease}
      details>summary::-webkit-details-marker{display:none}
    `}</style>
    <div className="px-4 py-3 sm:px-6 sm:py-4 flex items-center justify-between" style={{ borderBottom: `1px solid ${T.border}`, background: T.card, backgroundImage: T.grad }}>
      <div className="flex items-center gap-3"><div className="w-2 h-6 rounded-sm" style={{ background: T.accent }} />
        <div><div className="text-[15px] font-semibold" style={{ color: T.ink }}>Leverage Homes</div><div className="text-[11px]" style={{ color: T.faint }}>Executive Dashboard · <span style={{ color: T.sub }}>{scopeText}</span> · {periodText}</div></div></div>
      <div className="text-[11px] flex items-center gap-2" style={{ color: T.faint }}>
        <span className="px-2 py-0.5 rounded-full" style={{ background: st.mode === "google" ? T.accentSoft : T.track, color: st.mode === "google" ? T.good : T.sub }}>{st.mode === "google" ? "Live · Google Sheets" : "Sample data"}</span>
        <span className="hidden sm:inline">{iso(range.start)} → {iso(range.end)}</span>
        <button onClick={() => setDensity((d) => d === "compact" ? "comfortable" : "compact")} title={density === "compact" ? "Comfortable spacing" : "Compact spacing"}
          className="flex items-center justify-center rounded-md" style={{ height: 26, padding: "0 8px", border: `1px solid ${T.border}`, color: T.sub, background: T.card, fontSize: 11, fontWeight: 600 }}>{density === "compact" ? "Compact" : "Cozy"}</button>
        <ThemeToggle mode={mode} setMode={setMode} /></div></div>
    <div className="p-3 sm:p-6 max-w-[1200px] mx-auto" style={{ overflowX: "clip" }}>{body}</div></div>);

  // Bare screenshot surface: no chrome, fixed width, plain canvas background. Puppeteer waits for
  // #stl-embed-ready to appear (data loaded) then captures #stl-embed-root.
  if (embed) return (
    <div id="stl-embed-root" style={{ width: 1200, background: T.canvas, ...FONT, padding: 24, boxSizing: "border-box" }}>
      {st.loading
        ? <div id="stl-embed-loading" style={{ height: 220 }} />
        : st.error
          ? <div id="stl-embed-error" style={{ color: T.bad, fontSize: 13 }}>{st.error}</div>
          : <div id="stl-embed-ready">{embed.tile === "stl" && <SpeedToLeadView store={st.store} range={range} />}</div>}
    </div>
  );

  if (st.loading) return shell(<LoadingScreen progress={st.progress} />);
  if (st.error) return shell(<div className="rounded-2xl p-4 text-sm" style={{ background: T.warnSoft, border: `1px solid ${T.warn}33`, color: T.ink }}>
    <div className="font-semibold mb-1" style={{ color: T.warn }}>Couldn’t load Google Sheets</div><div style={{ color: T.sub }}>{st.error}</div>
    <div className="mt-2" style={{ color: T.faint }}>Check the API key, that the Sheets API is enabled, and each workbook is shared “Anyone with the link → Viewer.”</div></div>);

  return shell(<>
    <div className="pb-2" style={{ position: "sticky", top: 0, zIndex: 30, background: T.canvas }}>
      <PinHeight />
      <ViewToggle view={view} setView={setView} />
      <FilterBar org={org} setOrg={setOrg} date={date} setDate={setDate} dir={st.dir} view={view} />
    </div>
    <div className={view === "marketing" ? "lh-mkt" : undefined}>
      <ExecutiveDashboard store={st.store} dir={st.dir} org={org} range={range} rangeFwd={rangeFwd} view={view} />
    </div>
    {(() => { const f = st.store ? dataFreshness(st.store) : []; if (!f.length) return null;
      const fmtD = (d) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
      return (<div className="flex items-center gap-2 flex-wrap text-[11px] mt-4" style={{ color: T.faint }}>
        <span className="w-1.5 h-1.5 rounded-full" style={{ background: T.good }} />
        <span style={{ color: T.sub }}>Live · Google Sheets</span>
        <span>· data current through {f.map((x) => `${x.label} ${fmtD(x.date)}`).join(" · ")}</span>
      </div>); })()}
    <Notes diagnostics={st.diagnostics} mode={st.mode} freshness={st.store ? dataFreshness(st.store) : []} />
    <details className="mt-5 text-[11px]" style={{ color: T.faint }}><summary style={{ cursor: "pointer", color: T.sub, userSelect: "none" }}>Details · build &amp; source</summary><p className="mt-2 leading-relaxed" style={{ color: T.faint }}>Phase 3 · auto-tab-union model · {st.mode === "google" ? "live Sheets via public API key" : "sample data (set API_KEY to go live)"} · build 2026-12-21 · v2-features-r157 (Google Sheets read limit: when several loads hit Google's reads-per-minute limit, the dashboard waits and tries again (up to 4 times, 15 to 60 s apart, shown on the loading screen) instead of failing, and no longer re-reads a workbook tab by tab after a limit error. Prior r156: Marketing › SEO targets shows only the lines with a goal; clicks, impressions, CTR, avg position and other no-goal lines sit behind a "Show all search details" dropdown. Prior r155: SEO targets read from Marketing Metrics/Planning C13. Prior r154: Marketing › Lead conversion tables add Opp → ARIP = ARIP opps ÷ opps of that source, for opp-first sources like RPEC. Prior r153: Lead contact rate: no separate window toggle, follows the main Period; counts every incoming text on the lead (new Lead Texts In tab). Prior r152: Marketing › Lead contact rate by source, industry standard: contacted = answered 1+ min call or text back within 24 h / 7 days / 30 days / any time (toggle), grouped inbound vs outbound, colored against the 80–85% benchmark. Prior r151: Marketing › Cadences: texts and replies now also count the two other Left Main cadence lines, 201-347-4337 and 973-435-8351 (Tech Admin), which sent most of the Christmas lead texts; before, Texts to leads showed 838 for December instead of 8,320. Prior r150: Marketing › Channel goals › PPL spend covers every PPL provider and adds a By provider table — leads, gross lead cost, refunds, SF net, paid (QuickBooks), paid per lead and share of paid for Property Leads, iSpeedToLead, LeadZolo, Motivated Leads. Prior r149: Marketing › Channel goals › PPL spend: Paid now comes from QuickBooks (PT2 Marketing vendor spend for the Pay Per Lead vendors) next to Salesforce gross lead cost and SF net; months QuickBooks hasn't posted fall back to SF net, marked est., and spend stuck in QuickBooks' Other column is flagged. Prior r148: Marketing › SEO: Today, Yesterday and other periods newer than the data now show the latest days Search Console (~2 days behind) and GA4 (~1 day) have, of the same length, with an amber note, instead of zeros. Prior r147: Marketing: Contact rate by person adds David's leads-created line — % of leads created in the period that an AM talked to (1+ min) after creation, median time and first AM to talk. Prior r146: Marketing: Contact rate by person reworked per Jared — AM = leads they claimed in the period and whether they had a 1+ min call on it after the claim; VP = opps with an appointment assigned to them in the period and whether they had a 1+ min call on it in the period; new Lead Calls 1min Contact Rate report. Prior r145: Marketing: new Contact after the appointment panel — for appointments whose start time has passed, the share where the opp's Acquisition Manager and, separately, the assigned VP had a 1+ minute call on that opp afterward, team and per person, from the new Salesforce reports Appts for Contact Rate and Opp Calls 1min Contact Rate (Calls workbook, hourly). Prior r144: Marketing: "Leads with a human conversation" and "Contact rate by lead source" are now one panel and one table: every lead source with the same columns (leads created, talked 1+ min, contact rate, time to first talk, never talked, more to 95%), counted one way from both smrtPhone call feeds, so Call Center and Texting show the same numbers everywhere. Prior r143: Marketing › Email: People counts Holiday Bonus leads correctly (Campaign sends count one person per email instead of 1 for the whole Campaign); the summary strip shows final numbers without the count-up animation, so it matches the campaign table. Prior r142: Marketing › Email: opens by email type now read the Salesforce report Emails Sent (Dashboard Feed), outgoing emails only, so no personal email addresses are loaded; replies drop out of that table. Prior r141: Marketing › new Email tab: Ryan's seller email nurture dashboard rebuilt from MassMailer's SendGrid events in Salesforce (new Homes Dashboard PT1 (MassMailer) workbook): emails sent, people, delivered / held / opened / clicked / bounced / dropped / unsubscribed against 2026 real estate goals, by campaign (Nurture Leads, Nurture Opps, Holiday Bonus, Contact Attempted drip, Follow Up drip, appointment emails), where people are in the nurture by step, results by email and sends by day; the Email KPIs table moved here from Lead Funnel. Prior r140: Marketing: sent goals on the cadence and email rows are colored by pace (green on pace, amber close, red behind, with how many should be sent by today) and say plainly what "available" and "sent" mean; Email KPIs add opens and replies by email type (nurture, seller campaigns, appointment confirmations, rep emails) from Salesforce email tracking (new Homes Dashboard PT1 (Email Tracking) workbook), with clicks, bounces and unsubscribes pointed to SendGrid; Talked to a human (Tier One) now also counts smrtDialer and other smrtPhone calls from the Calls workbook, so it matches Contact rate by lead source. Prior r139: Marketing › Channel goals: the cadence and email rows show a big red sent goal — texts / emails sent against available records × messages a month from the Marketing Metrics/Planning Leading indicator (1 a month for cadences, Growth and Life Cycle Opportunities; 10 for Life Cycle Leads), scaled to the period; an Email KPIs table under the goals with 2026 real-estate industry targets (open 30%+, click 2.5%+, bounce under 2%, unsubscribes under 0.5%, spam under 0.1%), which wait on SendGrid / MassMailer stats; new Contact rate by lead source panel (leads created with a 1+ minute answered smrtPhone call, every source, 95% goal) from the new Homes Dashboard PT1 (Calls) workbook; new smrtDialer campaign activity panel (dials, 1+ minute conversations, talk time by campaign) from the new Homes Dashboard PT1 (Dialer) workbook. Prior r138: Marketing › Channel goals: count goals (leads, opps, deals to ARIP, and the cadence call / text sub-goals) are whole numbers — a goal prorated to the period is rounded up, so a short period shows e.g. 1 deal instead of 0.6; revenue goals unchanged. Prior r137: The 95% human-contact metric (leads created that had a 1+ minute conversation) moved from Sales › Tier One to Marketing › Lead Funnel, under Channel goals. Prior r135: Underwriting › new Underwriting metrics section from Jackson's Dec 22 hand-off: revenue per property underwritten, closed revenue, properties underwritten, underwritten per closing, On Market accuracy (100% − average ABSOLUTE miss, per record) and Cents on the Dollar (avg sale ÷ (ARV − rehab), backed-out ARVs left out), with its own underwriter (main team / Other / one person), revenue-basis and back-end controls; monthly chart with a year-to-date line; revenue and accuracy by underwriter; closings and accuracy records behind the numbers. Replaces the r126 single-cell accuracy tiles. Prior r134: Marketing › SEO targets table: its header row no longer sticks over the rows while scrolling. Prior r133: Marketing › SEO targets rebuilt as one table: Clicks splits into branded + non-branded + search words hidden by Google so the lines add up to the total; CTR (all searches) and CTR on seller searches only are separate lines; each goal is one whole number for the period with its status and pace. Prior r132: Marketing › Channel goals: a "Live transfers (gross)" sub-row under Call Center and SMS — leads created in the period that were live transferred and connected (of those attempted), with their opps, ARIP and revenue, from the Lead x YTD (Live Transfer Attmpd/Connt) tab joined to Tier 1 Leads for Lead Source. Sales › Tier One › Talked to a human (1+ min): 95% goal on each card with a progress bar and how many more leads are needed; its data tabs (Tier 1 Talks - Leads / Opps) now exist in the Leads workbook. Marketing › new Cadences sub-tab: every cadence panel moved off Lead Funnel onto its own tab — a summary strip (cadence replies, leads / opps available to text, texts to leads / opps), Cadence texts, Cadence replies by line, Who replied, Copy vs ICP and What cadence replies said; the Cadence Replies tile moved there too. Channel goals keeps the Cadences Leads / Cadence Opps goal rows. Prior r131: Marketing › available to text: leads and opps available for SMS now come from the Salesforce reports Nurture Lead - SMS Texts and Nurture SMS - Opps (new hourly Coefficient tabs in the Cadences workbook), used everywhere an available count shows: Cadence texts tiles, Cadences Leads / Cadence Opps row subtitles and the email rows. Prior r130: Sales › Tier One › new "Talked to a human (1+ min)" panel: of the Call Center and Text Message Campaign leads created in the period, the share that has had at least one answered smrtPhone call of 1+ minute (on the lead, or on its opportunity once converted), by source and by created month, with the time from lead creation to that first conversation; from the new Tier 1 Talks - Leads / Tier 1 Talks - Opps tabs in the Leads workbook. Prior r129: Sales › new Tier One sub-tab: Call Center and Text Message Campaign leads and opps by Tier 1 Agent — leads created, converted, appointments, ARIPs, deal review, closed and revenue for the period, with a source switch (All / Call Center / Texting), stage-to-stage rates and a closed-deal list; from the new Tier 1 Leads / Tier 1 Opps tabs in the Leads workbook. Prior r128: Underwriting › Avg fee size: small print showed "undefined of N" (typo); now "X of N deals have a fee". Prior r127: Underwriting: new Contract reviews panel (set, attended, show rate, by assigned person), VP conversion to ARIP by appointment type (IPs, Virtuals, FUs, Contract reviews; an attended appointment converts when its opp enters ARIP on or after it), and Deals that died over the numbers after ARIP (Underwater, Seller backed out, Seller attorney killed deal, Underwriting is wrong, Can't list a Novate) vs deals out of ARIP, from a new optional Dead After ARIP tab. Prior r126: Underwriting › accuracy: Off Market Accuracy (cents on the dollar) and On Market Accuracy tiles read straight from the Underwriting Audit sheet (Leverage Closed Metrics Summary), found by their labels; not filtered by date or team, with a badge saying so; a missing or broken cell shows — and the reason. Prior r125: Marketing › SEO targets: target cards lined up in columns under the Google search numbers (Clicks → non-branded clicks, Impressions, CTR → seller-search CTR, Avg position), then website → lead, town pages and blog posts; each card shows the value, goal and status (On pace, Close, Behind, Waiting on data); count goals judged on pace. Prior r124: Marketing › email rows: a record only counts as "came back" when the cadence reply or reactivation is after its first email (reactivations on a later day). Prior r123: Marketing › Channel goals: the three email rows (Emails (Growth), Emails (Life Cycle Opportunities), Email (Life Cycle Leads)) get actuals from MassMailer emails logged in Salesforce (new "Email Sends" tab in the Cadences workbook, hourly): available records, emails sent, records that came back after an email, opps, ARIP and revenue. Prior r122: Channel goals now come from the Marketing Metrics/Planning sheet (read only): monthly Leads Created, Opps Created, Deals Created and Closed Revenue per channel; KPI_Targets_by_Role only maps channels to Lead Sources. Call / text cadence sub-goals keep their split, scaled to the plan. Prior r121: Pipeline: an open deal whose Total Forecasted Revenue is negative (back-end flips under contract — costs posted, sale not yet entered) now uses its Projected Net Revenue, so open pipeline and forecasts no longer go negative; closed deals unchanged. SEO / PPC target cards: goals now cover the whole period like the channel rows (This Month = full month); Google Ads cards say they're waiting on data, not on the link. Prior r120: Marketing › SEO targets: Blog posts counted automatically — a /resources/… page counts in the period it first shows up in GA4 or Search Console; SEO spend card removed for now. Prior r119: Marketing › Channel goals: SEO targets (C13) and PPC targets (C14) under the SEO and PPC rows — non-branded clicks, seller-search CTR, website-to-lead, town pages, blog posts, spend; ad impressions, clicks, CTR, landing page conversion, spend, cost per lead — from GSC: Queries, GA4: Landing pages, GA4: Google Ads and Salesforce website leads, with "waiting on" notes where a source isn't connected. Prior r118: Marketing › Copy vs ICP: reply rate by copy (each reply credited to the last cadence text before it) split by ICP band, plus by ICP total, ICP motivation and number of cadence texts received, opps to ARIP after a text, and a per-record list (stage, ICP, motivation, texts, cadences, last text and date, replied, ARIP). Prior r117: Marketing › What cadence replies said: each reply shows the cadence text it answers (cadence, step, date sent and the copy — the last cadence text to that lead / opp or phone before the reply), plus a cadence filter. Prior r116: Marketing › What cadence replies said: every incoming text and call to the reported cadence lines in the period — who (lead / opp, opens in Salesforce), which line, the text message or the call recording player, with Leads / Opps filters and STOP / opt-out flags. Prior r115: Marketing › Cadences Leads: Opps now = leads that replied and converted in the period (was every replying lead that had ever converted, all time); the row subtitle reads "not on DNC (N working / open)". Prior r114: Marketing › cadences: report only on Joey's, Ray's and Sam's cadence inboxes and All Cadence (7 numbers), for replies and texts sent; the completed-vs-sent check still uses every line. Prior r113: Marketing › Cadence texts: available records now from the All Leads / Opps without DNC Property tabs (working / dead / converted, open / dead / closed), share of available texted in the period, and a this-year table of what each cadence marked Completed (Sent SMS Leads / Opps tabs) vs Sent SMS actually sent. Prior r112: Marketing › Lead Funnel: Cadence texts panel (available to text, texts sent to leads / opps by cadence and month, the message copy per step, replies after a text, latest texts) and available / sent counts under Cadences Leads and Cadence Opps, from the new Cadence Texts Sent, Cadence Templates and Available … tabs in the Cadences workbook. Prior r111: Marketing: table column headers stay pinned under the filter bar while scrolling, on screens 1024px and wider. Prior r110: Marketing › Channel goals: new Google search subsection under the SEO row — Search Console clicks, impressions, CTR and impression-weighted average position for the period vs the same number of days before, best day, and clicks/impressions by month, from the "GSC: lvghomes.com" Coefficient tab in the SEO/PPC workbook. Not linked to leads yet. Prior r109: Marketing › Channel goals: "Other sources (not in plan)" breaks out into one sub-row per Lead Source (Website with no SEO/PPC detail, Goliath Data, Referral, Internal Call Center, (No lead source)…), each with leads, opps, deals to ARIP, realized, open and forecast; the sub-rows add up to the Other row. Prior r108: Marketing › Channel goals: Cadence Opps "Replied by call / by text" sub-rows take their own opps goals (channel_opps_call / channel_opps_text, Scope Value Cadence Opps). Prior r107: Marketing › Channel goals: Cadences Leads "Replied by call / by text" sub-rows take their own goals from KPI_Targets_by_Role (channel_leads_call / channel_leads_text, Scope Channel, Scope Value Cadences Leads). Prior r106: Marketing › Channel goals: new PPL spend subsection under the PPL row — Property Leads PPL leads from the PT3 Marketing workbook, gross Lead Cost by Created Date minus the cost of leads with PPL Refund Received = Yes, against a $7,500 monthly budget (prorated for the period), with this month's money-left thermometer, month-end pace and net spend by month. Prior r105: Marketing › Channel goals: a channel can be mapped to Lead Source + Lead Source Detail in the goals sheet ("Website: SEO", "Website: PPC"), so SEO and PPC get their own rows; Closed Opps borrow Lead Source Detail by Opportunity ID from All Opps. Prior r104: Marketing › Channel goals math made additive: Call Center / SMS rows = New + Reactivated (reactivated leads, opps, ARIP, closes and pipeline are moved out of their Lead Source row, by Secondary Lead Attribution, so nothing counts twice and the Total is unchanged); cadence Replied by call / by text credit each record once, by first reply, so they add up to the row. Prior r103: Marketing: the Replied by call / Replied by text sub-rows under Cadences Leads and Cadence Opps now carry their own opps, Deals to ARIP, realized revenue, open pipeline and forecast. Prior r102: Marketing: optional Converted Leads All Time tab (Lead ID → Converted Opportunity ID) links reactivated and cadence leads that converted to their opportunity's ARIP and revenue. Prior r101: Marketing › Lead Funnel: cadence and reactivated rows now carry Deals to ARIP, Realized revenue, Open pipeline and Forecasted revenue — matched by Opportunity ID to Closed Opps / Opps - ARIP and by opportunity name to the pipeline forecast, for every opp that replied or was reactivated on or before the period end; leads via their converted opportunity. Prior r100: Marketing › Lead Funnel: Cadences Leads / Cadence Opps get actuals from smrtPhone incoming calls and texts to the 16 cadence lines (Cadence Replies All Time tab in the new Homes Dashboard PT1 (Marketing Cadences) workbook; UTC CreatedDate read as the Eastern calendar day): What ID on an Opportunity → Cadence Opps (unique opps, plus those that entered ARIP in the period), Who ID on a Lead or Contact → Cadences Leads (unique people), with Replied by call / by text sub-rows; new Cadence Replies tile and Cadence replies by line / Who replied panels. Prior r99: Marketing › Lead Funnel: Call Center and SMS get indented "New" and "Reactivated" sub-rows in Channel goals and Lead conversion by source, and the Call Center / Texting tiles show reactivated leads beside new ones. Reactivated = status back to New Lead from any other status, by Edit Date, from the new Reactivated Leads All Time / Reactivated Opportunity All Time tabs; Secondary Lead Attribution Text Message Campaign → SMS, anything else → Call Center. Prior r98: Marketing › Lead Funnel: new Channel goals table above the tiles — for each planned channel, leads / opps / deals to ARIP against goal, the revenue goal, realized (closed) revenue, open pipeline and forecasted revenue (realized + open) with % of goal. Goals come from Context › KPI_Targets_by_Role rows with Scope Channel (channel_leads / channel_opps / channel_arip / channel_closed_revenue, Monthly, scaled to the period) and a new Lead Source(s) column; seeded from the Marketing Metrics/Planning sheet. SEO + PPC share the Website lead source and show as one row with combined goals; Cadences, Instagram and Emails show goal only until Salesforce has a Lead Source for them; every other source rolls into Other sources so the total reconciles. The Lead Funnel tiles become a one-row carousel with arrows (wraps to a grid when printed). Prior r97: Transactions › Time between stages: the ARIP → Close sub-tab is folded into By stage (its first row gives the same median — Duration ARIP to Closed equals Close Date − ARIP Date on every row); the panel now opens on By stage, with By rep beside it. Prior r96: Transactions › Time between stages applies the Stage conversion skip assumption: a closed deal with no Under Contract date goes under contract at close, and one with no Buyer ARIP date passes through Buyer ARIP at Under Contract, in By stage and By rep; the note counts the filled stages. Prior r95: Transactions › Time between stages: columns stay by Transaction Type, with Fix &amp; Flip split into Front-End and Back-End by Opportunity Record Type, in By stage, By rep and ARIP → Close. Record type is read from an optional "Opportunity Record Type" column on the Median Duration reports, else looked up by Opportunity ID from Stage History; a flip with any other record type falls back to the "Back-End ~" name prefix. Prior r93: Monthly comp plans rebuilt from Bhavin's Nov 13 r93 handoff. Compensation: one plan per calculator tab — Jul–Oct actuals with their own weights, targets, enrolled reps and notes; from Nov 2026 AM targets are per business day × the month's Mon–Fri business days (Nov 21, Dec 23, Jan 21), computed for every month with the Nov weights (Opps to ARIP 35%, Opps Created 8.5%, Leads Claimed 8.5%, Talk Time 5%, QCs 5%, Appts Set 13%, Appts Attended - Good 25%) and 0%-weight In Person / Virtual tracking columns; Follow-Up targets change to 4 / 60 / 48 from Nov. The plan month is the month the Period ends in; a month with no plan carries forward the latest one; multi-month Periods sum each month's target × its business-day share. Context › Comp_Plans accepts optional Month and Target columns. Comp targets come from the plan month, not KPI_Targets_by_Role. Adds Grade, Where to improve and Projected (month-end at current pace) columns, a Projected cash bonuses tile, and a Vice Presidents plan (In-Person Set 1/day, In-Person Attended 2/day, Contract Reviews 1/day, equal weights; provisional). Drops the Avg weighted score tile. "Attended - Good" counts every Appointment Met until Good is defined (provisional). Sales Overview: comp-plan KPI tiles take their targets from the plans (rep = own, team = sum, overview = sum across plans); "On pace for X of Y this month" on volume tiles; Conversion funnel panel; AM / VP of the Month on the overview, AM / VP / FUS of the Month and Week on their team views (VP provisional); Revenue attributed by VP moves to the Vice Presidents team view and a new Revenue attributed by AM window shows on the Acquisition Managers team view, with a single-row window on each rep's own view; Revenue & pipeline shows on individual views only; Calls Logged and the call-count rows removed (Talk Time and QCs stay); Rep trends and Conversion by rep removed; Rep scorecard drops Opps Assigned, Opps Deaded, Talk Time and QCs; Leads Deaded, Opps Deaded and Avg ICP · Appt Set on individual views only; choosing a team switches the Period to This Week; the "AMs + Follow-Up Specialists" team option is gone; aging opps on every individual view and no-shows not rebooked on Follow-Up views; Data notes start collapsed. Sales › Manager: summary tiles run Past dues → Called in late or missed → Appt feedback missing; new Accountability section (behind pace, grade movement, aging opps, ARIP → Deal Review backlog, contracts sent with no review, no-shows not rebooked; thresholds in MGR). Prior r92: Compensation summary shows business days left in the current month (Mon–Fri, today included), next to Cash bonuses earned. Prior r91: Sales sub-tabs reordered to Overview | Compensation | Manager; Manager sits behind a passcode (session unlock); Manager opens with a summary of the audit window plus three always-on tiles (called in late or missed, past dues, feedback missing); call-ins are on time only within 5 minutes before to 5 minutes after the appointment Start, and future appointments no longer count as misses. Prior r90: Rebuild of Bhavin's Nov 10 package + r88 + Comp Scorecard on main. Sales gets sub-tabs Overview | Manager | Compensation. Overview: In-Person / Virtual Set, Attended and Show Rate tiles; Contract Reviews Attended and VP In-Person Attended credited to the assigned VP (directory VPs only); Avg ICP · Appt Set and Opps Assigned off the main grid; call metrics, Opps Created and Appointments Set hidden at VP scope; VP 1-on-1 drops call tiles and the Virtual set column and gains VP to-dos (Called in on time, Past dues, Appointment outcomes) from the Claude Reports workbook; Contracts Sent reads Date and subject variants. Targets: Per Rep scope (each person owes the target; teams multiply, rates average) and Daily / Weekly periods; a single rep only ever sees a personal target (Rep, Per Rep or Role row). Manager: last working day audit (Friday + Saturday on Mondays), VP and AM tables with pooled subtotals, CHECK when nothing was set or attended, Follow-ups boxes and a past-due call list with Salesforce links. Compensation: AM and Follow-Up plans scored from the same KPIs, targets from Context, rules from Context › Comp_Plans. Year projection panel at the top of Sales: closed revenue so far this calendar year (Closed Opps YTD) + open pipeline forecast closing by Dec 31 at full value (plus past-due Pre Closing), shown by quarter and by stage; follows Team/Rep, ignores the date filter; no fixed annual target. Prior r87: Spend & ROI gets an "Attribution: By event date | By lead cohort" switch. Cohort follows the leads created in the range (Lead Create Date) through the Opportunity ID on the lead row ("oppId", or a future "Converted Opportunity ID") to their opps, ARIPs and closed deals to date; back-ends join their front-end by name. A banner shows how many converted leads carry an Opp ID per source and warns that outcomes are understated until the lead reports are refreshed. Forecast ROAS is n/a in cohort view. Prior r86: Labor now reaches into the pre-Rippling Wise era (Oct 2024 → Aug 2025): named Wise payments go through the roster by name, dated on payment date; memo "Tier 1" payments (no name) go to Call Center; unnamed transfers ("WISE INC") are excluded and tallied. Optional "Marketing Roster - Additions" tab (Legal first name / Legal last name / Title) adds people who aren't in Rippling. The Wise era is flagged as partial labor. Prior r85: Direct Mail gets a "Lifetime since first spend" row under its period row in both Spend & ROI tables; each lifetime metric turns on only when its own dataset reaches back to the first spend month (leads now do, via the new "Direct Mails Leads All Time x Month" tab — so lifetime CPL is live), and the rest show "pending" with a note saying which history is missing. r84 follow-up (r85): a lifetime source keeps its row (and lifetime line) in periods with no spend of its own; labor-coverage note explains the pre-Rippling (Wise) gap. Also: the ARIP dataset now also reads an "Opps - ARIP - All Time" tab, and the leads dataset ignores any "Converted …" tab so a future converted-leads report can't inflate Lead Funnel counts. Prior r83: Spend & ROI fills costs that haven't posted yet: a vendor billed each of the prior 3 months with no current-month bill is estimated at its 3-month average (split to sources the same way as its real bills), and contractor pay after the last recorded pay period is estimated at each source's 30-day run-rate; estimates are italic in the drill-down, counted in the header ("incl. estimates"), replaced automatically once the bill / payroll posts, and can be switched off ("Unposted costs: Actuals only"). Reactivated Leads tile now counts Dead → New Lead only (unique leads), matching blended CPL. Prior r82: Marketing tab split into two sub-tabs: "Lead Funnel" (default — the existing lead / opp / appointment / conversion / ICP tiles and panels, unchanged) and "Spend & ROI" (the r81 cost panel, now on its own sub-tab). Prior r81: Marketing efficiency panel added to the Marketing tab, fed by the new PT2 Marketing workbook. Spend = QuickBooks vendor spend (all-time pivot, unpivoted by month) mapped to lead source by the "Vendor x Lead Source - Context" tab: Software/Service vendors direct, Data vendors split by each source's trailing-3-month Software+Service spend, unmapped vendors shown as Unattributed. Labor = Rippling contractor pay for roster employees (legal first+last name match → title keyword: Call Center / Texting), spread over each pay period; "Include labor" toggle (default on). Per source: CPL (new leads by Create Date), blended CPL (+ Dead → New Lead revives), cost per opp (all opps), cost per ARIP, CAC (core customers; front-end + back-end = one; orphan back-ends add revenue only), blended CAC (+ Listing), LTV fixed at YTD avg fee (trailing 12 once Closed Opps history exists; company or by-source toggle; Listing and $0 front-ends excluded), LTV:CAC, ROAS actual and forecast (+ unweighted open pipeline through period end, past-due included). Sub-month ranges prorate by business days and are labeled estimated; "no bill posted yet" flag for vendors billed each of the prior 3 months; Direct Mail set to a lifetime window that activates once lead/closed history covers its spend. Prior r80: Accuracy panel reworked. (1) Deltas are now explicitly absolute so over- and under-valuations never cancel: headline "Avg |delta|" / "Median |delta|", plus a second row splitting the absolute miss into deals that sold OVER as-is (UW under-valued) vs UNDER as-is (UW over-valued), each with its own avg |delta| and count, and a non-cancelling "Sold under as-is" share replacing the old signed directional-bias number. (2) Attribution to team members everywhere possible: added "By due diligence specialist" breakouts alongside "By underwriter" in BOTH the cycle and accuracy panels. (3) The bottom chart now plots avg |delta| (left axis) AND deals closed (right axis) per close month as two color-coded bars on one dual-axis chart, with a small legend. Prior r79: (Added an "Avg fee size" tile to the accuracy panel — average realized revenue per closed deal, pulled from the Closed Opps join (Total Forecasted Revenue) that already supplies each deal's close date, so it follows the same close-date window; the sub shows how many of the in-window deals carry a fee. Live YTD avg ≈ $41K/deal (median ≈ $33K). Prior r78:Fixed "Awaiting UW". It was riding the date filter — it counted only pending underwrites whose appointment was set inside the selected window, so a narrow window showed a fraction (e.g. 391) of the real queue. A UW queue is a live snapshot, so it now ignores the date range entirely and counts every open underwrite (appt set, not yet complete), still honoring the Team/Rep scope; the tile is tagged "as of now" to match. The rest of the cycle panel (completed / median / p90 / distribution / by-underwriter / trend) stays windowed by appt-set date. Verified against live data: 756 genuinely-open opps (none future-dated, none already underwritten elsewhere, no duplicate opps). Prior r77:Back-End flip accuracy can now take the front-end opp's ARV directly from a "Front-End Opportunity: ARV" column on the row when present — no name matching, stable. Resolution order for a flip's basis is now: direct front-end ARV column → front-end matched by Opportunity Name → the back-end's own ARV → skip. The column is null today so behavior is unchanged until the report adds it (a "Front-End Opportunity: Opportunity ID" candidate is also read for a future stable join). Prior r76:Fixed the accuracy "Deals scored" cohort math. After the strict close-date gate went in (r75), the tile's denominator still used all closed rows while the scored count was in-window, so a narrow window showed e.g. "90 closed rows · 85 skipped (no basis/price)" — mislabeling out-of-window deals as missing a basis. The date gate now runs first and the cohort ("N closed in window") plus the skip count ("no basis/price") are both measured against the in-window set only; the flip-no-ARV counter likewise counts in-window flips only. All-time is unchanged (90 in window, 81 scored, 9 skipped). Prior r75:Underwriting date axes finalized. Cycle time is now windowed by appt-set date ("Date/Time is Appt Set") — the window shows the deals UW was requested on rather than the ones completed in it; this also fixes the "Awaiting UW" backlog, which under the old UW-complete axis was dropped to zero by any non-all-time window (pending rows have no complete date). The median-cycle-by-month trend regroups by appt-set month, and the cycle tag/labels updated to say "by appt-set date". Accuracy stays windowed by close date (Opp-ID join to Closed Opps) and is now strict: a closed deal with no matched close date appears only under the All-time window instead of in every window. Also fixed the accuracy as-is fallback to read the real second-column header "As Is Valuation.1" (the live sheet suffixes the duplicate) in addition to the de-dup form. Prior r74: Underwriting tab went live — Added a dedicated "ARIP → Deal Review by rep" breakout to the 1-on-1 AM/FU Focus view: a per-rep bar list of every AM and Follow-Up rate (reached ÷ entered, with the underlying counts), sourced from the Arips-to-Deal-Review report and credited by AM / Follow-Up tag. The team-blended % stays as the Results-row tile. Prior r72: The consolidated Focus view (VP Focus / AM-FU Focus) is now an opt-in "1-on-1 format" toggle rather than an automatic replacement: a Format switch (Default | 1-on-1 format) appears at the top of the Sales view whenever the scope is a VP or AM/FU team/rep. Default is OFF, so every scope — including VP and AM/FU teams — shows the classic Lagging/Leading grids, appointments panel, leaderboard, scorecard and conversion table by default; switching to "1-on-1 format" swaps in the consolidated Focus section. Prior r71: AM / FU Focus per-rep breakout: the separate Per-AM and Per-FU tables are now combined into ONE breakout (columns = Acquisition Managers first, then Follow-Up Specialists); a single-role scope still titles it "Per-AM"/"Per-FU" breakout, the mixed AM+FU scope titles it "Per-rep breakout". Prior r70: Per-rep breakout table (Per-AM / Per-FU / Per-VP): fixed the metric-name column collapsing to nothing once there were ~5+ reps — the old width formula (100 − reps×22%) went negative — by giving the metric column a fixed 200px width and letting rep columns share the rest. The metric column is now frozen when scrolling horizontally and the rep-name header row is frozen when scrolling vertically (a bounded scroll box with sticky cells); a print override drops the freeze/height so PDF export still renders the full table. Prior r69: AM / FU Focus tile layout reworked: Pipeline (forecast) and Closed Revenue are pulled out into a larger "Revenue" hero row above everything; the Results row drops to six tiles (Opps→ARIP, Deals Out of ARIP, ARIP→Deal Review, Revenue Out of ARIP, Avg Deal, Deals Closed); call metrics get their own "Call activity" row with a new Outbound Calls tile (outbound count + avg outbound duration) alongside the all-calls Calls Logged tile, Talk Time and QCs; the per-rep breakout gains Outbound calls + Avg outbound rows. Prior r68: Fixed AM / FU Focus "ARIP → Deal Review %": it was sourced from the transactions-workbook stage-history, which does not carry Acquisition-Manager / Follow-Up attribution, so the cohort came back empty (showed "no ARIP cohort") under AM/FU scope. It now reads the AM/FU-attributed "Arips to Deal Review" report (New Value = Deal Review, out-of-ARIP flag) — the same source the Rep scorecard's ARIP→Review column uses — over opps entering ARIP as the denominator, and it attributes to both the Acquisition Manager and the Follow-Up Specialist. Prior r67: AM / FU Focus "Appointments set" card now uses a split date axis: the set counts (Total / In Person / Virtual / Follow Up) count by appointment Created Date (when booked), while the show rate counts by Start date (whether the meeting fell in the window) — matching how appointments are set vs. attended. The per-rep breakout set-counts follow suit. Prior r66: AM / FU Focus call activity now counts every logged call rather than only outbound — matching the standalone Calls Logged tile — and the tile/breakout row are relabeled "Calls Logged". VP Focus still uses outbound-only, unchanged. Prior r65: Added a consolidated AM / FU Focus section that renders at the top of Sales whenever scope is the Acquisition Managers team, the Follow-Up Specialists team, the combined AMs+Follow-Up union, or a single AM/FU rep — mirroring the VP Focus layout. Appointments are credited to the rep who SET them (Created By); ARIP, revenue and deals are credited wherever the rep is tagged on the opp (Acquisition Manager 1/2 or Follow-Up). Two tile rows (Results: Opps→ARIP, Deals Out of ARIP, ARIP→Deal Review, Revenue Out of ARIP, Pipeline, Avg Deal, Deals Closed, Closed Revenue · Activity: Appts Set, Talk Time, Outbound Calls, QCs, Opps Created, Leads Claimed, Leads Deaded, Avg ICP), then card ① Appts attended→ARIP split In-Person vs Virtual+Follow-Up, card ② Appointments set with counts + show rate by type + blended, and a per-rep breakout split into an AM block and an FU block. Opps Assigned and Contracts Sent are dropped as VP-only. The usual Sales grids/panels are hidden under AM/FU scope, same as VP scope. Prior r64: Refined the metric order within each Per-VP section: Funnel & ARIP runs counts→ratios (Opps Assigned, Opps→ARIP, Deals Out of ARIP, then the conversion ratios, then ARIP→Deal Review); Appointments pairs each count with its show rate; Activity groups the call metrics together; Revenue runs pipeline→closed→efficiency. Prior r63: Per-VP breakout readability: metric labels brightened to full-contrast (from muted), row dividers strengthened, and zebra striping contrast increased across tables so rows are much easier to follow. Prior r62: Per-VP breakout is now comprehensive — it lists EVERY metric shown in the VP view (added Opps Assigned, Opps → ARIP, Deals Out of ARIP, Opps Created/Deaded, Avg ICP, Deals Closed, Avg Deal Size, Revenue Out of ARIP), grouped Funnel&ARIP / Appointments / Activity / Revenue — and the card is full-width like the other sections, VP names right-justified, metric names left. Prior r61: VP tiles refined: renamed "Deals → ARIP" to "Opps → ARIP" (it collided with "Deals Out of ARIP"); added a short one-line note clarifying that Opps → ARIP / Deals Out of ARIP / ARIP → Deal Review are three different measures; balanced both rows to 8 tiles — Results adds Deals Closed, Activity adds Opps Assigned + splits Outbound Calls out from Talk Time. Prior r60: Reorganized the VP view: metric tiles now sit ABOVE the VP Focus workspace in two aligned 7-tile rows — a "Results" row (ARIP→Deal Review, Deals→ARIP, Deals Out of ARIP, Revenue Out of ARIP, Pipeline, Avg Deal Size, Closed Revenue) then an "Activity & other" row (Contracts Sent, Talk Time, QCs, Deals Closed, Opps Created, Opps Deaded, Avg ICP) — followed by the VP Focus appointment-funnel cards and the Per-VP breakout. Re-added the "Deals → ARIP" tile. Incl. r59 Conversion by rep is back and now SCOPE-AWARE: All view shows every rep; a team scope shows that team's reps; a single rep shows that rep's team. Moved it to the bottom of the Sales view, under Revenue & pipeline. (Revenue attributed by VP stays All-view-only as a company VP comparison.) — they were rendering under team scopes (e.g. Vice Presidents) while still listing every rep/role, which read as inconsistent with the scoped header. Under a team scope the per-VP breakout covers the scoped people. Prior r57: Per-VP breakout card is now centered within its full-width section instead of left-aligned. Prior r56: De-cluttered the tiles under VP Focus: dropped the "N ·" number prefixes and uppercase labels, calmer VpStat tiles with more padding + consistent heights, and split them into two clearly-labeled groups ("Output" and "More metrics") instead of two cramped identical rows. Per-VP breakout re-balanced: instead of the packed table with a big empty right, it now fills a sized card (that sits cleanly on the grid texture) with fixed even columns + zebra so values line up and read as a tidy matrix. Prior r55: Palette tuned to the live Leverage site colors (deep navy, deep teal, mint, off-white); added a subtle site-style grid texture across the whole dashboard background (cards sit opaque on top); reworked the two data tables that read poorly — Per-VP breakout columns packed so the VPs sit beside the metric labels instead of flung to the edges, both tables get zebra striping, taller rows, and sentence-case headers, and Conversion-by-rep drops the heavy heat-shaded cells for a restrained clean read. Prior r54: Brand-polish refinement pass: subtle hover states on cards, table rows, tabs, and filters; softer branded chart tooltips (opaque card, rounded, shadow); section sub-headers de-capsed to sentence case with stronger contrast; smoother transitions throughout — all visual-only. Prior r53: Visual-only Leverage brand refresh — palette moved to deep navy / Leverage teal / mint / off-white: light mode drops the beige/gold for an off-white bg + clean white cards; dark mode keeps the navy foundation but swaps the generic green accent for the Leverage teal/mint family. Softer, larger corner radii; a restrained teal→navy gradient on the header; soft branded shadows with lighter borders; the main tabs use a soft teal selected-fill instead of a hard card; build/source history tucked behind this Details disclosure while the data-freshness line stays visible. No layout, section-order, metric, calculation, or VP Focus structural changes. Prior r52: VP layout: the Deals Closed / Avg Deal / Deals&Rev Out of ARIP / Opps Created&Deaded / Avg ICP tile strip moved up to sit directly above the Per-VP breakout, with a print page-break after the ARIP-&rarr;Deal-Review outcome-tile row so the strip + breakout start on a fresh PDF page. Per-VP breakout redesigned: transposed to metrics-down / VPs-across and grouped (Funnel / Appointments / Activity / Revenue) so it reads without a wide horizontal scroll. Prior r51: Bars now use traffic-light conditional formatting vs target — under 70% red, 70-99% yellow, 100%+ green — replacing the neutral-grey bars from r50; bars without a target fall back to accent green. KPI status warn threshold moved to 70%. Per-rep breakout bars (filtered and All-view team sections) are colored by each rep's role target where one exists. Prior r50: VP-scope de-clutter + design pass: (1) VP Focus is now the hero — the full Lagging/Leading card grids are replaced by one compact strip of the metrics VP Focus doesn't already show (Deals Closed, Avg Deal, Deals/Rev Out of ARIP, Opps Created/Deaded, Avg ICP); (2) one per-rep table instead of four — Team leaderboard, Revenue-by-VP, and Rep scorecard hidden for VP scope, with Rev/opp & Rev/appt folded into the Per-VP breakout; (3) Conversion-by-rep kept & trimmed as the single team drill-down; (4) the three revenue/pipeline charts consolidated into one panel; (5) global polish: removed ~20 per-tile LIVE badges for one freshness line up top, neutral-grey breakout bars (accent reserved for headline/status), removed unused chrome. Prior r49: VP Focus set-count-by-type AND show-rate-by-type now shown separately for both self-set appointments (③) and assigned-by-others appointments (④) — never combined. Prior r48: Fixed VP Focus metric #1: it is now OPPORTUNITIES assigned to the VP → ARIP (sourced from the Opps Assigned report, self-set = the VP created the opp), not appointments assigned. #2 attended→ARIP unchanged. Prior r47: VP Focus redesigned for readability + to sit natively in the dashboard: switched from a bright accent-bordered mega-card to the standard tile/card language, aligned breakout columns, cleaner ratio typography. Both the assigned and attended funnels now carry a self-set vs by-others routing breakout. Prior r46: Team/Rep filter scoped to the active tab's department — the Sales tab lists only Sales teams (Acquisition Managers, Follow-Up, Vice Presidents, Listing Partners, AMs+FU), and Underwriting only Underwriters; Dispositions/Transactions teams no longer bleed into Sales. A tab switch drops any out-of-department Team/Rep selection. Prior r45: VP drilldown revised: ARIP is now the count of the VP's opps entering ARIP in the SAME window (not a per-appointment name-join); assigned-&rarr;ARIP flags self-set (VP set it themselves) vs set-by-others; every metric gets a per-VP breakout table on the VP-team scope. Prior: consolidated "VP Focus" section renders at the top of Sales when scoped to the VP team or a single VP — appts-assigned→ARIP (by setter), appts-attended→ARIP by type (In Person/Virtual/Follow Up), self-set by type, show rate by type, ARIP→Deal Review %, Contracts Sent, VP outbound call activity (TT/calls/QCs/avg), pipeline forecast & closed rev. Team scope blends across VPs. Redundant tiles/panels absorbed by the section are hidden for VP scope to de-clutter. Appt type + call-direction taxonomy verified against live workbooks. Incl. r43 Coordination rename)</p></details>
  </>);
}
