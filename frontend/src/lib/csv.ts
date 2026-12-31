/** CSV files as a Spanish spreadsheet opens them: semicolons and decimal commas. */

type Cell = string | number | null | undefined;

function cell(value: Cell): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value).replace(".", ",");
  // A name from a broker's file must not run as a formula.
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows: Cell[][]): string {
  return rows.map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
}

export function saveFile(name: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function saveCsv(name: string, rows: Cell[][]): void {
  // Excel reads the file as UTF-8 only with the mark in front.
  saveFile(name, `\uFEFF${toCsv(rows)}`, "text/csv;charset=utf-8");
}
