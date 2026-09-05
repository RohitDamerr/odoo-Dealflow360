// Hand-built OpenAPI 3.0 spec — every route's actual query/path params and
// request body schema, mirrored 1:1 from each module's *.validation.js (the
// real source of truth; if these two ever disagree, validation.js wins and
// this file has drifted). Path params are auto-derived from the path string's
// {name} segments, so only query/body need declaring per route.

const ROLE_ENUM = ["admin", "sales_rep", "sales_manager", "finance_ops", "customer_portal"];
const TIER_ENUM = ["bronze", "silver", "gold"];
const RECURRING_ENUM = ["monthly", "quarterly", "yearly"];
const ADJUSTMENT_ENUM = ["none", "percent_off", "fixed_price"];
const QUOTATION_STATUS_ENUM = ["draft", "pending_approval", "approved", "rejected", "sent", "negotiation", "confirmed"];
const LINE_TYPE_ENUM = ["one_time", "subscription"];
const APPROVAL_STATUS_ENUM = ["pending", "approved", "rejected", "returned"];
const APPROVAL_LEVEL_ENUM = ["manager", "finance"];
const FULFILLMENT_STATUS_ENUM = ["fulfilled", "backorder"];
const DEAL_HEALTH_STATUS_ENUM = ["open", "nudged", "escalated", "resolved"];

const CUID = { type: "string", minLength: 20, maxLength: 30, pattern: "^[a-zA-Z0-9]+$", description: "Prisma cuid()" };

function q(name, schema, description) {
  return { name, in: "query", required: false, schema, description };
}
const PAGE_PARAMS = [
  q("page", { type: "integer", minimum: 1 }, "default 1"),
  q("limit", { type: "integer", minimum: 1, maximum: 100 }, "default 20, max 100"),
];

const LINE_ITEM_SCHEMA = {
  type: "object",
  required: ["productId", "qty"],
  properties: {
    productId: CUID,
    qty: { type: "integer", minimum: 1 },
    discountPercent: { type: "number", minimum: 0, maximum: 100, default: 0 },
    lineType: { type: "string", enum: LINE_TYPE_ENUM, default: "one_time" },
    subscriptionPlanId: { ...CUID, description: "Required only when lineType=subscription" },
  },
};

