import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import ExcelJS from "exceljs";

// Shared export for every list page — same `columns` definition drives both
// the on-screen table AND these exports, so what you export is always
// exactly what you're looking at (never a separate, silently-drifting copy).
// `columns`: [{ header, key }] — `key` can be a dotted path ("product.name")
// or a function (row) => value, for fields that need light formatting.
function resolveValue(row, key) {
  if (typeof key === "function") return key(row);
  return key.split(".").reduce((v, k) => v?.[k], row);
}

export function exportRowsToPdf({ title, columns, rows, filename }) {
  const doc = new jsPDF();
  doc.setFontSize(14);
  doc.text(title, 14, 16);
  doc.setFontSize(9);
  doc.text(`Exported ${new Date().toLocaleString()} · ${rows.length} row(s)`, 14, 22);

  autoTable(doc, {
    startY: 28,
    head: [columns.map((c) => c.header)],
    body: rows.map((row) => columns.map((c) => String(resolveValue(row, c.key) ?? ""))),
    styles: { fontSize: 8, cellPadding: 3 },
    headStyles: { fillColor: [40, 59, 43] }, // olive primary
  });

  doc.save(filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
}

export async function exportRowsToXlsx({ title, columns, rows, filename }) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(title.slice(0, 31)); // Excel sheet name limit

  sheet.columns = columns.map((c) => ({ header: c.header, key: c.header, width: 22 }));
  sheet.getRow(1).font = { bold: true };
  for (const row of rows) {
    sheet.addRow(columns.map((c) => resolveValue(row, c.key) ?? ""));
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
