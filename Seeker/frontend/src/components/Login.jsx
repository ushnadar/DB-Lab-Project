import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { publicFetch } from "../api";
import "../App.css";

function Login() {
  const navigate = useNavigate();

  const [data,    setData]    = useState({ email: "", password: "", role: "user" });
  const [errors,  setErrors]  = useState({});
  const [loading, setLoading] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const [banned,  setBanned]  = useState(false);

  const validate = () => {
    const err = {};
    if (!data.email.trim())    err.email    = "Email is required";
    if (!data.password.trim()) err.password = "Password is required";
    setErrors(err);
    return Object.keys(err).length === 0;
  };

  const handleChange = (e) =>
    setData((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const handleLogin = async () => {
    if (!validate()) return;
    setLoading(true);
    setErrors({});
    setBanned(false);

    try {
      const res = await publicFetch("/auth/login", {
        method: "POST",
        body: JSON.stringify(data),
      });

      const result = await res.json();

      if (!res.ok) {
        if (res.status === 403) {
          setBanned(true);
        } else {
          setErrors({ form: result.message || "Login failed" });
        }
        return;
      }

      // ── Persist session ───────────────────────────────────────────────────
      localStorage.setItem("token", result.token);

      // Store under "user" (legacy generic key) AND under "user_<id>"
      // so two different logged-in users in the same browser don't share
      // the same notification feed (notification isolation fix).
      localStorage.setItem("user", JSON.stringify(result.user));
      localStorage.setItem(`user_${result.user.id}`, JSON.stringify(result.user));

      // ── Route by role ─────────────────────────────────────────────────────
      // FIX: old code always went to /dashboard, sending admins to the wrong
      // page. Now admins land directly on /admin.
      if (result.user.role === "admin") {
        navigate("/admin");
      } else {
        navigate("/dashboard");
      }

    } catch {
      setErrors({ form: "Cannot connect to server. Is the backend running?" });
    } finally {
      setLoading(false);
    }
  };

  const handleKey = (e) => { if (e.key === "Enter") handleLogin(); };

  return (
    <div className="auth-container">
      <div className="auth-card">

        <span className="auth-logo">📦</span>
        <h2>Welcome Back</h2>
        <p className="auth-subtitle">Sign in to your account</p>

        <div className="role-toggle">
          <button
            className={`role-btn ${data.role === "user" ? "active" : ""}`}
            onClick={() => setData((p) => ({ ...p, role: "user" }))}
            type="button"
          >
            User
          </button>
          <button
            className={`role-btn ${data.role === "admin" ? "active" : ""}`}
            onClick={() => setData((p) => ({ ...p, role: "admin" }))}
            type="button"
          >
            Admin
          </button>
        </div>

        {banned && (
          <div style={{
            marginBottom: 12, padding: "12px 16px",
            background: "rgba(247,163,106,0.12)",
            border: "1px solid rgba(247,163,106,0.4)",
            borderRadius: 8, fontSize: 13,
            display: "flex", alignItems: "flex-start", gap: 10,
          }}>
            <span style={{ fontSize: 20, lineHeight: 1 }}>🚫</span>
            <div>
              <div style={{ fontWeight: 700, color: "#f7a36a", marginBottom: 2 }}>
                Account Banned
              </div>
              <div style={{ color: "var(--text-secondary)", lineHeight: 1.5 }}>
                Your account has been suspended. Please contact the administrator
                if you believe this is a mistake.
              </div>
            </div>
          </div>
        )}

        {errors.form && (
          <div style={{
            marginBottom: 12, padding: "10px 14px",
            background: "rgba(247,106,106,0.1)",
            border: "1px solid rgba(247,106,106,0.25)",
            borderRadius: 8, color: "var(--accent-2)", fontSize: 13,
          }}>
            {errors.form}
          </div>
        )}

        <div className="field-group">

          <div className="field-wrap">
            <label className="field-label">Email</label>
            <input
              className="field-input"
              name="email"
              type="email"
              placeholder="you@example.com"
              value={data.email}
              onChange={handleChange}
              onKeyDown={handleKey}
              autoComplete="email"
            />
            {errors.email && <span className="field-error">{errors.email}</span>}
          </div>

          <div className="field-wrap">
            <label className="field-label">Password</label>
            <div style={{ position: "relative" }}>
              <input
                className="field-input"
                name="password"
                type={showPwd ? "text" : "password"}
                placeholder="••••••••"
                value={data.password}
                onChange={handleChange}
                onKeyDown={handleKey}
                autoComplete="current-password"
                style={{ paddingRight: 44 }}
              />
              <button
                type="button"
                onClick={() => setShowPwd((p) => !p)}
                style={{
                  position: "absolute", right: 12, top: "50%",
                  transform: "translateY(-50%)", background: "none",
                  border: "none", cursor: "pointer",
                  color: "var(--text-muted)", fontSize: 18, lineHeight: 1, padding: 0,
                }}
                aria-label={showPwd ? "Hide password" : "Show password"}
              >
                👁
              </button>
            </div>
            {errors.password && <span className="field-error">{errors.password}</span>}
          </div>

        </div>

        <button className="auth-submit" onClick={handleLogin} disabled={loading}>
          {loading ? "Signing in…" : "Sign In →"}
        </button>

        <p className="auth-switch">
          Don't have an account? <Link to="/signup">Sign up</Link>
        </p>

      </div>
    </div>
  );
}

export default Login;
