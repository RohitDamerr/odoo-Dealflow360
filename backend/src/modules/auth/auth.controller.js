const asyncHandler = require("../../utils/asyncHandler");
const authService = require("./auth.service");

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict",
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

exports.signup = asyncHandler(async (req, res) => {
  const { token, user } = await authService.signup(req.body);
  res.cookie("token", token, COOKIE_OPTIONS);
  res.status(201).json({ success: true, data: { user } });
});

exports.login = asyncHandler(async (req, res) => {
  const { token, user } = await authService.login(req.body);
  res.cookie("token", token, COOKIE_OPTIONS);
  res.json({ success: true, data: { user } });
});

exports.logout = (req, res) => {
  res.clearCookie("token");
  res.json({ success: true });
};

exports.me = (req, res) => {
  res.json({ success: true, data: { user: req.user } });
};