const ROUTES = [
  { method: "get", path: "/health", tag: "Health", summary: "Liveness check", auth: false },

  // --- Auth ---
  {
    method: "post", path: "/auth/signup", tag: "Auth", summary: "Open self-signup — role is a real, required choice, all 5 roles including customer_portal (no auth gate)", auth: false,
    body: { type: "object", required: ["name", "email", "password", "role"], properties: { name: { type: "string", minLength: 2, maxLength: 80 }, email: { type: "string", format: "email" }, password: { type: "string", minLength: 8 }, role: { type: "string", enum: ROLE_ENUM, description: "Required — any of the 5 roles, admin and customer_portal included. Deliberately ungated: anyone can create an account of any role. If customer_portal, the linked Customer record is resolved automatically (reused if one already matches this email, created fresh otherwise) — never a client-supplied customerId" } } },
  },
  {
    method: "post", path: "/auth/register", tag: "Auth", summary: "Admin-only: create a user of any internal role, returns a token pair for it immediately", auth: true,
    body: { type: "object", required: ["name", "email", "password", "role"], properties: { name: { type: "string", minLength: 2, maxLength: 80 }, email: { type: "string", format: "email" }, password: { type: "string", minLength: 8 }, role: { type: "string", enum: ROLE_ENUM.filter((r) => r !== "customer_portal"), description: "A real, required choice — any internal password-based role. customer_portal is excluded (no password, needs a customerId — use POST /customers/{id}/portal-invite instead)" } } },
  },
  {
    method: "post", path: "/auth/login", tag: "Auth", summary: "Internal login (response never echoes back the account's role)", auth: false,
    body: { type: "object", required: ["email", "password"], properties: { email: { type: "string", format: "email" }, password: { type: "string" }, role: { type: "string", enum: ROLE_ENUM, description: "Optional client-side sanity check only, checked after password verifies — never trusted for the actual JWT role" } } },
  },
  {
    method: "post", path: "/auth/logout", tag: "Auth", summary: "Revoke a refresh token if provided (access token is stateless, just expires on its own)", auth: false,
    body: { type: "object", properties: { refreshToken: { type: "string", pattern: "^[a-f0-9]+$", minLength: 20, description: "Optional — if provided, this refresh token is revoked too" } } },
  },
  { method: "get", path: "/auth/me", tag: "Auth", summary: "Current logged-in user's profile (fresh from DB, never includes password)", auth: true },
  {
    method: "post", path: "/auth/refresh", tag: "Auth", summary: "Exchange a valid refresh token for a new access+refresh pair (rotates the old one)", auth: false,
    body: { type: "object", required: ["refreshToken"], properties: { refreshToken: { type: "string", pattern: "^[a-f0-9]+$", minLength: 20 } } },
  },
  {
    method: "post", path: "/auth/bootstrap-admin", tag: "Auth", summary: "One-time: create the first admin (fails once any admin exists)", auth: false,
    body: { type: "object", required: ["name", "email", "password"], properties: { name: { type: "string", minLength: 2, maxLength: 80 }, email: { type: "string", format: "email" }, password: { type: "string", minLength: 8 } } },
  },
  {
    method: "post", path: "/auth/portal/request-link", tag: "Auth", summary: "Request a customer portal magic link", auth: false,
    body: { type: "object", required: ["email"], properties: { email: { type: "string", format: "email" } } },
  },
  {
    method: "get", path: "/auth/portal/verify", tag: "Auth", summary: "Verify a magic link, issue a session", auth: false,
    query: [q("token", { type: "string", pattern: "^[a-f0-9]+$", minLength: 20 }, "raw token from the emailed/returned link")],
  },

  // --- Users ---
  {
    method: "post", path: "/users", tag: "Users", summary: "Admin: create an internal user of any role", auth: true,
    body: {
      type: "object", required: ["name", "email", "role"],
      properties: {
        name: { type: "string", minLength: 2, maxLength: 80 },
        email: { type: "string", format: "email" },
        role: { type: "string", enum: ROLE_ENUM },
        password: { type: "string", minLength: 8, description: "Required unless role=customer_portal (forbidden if so)" },
        customerId: { ...CUID, description: "Required only when role=customer_portal" },
      },
    },
  },
  { method: "get", path: "/users", tag: "Users", summary: "Admin: list internal users", auth: true, query: PAGE_PARAMS },

  // --- Products ---
  {
    method: "post", path: "/products", tag: "Products", summary: "Create a product (+ variants)", auth: true,
    body: {
      type: "object", required: ["name", "category", "price", "unit"],
      properties: {
        name: { type: "string", minLength: 1, maxLength: 120 },
        category: { type: "string", minLength: 1, maxLength: 60 },
        price: { type: "number", minimum: 0 },
        unit: { type: "string", minLength: 1, maxLength: 30 },
        taxPercent: { type: "number", minimum: 0, maximum: 100, default: 0 },
        description: { type: "string", maxLength: 2000 },
        isSubscription: { type: "boolean", default: false },
        recurringCycle: { type: "string", enum: RECURRING_ENUM, description: "Required if isSubscription=true, forbidden otherwise" },
        quantityOnHand: { type: "integer", minimum: 0, default: 0 },
        variants: {
          type: "array", default: [],
          items: { type: "object", required: ["attribute", "value"], properties: { attribute: { type: "string", minLength: 1, maxLength: 60 }, value: { type: "string", minLength: 1, maxLength: 60 }, extraPrice: { type: "number", default: 0 } } },
        },
      },
    },
  },
  { method: "get", path: "/products", tag: "Products", summary: "List products (category/search filter)", auth: true, query: [...PAGE_PARAMS, q("category", { type: "string", maxLength: 60 }), q("q", { type: "string", maxLength: 120 }, "search name/description")] },
  { method: "get", path: "/products/{id}", tag: "Products", summary: "Get one product", auth: true },
  {
    method: "patch", path: "/products/{id}", tag: "Products", summary: "Update a product", auth: true,
    body: { type: "object", properties: { name: { type: "string" }, category: { type: "string" }, price: { type: "number" }, unit: { type: "string" }, taxPercent: { type: "number" }, description: { type: "string" }, isSubscription: { type: "boolean" }, recurringCycle: { type: "string", enum: RECURRING_ENUM }, quantityOnHand: { type: "integer" }, variants: { type: "array", items: { type: "object" } } } },
  },
  { method: "delete", path: "/products/{id}", tag: "Products", summary: "Deactivate a product", auth: true },

  // --- Pricelists ---
  {
    method: "put", path: "/pricelists", tag: "Pricelists", summary: "Upsert a (product, tier, currency) price row", auth: true,
    body: {
      type: "object", required: ["productId", "tier", "currency"],
      properties: {
        productId: CUID,
        tier: { type: "string", enum: TIER_ENUM },
        currency: { type: "string", minLength: 3, maxLength: 3, description: "ISO code, e.g. USD" },
        adjustmentType: { type: "string", enum: ADJUSTMENT_ENUM, default: "none" },
        adjustmentValue: { type: "number", description: "Required unless adjustmentType=none" },
      },
    },
  },
  { method: "get", path: "/pricelists", tag: "Pricelists", summary: "List price rows", auth: true, query: [...PAGE_PARAMS, q("productId", CUID), q("tier", { type: "string", enum: TIER_ENUM })] },
  { method: "delete", path: "/pricelists/{id}", tag: "Pricelists", summary: "Delete a price row", auth: true },

  // --- Discount Tiers ---
  { method: "get", path: "/discount-tiers/config", tag: "Discount Tiers", summary: "Get tier/category ceilings + escalation threshold", auth: true },
  {
    method: "put", path: "/discount-tiers/config", tag: "Discount Tiers", summary: "Save tier/category ceilings + escalation threshold", auth: true,
    body: {
      type: "object", required: ["tierCeilings", "financeEscalationThreshold"],
      properties: {
        tierCeilings: { type: "array", minItems: 1, items: { type: "object", required: ["tier", "maxDiscount"], properties: { tier: { type: "string", enum: TIER_ENUM }, maxDiscount: { type: "number", minimum: 0, maximum: 100 } } } },
        categoryCeilings: { type: "array", default: [], items: { type: "object", required: ["category", "maxDiscount"], properties: { category: { type: "string", minLength: 1, maxLength: 60 }, maxDiscount: { type: "number", minimum: 0, maximum: 100 } } } },
        financeEscalationThreshold: { type: "integer", minimum: 0 },
      },
    },
  },

  // --- Quotations ---
  {
    method: "get", path: "/quotations/discount-check", tag: "Quotations", summary: "Live per-line discount check (no DB write)", auth: true,
    query: [q("productId", CUID, undefined), q("customerId", CUID, undefined), q("discountPercent", { type: "number", minimum: 0, maximum: 100 })],
  },
  {
    method: "post", path: "/quotations", tag: "Quotations", summary: "Create a draft quotation", auth: true,
    body: { type: "object", required: ["customerId", "lines"], properties: { customerId: CUID, lines: { type: "array", minItems: 1, items: LINE_ITEM_SCHEMA } } },
  },
  { method: "get", path: "/quotations", tag: "Quotations", summary: "List quotations (role-scoped)", auth: true, query: [...PAGE_PARAMS, q("status", { type: "string", enum: QUOTATION_STATUS_ENUM })] },
  { method: "get", path: "/quotations/{id}", tag: "Quotations", summary: "Get one quotation", auth: true },
  { method: "get", path: "/quotations/{id}/upsell-suggestions", tag: "Quotations", summary: "Ranked upsell suggestions for this cart", auth: true },
  { method: "get", path: "/quotations/{id}/messages", tag: "Quotations", summary: "Rep's view of the negotiation thread", auth: true },
  { method: "post", path: "/quotations/{id}/messages", tag: "Quotations", summary: "Rep responds in the negotiation thread", auth: true, body: { type: "object", required: ["comment"], properties: { quotationLineId: CUID, comment: { type: "string", minLength: 1, maxLength: 1000 } } } },
  {
    method: "patch", path: "/quotations/{id}/lines", tag: "Quotations", summary: "Replace a draft quotation's lines", auth: true,
    body: { type: "object", required: ["lines"], properties: { lines: { type: "array", minItems: 1, items: LINE_ITEM_SCHEMA } } },
  },
  { method: "post", path: "/quotations/{id}/submit", tag: "Quotations", summary: "Compute blended risk score, route for approval", auth: true },

  // --- Approvals ---
  { method: "get", path: "/approvals", tag: "Approvals", summary: "List approval requests", auth: true, query: [...PAGE_PARAMS, q("status", { type: "string", enum: APPROVAL_STATUS_ENUM }), q("level", { type: "string", enum: APPROVAL_LEVEL_ENUM })] },
  { method: "get", path: "/approvals/{id}", tag: "Approvals", summary: "Get one approval request", auth: true },
  { method: "post", path: "/approvals/{id}/approve", tag: "Approvals", summary: "Approve (escalates to next level or finalizes)", auth: true, body: { type: "object", properties: { reason: { type: "string", minLength: 1, maxLength: 500 } } } },
  { method: "post", path: "/approvals/{id}/reject", tag: "Approvals", summary: "Reject", auth: true, body: { type: "object", required: ["reason"], properties: { reason: { type: "string", minLength: 1, maxLength: 500 } } } },
  { method: "post", path: "/approvals/{id}/return", tag: "Approvals", summary: "Return for revision", auth: true, body: { type: "object", required: ["reason"], properties: { reason: { type: "string", minLength: 1, maxLength: 500 } } } },

  // --- Warehouses ---
  { method: "post", path: "/warehouses", tag: "Warehouses", summary: "Create a warehouse", auth: true, body: { type: "object", required: ["name"], properties: { name: { type: "string", minLength: 1, maxLength: 120 }, shippingCostWeight: { type: "number", minimum: 0, default: 1 } } } },
  { method: "get", path: "/warehouses", tag: "Warehouses", summary: "List warehouses", auth: true },
  { method: "patch", path: "/warehouses/{id}", tag: "Warehouses", summary: "Update a warehouse", auth: true, body: { type: "object", properties: { name: { type: "string" }, shippingCostWeight: { type: "number" } } } },
  { method: "delete", path: "/warehouses/{id}", tag: "Warehouses", summary: "Deactivate a warehouse", auth: true },
  { method: "put", path: "/warehouses/{id}/stock", tag: "Warehouses", summary: "Set stock level for a product", auth: true, body: { type: "object", required: ["productId", "quantityOnHand"], properties: { productId: CUID, quantityOnHand: { type: "integer", minimum: 0 } } } },
  { method: "get", path: "/warehouses/{id}/stock", tag: "Warehouses", summary: "List stock rows for a warehouse", auth: true, query: [...PAGE_PARAMS, q("productId", CUID)] },

  // --- Fulfillment ---
  { method: "get", path: "/fulfillment", tag: "Fulfillment", summary: "List fulfillment split rows", auth: true, query: [...PAGE_PARAMS, q("status", { type: "string", enum: FULFILLMENT_STATUS_ENUM }), q("warehouseId", CUID)] },
  { method: "get", path: "/fulfillment/{quotationId}", tag: "Fulfillment", summary: "Persisted split detail for one order", auth: true },
  { method: "get", path: "/fulfillment/{quotationId}/suggestion", tag: "Fulfillment", summary: "Preview suggested split (no DB write)", auth: true },
  { method: "post", path: "/fulfillment/{quotationId}/accept", tag: "Fulfillment", summary: "Accept the suggested split", auth: true },
  {
    method: "post", path: "/fulfillment/{quotationId}/override", tag: "Fulfillment", summary: "Persist a manual split", auth: true,
    body: {
      type: "object", required: ["lines"],
      properties: {
        lines: {
          type: "array", minItems: 1,
          items: {
            type: "object", required: ["quotationLineId", "allocations"],
            properties: {
              quotationLineId: CUID,
              allocations: { type: "array", minItems: 1, items: { type: "object", required: ["warehouseId", "qty"], properties: { warehouseId: CUID, qty: { type: "integer", minimum: 1 } } } },
            },
          },
        },
      },
    },
  },

  // --- Customers ---
  { method: "post", path: "/customers", tag: "Customers", summary: "Create a customer", auth: true, body: { type: "object", required: ["name", "email"], properties: { name: { type: "string", minLength: 1, maxLength: 120 }, email: { type: "string", format: "email" }, tier: { type: "string", enum: TIER_ENUM, default: "bronze" } } } },
  { method: "get", path: "/customers", tag: "Customers", summary: "List/search customers", auth: true, query: [...PAGE_PARAMS, q("q", { type: "string", maxLength: 120 })] },
  { method: "get", path: "/customers/{id}", tag: "Customers", summary: "Get one customer", auth: true },
  { method: "patch", path: "/customers/{id}", tag: "Customers", summary: "Update a customer", auth: true, body: { type: "object", properties: { name: { type: "string" }, email: { type: "string", format: "email" }, tier: { type: "string", enum: TIER_ENUM } } } },
  { method: "post", path: "/customers/{id}/portal-invite", tag: "Customers", summary: "Provision portal login + send first magic link", auth: true },

  // --- Portal (customer_portal only) ---
  { method: "get", path: "/portal/quotations", tag: "Portal", summary: "customer_portal: list my own quotations", auth: true, query: [...PAGE_PARAMS, q("status", { type: "string", enum: QUOTATION_STATUS_ENUM })] },
  { method: "get", path: "/portal/quotations/{id}", tag: "Portal", summary: "customer_portal: view my own quotation", auth: true },
  { method: "get", path: "/portal/quotations/{id}/messages", tag: "Portal", summary: "customer_portal: negotiation thread", auth: true },
  { method: "post", path: "/portal/quotations/{id}/comment", tag: "Portal", summary: "customer_portal: add a comment", auth: true, body: { type: "object", required: ["comment"], properties: { quotationLineId: CUID, comment: { type: "string", minLength: 1, maxLength: 1000 } } } },
  { method: "post", path: "/portal/quotations/{id}/counter-discount", tag: "Portal", summary: "customer_portal: propose a new discount", auth: true, body: { type: "object", required: ["quotationLineId", "discountPercent"], properties: { quotationLineId: CUID, discountPercent: { type: "number", minimum: 0, maximum: 100 }, comment: { type: "string", maxLength: 1000 } } } },
  { method: "post", path: "/portal/quotations/{id}/confirm", tag: "Portal", summary: "customer_portal: confirm (may re-enter approval)", auth: true },

  // --- Upsell Rules ---
  { method: "post", path: "/upsell-rules", tag: "Upsell Rules", summary: "Admin: create a product pairing", auth: true, body: { type: "object", required: ["sourceProductId", "suggestedProductId"], properties: { sourceProductId: CUID, suggestedProductId: CUID, coPurchaseWeight: { type: "number", minimum: 0, default: 1 }, promoted: { type: "boolean", default: false }, minMarginThreshold: { type: "number", minimum: 0, maximum: 100, default: 0 } } } },
  { method: "get", path: "/upsell-rules", tag: "Upsell Rules", summary: "Admin: list pairings", auth: true, query: [...PAGE_PARAMS, q("sourceProductId", CUID)] },
  { method: "delete", path: "/upsell-rules/{id}", tag: "Upsell Rules", summary: "Admin: delete a pairing", auth: true },

  // --- Deal Health ---
  { method: "post", path: "/deal-health/scan", tag: "Deal Health", summary: "Run stalled-deal + discount-anomaly detection", auth: true },
  { method: "get", path: "/deal-health/alerts", tag: "Deal Health", summary: "List alerts", auth: true, query: [...PAGE_PARAMS, q("status", { type: "string", enum: DEAL_HEALTH_STATUS_ENUM })] },
  { method: "post", path: "/deal-health/alerts/{id}/nudge", tag: "Deal Health", summary: "Mark an alert nudged", auth: true },
  { method: "post", path: "/deal-health/alerts/{id}/escalate", tag: "Deal Health", summary: "Mark an alert escalated", auth: true },
  { method: "post", path: "/deal-health/alerts/{id}/resolve", tag: "Deal Health", summary: "Resolve an alert", auth: true },

  // --- Dashboard ---
  {
    method: "get", path: "/dashboard/reports", tag: "Dashboard", summary: "Aggregate sales metrics (JSON)", auth: true,
    query: [q("periodDays", { type: "integer", minimum: 1 }, "last N days"), q("repId", CUID), q("status", { type: "string", enum: QUOTATION_STATUS_ENUM }), q("productId", CUID)],
  },
  {
    method: "get", path: "/dashboard/reports/export.pdf", tag: "Dashboard", summary: "Same metrics as a PDF", auth: true,
    query: [q("periodDays", { type: "integer", minimum: 1 }), q("repId", CUID), q("status", { type: "string", enum: QUOTATION_STATUS_ENUM }), q("productId", CUID)],
  },
  {
    method: "get", path: "/dashboard/reports/export.xlsx", tag: "Dashboard", summary: "Same metrics as an Excel file", auth: true,
    query: [q("periodDays", { type: "integer", minimum: 1 }), q("repId", CUID), q("status", { type: "string", enum: QUOTATION_STATUS_ENUM }), q("productId", CUID)],
  },

  // --- Audit Log ---
  { method: "get", path: "/audit-log", tag: "Audit Log", summary: "Read the audit trail (filterable)", auth: true, query: [...PAGE_PARAMS, q("entityType", { type: "string", maxLength: 60 }), q("entityId", { type: "string", maxLength: 60 })] },
];

