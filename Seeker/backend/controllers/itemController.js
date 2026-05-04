const { query, poolPromise } = require("../db");
const {
  archiveExpiredItems,
  notifyItemStatusChange,
  notifyPotentialMatches,
} = require("../services/notificationService");

// ===================== CREATE ITEM =====================

exports.createItem = async (req, res) => {
  const {
    category_id,
    location_id,
    item_name,
    description,
    item_type,
    priority,
    report_date,
    image_url,
  } = req.body;

  if (!category_id || !location_id || !item_name || !item_type || !priority || !report_date) {
    return res.status(400).json({ message: "All required fields must be filled" });
  }

  const validTypes = ["lost", "found"];
  const validPriorities = ["low", "medium", "high"];

  if (!validTypes.includes(item_type)) {
    return res.status(400).json({ message: "item_type must be 'lost' or 'found'" });
  }

  if (!validPriorities.includes(priority)) {
    return res.status(400).json({ message: "priority must be 'low', 'medium', or 'high'" });
  }

  // Date validation: within last 10 days
  const selectedDate = new Date(report_date);
  const today = new Date();
  today.setHours(23, 59, 59, 999);
  const tenDaysAgo = new Date();
  tenDaysAgo.setDate(today.getDate() - 10);
  tenDaysAgo.setHours(0, 0, 0, 0);

  if (selectedDate < tenDaysAgo || selectedDate > today) {
    return res.status(400).json({ message: "Report date must be within the last 10 days" });
  }

  try {
    const created = await query`
      INSERT INTO items
        (user_id, category_id, location_id, item_name, description, item_type, priority, report_date, image_url)
      OUTPUT INSERTED.item_id
      VALUES
        (${req.user.id}, ${category_id}, ${location_id}, ${item_name}, ${description || ""}, ${item_type}, ${priority}, ${report_date}, ${image_url || null})
    `;

    await notifyPotentialMatches(created.recordset[0]?.item_id);

    res.status(201).json({ message: "Item reported successfully" });
  } catch (err) {
    console.error("Create item error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== GET ALL ITEMS =====================

exports.getItems = async (req, res) => {
  try {
    await archiveExpiredItems();

    const result = await query`
      SELECT
        i.item_id,
        i.item_name,
        i.description,
        i.item_type,
        i.status,
        i.priority,
        i.image_url,
        i.report_date,
        i.created_at,
        c.category_name,
        l.location_name,
        u.name AS reported_by
      FROM items i
      JOIN categories c ON i.category_id = c.category_id
      JOIN locations  l ON i.location_id  = l.location_id
      LEFT JOIN users u ON i.user_id = u.user_id
      WHERE i.status <> ${"archived"}
      ORDER BY
        CASE i.priority WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
        i.created_at DESC
    `;

    res.json(result.recordset);
  } catch (err) {
    console.error("Get items error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== SEARCH ITEMS  =====================

exports.searchItems = async (req, res) => {
  const { keyword = "", category = "", location = "", item_type = "", priority = "" } = req.query;

  try {
    await archiveExpiredItems();

    const pool = await poolPromise;
    const request = pool.request();

    request.input("keyword",  `%${keyword}%`);
    request.input("category", `%${category}%`);
    request.input("location", `%${location}%`);

    let sql = `
      SELECT
        i.item_id,
        i.item_name,
        i.description,
        i.item_type,
        i.status,
        i.priority,
        i.image_url,
        i.report_date,
        c.category_name,
        l.location_name
      FROM items i
      JOIN categories c ON i.category_id = c.category_id
      JOIN locations  l ON i.location_id  = l.location_id
      WHERE
        i.item_name      LIKE @keyword
        AND c.category_name LIKE @category
        AND l.location_name LIKE @location
        AND i.status <> 'archived'
    `;

    if (item_type && ["lost", "found"].includes(item_type)) {
      request.input("item_type", item_type);
      sql += ` AND i.item_type = @item_type`;
    }

    if (priority && ["low", "medium", "high"].includes(priority)) {
      request.input("priority", priority);
      sql += ` AND i.priority = @priority`;
    }

    sql += `
      ORDER BY
        CASE i.priority WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
        i.created_at DESC
    `;

    const result = await request.query(sql);
    res.json(result.recordset);
  } catch (err) {
    console.error("Search error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// =====================UPDATE ITEM STATUS (Admin only) =====================

exports.updateItemStatus = async (req, res) => {
  if (req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }

  const { item_id } = req.params;
  const { status } = req.body;

  const allowed = ["pending", "approved", "rejected", "claimed", "resolved", "returned", "archived"];
  if (!allowed.includes(status)) {
    return res.status(400).json({ message: "Invalid status value" });
  }

  try {
    const check = await query`SELECT item_id FROM items WHERE item_id = ${item_id}`;
    if (check.recordset.length === 0) {
      return res.status(404).json({ message: "Item not found" });
    }

    await query`
      UPDATE items SET status = ${status} WHERE item_id = ${item_id}
    `;

    await notifyItemStatusChange(item_id, status);

    res.json({ message: `Item status updated to '${status}'` });
  } catch (err) {
    console.error("Update status error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== CATEGORIES  =====================

exports.getCategories = async (req, res) => {
  try {
    const result = await query`SELECT category_id, category_name FROM categories ORDER BY category_name`;
    res.json(result.recordset);
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== GET LOCATIONS =====================

exports.getLocations = async (req, res) => {
  try {
    const result = await query`SELECT location_id, location_name FROM locations ORDER BY location_name`;
    res.json(result.recordset);
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== GET ALL USERS (Admin only) =====================

exports.getAllUsers = async (req, res) => {
  if (req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }

  try {
    const result = await query`
      SELECT user_id, name, email, role, created_at FROM users ORDER BY created_at DESC
    `;
    res.json(result.recordset);
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

exports.getMyActivity = async (req, res) => {
  try {
    await archiveExpiredItems();

    const reportedItems = await query`
      SELECT
        i.item_id,
        i.item_name,
        i.item_type,
        i.status,
        i.priority,
        i.report_date,
        i.image_url,
        (
          SELECT COUNT(*)
          FROM claims c
          WHERE c.item_id = i.item_id
            AND c.claim_status IN (${ "pending" }, ${ "verified" }, ${ "approved" })
        ) AS active_claims
      FROM items i
      WHERE i.user_id = ${req.user.id}
      ORDER BY i.created_at DESC
    `;

    const claimedItems = await query`
      SELECT
        c.claim_id,
        c.claim_status,
        c.claim_date,
        i.item_id,
        i.item_name,
        i.item_type,
        i.status AS item_status,
        i.priority,
        i.image_url
      FROM claims c
      JOIN items i ON i.item_id = c.item_id
      WHERE c.claimant_id = ${req.user.id}
      ORDER BY c.claim_date DESC
    `;

    const reported = reportedItems.recordset.map((item) => ({
      ...item,
      tracking_status:
        item.status === "archived" ? "Archived"
        : item.status === "resolved" ? "Returned"
        : item.active_claims > 0 ? "Claimed"
        : item.item_type === "lost" ? "Lost"
        : "Found",
    }));

    const claimed = claimedItems.recordset.map((claim) => ({
      ...claim,
      tracking_status:
        claim.item_status === "archived" ? "Archived"
        : claim.claim_status === "approved" || claim.item_status === "resolved" ? "Returned"
        : claim.claim_status === "verified" ? "Verified"
        : claim.claim_status === "rejected" ? "Rejected"
        : "Claimed",
    }));

    res.json({ reported, claimed });
  } catch (err) {
    console.error("Get my activity error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};
