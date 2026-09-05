import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { ErrorAlert } from "../../components/Ui";
import { ALL_ROLES, ROLE_LABELS, ROLES } from "../../constants/roles";

// One uniform signup for all 5 roles — name/email/password/role, same as
// everyone else. customer_portal isn't special-cased here: it gets a real
// password like any other role, and the backend transparently links it to a
// Customer record (reusing one that already matches this email, or creating
// one) — what's actually different about customer_portal is its permissions
// (portal:own, scoped to its own customerId), not how the account is made.
export default function Register() {
  const { signup } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState(ROLES.sales_rep);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await signup(name, email, password, role);
      navigate("/", { replace: true });
    } catch (err) {
      setError(err.response?.data?.message || err.response?.data?.errors?.join(", ") || "Sign up failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="centered-page">
      <div className="auth-brand">DealFlow360</div>
      <div className="card auth-card">
        <h1>Create an account</h1>
        <p className="subtitle">Pick the role that's yours</p>

        <ErrorAlert message={error} />

        <form className="stack" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="role">Role</label>
            <select id="role" value={role} onChange={(e) => setRole(e.target.value)}>
              {ALL_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="name">Name</label>
            <input id="name" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </div>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input id="password" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          </div>
          <button className="btn" type="submit" disabled={submitting}>
            {submitting ? "Creating account…" : "Create account"}
          </button>
        </form>

        <div className="auth-switch">
          Already have an account? <Link to="/login">Sign in</Link>
        </div>
      </div>
    </div>
  );
}
