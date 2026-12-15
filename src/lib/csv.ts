/**
 * CSV for spreadsheets (Excel, Google Sheets). Every cell is quoted; cells that a spreadsheet would run as a
 * formula (=, +, -, @, tab, CR) are prefixed with ' so exported member data can never execute.
 */
export function toCsv(header: readonly string[], rows: ReadonlyArray<ReadonlyArray<string | number | boolean | null | undefined>>): string {
  const cell = (v: string | number | boolean | null | undefined) => {
    let s = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  // A byte-order mark so Excel opens the ₹ sign and Kannada names correctly.
  return "﻿" + [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
