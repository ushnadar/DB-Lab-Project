import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { authFetch } from "../api";
import "../App.css";

function AdminReports() {
  const navigate = useNavigate();
  const [items,   setItems]   = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchItems = () => {
    setLoading(true);
    fetch("http://localhost:5000/api/items")
      .then(r => r.json())
      .then(d => { setItems(Array.isArray(d) ? d : []); setLoading(false); })
      .catch(() => setLoading(false));
  };

  useEffect(fetchItems, []);

  const updateStatus = async (item_id, status) => {
    try {
      const res = await authFetch(`/items/${item_id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      alert(data.message);
      fetchItems(); // refresh
    } catch {
      alert("Error updating status");
    }
  };

  const formatDate = (d) =>
    d ? new Date(d).toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" }) : "—";

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-brand">
          <span className="brand-icon">📦</span>
          Lost & Found
        </div>
        <div className="topbar-right">
          <button className="logout-btn" onClick={() => navigate("/dashboard")}>
            ← Dashboard
          </button>
        </div>
      </header>

      <main className="page-content">
        <div className="page-header">
          <h1> Manage Reports</h1>
          <p>Review, approve, or reject item reports</p>
        </div>

        {loading ? (
          <div className="loading-dots"><span /><span /><span /></div>
        ) : items.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon"></div>
            <h3>No items</h3>
            <p>No items have been reported yet.</p>
          </div>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Type</th>
                  <th>Category</th>
                  <th>Location</th>
                  <th>Date</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map(item => (
                  <tr key={item.item_id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{item.item_name}</div>
                      {item.description && (
                        <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
                          {item.description.slice(0, 50)}{item.description.length > 50 ? "…" : ""}
                        </div>
                      )}
                    </td>
                    <td><span className={`type-badge ${item.item_type}`}>{item.item_type}</span></td>
                    <td style={{ color: "var(--text-secondary)" }}>{item.category_name}</td>
                    <td style={{ color: "var(--text-secondary)" }}>{item.location_name}</td>
                    <td style={{ color: "var(--text-secondary)", whiteSpace: "nowrap" }}>{formatDate(item.report_date)}</td>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <div className={`priority-dot ${item.priority}`} />
                        <span style={{ fontSize: 13, textTransform: "capitalize", color: "var(--text-secondary)" }}>{item.priority}</span>
                      </div>
                    </td>
                    <td><span className={`status-chip ${item.status}`}>{item.status}</span></td>
                    <td>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {item.status !== "approved" && (
                          <button
                            className="table-action-btn approve"
                            onClick={() => updateStatus(item.item_id, "approved")}
                          >
                            ✓ Approve
                          </button>
                        )}
                        {item.status !== "rejected" && (
                          <button
                            className="table-action-btn reject"
                            onClick={() => updateStatus(item.item_id, "rejected")}
                          >
                            ✕ Reject
                          </button>
                        )}
                        {item.status !== "resolved" && (
                          <button
                            className="table-action-btn approve"
                            style={{ background: "rgba(124,106,247,0.12)", color: "var(--accent)", borderColor: "rgba(124,106,247,0.2)" }}
                            onClick={() => updateStatus(item.item_id, "resolved")}
                          >
                            ✔ Resolve
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}

export default AdminReports;
