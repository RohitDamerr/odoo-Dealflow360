const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const morgan = require("morgan");
const compression = require("compression");
const cookieParser = require("cookie-parser");

const ErrorHandler = require("./middleware/error.middleware");
const RateLimiter = require("./middleware/rateLimit.middleware");
const ApiError = require("./utils/ApiError");

const healthRoutes = require("./modules/health/health.routes");
const authRoutes = require("./modules/auth/auth.routes");
const usersRoutes = require("./modules/users/users.routes");
const rbacCheckRoutes = require("./modules/rbac-check/rbac-check.routes");
const productsRoutes = require("./modules/products/products.routes");
const pricelistsRoutes = require("./modules/pricelists/pricelists.routes");
const discountTiersRoutes = require("./modules/discount-tiers/discount-tiers.routes");
const quotationsRoutes = require("./modules/quotations/quotations.routes");
const approvalsRoutes = require("./modules/approvals/approvals.routes");

const app = express();

app.use(helmet());
app.use(cors({ origin: true, credentials: true }));
app.use(compression());
app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));
app.use(express.json());
app.use(cookieParser());

// Mounted before the general limiter — monitoring/uptime checks shouldn't get throttled.
app.use("/api/health", healthRoutes);

// Generous backstop for the rest of the API; auth routes stack the stricter limiter on top.
app.use("/api", RateLimiter.api);

app.use("/api/auth", RateLimiter.auth, authRoutes);
app.use("/api/users", usersRoutes);
app.use("/api/rbac-check", rbacCheckRoutes);
app.use("/api/products", productsRoutes);
app.use("/api/pricelists", pricelistsRoutes);
app.use("/api/discount-tiers", discountTiersRoutes);
app.use("/api/quotations", quotationsRoutes);
app.use("/api/approvals", approvalsRoutes);

app.use((req, res, next) => next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`)));

app.use(ErrorHandler.handle); // must be last

module.exports = app;
