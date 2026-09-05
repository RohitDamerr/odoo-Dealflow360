import api from "./client";

// Export endpoints require the same Bearer auth as everything else — a plain
// <a href> can't attach that header, so these fetch as a blob through axios
// (interceptor attaches the token same as any other call) and trigger the
// browser's save dialog manually.
async function downloadViaBlob(path, params, filename) {
  const response = await api.get(path, { params, responseType: "blob" });
  const url = window.URL.createObjectURL(new Blob([response.data]));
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
