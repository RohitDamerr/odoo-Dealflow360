import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { ErrorAlert } from "../../components/Ui";

export default function PortalVerify() {
  const [searchParams] = useSearchParams();
  const { loginWithPortalToken } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const attempted = useRef(false); // magic link is single-use — never call verify twice (StrictMode double-invoke)

  useEffect(() => {
    if (attempted.current) return;
    attempted.current = true;

    const token = searchParams.get("token");
    if (!token) {
      setError("No token in link.");
      return;
    }
    loginWithPortalToken(token)
      .then(() => navigate("/portal/quotations", { replace: true }))
      .catch((err) => setError(err.response?.data?.message || "Link is invalid or has expired"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="centered-page">
      <div className="card auth-card">
        <h1>Verifying your link…</h1>
        <ErrorAlert message={error} />
        {error && <p className="muted">Ask for a new link from the login page.</p>}
      </div>
    </div>
  );
}
