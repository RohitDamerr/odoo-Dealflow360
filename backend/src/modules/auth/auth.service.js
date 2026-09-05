const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../../models/User");
const ApiError = require("../../utils/ApiError");

const SALT_ROUNDS = 10; // AUTH.md §7 — brute-force cost vs. login latency tradeoff

function issueToken(user) {
  const payload = { id: user._id, role: user.role };
  const token = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: "7d" });
  return { token, user: { id: user._id, name: user.name, email: user.email, role: user.role } };
}

async function signup({ name, email, password }) {
  const existing = await User.findOne({ email }).lean();
  if (existing) throw new ApiError(409, "Email already registered");

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const user = await User.create({ name, email, passwordHash, role: "sales_rep" });
  return issueToken(user);
}

async function login({ email, password }) {
  const user = await User.findOne({ email });
  // deliberately generic message — don't reveal whether the email exists (AUTH.md §7)
  if (!user || !user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new ApiError(401, "Invalid email or password");
  }
  return issueToken(user);
}

module.exports = { signup, login, issueToken };
