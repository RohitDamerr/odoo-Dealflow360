const prisma = require("../../config/prisma");
const Customer = require("../../models/Customer");
const MagicLinkToken = require("../../models/MagicLinkToken");
const User = require("../../models/User");
const AuthService = require("./auth.service");
const ApiError = require("../../utils/ApiError");

// A small companion to auth.service.js, not a duplicate of it (AUTH.md §3) —
// this owns "prove who you are via a magic link" only; once verified, it
// hands off to the exact same issueTokenPair() internal auth.service.js's
// password login uses, so both paths produce an identical access+refresh shape.
class PortalAuthService {
  constructor(authService = new AuthService()) {
    this.authService = authService;
  }

  // Always resolves the same way whether or not the email exists — the
  // caller (controller) responds identically either way, so this can't be
  // used to enumerate registered customer emails. The raw link is returned
  // here only because there's no real email delivery in this scope; a
  // production build would send it and return nothing.
  //
  // Self-service path: no admin has to run POST /customers/{id}/portal-invite
  // first — if a Customer record exists for this email but no linked
  // customer_portal User yet, one is lazily created right here (same
  // idempotent create-if-missing pattern as CustomersController.invitePortal)
  // before the link is issued. Either way, the client never supplies a
  // customerId directly — it's always resolved server-side from the matched
  // Customer record, never accepted as raw input (that would let anyone
  // attach themselves to any customer's data).
  async requestLink(email) {
    const customer = await Customer.findByEmail(email);
    if (!customer) return null;

    let user = await Customer.hasPortalUser(customer.id);
    if (!user) {
      const existingByEmail = await User.findByEmail(customer.email);
      if (existingByEmail) return null; // email collides with an internal account — same generic non-enumerating response
      user = await User.create({ name: customer.name, email: customer.email, role: User.Role.customer_portal, customerId: customer.id });
    }

    const rawToken = await MagicLinkToken.issue(customer.id);
    return `${process.env.PORTAL_URL}/verify?token=${rawToken}`;
  }

  async verifyLink(rawToken) {
    const record = await MagicLinkToken.consume(rawToken);
    if (!record) throw new ApiError(401, "Link is invalid or has expired", undefined, "MAGIC_LINK_INVALID");

    // requestLink() above guarantees this user already exists by the time a
    // link is issued — this stays as a defensive fallback only (e.g. a link
    // issued before this change, or direct DB tampering), not the normal path.
    const user = await prisma.user.findFirst({ where: { customerId: record.customerId, role: User.Role.customer_portal } });
    if (!user) throw new ApiError(404, "No portal account is linked to this customer yet", undefined, "PORTAL_ACCOUNT_NOT_FOUND");

    return this.authService.issueTokenPair(user);
  }
}

module.exports = PortalAuthService;
