const { query } = require("../db");

const ARCHIVE_AFTER_DAYS = 30;

// ── Create a single notification ─────────────────────────────────────────────
const createNotification = async (userId, message) => {
  if (!userId || !message) return;
  await query`INSERT INTO notifications (user_id, message) VALUES (${userId}, ${message})`;
};

// ── Notify ALL admin users ────────────────────────────────────────────────────
// Used to alert admins when a new item is submitted, a new claim arrives,
// or suspicious activity is detected. Admins see these in their notification
// bell on the Admin Dashboard.
const notifyAdmins = async (message) => {
  try {
    const admins = await query`SELECT user_id FROM users WHERE role = ${"admin"}`;
    for (const admin of admins.recordset) {
      await createNotification(admin.user_id, message);
    }
  } catch (err) {
    console.warn("notifyAdmins failed (non-fatal):", err.message);
  }
};

// ── Archive items older than ARCHIVE_AFTER_DAYS ───────────────────────────────
const archiveExpiredItems = async () => {
  const archived = await query`
    UPDATE items
    SET status = ${"archived"}
    OUTPUT INSERTED.item_id, INSERTED.item_name, INSERTED.user_id
    WHERE status <> ${"archived"}
      AND report_date <= DATEADD(day, ${-ARCHIVE_AFTER_DAYS}, CAST(GETDATE() AS date))
  `;

  for (const item of archived.recordset) {
    await createNotification(
      item.user_id,
      `Your item record "${item.item_name}" was archived after ${ARCHIVE_AFTER_DAYS} days.`
    );

    const relatedClaimants = await query`
      SELECT DISTINCT claimant_id FROM claims WHERE item_id = ${item.item_id}
    `;
    for (const claimant of relatedClaimants.recordset) {
      await createNotification(
        claimant.claimant_id,
        `The record for "${item.item_name}" has been archived.`
      );
    }
  }
};

// ── Notify users of potential item matches ────────────────────────────────────
const notifyPotentialMatches = async (itemId) => {
  const current = await query`
    SELECT item_id, user_id, item_name, item_type, category_id, location_id
    FROM items WHERE item_id = ${itemId}
  `;

  const item = current.recordset[0];
  if (!item) return;

  const possibleMatches = await query`
    SELECT TOP 3 item_id, user_id, item_name, item_type
    FROM items
    WHERE item_id    <> ${item.item_id}
      AND item_type  <> ${item.item_type}
      AND category_id = ${item.category_id}
      AND status     <> ${"archived"}
      AND (location_id = ${item.location_id} OR item_name LIKE ${`%${item.item_name}%`})
    ORDER BY created_at DESC
  `;

  for (const match of possibleMatches.recordset) {
    await createNotification(
      item.user_id,
      `Potential match found for "${item.item_name}" with ${match.item_type} item "${match.item_name}".`
    );
    await createNotification(
      match.user_id,
      `Potential match found for "${match.item_name}" with ${item.item_type} item "${item.item_name}".`
    );
  }
};

// ── Notify item reporter of status change ─────────────────────────────────────
const notifyItemStatusChange = async (itemId, status) => {
  const result = await query`SELECT item_id, item_name, user_id FROM items WHERE item_id = ${itemId}`;
  const item   = result.recordset[0];
  if (!item) return;

  await createNotification(
    item.user_id,
    `Your reported item "${item.item_name}" is now marked as ${status}.`
  );
};

// ── Notify claimant and item owner of claim status change ─────────────────────
const notifyClaimStatusChange = async (claimId, status) => {
  const result = await query`
    SELECT c.claim_id, c.claimant_id, i.item_name, i.user_id AS owner_id
    FROM claims c JOIN items i ON i.item_id = c.item_id
    WHERE c.claim_id = ${claimId}
  `;

  const claim = result.recordset[0];
  if (!claim) return;

  await createNotification(
    claim.claimant_id,
    `Your claim for "${claim.item_name}" is now ${status}.`
  );
  await createNotification(
    claim.owner_id,
    `A claim on "${claim.item_name}" is now ${status}.`
  );
};

module.exports = {
  ARCHIVE_AFTER_DAYS,
  archiveExpiredItems,
  createNotification,
  notifyAdmins,
  notifyClaimStatusChange,
  notifyItemStatusChange,
  notifyPotentialMatches,
};