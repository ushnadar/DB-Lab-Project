import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { authFetch, publicFetch } from "../api";
import "../App.css";

function AdminDashboard() {
  const navigate = useNavigate();
  const [users, setUsers] = useState([]);
  const [items, setItems] = useState([]);
  const [claims, setClaims] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    setLoading(true);
    try {
      const [usersRes, itemsRes, claimsRes] = await Promise.all([
        authFetch("/items/users/all"),
        publicFetch("/items"),
        authFetch("/claims"),
      ]);

      const [usersData, itemsData, claimsData] = await Promise.all([
        usersRes.json(),
        itemsRes.json(),
        claimsRes.json(),
      ]);

      setUsers(Array.isArray(usersData) ? usersData : []);
      setItems(Array.isArray(itemsData) ? itemsData : []);
      setClaims(Array.isArray(claimsData) ? claimsData : []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const stats = useMemo(() => {
    return {
      users: users.length,
      items: items.length,
      pendingClaims: claims.filter((claim) => claim.claim_status === "pending").length,
      highPriority: items.filter((item) => item.priority === "high").length,
    };
  }, [users, items, claims]);

  const updateClaim = async (claim_id, claim_status) => {
    const res = await authFetch(`/claims/${claim_id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ claim_status }),
    });
    const data = await res.json();
    alert(data.message || "Claim updated");
    loadData();
  };

  const formatDate = (d) =>
    d ? new Date(d).toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" }) : "-";

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-brand">Lost & Found</div>
        <div className="topbar-right">
          <button className="logout-btn" onClick={() => navigate("/dashboard")}>
            Back
          </button>
        </div>
      </header>

      <main className="page-content">
        <div className="page-header">
          <h1>Admin Dashboard</h1>
          <p>Manage users, reports, and ownership claims from one place.</p>
        </div>

        <div className="admin-summary-grid">
          <div className="admin-summary"><strong>{stats.users}</strong><span>Users</span></div>
          <div className="admin-summary"><strong>{stats.items}</strong><span>Items</span></div>
          <div className="admin-summary"><strong>{stats.pendingClaims}</strong><span>Pending Claims</span></div>
          <div className="admin-summary"><strong>{stats.highPriority}</strong><span>High Priority</span></div>
        </div>

        {loading ? (
          <div className="loading-dots"><span /><span /><span /></div>
        ) : (
          <>
            <section className="admin-section">
              <div className="section-heading">
                <h2>Claim Verification</h2>
                <button className="table-action-btn approve" onClick={() => navigate("/admin/reports")}>
                  Manage Reports
                </button>
              </div>

              {claims.length === 0 ? (
                <div className="empty-state"><h3>No claims submitted</h3></div>
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Claim</th>
                        <th>Proof</th>
                        <th>Status</th>
                        <th>Submitted</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {claims.map((claim) => (
                        <tr key={claim.claim_id}>
                          <td>
                            <div style={{ fontWeight: 600 }}>{claim.item_name}</div>
                            <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                              {claim.claimant_name} - {claim.claimant_email}
                            </div>
                            <span className={`priority-chip ${claim.priority}`}>{claim.priority}</span>
                          </td>
                          <td>
                            <div className="claim-proof-cell">
                              {claim.item_image && <img src={claim.item_image} alt="Reported item" />}
                              {claim.proof_image && <img src={claim.proof_image} alt="Ownership proof" />}
                              <span>{claim.proof_description}</span>
                              {claim.proof_document && (
                                <a href={claim.proof_document} target="_blank" rel="noreferrer">
                                  {claim.proof_document_name || "View document"}
                                </a>
                              )}
                            </div>
                          </td>
                          <td><span className={`status-chip ${claim.claim_status}`}>{claim.claim_status}</span></td>
                          <td style={{ color: "var(--text-secondary)", whiteSpace: "nowrap" }}>{formatDate(claim.claim_date)}</td>
                          <td>
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                              <button className="table-action-btn approve" onClick={() => updateClaim(claim.claim_id, "verified")}>
                                Verify
                              </button>
                              <button className="table-action-btn approve" onClick={() => updateClaim(claim.claim_id, "approved")}>
                                Approve
                              </button>
                              <button className="table-action-btn reject" onClick={() => updateClaim(claim.claim_id, "rejected")}>
                                Reject
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="admin-section">
              <div className="section-heading">
                <h2>Recent High Priority Items</h2>
                <button className="table-action-btn approve" onClick={() => navigate("/admin/users")}>
                  Manage Users
                </button>
              </div>

              <div className="items-grid">
                {items.filter((item) => item.priority === "high").slice(0, 3).map((item) => (
                  <div className="item-card high-priority" key={item.item_id}>
                    {item.image_url && <img className="item-image" src={item.image_url} alt={item.item_name} />}
                    <div className="item-card-top">
                      <h3>{item.item_name}</h3>
                      <span className={`type-badge ${item.item_type}`}>{item.item_type}</span>
                    </div>
                    <p className="item-desc">{item.description}</p>
                    <span className={`status-chip ${item.status}`}>{item.status}</span>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

export default AdminDashboard;
