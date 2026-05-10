const { query } = require("../db");
const { archiveExpiredItems } = require("../services/notificationService");

exports.getMyNotifications = async (req, res) => {
  try {
    await archiveExpiredItems();

    const result = await query`
      SELECT notification_id, message, is_read, created_at
      FROM notifications
      WHERE user_id = ${req.user.id}
      ORDER BY created_at DESC
    `;

    res.json(result.recordset);
  } catch (err) {
    console.error("Get notifications error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

exports.markNotificationRead = async (req, res) => {
  try {
    await query`
      UPDATE notifications
      SET is_read = 1
      WHERE notification_id = ${req.params.notification_id}
        AND user_id = ${req.user.id}
    `;

    res.json({ message: "Notification marked as read" });
  } catch (err) {
    console.error("Mark notification read error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

exports.markAllNotificationsRead = async (req, res) => {
  try {
    await query`
      UPDATE notifications
      SET is_read = 1
      WHERE user_id = ${req.user.id}
        AND is_read = 0
    `;

    res.json({ message: "All notifications marked as read" });
  } catch (err) {
    console.error("Mark all notifications read error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ── DELETE single notification ──────────────────────────────────────────────
// Users can only delete their own notifications.
exports.deleteNotification = async (req, res) => {
  try {
    const check = await query`
      SELECT notification_id
      FROM notifications
      WHERE notification_id = ${req.params.notification_id}
        AND user_id = ${req.user.id}
    `;

    if (check.recordset.length === 0) {
      return res.status(404).json({ message: "Notification not found or not yours" });
    }

    await query`
      DELETE FROM notifications
      WHERE notification_id = ${req.params.notification_id}
        AND user_id = ${req.user.id}
    `;

    res.json({ message: "Notification deleted" });
  } catch (err) {
    console.error("Delete notification error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ── DELETE all notifications for the logged-in user ─────────────────────────
exports.deleteAllNotifications = async (req, res) => {
  try {
    await query`
      DELETE FROM notifications
      WHERE user_id = ${req.user.id}
    `;

    res.json({ message: "All notifications deleted" });
  } catch (err) {
    console.error("Delete all notifications error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};