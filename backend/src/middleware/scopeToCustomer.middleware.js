// For modules/portal/* only — forces every downstream query to be scoped to
// the calling customer_portal user's own customerId. See RBAC.md §6.
const scopeToCustomer = (req, res, next) => {
  req.customerScope = req.user.customerId;
  next();
};

module.exports = scopeToCustomer;
