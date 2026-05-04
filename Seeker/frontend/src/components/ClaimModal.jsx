import { useState } from "react";
import { authFetch, fileToDataUrl } from "../api";
import "../App.css";

function ClaimModal({ item, onClose }) {
  const [proof, setProof]     = useState("");
  const [proofImage, setProofImage] = useState("");
  const [proofDocument, setProofDocument] = useState("");
  const [proofDocumentName, setProofDocumentName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState("");

  const handleFile = async (file, kind) => {
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      setError("Proof files must be 2MB or smaller.");
      return;
    }

    const dataUrl = await fileToDataUrl(file);
    if (kind === "image") {
      if (!file.type.startsWith("image/")) {
        setError("Please upload an image for photo proof.");
        return;
      }
      setProofImage(dataUrl);
    } else {
      setProofDocument(dataUrl);
      setProofDocumentName(file.name);
    }
  };

  const handleSubmit = async () => {
    if (proof.trim().length < 10) {
      setError("Please provide at least 10 characters of proof description.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      // authFetch adds "Bearer <token>" header automatically
      const res = await authFetch("/claims", {
        method: "POST",
        body: JSON.stringify({
          item_id: item.item_id,
          proof_description: proof.trim(),
          proof_image: proofImage,
          proof_document: proofDocument,
          proof_document_name: proofDocumentName,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.message || "Failed to submit claim");
        return;
      }

      alert(" " + data.message);
      onClose();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // Close on overlay click
  const handleOverlayClick = (e) => {
    if (e.target === e.currentTarget) onClose();
  };

  return (
    <div className="modal-overlay" onClick={handleOverlayClick}>
      <div className="modal-box">
        <div className="modal-header">
          <div>
            <h3>Submit a Claim</h3>
            <p style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 4 }}>
              For: <strong style={{ color: "var(--text-primary)" }}>{item.item_name}</strong>
            </p>
          </div>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>

        <div className="field-wrap">
          <label className="field-label">Proof of Ownership</label>
          <textarea
            className="field-textarea"
            placeholder="Describe how you can prove this item belongs to you (e.g. serial number, contents, distinctive marks, photos you can provide…)"
            value={proof}
            onChange={(e) => setProof(e.target.value)}
            rows={4}
          />
          <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
            {proof.length} characters (min. 10)
          </div>
        </div>

        <div className="form-row" style={{ marginTop: 14 }}>
          <div className="field-wrap">
            <label className="field-label">Proof Image</label>
            <input
              className="field-input"
              type="file"
              accept="image/*"
              onChange={(e) => handleFile(e.target.files?.[0], "image")}
            />
          </div>

          <div className="field-wrap">
            <label className="field-label">Document</label>
            <input
              className="field-input"
              type="file"
              accept="image/*,.pdf"
              onChange={(e) => handleFile(e.target.files?.[0], "document")}
            />
          </div>
        </div>

        {(proofImage || proofDocumentName) && (
          <div className="proof-preview">
            {proofImage && <img src={proofImage} alt="Proof preview" />}
            {proofDocumentName && <span>{proofDocumentName}</span>}
          </div>
        )}

        {error && (
          <div style={{ marginTop: 10, padding: "8px 12px", background: "rgba(247,106,106,0.1)", border: "1px solid rgba(247,106,106,0.25)", borderRadius: 8, color: "var(--accent-2)", fontSize: 13 }}>
            {error}
          </div>
        )}

        <div className="modal-actions">
          <button className="btn-cancel" onClick={onClose} disabled={loading}>
            Cancel
          </button>
          <button className="btn-confirm" onClick={handleSubmit} disabled={loading}>
            {loading ? "Submitting…" : "Submit Claim"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default ClaimModal;
