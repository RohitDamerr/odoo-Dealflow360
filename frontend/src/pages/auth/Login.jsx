import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { ErrorAlert } from "../../components/Ui";

// Just email + password — no role picker, and no special-casing for any
// role. customer_portal logs in exactly the same way as every other role now
// (it has a real password, same as anyone else who signed up) — the account's
// role comes from whichever DB row the email matches, never from anything
// selected here.
export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(email, password);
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
            <label htmlFor="email">Email</label>
            <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input id="password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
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
