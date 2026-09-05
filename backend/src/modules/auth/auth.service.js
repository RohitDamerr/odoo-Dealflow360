const jwt = require("jsonwebtoken");
const User = require("../../models/User");
const ApiError = require("../../utils/ApiError");
const { AUTH_TOKEN_TTL_JWT } = require("../../config/constants");

// Pure business logic — knows nothing about req/res/cookies. AuthController
// owns the HTTP concerns; this class owns the auth rules.
class AuthService {
  issueToken(user) {
    const payload = { id: user.id, role: user.role, ...(user.customerId ? { customerId: user.customerId } : {}) };
    const token = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: AUTH_TOKEN_TTL_JWT });
    return { token, user: { id: user.id, name: user.name, email: user.email, role: user.role } };
  }

  async signup({ name, email, password }) {
    const existing = await User.findByEmail(email);
    if (existing) throw new ApiError(409, "Email already registered");

    // self-signup is intentionally locked to sales_rep — admin/manager/finance
    // accounts are provisioned by an existing admin, not open signup
    const passwordHash = await User.hashPassword(password);
    const user = await User.create({ name, email, passwordHash, role: User.Role.sales_rep });
    return this.issueToken(user);
  }

  async login({ email, password }) {
    const user = await User.findByEmail(email);
    // deliberately generic message — don't reveal whether the email exists
    if (!user || !(await user.comparePassword(password))) {
      throw new ApiError(401, "Invalid email or password");
    }
    return this.issueToken(user);
  }
}

module.exports = AuthService;
