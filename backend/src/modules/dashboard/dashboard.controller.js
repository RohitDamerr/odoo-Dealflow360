const PDFDocument = require("pdfkit");
const ExcelJS = require("exceljs");
const asyncHandler = require("../../utils/asyncHandler");
const ReportingService = require("../../services/reporting.service");

// The ONE place that decides "is this report request locked to just the
// caller" — reportScope() below applies it to the actual query, and every
// response (reports/exportPdf/exportXlsx) also reports this same boolean
// back as `scopedToSelf`, so a UI label ("Your own quotations" vs "Across
// the whole pipeline" — Dashboard.jsx) is driven by data FROM the backend
// instead of a second, independently-maintained `user.role === "sales_rep"`
// check that could silently drift from the real scoping rule (e.g. the day
// sales_manager becomes team-scoped instead of all-scope, this one line is
// the only place that needs to change for the label to follow automatically).
function isScopedToSelf(user) {
  return user.role === "sales_rep";
}

// sales_rep only ever sees their own numbers — force repId to the caller's
// own id regardless of what (if anything) they passed in the query, so
// ?repId=<someone else> can't be used to peek at another rep's reports.
// Every other role (admin/sales_manager/finance_ops) keeps whatever repId
// filter they asked for (or none — all-scope).
function reportScope(user, query) {
  return isScopedToSelf(user) ? { ...query, repId: user.id } : query;
}

class DashboardController {
  constructor(reportingService = new ReportingService()) {
    this.reportingService = reportingService;
  }

  reports = asyncHandler(async (req, res) => {
    const summary = await this.reportingService.getSummary(reportScope(req.user, req.validatedQuery));
    res.json({ success: true, data: { ...summary, scopedToSelf: isScopedToSelf(req.user) } });
  });

  exportPdf = asyncHandler(async (req, res) => {
    const summary = await this.reportingService.getSummary(reportScope(req.user, req.validatedQuery));
    const scopeLabel = isScopedToSelf(req.user) ? "Your own quotations" : "Across the whole pipeline";

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", "attachment; filename=dealflow360-report.pdf");

    const doc = new PDFDocument();
    doc.pipe(res);
    doc.fontSize(18).text("DealFlow360 — Sales Report", { underline: true });
    doc.fontSize(10).fillColor("gray").text(`Scope: ${scopeLabel}`).fillColor("black");
    doc.moveDown();
    doc.fontSize(12).text(`Quotes Created: ${summary.quotesCreated}`);
    doc.text(`Avg Blended Risk Score: ${summary.avgBlendedRiskScore.toFixed(2)}`);
    if (summary.topDiscountedProduct) {
      doc.text(`Top Discounted Product: ${summary.topDiscountedProduct.productName} (${summary.topDiscountedProduct.avgDiscountPercent.toFixed(1)}%)`);
    }
    doc.moveDown().text("By Status:");
    summary.byStatus.forEach((s) => doc.text(`  ${s.status}: ${s.count}`));
    doc.end();
  });

  exportXlsx = asyncHandler(async (req, res) => {
    const summary = await this.reportingService.getSummary(reportScope(req.user, req.validatedQuery));
    const scopeLabel = isScopedToSelf(req.user) ? "Your own quotations" : "Across the whole pipeline";

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Report");
    sheet.addRow(["Metric", "Value"]);
    sheet.addRow(["Scope", scopeLabel]);
    sheet.addRow(["Quotes Created", summary.quotesCreated]);
    sheet.addRow(["Avg Blended Risk Score", summary.avgBlendedRiskScore]);
    if (summary.topDiscountedProduct) {
      sheet.addRow(["Top Discounted Product", `${summary.topDiscountedProduct.productName} (${summary.topDiscountedProduct.avgDiscountPercent.toFixed(1)}%)`]);
    }
    sheet.addRow([]);
    sheet.addRow(["Status", "Count"]);
    summary.byStatus.forEach((s) => sheet.addRow([s.status, s.count]));

    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", "attachment; filename=dealflow360-report.xlsx");
    await workbook.xlsx.write(res);
    res.end();
  });
}

module.exports = DashboardController;
