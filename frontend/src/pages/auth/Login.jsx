import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { ErrorAlert, PasswordField } from "../../components/Ui";
import { ALL_ROLES, ROLE_LABELS } from "../../constants/roles";

// Quick login credentials for development (from seed.js)
const QUICK_LOGIN_USERS = [
  { email: "admin@dealflow360.com", password: "password123", role: "admin", label: "Admin User" },
  { email: "rep@dealflow360.com", password: "password123", role: "sales_rep", label: "Sales Rep" },
  { email: "manager@dealflow360.com", password: "password123", role: "sales_manager", label: "Sales Manager" },
  { email: "finance@dealflow360.com", password: "password123", role: "finance_ops", label: "Finance Ops" },
  { email: "portal@acme.example.com", password: "password123", role: "customer_portal", label: "Customer Portal (Acme)" },
];

// Email + password, plus an OPTIONAL role picker — the one place role
// selection belongs (not signup, see Register.jsx). It's purely a client-side
// sanity check ("I meant to log into the admin console"): the backend
// verifies the password first, THEN compares this against the account's real
// DB role and rejects on mismatch (auth.service.js's login) — it can never be
// used to probe whether an email/role combination exists, and it never
// decides what role actually ends up in the token.
export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(email, password, role || undefined);
      const from = location.state?.from?.pathname;
      navigate(from || "/", { replace: true });
    } catch (err) {
      setError(err.response?.data?.message || "Login failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function quickLogin(user) {
    setError("");
    setSubmitting(true);
    try {
      await login(user.email, user.password, user.role);
      const from = location.state?.from?.pathname;
      navigate(from || "/", { replace: true });
    } catch (err) {
      setError(err.response?.data?.message || "Login failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="centered-page">
      <div className="auth-brand">DealFlow360</div>
      <div className="card auth-card" style={{ maxHeight: '90vh', overflowY: 'auto' }}>
        <h1>Sign in</h1>
        <p className="subtitle">DealFlow360 internal login</p>

        <ErrorAlert message={error} />

        <form className="stack" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="role">Role (optional)</label>
            <select id="role" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="">Any</option>
              {ALL_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </div>
          <PasswordField
            id="password"
            label="Password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
          <div className="auth-forgot">
            <Link to="/forgot-password">Forgot password?</Link>
          </div>
          <button className="btn" type="submit" disabled={submitting}>
            {submitting ? "Signing in…" : "Sign in"}
          </button>
        </form>

        {/* Quick Login Buttons - Compact Version */}
        <div style={{ marginTop: '1.5rem', paddingTop: '1.5rem', borderTop: '1px solid var(--border)' }}>
          <p style={{ 
            textAlign: 'center', 
            color: 'var(--text-muted)', 
            fontSize: '0.8125rem', 
            fontWeight: 600,
            marginBottom: '0.75rem',
            textTransform: 'uppercase',
            letterSpacing: '0.05em'
          }}>
            Quick Login
          </p>
          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: 'repeat(2, 1fr)',
            gap: '0.5rem'
          }}>
            {QUICK_LOGIN_USERS.map((user) => (
              <button
                key={user.email}
                type="button"
                onClick={() => quickLogin(user)}
                disabled={submitting}
                style={{
                  padding: '0.5rem 0.75rem',
                  background: 'var(--bg-soft)',
                  color: 'var(--text)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-control)',
                  fontSize: '0.8125rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  textAlign: 'center'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = 'var(--primary)';
                  e.currentTarget.style.color = 'white';
                  e.currentTarget.style.borderColor = 'var(--primary)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'var(--bg-soft)';
                  e.currentTarget.style.color = 'var(--text)';
                  e.currentTarget.style.borderColor = 'var(--border)';
                }}
              >
                {user.label.replace(' (Acme)', '')}
              </button>
            ))}
          </div>
          <p style={{ 
            textAlign: 'center', 
            color: 'var(--text-muted)', 
            fontSize: '0.6875rem', 
            marginTop: '0.625rem'
          }}>
            Password: password123
          </p>
        </div>

        <div className="auth-switch" style={{ marginTop: '1rem' }}>
          No account yet? <Link to="/register">Sign up</Link>
        </div>
      </div>
    </div>
  );
}