const STANDARD_RESPONSES = {
  200: { description: "Success" },
  201: { description: "Created" },
  400: { description: "Validation failed" },
  401: { description: "Not authenticated" },
  403: { description: "Insufficient permissions" },
  404: { description: "Not found" },
  409: { description: "Conflict (business-rule violation)" },
};

function extractPathParams(path) {
  const names = [...path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  return names.map((name) => ({ name, in: "path", required: true, schema: { type: "string" } }));
}

function buildPaths() {
  const paths = {};
  for (const route of ROUTES) {
    const { method, path, tag, summary, auth, query, body } = route;
    paths[path] = paths[path] || {};
    paths[path][method] = {
      tags: [tag],
      summary,
      security: auth ? [{ bearerAuth: [] }] : [],
      parameters: [...extractPathParams(path), ...(query || [])],
      ...(body ? { requestBody: { required: true, content: { "application/json": { schema: body } } } } : {}),
      responses: STANDARD_RESPONSES,
    };
  }
  return paths;
}

const swaggerSpec = {
  openapi: "3.0.0",
  info: {
    title: "DealFlow360 API",
    version: "1.0.0",
    description: "Every route's real query/path parameters and request body, mirrored from each module's *.validation.js.",
  },
  servers: [{ url: "/api" }],
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    },
  },
  paths: buildPaths(),
};

module.exports = swaggerSpec;
