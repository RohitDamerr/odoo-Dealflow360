const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const morgan = require("morgan");
const compression = require("compression");
const swaggerUi = require("swagger-ui-express");
const swaggerSpec = require("./docs/swagger");

const ErrorHandler = require("./middleware/error.middleware");
const RateLimiter = require("./middleware/rateLimit.middleware");
const ApiError = require("./utils/ApiError");

const healthRoutes = require("./modules/health/health.routes");
const authRoutes = require("./modules/auth/auth.routes");
const usersRoutes = require("./modules/users/users.routes");
const rolesRoutes = require("./modules/roles/roles.routes");
const roleInvitationsRoutes = require("./modules/roleInvitations/roleInvitations.routes");
const productsRoutes = require("./modules/products/products.routes");
const pricelistsRoutes = require("./modules/pricelists/pricelists.routes");
const discountTiersRoutes = require("./modules/discount-tiers/discount-tiers.routes");
const quotationsRoutes = require("./modules/quotations/quotations.routes");
const approvalsRoutes = require("./modules/approvals/approvals.routes");
const warehousesRoutes = require("./modules/warehouses/warehouses.routes");
const fulfillmentRoutes = require("./modules/fulfillment/fulfillment.routes");
const customersRoutes = require("./modules/customers/customers.routes");
const portalRoutes = require("./modules/portal/portal.routes");
const upsellRulesRoutes = require("./modules/upsell-rules/upsell-rules.routes");
const dealHealthRoutes = require("./modules/deal-health/deal-health.routes");
const dashboardRoutes = require("./modules/dashboard/dashboard.routes");
const auditLogRoutes = require("./modules/audit-log/audit-log.routes");
const portalBillingRoutes = require("./modules/billing/portal/portal-billing.routes");
const adminBillingRoutes = require("./modules/billing/admin/admin-billing.routes");
const webhookRoutes = require("./modules/billing/webhook/webhook.routes");

const app = express();

app.use(helmet());
// No `credentials: true` — pure Bearer-token auth, no cookies to allow cross-origin.
app.use(cors({ origin: true }));
app.use(compression());
app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));

// Webhook route MUST come before express.json() to allow raw body parsing
// Stripe needs raw body for signature verification
app.use("/api/billing/webhook", express.raw({ type: 'application/json' }), webhookRoutes);

// JSON body parser for all other routes
app.use(express.json());

// Mounted before the general limiter — monitoring/uptime checks shouldn't get throttled.
app.use("/api/health", healthRoutes);
app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// Generous backstop for the rest of the API; auth routes stack the stricter limiter on top.
app.use("/api", RateLimiter.api);

// RateLimiter.auth is now applied per-route inside auth.routes.js (only on
// the genuinely credential/spam-guessable endpoints) — not blanket here.
app.use("/api/auth", authRoutes);
app.use("/api/users", usersRoutes);
app.use("/api/roles", rolesRoutes);
app.use("/api/role-invitations", roleInvitationsRoutes);
app.use("/api/products", productsRoutes);
app.use("/api/pricelists", pricelistsRoutes);
app.use("/api/discount-tiers", discountTiersRoutes);
app.use("/api/quotations", quotationsRoutes);
app.use("/api/approvals", approvalsRoutes);
app.use("/api/warehouses", warehousesRoutes);
app.use("/api/fulfillment", fulfillmentRoutes);
app.use("/api/customers", customersRoutes);
app.use("/api/portal", portalRoutes);
app.use("/api/portal/billing", portalBillingRoutes);
app.use("/api/admin/billing", adminBillingRoutes);
app.use("/api/upsell-rules", upsellRulesRoutes);
app.use("/api/deal-health", dealHealthRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/audit-log", auditLogRoutes);

app.use((req, res, next) => next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`)));

app.use(ErrorHandler.handle); // must be last

module.exports = app;
