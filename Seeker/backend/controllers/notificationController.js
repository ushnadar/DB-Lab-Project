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
