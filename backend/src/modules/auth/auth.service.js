const jwt = require("jsonwebtoken");
const User = require("../../models/User");
const ApiError = require("../../utils/ApiError");

// Pure business logic — knows nothing about req/res/cookies. AuthController
// owns the HTTP concerns; this class owns the auth rules.
class AuthService {
  issueToken(user) {
    const payload = { id: user._id, role: user.role };
    const token = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: "7d" });
    return { token, user: { id: user._id, name: user.name, email: user.email, role: user.role } };
  }

  async signup({ name, email, password }) {
    const existing = await User.findByEmail(email);
    if (existing) throw new ApiError(409, "Email already registered");

    // self-signup is intentionally locked to sales_rep — admin/manager/finance
    // accounts are provisioned by an existing admin, not open signup
    const passwordHash = await User.hashPassword(password);
    const user = await User.create({ name, email, passwordHash, role: "sales_rep" });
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
