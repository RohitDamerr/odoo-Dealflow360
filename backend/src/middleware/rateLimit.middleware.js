const rateLimit = require("express-rate-limit");
const {
  AUTH_RATE_LIMIT_WINDOW_MS,
  AUTH_RATE_LIMIT_MAX,
  API_RATE_LIMIT_WINDOW_MS,
  API_RATE_LIMIT_MAX,
} = require("../config/constants");

// Named limiters. `api` is a generous backstop mounted on all of /api (except
// /api/health, which monitoring/uptime checks poll and shouldn't get
// throttled); `auth` is stricter and stacks on top of it for the specific
// brute-force-prone routes (login/signup) — see ARCHITECTURE.md §8.5. When
// modules/portal's magic-link request route is built, its limiter goes here too.
class RateLimiter {
  static api = rateLimit({
    windowMs: API_RATE_LIMIT_WINDOW_MS,
    max: API_RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
  });

  static auth = rateLimit({
    windowMs: AUTH_RATE_LIMIT_WINDOW_MS,
    max: AUTH_RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
  });
}

module.exports = RateLimiter;
