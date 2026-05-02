// Login.jsx

import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import "../App.css";

function Login() {
  const navigate = useNavigate();

  const [data, setData] = useState({
    email: "",
    password: "",
    role: "user"
  });

  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [showPwd, setShowPwd] = useState(false);

  const validate = () => {
    const err = {};

    if (!data.email)
      err.email = "Email is required";

    if (!data.password)
      err.password = "Password is required";

    setErrors(err);

    return Object.keys(err).length === 0;
  };

  const handleChange = (e) => {
    setData((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
  };

  const handleLogin = async () => {
    if (!validate()) return;

    setLoading(true);

    try {
      const res = await fetch("http://localhost:5000/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      });

      const result = await res.json();

      if (!res.ok) {
        setErrors({
          form: result.message || "Login failed",
        });
        return;
      }

      localStorage.setItem("token", result.token);
      localStorage.setItem("user", JSON.stringify(result.user));

      navigate("/dashboard");

    } catch {
      setErrors({
        form: "Cannot connect to server. Is it running?",
      });

    } finally {
      setLoading(false);
    }
  };

  const handleKey = (e) => {
    if (e.key === "Enter") {
      handleLogin();
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-card">

        <span className="auth-logo">📦</span>

        <h2>Welcome Back</h2>

        <p className="auth-subtitle">
          Sign in to your account
        </p>

        <div className="role-toggle">
          <button
            className={`role-btn ${data.role === "user" ? "active" : ""}`}
            onClick={() =>
              setData((p) => ({ ...p, role: "user" }))
            }
            type="button"
          >
            User
          </button>

          <button
            className={`role-btn ${data.role === "admin" ? "active" : ""}`}
            onClick={() =>
              setData((p) => ({ ...p, role: "admin" }))
            }
            type="button"
          >
            Admin
          </button>
        </div>

        {errors.form && (
          <div
            style={{
              marginBottom: 12,
              padding: "10px 14px",
              background: "rgba(247,106,106,0.1)",
              border: "1px solid rgba(247,106,106,0.25)",
              borderRadius: 8,
              color: "var(--accent-2)",
              fontSize: 13,
            }}
          >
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

            {errors.email && (
              <span className="field-error">
                {errors.email}
              </span>
            )}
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
                  position: "absolute",
                  right: 12,
                  top: "50%",
                  transform: "translateY(-50%)",
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  color: "var(--text-muted)",
                  fontSize: 18,
                  lineHeight: 1,
                  padding: 0,
                }}
                aria-label={
                  showPwd ? "Hide password" : "Show password"
                }
              >
                👁
              </button>
            </div>

            {errors.password && (
              <span className="field-error">
                {errors.password}
              </span>
            )}
          </div>
        </div>

        <button
          className="auth-submit"
          onClick={handleLogin}
          disabled={loading}
        >
          {loading ? "Signing in…" : "Sign In →"}
        </button>

        <p className="auth-switch">
          Don't have an account?{" "}
          <Link to="/signup">Sign up</Link>
        </p>
      </div>
    </div>
  );
}

export default Login;