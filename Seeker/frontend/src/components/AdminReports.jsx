import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { authFetch, publicFetch } from "../api";
import "../App.css";

function AdminReports() {
  const navigate = useNavigate();
  const [tab,      setTab]     = useState("items"); // "items" | "claims" | "history"
  const [items,    setItems]   = useState([]);
  const [claims,   setClaims]  = useState([]);
  const [history,  setHistory] = useState([]);
  const [loading,  setLoading] = useState(true);
  const [deletingId,      setDeletingId]      = useState(null);
  const [deletingClaimId, setDeletingClaimId] = useState(null);

  const fetchItems = () => {
    setLoading(true);
    publicFetch("/items")
      .then((r) => r.json())
      .then((d) => { setItems(Array.isArray(d) ? d : []); setLoading(false); })
      .catch(() => setLoading(false));
  };

  const fetchClaims = () => {
    setLoading(true);
    authFetch("/claims")
      .then((r) => r.json())
      .then((d) => { setClaims(Array.isArray(d) ? d : []); setLoading(false); })
      .catch(() => setLoading(false));
  };

  const fetchHistory = () => {
    setLoading(true);
    publicFetch("/items/history")
      .then((r) => r.json())
      .then((d) => { setHistory(Array.isArray(d) ? d : []); setLoading(false); })
      .catch(() => setLoading(false));
  };

  useEffect(() => {
    if (tab === "items")   fetchItems();
    if (tab === "claims")  fetchClaims();
    if (tab === "history") fetchHistory();
  }, [tab]);

  const updateItemStatus = async (itemId, status) => {
    try {
      const res  = await authFetch(`/items/${itemId}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
      const data = await res.json();
      if (!res.ok) { alert(data.message); return; }
      fetchItems();
    } catch { alert("Error updating item status"); }
  };

  const updateClaimStatus = async (claimId, status) => {
    try {
      const res  = await authFetch(`/claims/${claimId}/status`, { method: "PATCH", body: JSON.stringify({ claim_status: status }) });
      const data = await res.json();
      if (!res.ok) { alert(data.message); return; }
      fetchClaims();
    } catch { alert("Error updating claim status"); }
  };

  // ── Admin delete a history item ────────────────────────────────────────────
  const deleteHistoryItem = async (item) => {
    if (!window.confirm(`Delete "${item.item_name}" permanently?\n\nThis will also remove any associated claims and cannot be undone.`)) return;
    setDeletingId(item.item_id);
    try {
      const res  = await authFetch(`/items/${item.item_id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) { alert(data.message || "Failed to delete."); return; }
      setHistory((prev) => prev.filter((h) => h.item_id !== item.item_id));
    } catch { alert("Network error. Please try again."); }
    finally { setDeletingId(null); }
  };

  // ── Admin delete a claim (rejected or approved/closed) ───────────────────
  const deleteAdminClaim = async (claim) => {
    const label = claim.claim_status === "rejected" ? "rejected" : "closed";
    if (!window.confirm(`Delete this ${label} claim for "${claim.item_name}" permanently?\n\nThis cannot be undone.`)) return;
    setDeletingClaimId(claim.claim_id);
    try {
      const res  = await authFetch(`/claims/${claim.claim_id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) { alert(data.message || "Failed to delete."); return; }
      setClaims((prev) => prev.filter((cl) => cl.claim_id !== claim.claim_id));
    } catch { alert("Network error. Please try again."); }
    finally { setDeletingClaimId(null); }
  };

  const fmt = (v) =>
    v ? new Date(v).toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" }) : "-";

  const pendingClaims = claims.filter((c) => c.claim_status === "pending").length;

  const tabSubtitle = {
    items:   "Review and approve or reject lost/found item reports submitted by users.",
    claims:  "Review ownership claims and decide who the item should be returned to.",
    history: "Items that have been returned, resolved, archived, or rejected. Admin can delete records here.",
  };

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-brand">Lost & Found</div>
        <div className="topbar-right">
          <button className="logout-btn" onClick={() => navigate("/admin")}>← Dashboard</button>
        </div>
      </header>

      <main className="page-content">
        <div className="page-header">
          <h1>Manage Reports</h1>
          <p>{tabSubtitle[tab]}</p>
        </div>

        {/* ── Tab switcher ── */}
        <div style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
          <button
            className={`role-btn ${tab === "items" ? "active" : ""}`}
            onClick={() => setTab("items")}
          >
            Lost & Found Items
          </button>
          <button
            className={`role-btn ${tab === "claims" ? "active" : ""}`}
            onClick={() => setTab("claims")}
            style={{ position: "relative" }}
          >
            Ownership Claims
            {tab === "claims" && pendingClaims > 0 && (
              <span style={{
                position: "absolute", top: -6, right: -6,
                background: "var(--accent-2)", color: "#fff",
                borderRadius: "50%", fontSize: 10, fontWeight: 700,
                padding: "2px 6px", lineHeight: 1.4,
              }}>
                {pendingClaims}
              </span>
            )}
          </button>
          <button
            className={`role-btn ${tab === "history" ? "active" : ""}`}
            onClick={() => setTab("history")}
          >
            History & Resolved
          </button>
        </div>

        {loading ? (
          <div className="loading-dots"><span /><span /><span /></div>

        ) : tab === "items" ? (
          /* ── ACTIVE ITEMS ── */
          items.length === 0 ? (
            <div className="empty-state"><h3>No active items</h3><p>No items have been reported yet.</p></div>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Item</th><th>Type</th><th>Category</th><th>Location</th>
                    <th>Date</th><th>Priority</th><th>Status</th><th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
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
                      <td style={{ color: "var(--text-secondary)", whiteSpace: "nowrap" }}>{fmt(item.report_date)}</td>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <div className={`priority-dot ${item.priority}`} />
                          <span style={{ fontSize: 13, textTransform: "capitalize", color: "var(--text-secondary)" }}>
                            {item.priority}
                          </span>
                        </div>
                      </td>
                      <td><span className={`status-chip ${item.status}`}>{item.status}</span></td>
                      <td>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          {item.status === "pending" && (
                            <button className="table-action-btn approve" onClick={() => updateItemStatus(item.item_id, "approved")}>Approve</button>
                          )}
                          {item.status === "pending" && (
                            <button className="table-action-btn reject" onClick={() => updateItemStatus(item.item_id, "rejected")}>Reject</button>
                          )}
                          {item.item_type === "lost" && !["resolved","rejected","archived"].includes(item.status) && (
                            <button
                              className="table-action-btn approve"
                              style={{ background: "rgba(124,106,247,0.12)", color: "var(--accent)", borderColor: "rgba(124,106,247,0.2)" }}
                              onClick={() => updateItemStatus(item.item_id, "resolved")}
                            >
                              Mark Resolved
                            </button>
                          )}
                          {item.status !== "archived" && (
                            <button className="table-action-btn reject" style={{ opacity: 0.65 }} onClick={() => updateItemStatus(item.item_id, "archived")}>
                              Archive
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )

        ) : tab === "claims" ? (
          /* ── CLAIMS ── */
          claims.length === 0 ? (
            <div className="empty-state"><h3>No claims yet</h3><p>Ownership claims will appear here for review.</p></div>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Item</th><th>Claimant</th><th>Proof</th><th>Evidence</th>
                    <th>Lost Date</th><th>Submitted</th><th>Status</th><th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {claims.map((claim) => (
                    <tr
                      key={claim.claim_id}
                      style={{ background: claim.has_matching_lost_report === 0 ? "rgba(247,106,106,0.04)" : "transparent" }}
                    >
                      <td>
                        <div style={{ fontWeight: 600 }}>{claim.item_name}</div>
                        <span className={`type-badge ${claim.item_type}`}>{claim.item_type}</span>
                        <div style={{ fontSize: 11, color: "var(--text-secondary)", marginTop: 2 }}>
                          Item: <span className={`status-chip ${claim.item_status}`}>{claim.item_status}</span>
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{claim.claimant_name}</div>
                        <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{claim.claimant_email}</div>
                        {claim.has_matching_lost_report === 0 && (
                          <span style={{
                            display: "inline-block", marginTop: 4,
                            background: "rgba(247,106,106,0.15)", color: "#f76a6a",
                            border: "1px solid rgba(247,106,106,0.3)",
                            borderRadius: 4, fontSize: 10, padding: "2px 6px", fontWeight: 600,
                          }}>
                            ⚠ No matching lost report
                          </span>
                        )}
                      </td>
                      <td style={{ maxWidth: 220 }}>
                        <div style={{ fontSize: 13, lineHeight: 1.5 }}>{claim.proof_description}</div>
                      </td>
                      <td>
                        {claim.proof_image ? (
                          <a href={claim.proof_image} target="_blank" rel="noreferrer">
                            <img src={claim.proof_image} alt="Proof" style={{ width: 60, height: 60, objectFit: "cover", borderRadius: 6, cursor: "pointer" }} />
                          </a>
                        ) : null}
                        {claim.proof_document_name ? (
                          <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4 }}>📄 {claim.proof_document_name}</div>
                        ) : null}
                        {!claim.proof_image && !claim.proof_document_name && (
                          <span style={{ fontSize: 12, color: "var(--text-muted)", fontStyle: "italic" }}>Description only</span>
                        )}
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>{fmt(claim.lost_date)}</td>
                      <td style={{ whiteSpace: "nowrap" }}>{fmt(claim.claim_date)}</td>
                      <td><span className={`status-chip ${claim.claim_status}`}>{claim.claim_status}</span></td>
                      <td>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          {claim.claim_status === "pending" && (
                            <button
                              className="table-action-btn approve"
                              style={{ background: "rgba(124,106,247,0.12)", color: "var(--accent)", borderColor: "rgba(124,106,247,0.2)" }}
                              onClick={() => updateClaimStatus(claim.claim_id, "verified")}
                            >
                              Verify
                            </button>
                          )}
                          {["pending","verified"].includes(claim.claim_status) && (
                            <button className="table-action-btn approve" onClick={() => updateClaimStatus(claim.claim_id, "approved")}>Approve</button>
                          )}
                          {["pending","verified"].includes(claim.claim_status) && (
                            <button className="table-action-btn reject" onClick={() => updateClaimStatus(claim.claim_id, "rejected")}>Reject</button>
                          )}
                          {/* Delete button for closed claims — rejected or approved (case closed) */}
                          {["rejected", "approved"].includes(claim.claim_status) && (
                            <button
                              className="table-action-btn reject"
                              style={{ opacity: 0.75 }}
                              disabled={deletingClaimId === claim.claim_id}
                              onClick={() => deleteAdminClaim(claim)}
                            >
                              {deletingClaimId === claim.claim_id ? "…" : "Delete"}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )

        ) : (
          /* ── HISTORY — admin can delete ── */
          history.length === 0 ? (
            <div className="empty-state">
              <h3>No history yet</h3>
              <p>Items that have been returned, resolved, archived, or rejected will appear here.</p>
            </div>
          ) : (
            <>
              <p style={{ marginBottom: 16, fontSize: 13, color: "var(--text-secondary)" }}>
                {history.length} record{history.length !== 1 ? "s" : ""} — admin can permanently delete any record here.
              </p>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Item</th><th>Type</th><th>Category</th><th>Location</th>
                      <th>Reported By</th><th>Date</th><th>Status</th><th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((item) => (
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
                        <td style={{ color: "var(--text-secondary)" }}>{item.reported_by || "—"}</td>
                        <td style={{ color: "var(--text-secondary)", whiteSpace: "nowrap" }}>{fmt(item.report_date)}</td>
                        <td><span className={`status-chip ${item.status}`}>{item.status}</span></td>
                        <td>
                          <button
                            className="table-action-btn reject"
                            disabled={deletingId === item.item_id}
                            onClick={() => deleteHistoryItem(item)}
                            style={{ minWidth: 70 }}
                          >
                            {deletingId === item.item_id ? "…" : "Delete"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )
        )}
      </main>
    </div>
  );
}

export default AdminReports;