const { query } = require("../db");

// ===================== SUBMIT CLAIM =====================

exports.createClaim = async (req, res) => {
  const { item_id, proof_description } = req.body;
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
      INSERT INTO claims (item_id, claimant_id, proof_description)
      VALUES (${item_id}, ${claimant_id}, ${proof_description.trim()})
    `;

    res.status(201).json({ message: "Claim submitted successfully" });
  } catch (err) {
    console.error("Claim error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== GET CLAIMS (Admin only) =====================

exports.getAllClaims = async (req, res) => {
  try {
    const result = await query`
      SELECT
        c.claim_id,
        c.proof_description,
        c.claim_status,
        c.claim_date,
        i.item_name,
        i.item_type,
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
  const { claim_id } = req.params;
  const { claim_status } = req.body;

  const allowedStatuses = ["pending", "approved", "rejected"];
  if (!allowedStatuses.includes(claim_status)) {
    return res.status(400).json({ message: "Invalid status value" });
  }

  try {
    await query`
      UPDATE claims SET claim_status = ${claim_status}
      WHERE claim_id = ${claim_id}
    `;

    res.json({ message: `Claim ${claim_status} successfully` });
  } catch (err) {
    console.error("Update claim error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};