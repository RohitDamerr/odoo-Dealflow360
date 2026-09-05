import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import ProtectedRoute from "./components/ProtectedRoute";
import AppLayout from "./layouts/AppLayout";
import { ROLES } from "./constants/roles";

import Login from "./pages/auth/Login";
import Register from "./pages/auth/Register";
import PortalRequestLink from "./pages/auth/PortalRequestLink";
import PortalVerify from "./pages/auth/PortalVerify";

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
import AuditLogList from "./pages/auditLog/AuditLogList";
import PortalQuotationsList from "./pages/portal/PortalQuotationsList";
import PortalQuotationDetail from "./pages/portal/PortalQuotationDetail";

const ALL_INTERNAL = [ROLES.admin, ROLES.sales_rep, ROLES.sales_manager, ROLES.finance_ops];

// "/" means different things per role — an internal user gets the reports
// dashboard, a customer_portal user has no use for it and is bounced straight
// to their own quotations instead.
function Home() {
  const { user } = useAuth();
  if (user.role === ROLES.customer_portal) return <Navigate to="/portal/quotations" replace />;
  return <Dashboard />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/portal/request-link" element={<PortalRequestLink />} />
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

            <Route path="/fulfillment" element={<ProtectedRoute roles={ALL_INTERNAL}><FulfillmentList /></ProtectedRoute>} />
            <Route path="/fulfillment/:quotationId" element={<ProtectedRoute roles={ALL_INTERNAL}><FulfillmentDetail /></ProtectedRoute>} />

            <Route path="/deal-health" element={<ProtectedRoute roles={[ROLES.admin, ROLES.sales_manager, ROLES.finance_ops]}><DealHealthList /></ProtectedRoute>} />

            <Route path="/customers" element={<ProtectedRoute roles={ALL_INTERNAL}><CustomersList /></ProtectedRoute>} />

            <Route path="/products" element={<ProtectedRoute roles={[ROLES.admin]}><ProductsList /></ProtectedRoute>} />
            <Route path="/pricelists" element={<ProtectedRoute roles={[ROLES.admin]}><PricelistsList /></ProtectedRoute>} />
            <Route path="/discount-tiers" element={<ProtectedRoute roles={[ROLES.admin, ROLES.sales_manager]}><DiscountTiersConfig /></ProtectedRoute>} />
            <Route path="/warehouses" element={<ProtectedRoute roles={[ROLES.admin, ROLES.sales_manager, ROLES.finance_ops]}><WarehousesList /></ProtectedRoute>} />
            <Route path="/upsell-rules" element={<ProtectedRoute roles={[ROLES.admin]}><UpsellRulesList /></ProtectedRoute>} />
            <Route path="/users" element={<ProtectedRoute roles={[ROLES.admin]}><UsersList /></ProtectedRoute>} />
            <Route path="/audit-log" element={<ProtectedRoute roles={[ROLES.admin, ROLES.sales_manager, ROLES.finance_ops]}><AuditLogList /></ProtectedRoute>} />

            <Route path="/portal/quotations" element={<ProtectedRoute roles={[ROLES.customer_portal]}><PortalQuotationsList /></ProtectedRoute>} />
            <Route path="/portal/quotations/:id" element={<ProtectedRoute roles={[ROLES.customer_portal]}><PortalQuotationDetail /></ProtectedRoute>} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
