import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import ProtectedRoute from "./components/ProtectedRoute";
import AppLayout from "./layouts/AppLayout";
import { ROLES, hasPermission } from "./constants/roles";
import { NAV_LINKS } from "./layouts/navConfig";

import Login from "./pages/auth/Login";
import Register from "./pages/auth/Register";
import PortalVerify from "./pages/auth/PortalVerify";
import ForgotPassword from "./pages/auth/ForgotPassword";
import ResetPassword from "./pages/auth/ResetPassword";

import Dashboard from "./pages/Dashboard";
import QuotationsList from "./pages/quotations/QuotationsList";
import QuotationCreate from "./pages/quotations/QuotationCreate";
import QuotationDetail from "./pages/quotations/QuotationDetail";
import ApprovalsList from "./pages/approvals/ApprovalsList";
import FulfillmentList from "./pages/fulfillment/FulfillmentList";
import FulfillmentDetail from "./pages/fulfillment/FulfillmentDetail";
import DealHealthList from "./pages/dealHealth/DealHealthList";
import CustomersList from "./pages/customers/CustomersList";
import ProductsList from "./pages/products/ProductsList";
import PricelistsList from "./pages/pricelists/PricelistsList";
import DiscountTiersConfig from "./pages/discountTiers/DiscountTiersConfig";
import WarehousesList from "./pages/warehouses/WarehousesList";
import UpsellRulesList from "./pages/upsellRules/UpsellRulesList";
import UsersList from "./pages/users/UsersList";
import RolesConfig from "./pages/roles/RolesConfig";
import AuditLogList from "./pages/auditLog/AuditLogList";
import PortalQuotationsList from "./pages/portal/PortalQuotationsList";
import PortalQuotationsBoard from "./pages/portal/PortalQuotationsBoard";
import PortalQuotationDetail from "./pages/portal/PortalQuotationDetail";
import PortalProductsList from "./pages/portal/PortalProductsList";
import BillingDashboard from "./pages/portal/billing/BillingDashboard";
import PlanSelection from "./pages/portal/billing/PlanSelection";
import InvoiceList from "./pages/portal/billing/InvoiceList";
import PaymentMethods from "./pages/portal/billing/PaymentMethods";

// Admin imports
import AdminLayout from "./pages/admin/AdminLayout";
import AdminBillingDashboard from "./pages/admin/BillingDashboard";
import SubscriptionPlans from "./pages/admin/SubscriptionPlans";
import SubscriptionList from "./pages/admin/SubscriptionList";
import InvoiceManagement from "./pages/admin/InvoiceManagement";

const ALL_INTERNAL = [ROLES.admin, ROLES.sales_rep, ROLES.sales_manager, ROLES.finance_ops];

