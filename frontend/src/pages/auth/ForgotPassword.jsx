import { useState } from "react";
import { Link } from "react-router-dom";
import { AuthApi } from "../../api/auth.api";
import { ErrorAlert } from "../../components/Ui";

// Same non-enumerating shape as the portal's magic-link request — always the
// same generic message, and (demo-only, no real email delivery) the raw link
// shown directly when one was actually generated.
export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setMessage("");
    setLink("");
    setSubmitting(true);
    try {
      const resetLink = await AuthApi.forgotPassword(email);
      setMessage("If an account with a password exists for this email, a reset link has been generated.");
      if (resetLink) setLink(resetLink);
    } catch (err) {
      setError(err.response?.data?.message || "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="centered-page">
      <div className="auth-brand">DealFlow360</div>
      <div className="card auth-card">
        <h1>Forgot password</h1>
        <p className="subtitle">Enter your account email and we'll generate a reset link</p>

        <ErrorAlert message={error} />
        {message && (
          <div className="alert success">
            {message}
            {link && (
              <div style={{ marginTop: "0.5rem" }}>
                <Link to={link.replace(window.location.origin, "")}>Open reset link</Link>
              </div>
            )}
          </div>
        )}

        {!link && (
          <form className="stack" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="email">Email</label>
              <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            </div>
            <button className="btn" type="submit" disabled={submitting}>
              {submitting ? "Sending…" : "Send reset link"}
            </button>
          </form>
        )}

        <div className="auth-switch">
          <Link to="/login">Back to sign in</Link>
        </div>
      </div>
    </div>
  );
}
