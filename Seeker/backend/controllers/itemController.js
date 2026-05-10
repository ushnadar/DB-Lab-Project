const { query, poolPromise } = require("../db");
const sql = require("mssql");
const {
  archiveExpiredItems,
  notifyItemStatusChange,
  notifyPotentialMatches,
  createNotification,
  notifyAdmins,
} = require("../services/notificationService");

// ===================== CREATE / REPORT ITEM =====================

exports.createItem = async (req, res) => {
  const {
    category_id, location_id, item_name, description,
    item_type, priority, report_date, lost_date, found_date,
  } = req.body;

  const image_url = req.file ? `/uploads/${req.file.filename}` : null;

  if (!category_id || !location_id || !item_name || !item_type || !priority || !report_date)
    return res.status(400).json({ message: "All required fields must be filled" });

  if (!["lost", "found"].includes(item_type))
    return res.status(400).json({ message: "item_type must be 'lost' or 'found'" });

  if (!["low", "medium", "high"].includes(priority))
    return res.status(400).json({ message: "priority must be 'low', 'medium', or 'high'" });

  if (item_type === "lost" && !lost_date)
    return res.status(400).json({ message: "Date lost is required for lost item reports" });

  if (item_type === "found" && !found_date)
    return res.status(400).json({ message: "Date found is required for found item reports" });

  const selectedDate = new Date(report_date);
  const today        = new Date();
  today.setHours(23, 59, 59, 999);
  const oneMonthAgo = new Date();
  oneMonthAgo.setDate(today.getDate() - 30);
  oneMonthAgo.setHours(0, 0, 0, 0);

  if (selectedDate < oneMonthAgo || selectedDate > today)
    return res.status(400).json({ message: "Report date must be within the last 30 days" });

  // ── Cross-user date validation for found items ────────────────────────────
  // If someone submits a "found" report, check whether any active "lost" report
  // exists for a similarly-named item in the same category. If so, the found_date
  // must be >= that item's lost_date (you can't find something before it was lost).
  if (item_type === "found" && found_date) {
    try {
      const pool = await poolPromise;
      const dateCheckReq = pool.request();
      dateCheckReq.input("cat",       sql.Int,          category_id);
      dateCheckReq.input("name_like", sql.NVarChar(200), `%${item_name.trim()}%`);
      dateCheckReq.input("found_dt",  sql.Date,          found_date);

      const conflictCheck = await dateCheckReq.query(`
        SELECT TOP 1 item_name, lost_date
        FROM items
        WHERE item_type  = 'lost'
          AND category_id = @cat
          AND item_name   LIKE @name_like
          AND status NOT IN ('rejected','archived','resolved','returned')
          AND lost_date IS NOT NULL
          AND lost_date > @found_dt
        ORDER BY lost_date ASC
      `);

      if (conflictCheck.recordset.length > 0) {
        const conflict = conflictCheck.recordset[0];
        const lostDateFormatted = new Date(conflict.lost_date).toISOString().split("T")[0];
        return res.status(400).json({
          message: `Date conflict: An existing lost report for a similar item ("${conflict.item_name}") was lost on ${lostDateFormatted}. Your found date (${found_date}) cannot be before that. Please set your found date to ${lostDateFormatted} or later.`,
        });
      }
    } catch (dateCheckErr) {
      console.error("Date conflict check error:", dateCheckErr);
      // Non-fatal — don't block the submission if the check itself errors
    }
  }
  // ─────────────────────────────────────────────────────────────────────────

  try {
    const pool    = await poolPromise;
    const request = pool.request();
    request.input("user_id",     sql.Int,               req.user.id);
    request.input("category_id", sql.Int,               category_id);
    request.input("location_id", sql.Int,               location_id);
    request.input("item_name",   sql.NVarChar(150),     item_name);
    request.input("description", sql.NVarChar(sql.MAX), description || "");
    request.input("item_type",   sql.NVarChar(10),      item_type);
    request.input("priority",    sql.NVarChar(10),      priority);
    request.input("report_date", sql.Date,              report_date);
    request.input("lost_date",   sql.Date,              item_type === "lost"  ? lost_date  : null);
    request.input("found_date",  sql.Date,              item_type === "found" ? found_date : null);
    request.input("image_url",   sql.NVarChar(500),     image_url);

    const created = await request.query(`
      INSERT INTO items (user_id,category_id,location_id,item_name,description,item_type,priority,report_date,lost_date,found_date,image_url)
      OUTPUT INSERTED.item_id
      VALUES (@user_id,@category_id,@location_id,@item_name,@description,@item_type,@priority,@report_date,@lost_date,@found_date,@image_url)
    `);

    const newItemId = created.recordset[0]?.item_id;

    if (newItemId) {
      const oppositeType = item_type === "found" ? "lost" : "found";
      const selfMatchReq = pool.request();
      selfMatchReq.input("owner",         sql.Int,          req.user.id);
      selfMatchReq.input("opposite_type", sql.NVarChar(10), oppositeType);
      selfMatchReq.input("cat",           sql.Int,          category_id);
      selfMatchReq.input("loc",           sql.Int,          location_id);
      selfMatchReq.input("name_like",     sql.NVarChar(200),`%${item_name.trim()}%`);
      selfMatchReq.input("new_id",        sql.Int,          newItemId);

      // Also pass the dates so we can enforce found_date >= lost_date before auto-resolving.
      // For a new "found" item: @new_date = found_date, opposite = lost → check lost_date <= found_date
      // For a new "lost"  item: @new_date = lost_date,  opposite = found → check found_date >= lost_date
      const newItemDate = item_type === "found" ? found_date : lost_date;
      selfMatchReq.input("new_item_date", sql.Date, newItemDate || null);

      const selfMatch = await selfMatchReq.query(`
        SELECT TOP 1 item_id, item_name, lost_date, found_date FROM items
        WHERE user_id=@owner AND item_type=@opposite_type AND category_id=@cat
          AND location_id=@loc AND item_name LIKE @name_like
          AND status NOT IN ('rejected','archived','resolved','returned') AND item_id<>@new_id
          -- Date guard: only auto-resolve when found_date >= lost_date
          AND (
            @new_item_date IS NULL
            OR (
              @opposite_type = 'lost'
              AND (lost_date  IS NULL OR lost_date  <= @new_item_date)
            )
            OR (
              @opposite_type = 'found'
              AND (found_date IS NULL OR found_date >= @new_item_date)
            )
          )
      `);

      if (selfMatch.recordset.length > 0) {
        const matched = selfMatch.recordset[0];
        const txn = new sql.Transaction(pool);
        await txn.begin();
        try {
          await txn.request()
            .input("id1", sql.Int, newItemId).input("id2", sql.Int, matched.item_id)
            .query(`UPDATE items SET status='resolved' WHERE item_id IN (@id1,@id2)`);
          await txn.commit();
        } catch (txErr) { await txn.rollback(); throw txErr; }

        await createNotification(req.user.id,
          `✅ Auto-resolved: Your ${item_type} report for "${item_name}" matches your own ${oppositeType} report for "${matched.item_name}". Both marked as resolved!`
        );
        return res.status(201).json({ message: `Item reported and automatically resolved!`, auto_resolved: true });
      }

      await notifyPotentialMatches(newItemId);

      // ── Notify all admins of new pending item ──────────────────────────────
      await notifyAdmins(
        `📋 New ${item_type} item "${item_name}" (${priority} priority) has been submitted and requires your review.`
      );
    }

    res.status(201).json({ message: "Item reported successfully" });
  } catch (err) {
    console.error("Create item error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== GET ACTIVE ITEMS =====================

exports.getItems = async (req, res) => {
  try {
    await archiveExpiredItems();
    const result = await query`
      SELECT i.item_id, i.item_name, i.description, i.item_type, i.status, i.priority,
             i.image_url, i.report_date, i.created_at,
             c.category_name, l.location_name, u.name AS reported_by
      FROM items i
      JOIN categories c ON i.category_id = c.category_id
      JOIN locations  l ON i.location_id  = l.location_id
      LEFT JOIN users u ON i.user_id = u.user_id
      WHERE i.status NOT IN (${"archived"}, ${"returned"}, ${"resolved"}, ${"rejected"})
      ORDER BY CASE i.priority WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, i.created_at DESC
    `;
    res.json(result.recordset);
  } catch (err) {
    console.error("Get items error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== GET ITEM HISTORY =====================

exports.getItemHistory = async (req, res) => {
  try {
    const result = await query`
      SELECT i.item_id, i.item_name, i.description, i.item_type, i.status, i.priority,
             i.image_url, i.report_date, i.created_at, i.user_id,
             c.category_name, l.location_name, u.name AS reported_by
      FROM items i
      JOIN categories c ON i.category_id = c.category_id
      JOIN locations  l ON i.location_id  = l.location_id
      LEFT JOIN users u ON i.user_id = u.user_id
      WHERE i.status IN (${"returned"}, ${"resolved"}, ${"archived"}, ${"rejected"})
      ORDER BY i.created_at DESC
    `;
    res.json(result.recordset);
  } catch (err) {
    console.error("Get item history error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== DELETE HISTORY ITEM =====================

exports.deleteItem = async (req, res) => {
  const { item_id } = req.params;
  try {
    const check = await query`SELECT item_id, user_id, status, item_name FROM items WHERE item_id = ${item_id}`;
    if (check.recordset.length === 0)
      return res.status(404).json({ message: "Item not found" });

    const item = check.recordset[0];

    if (item.user_id !== req.user.id && req.user.role !== "admin")
      return res.status(403).json({ message: "You can only delete your own items" });

    const deletableStatuses = ["returned", "resolved", "archived", "rejected"];
    if (!deletableStatuses.includes(item.status))
      return res.status(400).json({ message: `Cannot delete an item with status '${item.status}'.` });

    const pool = await poolPromise;
    const txn  = new sql.Transaction(pool);
    await txn.begin();
    try {
      // Correct deletion order to satisfy all FK constraints:
      // 1. duplicatereports (→ claims, ON DELETE NO ACTION on both FKs)
      // 2. claims           (→ items,  FK may be NO ACTION in your live DB)
      // 3. itemmatches      (→ items,  no cascade)
      // 4. items            (parent row)

      await txn.request().input("item_id", sql.Int, item_id)
        .query(`
          DELETE FROM duplicatereports
          WHERE claim1_id IN (SELECT claim_id FROM claims WHERE item_id = @item_id)
             OR claim2_id IN (SELECT claim_id FROM claims WHERE item_id = @item_id)
        `);

      await txn.request().input("item_id", sql.Int, item_id)
        .query(`DELETE FROM claims WHERE item_id = @item_id`);

      await txn.request().input("item_id", sql.Int, item_id)
        .query(`DELETE FROM itemmatches WHERE lost_item_id = @item_id OR found_item_id = @item_id`);

      await txn.request().input("item_id", sql.Int, item_id)
        .query(`DELETE FROM items WHERE item_id = @item_id`);

      await txn.commit();
    } catch (txErr) { await txn.rollback(); throw txErr; }

    res.json({ message: `Item "${item.item_name}" deleted successfully.` });
  } catch (err) {
    console.error("Delete item error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== SEARCH ITEMS =====================

exports.searchItems = async (req, res) => {
  const { keyword = "", category = "", location = "", item_type = "", priority = "" } = req.query;
  try {
    await archiveExpiredItems();
    const pool    = await poolPromise;
    const request = pool.request();
    request.input("keyword",  sql.NVarChar(200), `%${keyword}%`);
    request.input("category", sql.NVarChar(200), `%${category}%`);
    request.input("location", sql.NVarChar(200), `%${location}%`);
    let sqlStr = `
      SELECT i.item_id, i.item_name, i.description, i.item_type, i.status, i.priority,
             i.image_url, i.report_date, c.category_name, l.location_name
      FROM items i
      JOIN categories c ON i.category_id = c.category_id
      JOIN locations  l ON i.location_id  = l.location_id
      WHERE i.item_name LIKE @keyword AND c.category_name LIKE @category
        AND l.location_name LIKE @location
        AND i.status NOT IN ('archived','returned','resolved','rejected')
    `;
    if (item_type && ["lost","found"].includes(item_type)) { request.input("item_type", sql.NVarChar(10), item_type); sqlStr += ` AND i.item_type=@item_type`; }
    if (priority  && ["low","medium","high"].includes(priority)) { request.input("priority", sql.NVarChar(10), priority); sqlStr += ` AND i.priority=@priority`; }
    sqlStr += ` ORDER BY CASE i.priority WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, i.created_at DESC`;
    const result = await request.query(sqlStr);
    res.json(result.recordset);
  } catch (err) {
    console.error("Search error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== UPDATE ITEM STATUS (Admin only) =====================

exports.updateItemStatus = async (req, res) => {
  if (req.user.role !== "admin")
    return res.status(403).json({ message: "Admin access required" });

  const { item_id } = req.params;
  const { status }  = req.body;
  const allowed = ["pending","approved","rejected","resolved","archived"];
  if (!allowed.includes(status))
    return res.status(400).json({ message: `Invalid status. Allowed: ${allowed.join(", ")}` });

  try {
    const check = await query`SELECT item_id, item_type, status FROM items WHERE item_id = ${item_id}`;
    if (check.recordset.length === 0) return res.status(404).json({ message: "Item not found" });
    if (status === "resolved" && check.recordset[0].item_type !== "lost")
      return res.status(400).json({ message: "'resolved' status is only for lost items" });

    await query`UPDATE items SET status = ${status} WHERE item_id = ${item_id}`;
    await notifyItemStatusChange(item_id, status);
    res.json({ message: `Item status updated to '${status}'` });
  } catch (err) {
    console.error("Update status error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== CATEGORIES / LOCATIONS =====================

exports.getCategories = async (req, res) => {
  try { res.json((await query`SELECT category_id, category_name FROM categories ORDER BY category_name`).recordset); }
  catch (err) { res.status(500).json({ message: "Server error", error: err.message }); }
};

exports.getLocations = async (req, res) => {
  try { res.json((await query`SELECT location_id, location_name FROM locations ORDER BY location_name`).recordset); }
  catch (err) { res.status(500).json({ message: "Server error", error: err.message }); }
};

// ===================== GET ALL USERS (Admin only) =====================

exports.getAllUsers = async (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ message: "Admin access required" });
  try {
    res.json((await query`SELECT user_id, name, email, role, created_at, is_banned, is_suspicious FROM users ORDER BY created_at DESC`).recordset);
  } catch (err) { res.status(500).json({ message: "Server error", error: err.message }); }
};

// ===================== DELETE USER (Admin only) =====================

exports.deleteUser = async (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ message: "Admin access required" });
  const { user_id } = req.params;
  if (parseInt(user_id) === req.user.id)
    return res.status(400).json({ message: "You cannot delete your own account" });

  try {
    const check = await query`SELECT user_id, role, name FROM users WHERE user_id = ${user_id}`;
    if (check.recordset.length === 0) return res.status(404).json({ message: "User not found" });
    if (check.recordset[0].role === "admin")
      return res.status(403).json({ message: "Cannot delete another admin account. Admin accounts are protected." });

    const pool = await poolPromise;
    const txn  = new sql.Transaction(pool);
    await txn.begin();
    try {
      await txn.request().input("uid", sql.Int, user_id).query(`DELETE FROM claims WHERE claimant_id = @uid`);
      await txn.request().input("uid", sql.Int, user_id).query(`DELETE FROM users  WHERE user_id     = @uid`);
      await txn.commit();
    } catch (txErr) { await txn.rollback(); throw txErr; }

    res.json({ message: `User "${check.recordset[0].name}" deleted successfully.` });
  } catch (err) {
    console.error("Delete user error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== MY ACTIVITY =====================

exports.getMyActivity = async (req, res) => {
  try {
    await archiveExpiredItems();

    const reportedItems = await query`
      SELECT i.item_id, i.item_name, i.item_type, i.status, i.priority,
             i.report_date, i.lost_date, i.found_date, i.image_url,
             (SELECT COUNT(*) FROM claims c
              WHERE c.item_id = i.item_id AND c.claim_status IN (${"pending"}, ${"verified"}, ${"approved"})) AS active_claims
      FROM items i WHERE i.user_id = ${req.user.id} ORDER BY i.created_at DESC
    `;

    // Try with hidden_by_user filter first; fall back gracefully if column missing
    let claimedItems;
    try {
      claimedItems = await query`
        SELECT c.claim_id, c.claim_status, c.claim_date,
               i.item_id, i.item_name, i.item_type, i.status AS item_status, i.priority, i.image_url
        FROM claims c JOIN items i ON i.item_id = c.item_id
        WHERE c.claimant_id = ${req.user.id}
          AND c.hidden_by_user = 0
        ORDER BY c.claim_date DESC
      `;
    } catch (_) {
      // hidden_by_user column not yet in DB — show all claims for this user
      claimedItems = await query`
        SELECT c.claim_id, c.claim_status, c.claim_date,
               i.item_id, i.item_name, i.item_type, i.status AS item_status, i.priority, i.image_url
        FROM claims c JOIN items i ON i.item_id = c.item_id
        WHERE c.claimant_id = ${req.user.id}
        ORDER BY c.claim_date DESC
      `;
    }

    const reported = reportedItems.recordset.map((item) => ({
      ...item,
      tracking_status:
        item.status === "archived" ? "Archived"
        : item.status === "returned" ? "Returned to Owner"
        : item.status === "resolved" ? "Resolved"
        : item.status === "rejected" ? "Rejected"
        : item.active_claims > 0    ? "Has Pending Claims"
        : item.item_type === "lost"
          ? (item.status === "approved" ? "Active (Lost)"  : "Pending Review")
          : (item.status === "approved" ? "Active (Found)" : "Pending Review"),
    }));

    const claimed = claimedItems.recordset.map((claim) => ({
      ...claim,
      // ── FIX: check claim_status FIRST before checking item_status ──────────
      // Bug: when Razi's claim is rejected but the item is "returned" (because
      // Ushna's claim was approved), the old OR condition fired "Claim Approved"
      // even though Razi's own claim_status was "rejected".
      tracking_status:
        claim.item_status === "archived"    ? "Archived"
        : claim.claim_status === "rejected" ? "Claim Rejected"                    // ← must be before item_status check
        : claim.claim_status === "approved" ? "Claim Approved — Returned"
        : claim.item_status  === "returned" ? "Item Returned to Another Claimant" // item returned, but not via this claim
        : claim.claim_status === "verified" ? "Verified by Admin"
        : "Claim Pending Review",
    }));

    res.json({ reported, claimed });
  } catch (err) {
    console.error("Get my activity error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};
// ===================== BAN / UNBAN USER (Admin only) =====================

exports.banUser = async (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ message: "Admin access required" });
  const { user_id } = req.params;
  const { ban }     = req.body;

  if (parseInt(user_id) === req.user.id)
    return res.status(400).json({ message: "You cannot ban your own account" });

  try {
    const check = await query`SELECT user_id, role, name, is_banned FROM users WHERE user_id = ${user_id}`;
    if (check.recordset.length === 0) return res.status(404).json({ message: "User not found" });
    if (check.recordset[0].role === "admin")
      return res.status(403).json({ message: "Admin accounts cannot be banned" });

    const isBan = ban === true || ban === "true" || ban === 1;
    await query`UPDATE users SET is_banned = ${isBan ? 1 : 0} WHERE user_id = ${user_id}`;

    const action = isBan ? "banned" : "unbanned";
    res.json({ message: `User "${check.recordset[0].name}" has been ${action} successfully.` });
  } catch (err) {
    console.error("Ban user error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== MAP ITEMS =====================
// Returns active items with location coordinates for the map.
// Queries the vw_map_items view (uses DISTINCT to avoid duplicates).

exports.getMapItems = async (req, res) => {
  try {
    const result = await query`
      SELECT * FROM vw_map_items
      ORDER BY CASE item_type WHEN 'lost' THEN 1 ELSE 2 END, report_date DESC
    `;
    res.json(result.recordset);
  } catch (err) {
    console.error("Map items error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};