// "/" means different things per role — an internal user gets the reports
// dashboard, a customer_portal user has no use for it and is bounced straight
// to their own quotations instead, and a still-pending signup (no role
// assigned yet — see Register.jsx) has no permissions for ANY protected
// endpoint (including Dashboard's), so it gets a plain waiting screen instead
// of a page full of failed API calls.
function Home() {
  const { user } = useAuth();
  if (user.role === ROLES.pending) {
    return (
      <div className="centered-page">
        <div className="card auth-card">
          <h1>Almost there</h1>
          <p className="subtitle">
            Your account is created. An admin or sales manager needs to invite you to a role — check the bell icon
            in the header above and tap the tick to accept once an invitation arrives.
          </p>
        </div>
      </div>
    );
  }
  if (user.role === ROLES.customer_portal) return <Navigate to="/portal/quotations" replace />;
  // A custom role (RolesConfig.jsx) isn't granted "dashboard:read" by
  // default — landing such a user on the Dashboard just shows them an
  // "Insufficient permissions" error. Send them to the first page their
  // effectivePermissions actually unlock instead.
  if (user.role === ROLES.custom_role && !hasPermission(user, "dashboard:read")) {
    const firstLink = NAV_LINKS.find((l) => l.to !== "/" && l.permissionKey && hasPermission(user, l.permissionKey));
    if (firstLink) return <Navigate to={firstLink.to} replace />;
    return (
      <div className="centered-page">
        <div className="card auth-card">
          <h1>No pages assigned yet</h1>
          <p className="subtitle">
            Your role doesn't grant access to any page yet — ask an admin to add permissions on the Roles screen.
          </p>
        </div>
      </div>
    );
  }
  return <Dashboard />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/portal/verify" element={<PortalVerify />} />

          <Route
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/" element={<Home />} />

            <Route path="/quotations" element={<ProtectedRoute roles={ALL_INTERNAL}><QuotationsList /></ProtectedRoute>} />
            <Route path="/quotations/new" element={<ProtectedRoute roles={[ROLES.admin, ROLES.sales_rep]}><QuotationCreate /></ProtectedRoute>} />
            <Route path="/quotations/:id" element={<ProtectedRoute roles={ALL_INTERNAL}><QuotationDetail /></ProtectedRoute>} />

            <Route path="/approvals" element={<ProtectedRoute roles={[ROLES.admin, ROLES.sales_manager, ROLES.finance_ops]}><ApprovalsList /></ProtectedRoute>} />

            <Route path="/fulfillment" element={<ProtectedRoute roles={ALL_INTERNAL} requiredPermission="fulfillment:read"><FulfillmentList /></ProtectedRoute>} />
            <Route path="/fulfillment/:quotationId" element={<ProtectedRoute roles={ALL_INTERNAL} requiredPermission="fulfillment:read"><FulfillmentDetail /></ProtectedRoute>} />

            <Route path="/deal-health" element={<ProtectedRoute roles={[ROLES.admin, ROLES.sales_manager, ROLES.finance_ops]} requiredPermission="deal-health:read"><DealHealthList /></ProtectedRoute>} />

            <Route path="/customers" element={<ProtectedRoute roles={ALL_INTERNAL} requiredPermission="customers:read"><CustomersList /></ProtectedRoute>} />

            <Route path="/products" element={<ProtectedRoute roles={[ROLES.admin, ROLES.sales_rep]} requiredPermission="products:read"><ProductsList /></ProtectedRoute>} />
            <Route path="/pricelists" element={<ProtectedRoute roles={[ROLES.admin]} requiredPermission="pricelists:read"><PricelistsList /></ProtectedRoute>} />
            <Route path="/discount-tiers" element={<ProtectedRoute roles={[ROLES.admin, ROLES.sales_manager]} requiredPermission="discount-tiers:config"><DiscountTiersConfig /></ProtectedRoute>} />
            <Route path="/warehouses" element={<ProtectedRoute roles={[ROLES.admin, ROLES.sales_manager, ROLES.finance_ops]} requiredPermission="warehouses:read"><WarehousesList /></ProtectedRoute>} />
            <Route path="/upsell-rules" element={<ProtectedRoute roles={[ROLES.admin]} requiredPermission="upsell-rules:config"><UpsellRulesList /></ProtectedRoute>} />
            <Route path="/users" element={<ProtectedRoute roles={[ROLES.admin, ROLES.sales_manager]}><UsersList /></ProtectedRoute>} />
            <Route path="/roles" element={<ProtectedRoute roles={[ROLES.admin]}><RolesConfig /></ProtectedRoute>} />
            <Route path="/audit-log" element={<ProtectedRoute roles={[ROLES.admin, ROLES.sales_manager, ROLES.finance_ops]} requiredPermission="audit-log:read"><AuditLogList /></ProtectedRoute>} />

            <Route path="/portal/products" element={<ProtectedRoute roles={[ROLES.customer_portal]}><PortalProductsList /></ProtectedRoute>} />
            <Route path="/portal/browse-quotations" element={<ProtectedRoute roles={[ROLES.customer_portal]}><PortalQuotationsBoard /></ProtectedRoute>} />
            <Route path="/portal/quotations" element={<ProtectedRoute roles={[ROLES.customer_portal]}><PortalQuotationsList /></ProtectedRoute>} />
            <Route path="/portal/quotations/:id" element={<ProtectedRoute roles={[ROLES.customer_portal]}><PortalQuotationDetail /></ProtectedRoute>} />
            <Route path="/portal/billing" element={<ProtectedRoute roles={[ROLES.customer_portal]}><BillingDashboard /></ProtectedRoute>} />
            <Route path="/portal/billing/plans" element={<ProtectedRoute roles={[ROLES.customer_portal]}><PlanSelection /></ProtectedRoute>} />
            <Route path="/portal/billing/invoices" element={<ProtectedRoute roles={[ROLES.customer_portal]}><InvoiceList /></ProtectedRoute>} />
            <Route path="/portal/billing/payment-methods" element={<ProtectedRoute roles={[ROLES.customer_portal]}><PaymentMethods /></ProtectedRoute>} />
          </Route>

          {/* Admin Routes */}
          <Route path="/admin" element={<ProtectedRoute roles={[ROLES.admin]} requiredPermission="billing:admin"><AdminLayout /></ProtectedRoute>}>
            <Route path="billing/dashboard" element={<AdminBillingDashboard />} />
            <Route path="billing/plans" element={<SubscriptionPlans />} />
            <Route path="billing/subscriptions" element={<SubscriptionList />} />
            <Route path="billing/invoices" element={<InvoiceManagement />} />
            <Route index element={<AdminBillingDashboard />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
