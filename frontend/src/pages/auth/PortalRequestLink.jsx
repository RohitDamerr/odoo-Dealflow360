import { useState } from "react";
import { Link } from "react-router-dom";
import { AuthApi } from "../../api/auth.api";
import { ErrorAlert } from "../../components/Ui";

// Customers have no password — this is their only way in. Backend always
// returns the same generic message whether or not the email matches a
// customer, so this page can't be used to probe which emails are registered.
// `data.link` is only present because there's no real email delivery in this
// scope; in production the link would be emailed, not shown on screen.
export default function PortalRequestLink() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLink("");
    setSubmitting(true);
    try {
      const returnedLink = await AuthApi.requestPortalLink(email);
      setMessage("If an account exists for this email, a portal link has been generated.");
      if (returnedLink) setLink(returnedLink);
    } catch (err) {
      setError(err.response?.data?.message || "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="centered-page">
      <div className="card auth-card">
        <h1>Customer portal access</h1>
        <p className="subtitle">No password needed — we'll send a one-time link</p>

        <ErrorAlert message={error} />
        {message && <div className="alert success">{message}</div>}
        {link && (
          <div className="alert info">
            Demo mode (no real email sending yet): <Link to={link.replace(window.location.origin, "")}>{link}</Link>
          </div>
        )}

        <form className="stack" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </div>
          <button className="btn" type="submit" disabled={submitting}>
            {submitting ? "Sending…" : "Send me a link"}
          </button>
        </form>

        <div className="auth-switch">
          Internal staff? <Link to="/login">Sign in</Link>
        </div>
      </div>
    </div>
  );
}
