const { query } = require("../db");
const {
  createNotification,
  notifyClaimStatusChange,
  notifyItemStatusChange,
} = require("../services/notificationService");

// ===================== SUBMIT CLAIM =====================

exports.createClaim = async (req, res) => {
  const { item_id, proof_description, proof_image, proof_document, proof_document_name } = req.body;
  const claimant_id = req.user.id; 

  if (!item_id || !proof_description) {
    return res
      .status(400)
      .json({ message: "Item ID and proof description are required" });
  }

  if (proof_description.trim().length < 10) {
    return res
      .status(400)
      .json({ message: "Proof description must be at least 10 characters" });
  }

  try {

    //  check if item exists and is still pending/approved

    const itemCheck = await query`
      SELECT item_id, status, user_id FROM items WHERE item_id = ${item_id}
    `;

    if (itemCheck.recordset.length === 0) {
      return res.status(404).json({ message: "Item not found" });
    }

    const item = itemCheck.recordset[0];

    if (["rejected", "returned", "archived"].includes(item.status)) {
      return res.status(400).json({ message: "This item is no longer available for claims" });
    }

    // Prevent owner from claiming their own item

    if (item.user_id === claimant_id) {
      return res
        .status(400)
        .json({ message: "You cannot claim your own reported item" });
    }

    // Prevent duplicate claims
    const dupCheck = await query`
      SELECT claim_id FROM claims
      WHERE item_id = ${item_id} AND claimant_id = ${claimant_id}
    `;

    if (dupCheck.recordset.length > 0) {
      return res
        .status(400)
        .json({ message: "You have already submitted a claim for this item" });
    }

    await query`
      INSERT INTO claims (item_id, claimant_id, proof_description, proof_image, proof_document, proof_document_name, claim_status)
      VALUES (${item_id}, ${claimant_id}, ${proof_description.trim()}, ${proof_image || null}, ${proof_document || null}, ${proof_document_name || null}, ${"pending"})
    `;

    await query`
      UPDATE items
      SET status = ${"claimed"}
      WHERE item_id = ${item_id}
        AND status NOT IN (${ "returned" }, ${ "archived" })
    `;

    await createNotification(
      item.user_id,
      `A new ownership claim was submitted for your item report.`
    );
    await createNotification(
      claimant_id,
      `Your claim was submitted and is awaiting review.`
    );
    await notifyItemStatusChange(item_id, "claimed");

    res.status(201).json({ message: "Claim submitted successfully" });
  } catch (err) {
    console.error("Claim error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== GET CLAIMS (Admin only) =====================

exports.getAllClaims = async (req, res) => {
  if (req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }

  try {
    const result = await query`
      SELECT
        c.claim_id,
        c.item_id,
        c.proof_description,
        c.proof_image,
        c.proof_document,
        c.proof_document_name,
        c.claim_status,
        c.claim_date,
        i.item_name,
        i.item_type,
        i.description AS item_description,
        i.image_url AS item_image,
        i.priority,
        i.status AS item_status,
        u.name AS claimant_name,
        u.email AS claimant_email
      FROM claims c
      JOIN items i ON c.item_id = i.item_id
      JOIN users u ON c.claimant_id = u.user_id
      ORDER BY c.claim_date DESC
    `;

    res.json(result.recordset);
  } catch (err) {
    console.error("Get claims error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== update claim status (Admin only) =====================

exports.updateClaimStatus = async (req, res) => {
  if (req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }

  const { claim_id } = req.params;
  const { claim_status } = req.body;

  const allowedStatuses = ["pending", "verified", "approved", "rejected"];
  if (!allowedStatuses.includes(claim_status)) {
    return res.status(400).json({ message: "Invalid status value" });
  }

  try {
    const check = await query`
      SELECT claim_id, item_id FROM claims WHERE claim_id = ${claim_id}
    `;

    if (check.recordset.length === 0) {
      return res.status(404).json({ message: "Claim not found" });
    }

    await query`
      UPDATE claims SET claim_status = ${claim_status}
      WHERE claim_id = ${claim_id}
    `;

    if (claim_status === "approved") {
      await query`
        UPDATE items SET status = ${"returned"}
        WHERE item_id = ${check.recordset[0].item_id}
      `;
      await notifyItemStatusChange(check.recordset[0].item_id, "returned");
    } else if (claim_status === "rejected") {
      const openClaims = await query`
        SELECT COUNT(*) AS open_claims
        FROM claims
        WHERE item_id = ${check.recordset[0].item_id}
          AND claim_status IN (${ "pending" }, ${ "verified" })
      `;

      if (openClaims.recordset[0]?.open_claims === 0) {
        await query`
          UPDATE items SET status = ${"approved"}
          WHERE item_id = ${check.recordset[0].item_id}
            AND status = ${"claimed"}
        `;
        await notifyItemStatusChange(check.recordset[0].item_id, "approved");
      }
    } else if (claim_status === "verified") {
      await query`
        UPDATE items SET status = ${"claimed"}
        WHERE item_id = ${check.recordset[0].item_id}
      `;
    }

    await notifyClaimStatusChange(claim_id, claim_status);

    res.json({ message: `Claim ${claim_status} successfully` });
  } catch (err) {
    console.error("Update claim error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};
