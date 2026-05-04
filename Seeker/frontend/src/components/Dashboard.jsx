import { useNavigate } from "react-router-dom";
import "../App.css";

const USER_CARDS = [
  { title: "View Items",  desc: "Browse all reported lost & found items", path: "/items"  },
  { title: "Report Item", desc: "Submit a new lost or found item report",  path: "/report" },
  { title: "My Activity", desc: "Track notifications, reports, and claims", path: "/activity" },
];

const ADMIN_EXTRA = [
  { title: "Admin Dashboard", desc: "Review users, reports, and claims", path: "/admin" },
  { title: "Manage Users",   desc: "View all registered users",         path: "/admin/users"   },
  { title: "Manage Reports", desc: "Approve, reject, or resolve items", path: "/admin/reports" },
];

function Dashboard() {
  const navigate = useNavigate();
  const user = JSON.parse(localStorage.getItem("user") || "null");
  const role = user?.role?.toLowerCase() || "user";

  const logout = () => {
    localStorage.clear();
    navigate("/login", { replace: true });
  };

  const cards = role === "admin" ? [...USER_CARDS, ...ADMIN_EXTRA] : USER_CARDS;

  const initials = user?.name
    ? user.name.split(" ").map((w) => w[0]).join("").toUpperCase().slice(0, 2)
    : "?";

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-brand">
          Lost & Found
        </div>

        <div className="topbar-right">
          <div className="user-chip">
            <div className="user-avatar">{initials}</div>
            <span className="user-name">{user?.name || "User"}</span>
            <span className={`role-badge ${role}`}>{role}</span>
          </div>
          <button className="logout-btn" onClick={logout}>
            ↪ Logout
          </button>
        </div>
      </header>

      <main className="page-content">
        <div className="page-header">
          <h1>
            {role === "admin" ? "Admin Dashboard" : "Welcome back,"}
            {role !== "admin" && ` ${user?.name?.split(" ")[0] || ""}!`}
          </h1>
          <p>
            {role === "admin"
              ? "Manage the Lost & Found system from here."
              : "What would you like to do today?"}
          </p>
        </div>

        <div className="dash-grid">
          {cards.map((card) => (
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
