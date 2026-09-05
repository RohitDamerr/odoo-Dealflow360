// Single source of truth for values that were previously hardcoded
// independently in multiple files (auth token TTL, pagination defaults).
// Change a number here once, every consumer picks it up.

const AUTH_TOKEN_TTL_DAYS = 7;
const AUTH_TOKEN_TTL_MS = AUTH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;
const AUTH_TOKEN_TTL_JWT = `${AUTH_TOKEN_TTL_DAYS}d`; // jsonwebtoken's expiresIn format

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

// Brute-force surface only (login/signup/magic-link) — not a general API
// concern for this scope. ARCHITECTURE.md §8.5.
const AUTH_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const AUTH_RATE_LIMIT_MAX = 20;

// General limiter for the rest of the API — generous (normal list/search
// usage from the SPA shouldn't ever get close), just a backstop against a
// runaway client or scripted abuse. Stacks with AUTH_RATE_LIMIT above on
// auth routes specifically, doesn't replace it.
const API_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const API_RATE_LIMIT_MAX = 300;

module.exports = {
  AUTH_TOKEN_TTL_DAYS,
  AUTH_TOKEN_TTL_MS,
  AUTH_TOKEN_TTL_JWT,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  AUTH_RATE_LIMIT_WINDOW_MS,
  AUTH_RATE_LIMIT_MAX,
  API_RATE_LIMIT_WINDOW_MS,
  API_RATE_LIMIT_MAX,
};
