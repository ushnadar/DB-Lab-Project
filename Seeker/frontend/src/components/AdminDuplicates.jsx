import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { authFetch } from "../api";
import "../App.css";

function AdminDuplicates() {
  const navigate = useNavigate();
  const [activeTab,          setActiveTab]    = useState("duplicates");
  const [potentialConflicts, setPotential]    = useState([]);
  const [savedConflicts,     setSaved]        = useState([]);
  const [suspiciousUsers,    setSuspicious]   = useState([]);
  const [selectedUser,       setSelectedUser] = useState(null);
  const [userActivity,       setUserActivity] = useState(null);
  const [loading,            setLoading]      = useState(false);
  const [autoDetectLoading,  setAutoDetect]   = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      if (activeTab === "duplicates") {
        const [potRes, savedRes] = await Promise.all([
          authFetch("/duplicates/detect"),
          authFetch("/duplicates/all"),
        ]);
        const [potData, savedData] = await Promise.all([potRes.json(), savedRes.json()]);
        setPotential(Array.isArray(potData)  ? potData  : []);
        setSaved(Array.isArray(savedData)    ? savedData : []);
      } else if (activeTab === "suspicious") {
        const res  = await authFetch("/duplicates/suspicious-users");
        const data = await res.json();
        setSuspicious(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error("Error fetching data:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, [activeTab]);

  const handleAutoDetect = async () => {
    setAutoDetect(true);
    try {
      const res  = await authFetch("/duplicates/auto-detect", { method: "POST" });
      const data = await res.json();
      alert(data.message);
      fetchData();
    } catch {
      alert("Error running auto-detection");
    } finally {
      setAutoDetect(false);
    }
  };

  const flagConflict = async (claim1_id, claim2_id) => {
    try {
      const res  = await authFetch("/duplicates/mark", {
        method: "POST",
        body: JSON.stringify({ claim1_id, claim2_id }),
      });
      const data = await res.json();
      alert(data.message);
      fetchData();
    } catch {
      alert("Error flagging conflict");
    }
  };

  // "Dismiss" = soft-delete. The pair won't bounce back to Unreviewed.
  const dismissRecord = async (duplicate_id) => {
    if (!window.confirm(
      "Dismiss this conflict record?\n\n" +
      "It will be hidden from both sections and will NOT reappear in Unreviewed Conflicts. " +
      "Use this when you have reviewed the claims and decided no further action is needed."
    )) return;

    try {
      const res  = await authFetch(`/duplicates/${duplicate_id}`, { method: "DELETE" });
      const data = await res.json();
      alert(data.message);
      fetchData();
    } catch {
      alert("Error dismissing record");
    }
  };

  const viewUserActivity = async (user_id) => {
    try {
      const res  = await authFetch(`/duplicates/user-activity/${user_id}`);
      const data = await res.json();
      setUserActivity(data);
      setSelectedUser(data.user);
    } catch {
      alert("Error fetching user activity");
    }
  };

  const fmt = (v) =>
    v ? new Date(v).toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" }) : "-";

  // Shows whether a claimant has a matching lost report (legitimacy indicator)
  const getLegitimacyBadge = (hasLostReport) => {
    if (hasLostReport > 0) {
      return (
        <span style={{
          background: "rgba(106,247,200,0.15)", color: "#6af7c8",
          border: "1px solid rgba(106,247,200,0.3)",
          borderRadius: 4, fontSize: 10, padding: "2px 6px", fontWeight: 600,
        }}>
          ✓ Has lost report
        </span>
      );
    }
    return (
      <span style={{
        background: "rgba(247,106,106,0.15)", color: "#f76a6a",
        border: "1px solid rgba(247,106,106,0.3)",
        borderRadius: 4, fontSize: 10, padding: "2px 6px", fontWeight: 600,
      }}>
        ✗ No lost report — suspicious
      </span>
    );
  };

  const getRiskBadge = (level) => {
    const colors = {
      "Email Mismatch — Confirmed Fraud": "#7b0000",
      "Email Mismatch — Likely Fraud":    "#c0392b",
      "High Volume":                      "#f76a6a",
      "Multiple Claims on Same Item":   "#f7a36a",
      "High Claim Rejection":           "#f7c46a",
      "High Report Rejection":          "#f7e16a",
      "Rapid Reporting":                "#7ca6f7",
      "Low Risk":                       "#6af7c8",
    };
    return (
      <span style={{
        background: colors[level] || "#ccc", color: (level === "Email Mismatch — Confirmed Fraud" || level === "Email Mismatch — Likely Fraud") ? "#fff" : "#000",
        padding: "4px 8px", borderRadius: 4, fontSize: 11, fontWeight: 700, whiteSpace: "nowrap",
      }}>
        {level}
      </span>
    );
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
          <h1>Fraud Detection</h1>
          <p>
            Conflicting ownership claims and suspicious user activity.<br />
            <span style={{ color: "var(--accent-2)", fontWeight: 600 }}>⚠ Email Mismatch</span> = claimant
            has no prior lost report for this item's category/location, but a competing claimant does — strong fraud signal.
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
          <button
            className={`role-btn ${activeTab === "duplicates" ? "active" : ""}`}
            onClick={() => { setActiveTab("duplicates"); setSelectedUser(null); }}
          >
            Conflicting Claims
          </button>
          <button
            className={`role-btn ${activeTab === "suspicious" ? "active" : ""}`}
            onClick={() => { setActiveTab("suspicious"); setSelectedUser(null); }}
          >
            Suspicious Users
          </button>
        </div>

        {/* ── CONFLICTING CLAIMS TAB ── */}
        {activeTab === "duplicates" && (
          <>
            {/* ── SECTION 1: Unreviewed ── */}
            <div className="section-heading" style={{ marginBottom: 8 }}>
              <h2>Unreviewed Conflicting Claims</h2>
              <button
                className="table-action-btn approve"
                onClick={handleAutoDetect}
                disabled={autoDetectLoading}
              >
                {autoDetectLoading ? "Detecting…" : "Auto-Detect & Save All"}
              </button>
            </div>

            {/* How-it-works callout */}
            <div style={{
              background: "rgba(124,106,247,0.07)",
              border: "1px solid rgba(124,106,247,0.18)",
              borderRadius: 8, padding: "10px 14px",
              fontSize: 12, color: "var(--text-secondary)",
              marginBottom: 16, lineHeight: 1.7,
            }}>
              <strong style={{ color: "var(--text-primary)" }}>How this works:</strong><br />
              These are found items where two or more users have both submitted ownership claims.
              Click <strong>Flag Conflict</strong> to move a pair to the Saved Records section below for tracking.
              Once flagged, click <strong>Dismiss</strong> on the saved record when you have finished reviewing it —
              dismissed records are permanently hidden and will <em>not</em> reappear here.
            </div>

            {loading ? (
              <div className="loading-dots"><span /><span /><span /></div>
            ) : potentialConflicts.length === 0 ? (
              <div className="empty-state" style={{ marginBottom: 32 }}>
                <h3>No unreviewed conflicts</h3>
                <p>All conflicting claim pairs have been reviewed or no conflicts exist.</p>
              </div>
            ) : (
              <div className="admin-table-wrap" style={{ marginBottom: 32 }}>
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Claimant 1</th>
                      <th>Claimant 2</th>
                      <th>Lost Date (C1)</th>
                      <th>Lost Date (C2)</th>
                      <th>Found Date</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {potentialConflicts.map((c, idx) => (
                      <tr key={idx}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{c.item_name}</div>
                          <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                            {c.category_name} · {c.location_name}
                          </div>
                          <span className={`status-chip ${c.item_status}`}>{c.item_status}</span>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{c.user1_name}</div>
                          <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{c.user1_email}</div>
                          <span className={`status-chip ${c.claim1_status}`}>{c.claim1_status}</span>
                          <div style={{ marginTop: 4 }}>{getLegitimacyBadge(c.user1_has_lost_report)}</div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{c.user2_name}</div>
                          <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{c.user2_email}</div>
                          <span className={`status-chip ${c.claim2_status}`}>{c.claim2_status}</span>
                          <div style={{ marginTop: 4 }}>{getLegitimacyBadge(c.user2_has_lost_report)}</div>
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>{fmt(c.claim1_lost_date)}</td>
                        <td style={{ whiteSpace: "nowrap" }}>{fmt(c.claim2_lost_date)}</td>
                        <td style={{ whiteSpace: "nowrap" }}>{fmt(c.report_date)}</td>
                        <td>
                          <button
                            className="table-action-btn approve"
                            style={{ background: "rgba(247,106,106,0.12)", color: "#f76a6a", borderColor: "rgba(247,106,106,0.25)" }}
                            onClick={() => flagConflict(c.claim1_id, c.claim2_id)}
                          >
                            Flag Conflict →
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* ── SECTION 2: Saved / Flagged Records ── */}
            <div className="section-heading" style={{ marginBottom: 8 }}>
              <h2>Saved Conflict Records</h2>
            </div>

            <div style={{
              background: "rgba(124,106,247,0.07)",
              border: "1px solid rgba(124,106,247,0.18)",
              borderRadius: 8, padding: "10px 14px",
              fontSize: 12, color: "var(--text-secondary)",
              marginBottom: 16, lineHeight: 1.7,
            }}>
              <strong style={{ color: "var(--text-primary)" }}>Flagged pairs are tracked here.</strong><br />
              Once you have reviewed a conflict and taken action (approved/rejected the claims),
              click <strong>Dismiss</strong> to permanently close this record.
              Dismissed records will <em>not</em> reappear in Unreviewed Conflicts above.
            </div>

            {savedConflicts.length === 0 ? (
              <div className="empty-state">
                <h3>No saved records</h3>
                <p>Pairs you flag above will appear here for tracking.</p>
              </div>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Claimant 1</th>
                      <th>Claimant 2</th>
                      <th>Lost Date (C1)</th>
                      <th>Lost Date (C2)</th>
                      <th>Flagged On</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {savedConflicts.map((r) => (
                      <tr key={r.duplicate_id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{r.item_name}</div>
                          <span className={`status-chip ${r.item_status}`}>{r.item_status}</span>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{r.user1_name}</div>
                          <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{r.user1_email}</div>
                          <span className={`status-chip ${r.claim1_status}`}>{r.claim1_status}</span>
                          <div style={{ marginTop: 4 }}>{getLegitimacyBadge(r.user1_has_lost_report)}</div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{r.user2_name}</div>
                          <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{r.user2_email}</div>
                          <span className={`status-chip ${r.claim2_status}`}>{r.claim2_status}</span>
                          <div style={{ marginTop: 4 }}>{getLegitimacyBadge(r.user2_has_lost_report)}</div>
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>{fmt(r.claim1_lost_date)}</td>
                        <td style={{ whiteSpace: "nowrap" }}>{fmt(r.claim2_lost_date)}</td>
                        <td style={{ whiteSpace: "nowrap" }}>{fmt(r.detected_date)}</td>
                        <td>
                          <button
                            className="table-action-btn reject"
                            onClick={() => dismissRecord(r.duplicate_id)}
                            title="Permanently close this record after reviewing"
                          >
                            Dismiss ✓
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {/* ── SUSPICIOUS USERS TAB ── */}
        {activeTab === "suspicious" && (
          <>
            {selectedUser && userActivity ? (
              <div>
                <div className="section-heading" style={{ marginBottom: 16 }}>
                  <h2>Activity: {selectedUser.name}</h2>
                  <button className="table-action-btn" onClick={() => setSelectedUser(null)}>
                    ← Back to List
                  </button>
                </div>

                <div style={{ background: "var(--surface)", padding: 20, borderRadius: 12, marginBottom: 20 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 16 }}>
                    {[
                      { label: "Total Items",              value: userActivity.summary.total_items },
                      { label: "Total Claims",             value: userActivity.summary.total_claims },
                      { label: "Pending Items",            value: userActivity.summary.pending_items },
                      { label: "Rejected Items",           value: userActivity.summary.rejected_items,  warn: true },
                      { label: "Flagged Conflicts",        value: userActivity.summary.conflict_count,  warn: true },
                      { label: "Claims w/ No Lost Report", value: userActivity.summary.mismatch_claims, warn: true },
                    ].map(({ label, value, warn }) => (
                      <div key={label}>
                        <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{label}</div>
                        <div style={{ fontSize: 24, fontWeight: 700, color: warn && value > 0 ? "var(--accent-2)" : "inherit" }}>
                          {value}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <h3 style={{ marginBottom: 12 }}>Reported Items</h3>
                {userActivity.items.length === 0 ? (
                  <div className="empty-state" style={{ marginBottom: 20 }}><p>No items reported.</p></div>
                ) : (
                  <div className="admin-table-wrap" style={{ marginBottom: 24 }}>
                    <table className="admin-table">
                      <thead><tr><th>Item</th><th>Type</th><th>Status</th><th>Priority</th><th>Date</th></tr></thead>
                      <tbody>
                        {userActivity.items.map((item) => (
                          <tr key={item.item_id}>
                            <td>{item.item_name}</td>
                            <td><span className={`type-badge ${item.item_type}`}>{item.item_type}</span></td>
                            <td><span className={`status-chip ${item.status}`}>{item.status}</span></td>
                            <td style={{ textTransform: "capitalize" }}>{item.priority}</td>
                            <td>{fmt(item.report_date)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <h3 style={{ marginBottom: 12 }}>Claims Submitted</h3>
                {userActivity.claims.length === 0 ? (
                  <div className="empty-state" style={{ marginBottom: 20 }}><p>No claims submitted.</p></div>
                ) : (
                  <div className="admin-table-wrap" style={{ marginBottom: 24 }}>
                    <table className="admin-table">
                      <thead>
                        <tr><th>Item</th><th>Type</th><th>Lost Date</th><th>Found Date</th><th>Status</th><th>Has Lost Report?</th></tr>
                      </thead>
                      <tbody>
                        {userActivity.claims.map((c) => (
                          <tr key={c.claim_id} style={{
                            background: c.has_matching_lost_report === 0 ? "rgba(247,106,106,0.05)" : "transparent",
                          }}>
                            <td>{c.item_name}</td>
                            <td><span className={`type-badge ${c.item_type}`}>{c.item_type}</span></td>
                            <td>{fmt(c.lost_date)}</td>
                            <td>{fmt(c.found_date)}</td>
                            <td><span className={`status-chip ${c.claim_status}`}>{c.claim_status}</span></td>
                            <td>{getLegitimacyBadge(c.has_matching_lost_report)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {userActivity.conflicts.length > 0 && (
                  <>
                    <h3 style={{ marginBottom: 12, color: "var(--accent-2)" }}>Flagged Conflicts</h3>
                    <div className="admin-table-wrap">
                      <table className="admin-table">
                        <thead><tr><th>Item</th><th>Other Claimant</th><th>Detected</th></tr></thead>
                        <tbody>
                          {userActivity.conflicts.map((conf) => {
                            const otherName = conf.claimant1_id === selectedUser.user_id
                              ? conf.claimant2_name : conf.claimant1_name;
                            return (
                              <tr key={conf.duplicate_id}>
                                <td>{conf.item_name}</td>
                                <td>{otherName}</td>
                                <td>{fmt(conf.detected_date)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>

            ) : (
              <>
                <div className="section-heading" style={{ marginBottom: 8 }}>
                  <h2>Suspicious Users</h2>
                </div>

                {/* Risk level legend */}
                <div style={{
                  background: "rgba(124,106,247,0.07)",
                  border: "1px solid rgba(124,106,247,0.18)",
                  borderRadius: 8, padding: "10px 14px",
                  fontSize: 12, color: "var(--text-secondary)",
                  marginBottom: 16, lineHeight: 1.8,
                }}>
                  <strong style={{ color: "var(--text-primary)" }}>Risk levels explained:</strong><br />
                  <span style={{ color: "#7b0000", fontWeight: 600 }}>Email Mismatch — Confirmed Fraud</span>: same as below, AND the fraudulent claim was subsequently <strong>rejected by admin</strong> — highest confidence fraud signal.<br />
                  <span style={{ color: "#c0392b", fontWeight: 600 }}>Email Mismatch — Likely Fraud</span>: claimed a found item with no prior lost report for that category/location, while a competing claimant does have one (e.g. Razi claiming Ushna's documents).<br />
                  <span style={{ color: "#f76a6a" }}>High Volume</span>: 5+ item reports in last 24 hours.<br />
                  <span style={{ color: "#f7a36a" }}>Multiple Claims on Same Item</span>: tried to claim the same item more than once.<br />
                  <span style={{ color: "#f7c46a" }}>High Claim Rejection</span>: more than 50% of their claims were rejected by admin.<br />
                  <span style={{ color: "#7ca6f7" }}>Rapid Reporting</span>: 3+ reports in last 24 hours.
                </div>

                {loading ? (
                  <div className="loading-dots"><span /><span /><span /></div>
                ) : suspiciousUsers.length === 0 ? (
                  <div className="empty-state">
                    <h3>No suspicious activity detected</h3>
                    <p>Users matching risk patterns will appear here automatically.</p>
                  </div>
                ) : (
                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>User</th>
                          <th>Risk Level</th>
                          <th>Items</th>
                          <th>Claims</th>
                          <th>Multi-Claims</th>
                          <th>24h Reports</th>
                          <th>Rejection %</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {suspiciousUsers.map((u) => (
                          <tr key={u.user_id}>
                            <td>
                              <div style={{ fontWeight: 600 }}>{u.name}</div>
                              <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{u.email}</div>
                            </td>
                            <td>{getRiskBadge(u.risk_level)}</td>
                            <td>{u.total_items}</td>
                            <td>{u.total_claims}</td>
                            <td style={{ color: u.items_multi_claimed > 0 ? "var(--accent-2)" : "inherit" }}>
                              {u.items_multi_claimed}
                            </td>
                            <td>{u.reports_last_24h}</td>
                            <td>{u.claim_rejection_rate.toFixed(1)}%</td>
                            <td>
                              <button
                                className="table-action-btn approve"
                                onClick={() => viewUserActivity(u.user_id)}
                              >
                                View Details
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}

export default AdminDuplicates;