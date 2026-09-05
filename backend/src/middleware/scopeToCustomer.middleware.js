// For modules/portal/* only — forces every downstream query to be scoped to
// the calling customer_portal user's own customerId.
class CustomerScopeGuard {
  static apply(req, res, next) {
    req.customerScope = req.user.customerId;
    next();
  }
}

module.exports = CustomerScopeGuard;
