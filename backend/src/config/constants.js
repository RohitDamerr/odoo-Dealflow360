// Single source of truth for values that were previously hardcoded
// independently in multiple files (auth token TTL, pagination defaults).
// Change a number here once, every consumer picks it up.

// Access token — short-lived JWT, sent ONLY in the response body (no cookie —
// pure Bearer-token auth). Kept genuinely short since the refresh token below
// is the renewal mechanism; the client is expected to call POST /auth/refresh
// once this expires rather than staying logged in on one long-lived JWT.
const ACCESS_TOKEN_TTL_MINUTES = 15;
const ACCESS_TOKEN_TTL_MS = ACCESS_TOKEN_TTL_MINUTES * 60 * 1000;
const ACCESS_TOKEN_TTL_JWT = `${ACCESS_TOKEN_TTL_MINUTES}m`; // jsonwebtoken's expiresIn format

// Refresh token — longer-lived, DB-backed (models/RefreshToken.js), rotated
// on every use. Lets a client renew its access token without re-entering a
// password, up to this long after last login. Both tokens expire on their
// own (JWT's own `exp` claim; RefreshToken row's `expiresAt` checked in
// RefreshToken.findByRawToken) — no separate cleanup job needed for either.
const REFRESH_TOKEN_TTL_DAYS = 7;
const REFRESH_TOKEN_TTL_MS = REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;

// Centralized so it's not a magic number inline in models/User.js — bcrypt's
// own cost factor, tuned once here if hardware/threat model ever changes.
const BCRYPT_SALT_ROUNDS = 10;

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
  ACCESS_TOKEN_TTL_MINUTES,
  ACCESS_TOKEN_TTL_MS,
  ACCESS_TOKEN_TTL_JWT,
  REFRESH_TOKEN_TTL_DAYS,
  REFRESH_TOKEN_TTL_MS,
  BCRYPT_SALT_ROUNDS,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  AUTH_RATE_LIMIT_WINDOW_MS,
  AUTH_RATE_LIMIT_MAX,
  API_RATE_LIMIT_WINDOW_MS,
  API_RATE_LIMIT_MAX,
};
