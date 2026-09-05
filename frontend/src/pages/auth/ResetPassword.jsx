import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AuthApi } from "../../api/auth.api";
import { ErrorAlert, PasswordField } from "../../components/Ui";

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get("token");

  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await AuthApi.resetPassword(token, newPassword);
      setDone(true);
      setTimeout(() => navigate("/login", { replace: true }), 2000);
    } catch (err) {
      setError(err.response?.data?.message || "Link is invalid or has expired");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="centered-page">
      <div className="auth-brand">DealFlow360</div>
      <div className="card auth-card">
        <h1>Reset password</h1>

        {!token && <ErrorAlert message="No reset token in link — ask for a new one from the login page." />}

        {token && done && (
          <div className="alert success">Password reset — taking you to sign in…</div>
        )}

        {token && !done && (
          <>
            <ErrorAlert message={error} />
            <form className="stack" onSubmit={handleSubmit}>
              <PasswordField
                id="newPassword"
                label="New password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
              />
              <button className="btn" type="submit" disabled={submitting}>
                {submitting ? "Resetting…" : "Reset password"}
              </button>
            </form>
          </>
        )}

        <div className="auth-switch">
          <Link to="/login">Back to sign in</Link>
        </div>
      </div>
    </div>
  );
}
