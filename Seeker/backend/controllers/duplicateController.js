const { query, poolPromise } = require("../db");
const sql = require("mssql");

// ===================== DETECT CONFLICTING CLAIMS =====================
// Shows pairs NOT yet in duplicatereports (neither flagged NOR dismissed)

exports.detectDuplicates = async (req, res) => {
  if (req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }

  try {
    const result = await query`
      SELECT
        i.item_id,
        i.item_name,
        i.item_type,
        i.status        AS item_status,
        i.report_date,
        c1.claim_id     AS claim1_id,
        c2.claim_id     AS claim2_id,
        c1.claim_status AS claim1_status,
        c2.claim_status AS claim2_status,
        c1.claim_date   AS claim1_date,
        c2.claim_date   AS claim2_date,
        c1.lost_date    AS claim1_lost_date,
        c2.lost_date    AS claim2_lost_date,
        u1.user_id      AS user1_id,
        u1.name         AS user1_name,
        u1.email        AS user1_email,
        u2.user_id      AS user2_id,
        u2.name         AS user2_name,
        u2.email        AS user2_email,
        cat.category_name,
        loc.location_name,
        (
          SELECT COUNT(*) FROM items lost1
          WHERE lost1.user_id = c1.claimant_id
            AND lost1.item_type = 'lost'
            AND lost1.category_id = i.category_id
            AND ISNULL(lost1.lost_date, lost1.report_date) <= ISNULL(i.found_date, i.report_date)
            AND lost1.status NOT IN ('rejected', 'archived')
        ) AS user1_has_lost_report,
        (
          SELECT COUNT(*) FROM items lost2
          WHERE lost2.user_id = c2.claimant_id
            AND lost2.item_type = 'lost'
            AND lost2.category_id = i.category_id
            AND ISNULL(lost2.lost_date, lost2.report_date) <= ISNULL(i.found_date, i.report_date)
            AND lost2.status NOT IN ('rejected', 'archived')
        ) AS user2_has_lost_report
      FROM claims c1
      JOIN claims c2
        ON  c1.item_id  = c2.item_id
        AND c1.claim_id < c2.claim_id
      JOIN items      i   ON c1.item_id     = i.item_id
      JOIN users      u1  ON c1.claimant_id = u1.user_id
      JOIN users      u2  ON c2.claimant_id = u2.user_id
      JOIN categories cat ON i.category_id  = cat.category_id
      JOIN locations  loc ON i.location_id  = loc.location_id
      WHERE
        c1.claim_status NOT IN (${"rejected"})
        AND c2.claim_status NOT IN (${"rejected"})
        -- Exclude pairs already flagged OR dismissed by admin
        AND NOT EXISTS (
          SELECT 1 FROM duplicatereports dr
          WHERE dr.claim1_id = c1.claim_id
            AND dr.claim2_id = c2.claim_id
        )
      ORDER BY i.item_id, c1.claim_id
    `;

    res.json(result.recordset);
  } catch (err) {
    console.error("Detect duplicates error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== GET SAVED DUPLICATE RECORDS =====================
// Returns only FLAGGED (not dismissed) records for the Saved section

exports.getDuplicates = async (req, res) => {
  if (req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }

  try {
    const result = await query`
      SELECT
        dr.duplicate_id,
        dr.detected_date,
        dr.is_dismissed,
        dr.claim1_id,
        dr.claim2_id,
        i.item_id,
        i.item_name,
        i.item_type,
        i.status        AS item_status,
        i.category_id,
        i.location_id,
        i.report_date,
        c1.claim_status AS claim1_status,
        c2.claim_status AS claim2_status,
        c1.lost_date    AS claim1_lost_date,
        c2.lost_date    AS claim2_lost_date,
        u1.name         AS user1_name,
        u1.email        AS user1_email,
        u2.name         AS user2_name,
        u2.email        AS user2_email,
        (
          SELECT COUNT(*) FROM items lost1
          WHERE lost1.user_id = c1.claimant_id
            AND lost1.item_type = 'lost'
            AND lost1.category_id = i.category_id
            AND ISNULL(lost1.lost_date, lost1.report_date) <= ISNULL(i.found_date, i.report_date)
        ) AS user1_has_lost_report,
        (
          SELECT COUNT(*) FROM items lost2
          WHERE lost2.user_id = c2.claimant_id
            AND lost2.item_type = 'lost'
            AND lost2.category_id = i.category_id
            AND ISNULL(lost2.lost_date, lost2.report_date) <= ISNULL(i.found_date, i.report_date)
        ) AS user2_has_lost_report
      FROM duplicatereports dr
      JOIN claims c1 ON dr.claim1_id = c1.claim_id
      JOIN claims c2 ON dr.claim2_id = c2.claim_id
      JOIN items  i  ON c1.item_id   = i.item_id
      JOIN users  u1 ON c1.claimant_id = u1.user_id
      JOIN users  u2 ON c2.claimant_id = u2.user_id
      WHERE dr.is_dismissed = 0
      ORDER BY dr.detected_date DESC
    `;

    res.json(result.recordset);
  } catch (err) {
    console.error("Get duplicates error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== MARK AS CONFLICTING (Flag) =====================

exports.markAsDuplicate = async (req, res) => {
  if (req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }

  const { claim1_id, claim2_id } = req.body;

  if (!claim1_id || !claim2_id) {
    return res.status(400).json({ message: "Both claim IDs are required" });
  }

  try {
    const c1 = await query`SELECT claim_id, item_id FROM claims WHERE claim_id = ${claim1_id}`;
    const c2 = await query`SELECT claim_id, item_id FROM claims WHERE claim_id = ${claim2_id}`;

    if (c1.recordset.length === 0 || c2.recordset.length === 0) {
      return res.status(404).json({ message: "One or both claims not found" });
    }

    if (c1.recordset[0].item_id !== c2.recordset[0].item_id) {
      return res.status(400).json({ message: "Claims must be for the same item" });
    }

    // If a dismissed record exists for this pair, re-flag it instead of inserting a duplicate
    const existing = await query`
      SELECT duplicate_id, is_dismissed FROM duplicatereports
      WHERE (claim1_id = ${claim1_id} AND claim2_id = ${claim2_id})
         OR (claim1_id = ${claim2_id} AND claim2_id = ${claim1_id})
    `;

    if (existing.recordset.length > 0) {
      if (existing.recordset[0].is_dismissed === true || existing.recordset[0].is_dismissed === 1) {
        // Re-flag a previously dismissed pair
        await query`
          UPDATE duplicatereports
          SET is_dismissed = 0, detected_date = GETDATE()
          WHERE duplicate_id = ${existing.recordset[0].duplicate_id}
        `;
        return res.status(200).json({ message: "Conflict re-flagged successfully" });
      }
      return res.status(400).json({ message: "Conflict record already exists" });
    }

    await query`
      INSERT INTO duplicatereports (claim1_id, claim2_id, is_dismissed)
      VALUES (${claim1_id}, ${claim2_id}, 0)
    `;

    res.status(201).json({ message: "Claims flagged as conflicting ownership" });
  } catch (err) {
    console.error("Mark duplicate error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== DISMISS A CONFLICT RECORD =====================
// Soft-delete: marks as dismissed so it won't reappear in Unreviewed.
// The record is kept for audit purposes but hidden from both sections.

exports.deleteDuplicate = async (req, res) => {
  if (req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }

  const { duplicate_id } = req.params;

  try {
    const check = await query`
      SELECT duplicate_id FROM duplicatereports WHERE duplicate_id = ${duplicate_id}
    `;

    if (check.recordset.length === 0) {
      return res.status(404).json({ message: "Record not found" });
    }

    // Soft-delete: mark dismissed instead of hard-delete.
    // This prevents the pair from bouncing back into Unreviewed Conflicts.
    await query`
      UPDATE duplicatereports
      SET is_dismissed = 1
      WHERE duplicate_id = ${duplicate_id}
    `;

    res.json({ message: "Conflict record dismissed. It will no longer appear in either section." });
  } catch (err) {
    console.error("Dismiss duplicate error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== AUTO-DETECT AND SAVE =====================

exports.autoDetectAndSave = async (req, res) => {
  if (req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }

  try {
    const potentialConflicts = await query`
      SELECT c1.claim_id AS claim1_id, c2.claim_id AS claim2_id
      FROM claims c1
      JOIN claims c2
        ON  c1.item_id  = c2.item_id
        AND c1.claim_id < c2.claim_id
      WHERE
        c1.claim_status NOT IN (${"rejected"})
        AND c2.claim_status NOT IN (${"rejected"})
        AND NOT EXISTS (
          SELECT 1 FROM duplicatereports dr
          WHERE dr.claim1_id = c1.claim_id AND dr.claim2_id = c2.claim_id
        )
    `;

    let insertedCount = 0;

    for (const pair of potentialConflicts.recordset) {
      try {
        await query`
          INSERT INTO duplicatereports (claim1_id, claim2_id, is_dismissed)
          VALUES (${pair.claim1_id}, ${pair.claim2_id}, 0)
        `;
        insertedCount++;
      } catch (_) {
        // Skip constraint violations
      }
    }

    res.json({
      message: `Auto-detection complete. ${insertedCount} new conflict pair(s) flagged and saved.`,
      detected_count: insertedCount,
    });
  } catch (err) {
    console.error("Auto detect error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== SUSPICIOUS USERS =====================

exports.getSuspiciousUsers = async (req, res) => {
  if (req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }

  try {
    const result = await query`
      WITH UserStats AS (
        SELECT
          u.user_id,
          u.name,
          u.email,
          u.created_at,
          COUNT(DISTINCT i.item_id)                                                    AS total_items,
          COUNT(DISTINCT CASE WHEN i.status = 'rejected' THEN i.item_id END)           AS rejected_items,
          COUNT(DISTINCT c.claim_id)                                                   AS total_claims,
          COUNT(DISTINCT CASE WHEN c.claim_status = 'rejected' THEN c.claim_id END)   AS rejected_claims,
          MAX(ISNULL(i.created_at, c.claim_date))                                      AS last_activity
        FROM users u
        LEFT JOIN items  i ON u.user_id = i.user_id
        LEFT JOIN claims c ON u.user_id = c.claimant_id
        WHERE u.role = 'user'
        GROUP BY u.user_id, u.name, u.email, u.created_at
      ),
      MultiClaimers AS (
        SELECT claimant_id, COUNT(DISTINCT item_id) AS items_with_multiple_attempts
        FROM (
          SELECT claimant_id, item_id, COUNT(*) AS cnt
          FROM claims
          GROUP BY claimant_id, item_id
          HAVING COUNT(*) > 1
        ) sub
        GROUP BY claimant_id
      ),
      RecentReports AS (
        SELECT user_id, COUNT(*) AS reports_last_24h
        FROM items
        WHERE created_at >= DATEADD(hour, -24, GETDATE())
        GROUP BY user_id
        HAVING COUNT(*) >= 3
      ),
      -- EmailMismatch: claimant has NO matching lost report for this category/location,
      -- but a COMPETING claimant does. Checked regardless of claim_status so that
      -- rejected fraudulent claims still appear in the suspicious list.
      EmailMismatch AS (
        SELECT DISTINCT
          c.claimant_id,
          -- Flag whether this mismatch claim was rejected (stronger fraud signal)
          MAX(CASE WHEN c.claim_status = 'rejected' THEN 1 ELSE 0 END) AS was_rejected
        FROM claims c
        JOIN items found_item ON c.item_id = found_item.item_id
          AND found_item.item_type = 'found'
        WHERE
          -- Claimant has NO prior lost report for this category/location
          NOT EXISTS (
            SELECT 1 FROM items lost_item
            WHERE lost_item.user_id     = c.claimant_id
              AND lost_item.item_type   = 'lost'
              AND lost_item.category_id = found_item.category_id
              AND lost_item.location_id = found_item.location_id
              AND lost_item.report_date <= found_item.report_date
              AND lost_item.status NOT IN ('rejected', 'archived')
          )
          -- But a competing claimant DOES have a matching lost report
          AND EXISTS (
            SELECT 1 FROM claims c2
            JOIN items lost_item2
              ON  c2.claimant_id         = lost_item2.user_id
              AND lost_item2.item_type   = 'lost'
              AND lost_item2.category_id = found_item.category_id
              AND lost_item2.location_id = found_item.location_id
              AND lost_item2.report_date <= found_item.report_date
              AND lost_item2.status NOT IN ('rejected', 'archived')
            WHERE c2.item_id     = c.item_id
              AND c2.claimant_id <> c.claimant_id
          )
        GROUP BY c.claimant_id
      )
      SELECT
        us.*,
        ISNULL(rr.reports_last_24h, 0)            AS reports_last_24h,
        ISNULL(mc.items_with_multiple_attempts, 0) AS items_multi_claimed,
        CASE WHEN em.claimant_id IS NOT NULL THEN 1 ELSE 0 END AS email_mismatch_flag,
        ISNULL(em.was_rejected, 0)                                        AS email_mismatch_was_rejected,
        CASE
          WHEN us.total_claims > 0
          THEN CAST(us.rejected_claims AS FLOAT) / us.total_claims * 100
          ELSE 0
        END AS claim_rejection_rate,
        CASE
          WHEN us.total_items > 0
          THEN CAST(us.rejected_items AS FLOAT) / us.total_items * 100
          ELSE 0
        END AS item_rejection_rate,
        CASE
          WHEN em.claimant_id IS NOT NULL AND ISNULL(em.was_rejected, 0) = 1           THEN 'Email Mismatch — Confirmed Fraud'
          WHEN em.claimant_id IS NOT NULL                                               THEN 'Email Mismatch — Likely Fraud'
          WHEN ISNULL(rr.reports_last_24h, 0) >= 5                                     THEN 'High Volume'
          WHEN ISNULL(mc.items_with_multiple_attempts, 0) >= 1                         THEN 'Multiple Claims on Same Item'
          WHEN us.rejected_claims > 0 AND us.total_claims > 0
               AND CAST(us.rejected_claims AS FLOAT) / us.total_claims > 0.5           THEN 'High Claim Rejection'
          WHEN us.rejected_items  > 0 AND us.total_items  > 0
               AND CAST(us.rejected_items  AS FLOAT) / us.total_items  > 0.5           THEN 'High Report Rejection'
          WHEN ISNULL(rr.reports_last_24h, 0) >= 3                                     THEN 'Rapid Reporting'
          ELSE 'Low Risk'
        END AS risk_level
      FROM UserStats us
      LEFT JOIN MultiClaimers mc ON us.user_id = mc.claimant_id
      LEFT JOIN RecentReports rr ON us.user_id = rr.user_id
      LEFT JOIN EmailMismatch  em ON us.user_id = em.claimant_id
      WHERE
        em.claimant_id IS NOT NULL
        OR ISNULL(rr.reports_last_24h, 0) >= 3
        OR ISNULL(mc.items_with_multiple_attempts, 0) >= 1
        OR (us.rejected_claims > 0 AND us.total_claims > 0
            AND CAST(us.rejected_claims AS FLOAT) / us.total_claims > 0.5)
        OR (us.rejected_items > 0 AND us.total_items > 0
            AND CAST(us.rejected_items AS FLOAT) / us.total_items > 0.5)
      ORDER BY
        CASE
          WHEN em.claimant_id IS NOT NULL AND ISNULL(em.was_rejected, 0) = 1           THEN 1
          WHEN em.claimant_id IS NOT NULL                                               THEN 2
          WHEN ISNULL(rr.reports_last_24h, 0) >= 5                                     THEN 3
          WHEN ISNULL(mc.items_with_multiple_attempts, 0) >= 1                         THEN 4
          WHEN us.rejected_claims > 0 AND us.total_claims > 0
               AND CAST(us.rejected_claims AS FLOAT) / us.total_claims > 0.5           THEN 5
          ELSE 6
        END,
        us.total_items DESC
    `;

    res.json(result.recordset);
  } catch (err) {
    console.error("Get suspicious users error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== USER DETAILED ACTIVITY =====================

exports.getUserActivity = async (req, res) => {
  if (req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }

  const { user_id } = req.params;

  try {
    const userResult = await query`
      SELECT user_id, name, email, created_at FROM users WHERE user_id = ${user_id}
    `;

    if (userResult.recordset.length === 0) {
      return res.status(404).json({ message: "User not found" });
    }

    const itemsResult = await query`
      SELECT i.item_id, i.item_name, i.item_type, i.status, i.priority,
             i.report_date, i.created_at, c.category_name, l.location_name
      FROM items i
      JOIN categories c ON i.category_id = c.category_id
      JOIN locations  l ON i.location_id = l.location_id
      WHERE i.user_id = ${user_id}
      ORDER BY i.created_at DESC
    `;

    const claimsResult = await query`
      SELECT c.claim_id, c.claim_status, c.claim_date, c.lost_date,
             i.item_id, i.item_name, i.item_type, i.report_date AS found_date,
             i.category_id, i.location_id,
             (
               SELECT COUNT(*) FROM items lost_chk
               WHERE lost_chk.user_id     = c.claimant_id
                 AND lost_chk.item_type   = 'lost'
                 AND lost_chk.category_id = i.category_id
                 AND ISNULL(lost_chk.lost_date, lost_chk.report_date) <= ISNULL(i.found_date, i.report_date)
                 AND lost_chk.status NOT IN ('rejected', 'archived')
             ) AS has_matching_lost_report
      FROM claims c
      JOIN items i ON c.item_id = i.item_id
      WHERE c.claimant_id = ${user_id}
      ORDER BY c.claim_date DESC
    `;

    const conflictsResult = await query`
      SELECT dr.duplicate_id, dr.claim1_id, dr.claim2_id, dr.detected_date,
             i.item_name, c1.claimant_id AS claimant1_id, c2.claimant_id AS claimant2_id,
             u1.name AS claimant1_name, u2.name AS claimant2_name
      FROM duplicatereports dr
      JOIN claims c1 ON dr.claim1_id = c1.claim_id
      JOIN claims c2 ON dr.claim2_id = c2.claim_id
      JOIN items  i  ON c1.item_id   = i.item_id
      JOIN users  u1 ON c1.claimant_id = u1.user_id
      JOIN users  u2 ON c2.claimant_id = u2.user_id
      WHERE (c1.claimant_id = ${user_id} OR c2.claimant_id = ${user_id})
        AND dr.is_dismissed = 0
    `;

    const mismatchCount = claimsResult.recordset.filter(
      (c) => c.has_matching_lost_report === 0
    ).length;

    res.json({
      user: userResult.recordset[0],
      items: itemsResult.recordset,
      claims: claimsResult.recordset,
      conflicts: conflictsResult.recordset,
      summary: {
        total_items:     itemsResult.recordset.length,
        total_claims:    claimsResult.recordset.length,
        pending_items:   itemsResult.recordset.filter((i) => i.status === "pending").length,
        rejected_items:  itemsResult.recordset.filter((i) => i.status === "rejected").length,
        conflict_count:  conflictsResult.recordset.length,
        mismatch_claims: mismatchCount,
      },
    });
  } catch (err) {
    console.error("Get user activity error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};