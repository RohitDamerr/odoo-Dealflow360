import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { ErrorAlert, PasswordField } from "../../components/Ui";
import { ALL_ROLES, ROLE_LABELS } from "../../constants/roles";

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

  return (
    <div className="centered-page">
      <div className="auth-brand">DealFlow360</div>
      <div className="card auth-card">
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

        <div className="auth-switch">
          No account yet? <Link to="/register">Sign up</Link>
        </div>
      </div>
    </div>
  );
}
