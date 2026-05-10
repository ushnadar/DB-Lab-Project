import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import "../App.css";

const USER_CARDS = [
  { title: "View Items",    desc: "Browse all reported lost & found items",          path: "/items"    },
  { title: "Report Item",   desc: "Submit a new lost or found item report",           path: "/report"   },
  { title: "My Activity",   desc: "Track notifications, reports, and claims",         path: "/activity" },
  { title: "🗺 Campus Map", desc: "View item pins, hotspots & alert zones on map",   path: "/map"      },
];

function Dashboard() {
  const navigate = useNavigate();
  const user = (() => {
    try { return JSON.parse(localStorage.getItem("user") || "null"); } catch (_) { return null; }
  })();
  const role = user?.role?.toLowerCase() || "user";

  // ── Redirect admins to the admin dashboard ───────────────────────────────
  // Admins should never land on the user dashboard. If they navigate here
  // (e.g. by typing /dashboard manually), send them straight to /admin.
  useEffect(() => {
    if (role === "admin") navigate("/admin", { replace: true });
  }, [role, navigate]);

  if (role === "admin") return null; // prevent flash while redirecting

  const logout = () => {
    localStorage.clear();
    navigate("/login", { replace: true });
  };

  const initials = user?.name
    ? user.name.split(" ").map((w) => w[0]).join("").toUpperCase().slice(0, 2)
    : "?";

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-brand">Lost & Found</div>
        <div className="topbar-right">
          <div className="user-chip">
            <div className="user-avatar">{initials}</div>
            <span className="user-name">{user?.name || "User"}</span>
            <span className="role-badge user">user</span>
          </div>
          <button className="logout-btn" onClick={logout}>↪ Logout</button>
        </div>
      </header>

      <main className="page-content">
        <div className="page-header">
          <h1>Welcome back, {user?.name?.split(" ")[0] || ""}!</h1>
          <p>What would you like to do today?</p>
        </div>

        <div className="dash-grid">
          {USER_CARDS.map((card) => (
            <div
              key={card.path}
              className="dash-card"
              onClick={() => navigate(card.path)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === "Enter" && navigate(card.path)}
            >
              <h3>{card.title}</h3>
              <p>{card.desc}</p>
              <span className="card-arrow">→</span>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}

export default Dashboard;
