const { query, poolPromise } = require("../db");
const sql = require("mssql");
const {
  createNotification,
  notifyAdmins,
  notifyClaimStatusChange,
  notifyItemStatusChange,
} = require("../services/notificationService");

// ===================== SUBMIT CLAIM =====================

exports.createClaim = async (req, res) => {
  const { item_id, proof_description, proof_image, lost_date } = req.body;
  const claimant_id = req.user.id;

  if (!item_id || !proof_description) {
    return res.status(400).json({ message: "Item ID and proof description are required" });
  }

  if (!proof_description.trim()) {
    return res.status(400).json({ message: "Please describe how you can prove ownership" });
  }

  if (!lost_date) {
    return res.status(400).json({ message: "Please provide the date you lost the item" });
  }

  try {
    // Fetch item with full details needed for validation and mismatch checks
    const itemCheck = await query`
      SELECT
        i.item_id,
        i.status,
        i.user_id,
        i.item_type,
        i.report_date,
        i.found_date,
        i.category_id,
        i.location_id,
        i.item_name
      FROM items i
      WHERE i.item_id = ${item_id}
    `;

    if (itemCheck.recordset.length === 0) {
      return res.status(404).json({ message: "Item not found" });
    }

    const item = itemCheck.recordset[0];

    if (item.item_type !== "found") {
      return res.status(400).json({ message: "You can only claim found items" });
    }

    if (["rejected", "returned", "archived"].includes(item.status)) {
      return res.status(400).json({ message: "This item is no longer available for claims" });
    }

    if (item.status === "pending") {
      return res.status(400).json({ message: "This item is still under admin review and cannot be claimed yet" });
    }

    if (item.user_id === claimant_id) {
      return res.status(400).json({ message: "You cannot claim an item you reported as found" });
    }

    // Cross-user date check:
    // Ali's stated lost_date must be <= the actual date the item was found.
    // Use found_date if available (new column), fall back to report_date.
    const foundDate = new Date(item.found_date || item.report_date);
    const lostDate  = new Date(lost_date);
    foundDate.setHours(0, 0, 0, 0);
    lostDate.setHours(0, 0, 0, 0);

    if (lostDate > foundDate) {
      return res.status(400).json({
        message: `Invalid date: you cannot have lost the item on ${lost_date} when it was found on ${new Date(item.found_date || item.report_date).toLocaleDateString("en-PK", { day:"numeric", month:"short", year:"numeric" })}. Your lost date must be on or before the found date.`,
      });
    }

    // Prevent duplicate claims from the same user
    const dupCheck = await query`
      SELECT claim_id FROM claims
      WHERE item_id = ${item_id} AND claimant_id = ${claimant_id}
    `;

    if (dupCheck.recordset.length > 0) {
      return res.status(400).json({ message: "You have already submitted a claim for this item" });
    }

    // ── EMAIL MISMATCH / FRAUD DETECTION ────────────────────────────────────
    // Check if there is an existing lost report for a similar item
    // (same category + location) filed by a DIFFERENT user who has ALSO
    // submitted a claim on this same found item.
    //
    // Scenario: Ushna lost mirror → Ali found it → Ushna claims it (legit).
    // When Saba (a third party) also claims the same found item, we detect that
    // Ushna (the original reporter) already has a claim, meaning Saba is
    // potentially fraudulent. We flag this immediately to admins.
    // ────────────────────────────────────────────────────────────────────────
    let isSuspicious = false;
    let suspiciousReason = "";

    const pool = await poolPromise;

    const mismatchCheck = await pool.request()
      .input("item_id",     sql.Int, item_id)
      .input("claimant_id", sql.Int, claimant_id)
      .input("category_id", sql.Int, item.category_id)
      .input("location_id", sql.Int, item.location_id)
      .input("found_date",  sql.Date, item.found_date || item.report_date)
      .query(`
        -- Find users who: (a) have a lost report for same category/location
        -- BEFORE the found date AND (b) have already claimed this same item.
        -- If such a user exists and they are NOT the current claimant,
        -- the current claimant is likely a fraud.
        SELECT TOP 1
          u.user_id    AS original_reporter_id,
          u.name       AS original_reporter_name,
          u.email      AS original_reporter_email,
          lost.item_name AS lost_item_name
        FROM users u
        JOIN items lost
          ON  lost.user_id     = u.user_id
          AND lost.item_type   = 'lost'
          AND lost.category_id = @category_id
          AND lost.location_id = @location_id
          AND lost.report_date <= @found_date
          AND lost.status NOT IN ('rejected', 'archived')
        JOIN claims existing_claim
          ON  existing_claim.item_id     = @item_id
          AND existing_claim.claimant_id = u.user_id
          AND existing_claim.claim_status NOT IN ('rejected')
        WHERE u.user_id <> @claimant_id
      `);

    if (mismatchCheck.recordset.length > 0) {
      isSuspicious = true;
      const origReporter = mismatchCheck.recordset[0];
      suspiciousReason = `Email mismatch: the claimant has no matching lost report for this item, but "${origReporter.original_reporter_name}" (${origReporter.original_reporter_email}) — who originally reported a similar lost item — has already claimed it.`;

      // Notify all admins immediately
      const admins = await query`SELECT user_id FROM users WHERE role = ${"admin"}`;
      for (const admin of admins.recordset) {
        await createNotification(
          admin.user_id,
          `⚠️ Suspicious claim alert: A new claim was submitted for "${item.item_name}" by a user who has NO matching lost report for this item, while "${origReporter.original_reporter_name}" (who DID report it lost) has already claimed it. This may be a fraudulent claim. Review immediately.`
        );
      }
    } else {
      // Secondary check: does this claimant even have any lost report for a
      // similar item in the same category/location? If not, and if someone
      // else already claimed it, flag as potentially suspicious.
      const noLostReportCheck = await pool.request()
        .input("claimant_id", sql.Int, claimant_id)
        .input("item_id",     sql.Int, item_id)
        .input("category_id", sql.Int, item.category_id)
        .input("location_id", sql.Int, item.location_id)
        .input("found_date",  sql.Date, item.found_date || item.report_date)
        .query(`
          SELECT
            (SELECT COUNT(*) FROM items
             WHERE user_id     = @claimant_id
               AND item_type   = 'lost'
               AND category_id = @category_id
               AND location_id = @location_id
               AND report_date <= @found_date
               AND status NOT IN ('rejected', 'archived')
            ) AS has_matching_lost_report,
            (SELECT COUNT(*) FROM claims
             WHERE item_id     = @item_id
               AND claimant_id <> @claimant_id
               AND claim_status NOT IN ('rejected')
            ) AS existing_claims_count
        `);

      const stats = noLostReportCheck.recordset[0];
      if (stats.has_matching_lost_report === 0 && stats.existing_claims_count > 0) {
        // No matching lost report but competing with existing claimant(s)
        isSuspicious = true;
        suspiciousReason = "No matching lost report found for this item's category/location, but competing with other claimants.";

        const admins = await query`SELECT user_id FROM users WHERE role = ${"admin"}`;
        for (const admin of admins.recordset) {
          await createNotification(
            admin.user_id,
            `⚠️ Potential fraudulent claim: A user submitted a claim for "${item.item_name}" but has no prior lost report matching this item's category/location. Multiple claims exist — please review for fraud.`
          );
        }
      }
    }

    // ── INSERT CLAIM ─────────────────────────────────────────────────────────
    // Use a transaction: insert claim + update item status atomically
    const txn = new sql.Transaction(pool);
    await txn.begin();
    try {
      const insertReq = txn.request();
      insertReq.input("item_id",           sql.Int,               item_id);
      insertReq.input("claimant_id",       sql.Int,               claimant_id);
      insertReq.input("proof_description", sql.NVarChar(sql.MAX), proof_description.trim());
      insertReq.input("proof_image",       sql.NVarChar(sql.MAX), proof_image || null);
      insertReq.input("lost_date",         sql.Date,              lost_date);

      await insertReq.query(`
        INSERT INTO claims (item_id, claimant_id, proof_description, proof_image, lost_date, claim_status)
        VALUES (@item_id, @claimant_id, @proof_description, @proof_image, @lost_date, 'pending')
      `);

      await txn.request()
        .input("item_id", sql.Int, item_id)
        .query(`
          UPDATE items
          SET status = 'claimed'
          WHERE item_id = @item_id
            AND status NOT IN ('returned', 'archived')
        `);

      await txn.commit();
    } catch (txErr) {
      await txn.rollback();
      throw txErr;
    }

    // Notifications (outside transaction)
    await createNotification(
      item.user_id,
      `Someone has submitted a claim for the found item you reported: "${item.item_name}".`
    );
    await createNotification(
      claimant_id,
      isSuspicious
        ? `Your claim for "${item.item_name}" was submitted. Note: our system detected that another user may have a stronger ownership history for this item. An admin will review carefully.`
        : `Your claim for "${item.item_name}" was submitted successfully and is awaiting admin review.`
    );

    // Notify all admins of the new claim pending their review
    await notifyAdmins(
      isSuspicious
        ? `⚠️ Suspicious claim submitted for "${item.item_name}" — claimant has no matching lost report. Requires urgent review.`
        : `📌 New ownership claim submitted for "${item.item_name}" and is awaiting your review.`
    );

    res.status(201).json({
      message: "Claim submitted successfully",
      suspicious_flag: isSuspicious,
    });
  } catch (err) {
    console.error("Claim error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== GET ALL CLAIMS (Admin only) =====================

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
        c.lost_date,
        c.claim_status,
        c.claim_date,
        i.item_name,
        i.item_type,
        i.report_date   AS found_date,
        i.description   AS item_description,
        i.image_url     AS item_image,
        i.priority,
        i.status        AS item_status,
        i.category_id,
        i.location_id,
        u.name          AS claimant_name,
        u.email         AS claimant_email,
        -- Flag: does this claimant have a matching lost report?
        (
          SELECT COUNT(*)
          FROM items lost_item
          WHERE lost_item.user_id     = c.claimant_id
            AND lost_item.item_type   = 'lost'
            AND lost_item.category_id = i.category_id
            AND ISNULL(lost_item.lost_date, lost_item.report_date) <= ISNULL(i.found_date, i.report_date)
            AND lost_item.status NOT IN ('rejected', 'archived')
        ) AS has_matching_lost_report
      FROM claims c
      JOIN items i ON c.item_id     = i.item_id
      JOIN users u ON c.claimant_id = u.user_id
      ORDER BY c.claim_date DESC
    `;

    res.json(result.recordset);
  } catch (err) {
    console.error("Get claims error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== UPDATE CLAIM STATUS (Admin only) =====================

exports.updateClaimStatus = async (req, res) => {
  if (req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }

  const { claim_id }    = req.params;
  const { claim_status } = req.body;

  const allowedStatuses = ["pending", "verified", "approved", "rejected"];
  if (!allowedStatuses.includes(claim_status)) {
    return res.status(400).json({ message: "Invalid status value" });
  }

  try {
    const check = await query`
      SELECT claim_id, item_id, claimant_id FROM claims WHERE claim_id = ${claim_id}
    `;

    if (check.recordset.length === 0) {
      return res.status(404).json({ message: "Claim not found" });
    }

    const { item_id, claimant_id } = check.recordset[0];

    const pool = await poolPromise;
    const txn  = new sql.Transaction(pool);
    await txn.begin();
    try {
      // Update claim status
      await txn.request()
        .input("status",   sql.NVarChar(20), claim_status)
        .input("claim_id", sql.Int,          claim_id)
        .query(`UPDATE claims SET claim_status = @status WHERE claim_id = @claim_id`);

      if (claim_status === "approved") {
        // Mark item as returned
        await txn.request()
          .input("item_id", sql.Int, item_id)
          .query(`UPDATE items SET status = 'returned' WHERE item_id = @item_id`);

        // Reject all other pending/verified claims for the same item
        await txn.request()
          .input("item_id",  sql.Int, item_id)
          .input("claim_id", sql.Int, claim_id)
          .query(`
            UPDATE claims
            SET claim_status = 'rejected'
            WHERE item_id    = @item_id
              AND claim_id  <> @claim_id
              AND claim_status IN ('pending', 'verified')
          `);

      } else if (claim_status === "rejected") {
        // Check if any other open claims remain
        const openClaims = await txn.request()
          .input("item_id",  sql.Int, item_id)
          .input("claim_id", sql.Int, claim_id)
          .query(`
            SELECT COUNT(*) AS open_count
            FROM claims
            WHERE item_id     = @item_id
              AND claim_id   <> @claim_id
              AND claim_status IN ('pending', 'verified')
          `);

        if (openClaims.recordset[0].open_count === 0) {
          await txn.request()
            .input("item_id", sql.Int, item_id)
            .query(`
              UPDATE items SET status = 'approved'
              WHERE item_id = @item_id AND status = 'claimed'
            `);
        }

      } else if (claim_status === "verified") {
        await txn.request()
          .input("item_id", sql.Int, item_id)
          .query(`UPDATE items SET status = 'claimed' WHERE item_id = @item_id`);
      }

      await txn.commit();
    } catch (txErr) {
      await txn.rollback();
      throw txErr;
    }

    // Notifications outside transaction
    await notifyClaimStatusChange(claim_id, claim_status);
    if (claim_status === "approved")  await notifyItemStatusChange(item_id, "returned");
    if (claim_status === "rejected") {
      // Re-check open claims to decide whether to send item-approved notification
      const stillOpen = await query`
        SELECT COUNT(*) AS cnt
        FROM claims
        WHERE item_id = ${item_id} AND claim_status IN (${"pending"}, ${"verified"})
      `;
      if (stillOpen.recordset[0].cnt === 0) {
        await notifyItemStatusChange(item_id, "approved");
      }
    }

    res.json({ message: `Claim ${claim_status} successfully` });
  } catch (err) {
    console.error("Update claim error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== DELETE / WITHDRAW CLAIM (User) =====================
// Users can:
//   • Withdraw a PENDING claim (before admin reviews it)
//   • Delete a REJECTED claim from their activity view (cleanup)
// If the item was "claimed" and this was the only active claim,
// the item reverts to "approved" so others can still claim it.

exports.deleteClaim = async (req, res) => {
  const { claim_id } = req.params;
  const claimant_id  = req.user.id;
  const isAdmin      = req.user.role === "admin";

  try {
    const check = await query`
      SELECT c.claim_id, c.claimant_id, c.claim_status, c.item_id, i.item_name, i.status AS item_status
      FROM claims c JOIN items i ON c.item_id = i.item_id
      WHERE c.claim_id = ${claim_id}
    `;

    if (check.recordset.length === 0)
      return res.status(404).json({ message: "Claim not found" });

    const claim = check.recordset[0];

    if (!isAdmin && claim.claimant_id !== claimant_id)
      return res.status(403).json({ message: "You can only delete your own claims" });

    const allowedStatuses = isAdmin
      ? ["pending", "verified", "rejected", "approved"]
      : ["pending", "rejected", "approved"];

    if (!allowedStatuses.includes(claim.claim_status))
      return res.status(400).json({
        message: `Cannot remove a claim with status '${claim.claim_status}'.`,
      });

    // ── ADMIN → hard delete with full FK cleanup ──────────────────────────────
    if (isAdmin) {
      const pool = await poolPromise;
      const txn  = new sql.Transaction(pool);
      await txn.begin();
      try {
        // Delete duplicatereports rows first (FK ON DELETE NO ACTION blocks claim delete)
        await txn.request()
          .input("claim_id", sql.Int, claim_id)
          .query(`DELETE FROM duplicatereports WHERE claim1_id = @claim_id OR claim2_id = @claim_id`);

        await txn.request()
          .input("claim_id", sql.Int, claim_id)
          .query(`DELETE FROM claims WHERE claim_id = @claim_id`);

        // Revert item to approved if no other active claims remain
        if (["pending", "verified"].includes(claim.claim_status) && claim.item_status === "claimed") {
          const remaining = await txn.request()
            .input("item_id", sql.Int, claim.item_id)
            .query(`SELECT COUNT(*) AS cnt FROM claims WHERE item_id = @item_id AND claim_status IN ('pending', 'verified')`);
          if (remaining.recordset[0].cnt === 0) {
            await txn.request()
              .input("item_id", sql.Int, claim.item_id)
              .query(`UPDATE items SET status = 'approved' WHERE item_id = @item_id AND status = 'claimed'`);
          }
        }

        await txn.commit();
      } catch (txErr) { await txn.rollback(); throw txErr; }

      return res.json({ message: `Claim for "${claim.item_name}" deleted successfully.` });
    }

    // ── USER PENDING → real delete (withdrawal) ───────────────────────────────
    if (claim.claim_status === "pending") {
      const pool = await poolPromise;
      const txn  = new sql.Transaction(pool);
      await txn.begin();
      try {
        await txn.request()
          .input("claim_id", sql.Int, claim_id)
          .query(`DELETE FROM claims WHERE claim_id = @claim_id`);

        const remaining = await txn.request()
          .input("item_id", sql.Int, claim.item_id)
          .query(`SELECT COUNT(*) AS cnt FROM claims WHERE item_id = @item_id AND claim_status IN ('pending', 'verified')`);
        if (remaining.recordset[0].cnt === 0) {
          await txn.request()
            .input("item_id", sql.Int, claim.item_id)
            .query(`UPDATE items SET status = 'approved' WHERE item_id = @item_id AND status = 'claimed'`);
        }

        await txn.commit();
      } catch (txErr) { await txn.rollback(); throw txErr; }

      return res.json({ message: "Claim withdrawn successfully." });
    }

    // ── USER REJECTED / APPROVED → soft delete (hide from activity only) ─────
    await query`UPDATE claims SET hidden_by_user = 1 WHERE claim_id = ${claim_id}`;

    return res.json({ message: "Claim removed from your activity." });

  } catch (err) {
    console.error("Delete claim error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};