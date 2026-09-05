const asyncHandler = require("../../utils/asyncHandler");
const AuthService = require("./auth.service");
const { AUTH_TOKEN_TTL_MS } = require("../../config/constants");

// Same duration as the JWT's own expiry (config/constants.js) — one constant,
// not two independently hardcoded values that could drift out of sync.
const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict",
  maxAge: AUTH_TOKEN_TTL_MS,
};

// Owns HTTP concerns only (req/res/cookies) — delegates all business rules to AuthService.
// Methods are class-field arrow functions so `this` stays bound when Express
// calls them directly (no .bind(this) needed at the route wiring).
class AuthController {
  constructor(authService = new AuthService()) {
    this.authService = authService;
  }

  signup = asyncHandler(async (req, res) => {
    const { token, user } = await this.authService.signup(req.body);
    res.cookie("token", token, COOKIE_OPTIONS);
    res.status(201).json({ success: true, data: { user } });
  });

  login = asyncHandler(async (req, res) => {
    const { token, user } = await this.authService.login(req.body);
    res.cookie("token", token, COOKIE_OPTIONS);
    res.json({ success: true, data: { user } });
  });

  logout = (req, res) => {
    res.clearCookie("token");
    res.json({ success: true });
  };

  me = (req, res) => {
    res.json({ success: true, data: { user: req.user } });
  };
}

module.exports = AuthController;
