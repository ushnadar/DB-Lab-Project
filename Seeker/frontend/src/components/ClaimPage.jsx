import { useState, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { authFetch, fileToDataUrl, publicFetch } from "../api";
import "../App.css";

const today        = new Date();
const oneMonthAgo  = new Date();
oneMonthAgo.setDate(today.getDate() - 30);
const fmt = (d) => d.toISOString().split("T")[0];

export default function ClaimPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const item     = location.state?.item;

  const [proof,      setProof]      = useState("");
  const [proofImage, setProofImage] = useState("");
  const [loading,    setLoading]    = useState(false);
  const [error,      setError]      = useState("");

  const [categories, setCategories] = useState([]);
  const [locations,  setLocations]  = useState([]);
  const [categoryId, setCategoryId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [lostDate,   setLostDate]   = useState(fmt(today));
  const [claimDate,  setClaimDate]  = useState(fmt(today));

  useEffect(() => {
    publicFetch("/items/categories")
      .then((r) => r.json())
      .then((d) => { if (Array.isArray(d)) setCategories(d); })
      .catch(() => {});
    publicFetch("/items/locations")
      .then((r) => r.json())
      .then((d) => { if (Array.isArray(d)) setLocations(d); })
      .catch(() => {});
  }, []);

  const handleImageFile = async (file) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { setError("Image must be 2 MB or smaller."); return; }
    if (!file.type.startsWith("image/")) { setError("Please upload an image file."); return; }
    setError("");
    setProofImage(await fileToDataUrl(file));
  };

  const handleSubmit = async () => {
    if (!proof.trim())  return setError("Please describe how you can prove ownership.");
    if (!categoryId)    return setError("Please select a category.");
    if (!locationId)    return setError("Please select a location.");
    if (!lostDate)      return setError("Please select when you lost the item.");
    if (!claimDate)     return setError("Please select the claim date.");

    // claim date must be >= lost date (can't claim before you lost it)
    if (claimDate < lostDate)
      return setError("Claim date cannot be before the date you lost the item.");

    // claim date must be >= the date the item was found/reported.
    // Normalise to YYYY-MM-DD before comparing: the API may return a datetime
    // string like "2025-05-07T10:30:00.000Z". A bare string comparison
    // "2025-05-07" < "2025-05-07T..." evaluates true (wrong), blocking same-day claims.
    const rawFoundDate  = item.found_date || item.report_date;
    const itemFoundDate = rawFoundDate ? rawFoundDate.toString().split("T")[0] : null;
    if (itemFoundDate && claimDate < itemFoundDate)
      return setError(`Claim date cannot be before the item was found (${new Date(itemFoundDate + "T00:00:00").toLocaleDateString("en-PK", { day:"numeric", month:"short", year:"numeric" })}).`);

    setLoading(true);
    setError("");
    try {
      const res = await authFetch("/claims", {
        method: "POST",
        body: JSON.stringify({
          item_id:           item.item_id,
          proof_description: proof.trim(),
          proof_image:       proofImage || null,
          category_id:       categoryId,
          location_id:       locationId,
          lost_date:         lostDate,
          claim_date:        claimDate,
        }),
      });
      const data = await res.json();
      if (!res.ok) return setError(data.message || "Failed to submit claim.");
      alert("✅ " + data.message);
      navigate(-1);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // Guard: if someone lands here without item data
  if (!item) {
    return (
      <div className="shell">
        <header className="topbar">
          <div className="topbar-brand">Lost & Found</div>
        </header>
        <main className="page-content">
          <div className="empty-state">
            <h3>No item selected</h3>
            <button className="btn-cancel" onClick={() => navigate("/items")}>← Back to Items</button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <>
      <style>{`
        .claim-wrap {
          max-width: 580px;
          margin: 0 auto;
        }
        .claim-card {
          background: var(--surface);
          border-radius: 14px;
          overflow: hidden;
        }
        .claim-card-body {
          padding: 20px 24px;
        }
        .claim-info {
          background: rgba(124,106,247,0.07);
          border: 1px solid rgba(124,106,247,0.18);
          border-radius: 8px;
          padding: 10px 14px;
          font-size: 12px;
          color: var(--text-secondary);
          line-height: 1.6;
          margin-bottom: 16px;
        }
        .claim-card-footer {
          padding: 12px 24px 16px;
          border-top: 1px solid rgba(255,255,255,0.06);
          display: flex;
          gap: 10px;
          justify-content: flex-end;
        }
        .date-input::-webkit-calendar-picker-indicator {
          filter: invert(1);
          cursor: pointer;
        }
      `}</style>

      <div className="shell">
        <header className="topbar">
          <div className="topbar-brand">Lost & Found</div>
          <div className="topbar-right">
            <button className="logout-btn" onClick={() => navigate(-1)}>← Back</button>
          </div>
        </header>

        <main className="page-content">
          <div className="claim-wrap">

            <div className="page-header" style={{ marginBottom: 20 }}>
              <h1>Submit a Claim</h1>
              <p>For: <strong style={{ color: "var(--text-primary)" }}>{item.item_name}</strong></p>
            </div>

            <div className="claim-card">
              <div className="claim-card-body">

                <div className="claim-info">
                  <strong style={{ color: "var(--text-primary)" }}>How claims work:</strong><br />
                  Describe how you can prove this item is yours — serial numbers, contents, unique markings, etc.
                  An admin will review your claim and may ask questions before approving.
                  Uploading a photo is <em>optional</em> but helps speed up approval.
                </div>

                {/* Proof description */}
                <div className="field-wrap">
                  <label className="field-label">
                    Proof of Ownership <span style={{ color: "var(--accent-2)" }}>*</span>
                  </label>
                  <textarea
                    className="field-textarea"
                    placeholder="e.g. Serial number, what's inside the bag, unique markings, purchase info…"
                    value={proof}
                    onChange={(e) => setProof(e.target.value)}
                    rows={4}
                  />
                </div>

                {/* Category + Location */}
                <div className="form-row" style={{ marginTop: 14 }}>
                  <div className="field-wrap">
                    <label className="field-label">
                      Category <span style={{ color: "var(--accent-2)" }}>*</span>
                    </label>
                    <select className="field-select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                      <option value="">Select…</option>
                      {categories.length > 0
                        ? categories.map((c) => <option key={c.category_id} value={c.category_id}>{c.category_name}</option>)
                        : <>
                            <option value="1">Electronics</option>
                            <option value="2">Documents</option>
                            <option value="3">Bags</option>
                            <option value="4">Accessories</option>
                            <option value="5">Medical Items</option>
                            <option value="6">Other</option>
                          </>
                      }
                    </select>
                  </div>

                  <div className="field-wrap">
                    <label className="field-label">
                      Where did you lose it? <span style={{ color: "var(--accent-2)" }}>*</span>
                    </label>
                    <select className="field-select" value={locationId} onChange={(e) => setLocationId(e.target.value)}>
                      <option value="">Select…</option>
                      {locations.length > 0
                        ? locations.map((l) => <option key={l.location_id} value={l.location_id}>{l.location_name}</option>)
                        : <>
                            <option value="1">Library</option>
                            <option value="2">Cafeteria</option>
                            <option value="3">Parking Area</option>
                            <option value="4">Lecture Hall A</option>
                            <option value="5">Main Gate</option>
                            <option value="6">Other</option>
                          </>
                      }
                    </select>
                  </div>
                </div>

                {/* Date + Photo */}
                <div className="form-row" style={{ marginTop: 4 }}>
                  <div className="field-wrap">
                    <label className="field-label">
                      When did you lose it? <span style={{ color: "var(--accent-2)" }}>*</span>
                    </label>
                    <input
                      className="field-input date-input"
                      type="date"
                      value={lostDate}
                      min={fmt(oneMonthAgo)}
                      max={fmt(today)}
                      onChange={(e) => setLostDate(e.target.value)}
                    />
                  </div>

                  <div className="field-wrap">
                    <label className="field-label">
                      Claim Date <span style={{ color: "var(--accent-2)" }}>*</span>
                    </label>
                    <input
                      className="field-input date-input"
                      type="date"
                      value={claimDate}
                      min={fmt(oneMonthAgo)}
                      max={fmt(today)}
                      onChange={(e) => setClaimDate(e.target.value)}
                    />
                  </div>

                  <div className="field-wrap">
                    <label className="field-label">
                      Photo Proof <span style={{ color: "var(--text-muted)", fontWeight: 400 }}>(optional)</span>
                    </label>
                    <input
                      className="field-input"
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleImageFile(e.target.files?.[0])}
                    />
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 3 }}>
                      e.g. photo with item, receipt, serial number
                    </div>
                  </div>
                </div>

                {proofImage && (
                  <div style={{ marginTop: 8 }}>
                    <img src={proofImage} alt="Proof preview" style={{ maxHeight: 100, borderRadius: 6 }} />
                  </div>
                )}

                {error && (
                  <div style={{
                    marginTop: 12,
                    padding: "8px 12px",
                    background: "rgba(247,106,106,0.1)",
                    border: "1px solid rgba(247,106,106,0.25)",
                    borderRadius: 8,
                    color: "var(--accent-2)",
                    fontSize: 13,
                  }}>
                    {error}
                  </div>
                )}

              </div>

              <div className="claim-card-footer">
                <button className="btn-cancel" onClick={() => navigate(-1)} disabled={loading}>
                  Cancel
                </button>
                <button className="btn-confirm" onClick={handleSubmit} disabled={loading}>
                  {loading ? "Submitting…" : "Submit Claim"}
                </button>
              </div>
            </div>

          </div>
        </main>
      </div>
    </>
  );
}