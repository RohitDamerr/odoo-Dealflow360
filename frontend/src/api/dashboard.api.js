import api from "./client";

// Export endpoints require the same Bearer auth as everything else — a plain
// <a href> can't attach that header, so these fetch as a blob through axios
// (interceptor attaches the token same as any other call) and trigger the
// browser's save dialog manually.
async function downloadViaBlob(path, params, filename) {
  const response = await api.get(path, { params, responseType: "blob" });
  const blob = response.data;

  // If the request actually failed server-side (expired token, permission
  // denied, whatever), the body is still a JSON error — but because
  // responseType is "blob", axios doesn't parse it, so without this check
  // the error JSON would silently download as a "report.pdf" full of
  // garbage text instead of surfacing the real error.
  if (blob.type && blob.type.includes("json")) {
    const text = await blob.text();
    let message = "Export failed";
    try {
      message = JSON.parse(text).message || message;
    } catch {
      // not JSON either — keep the generic message
    }
    throw new Error(message);
  }

  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

export const DashboardApi = {
  async reports(params = {}) {
    const { data } = await api.get("/dashboard/reports", { params });
    return data.data;
  },
  exportPdf(params = {}) {
    return downloadViaBlob("/dashboard/reports/export.pdf", params, "dealflow360-report.pdf");
  },
  exportXlsx(params = {}) {
    return downloadViaBlob("/dashboard/reports/export.xlsx", params, "dealflow360-report.xlsx");
  },
};
