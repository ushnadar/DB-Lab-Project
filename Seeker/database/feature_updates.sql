USE project;
GO

-- Set image_url to store short file paths (e.g. /uploads/filename.jpg)
ALTER TABLE project.dbo.items
ALTER COLUMN image_url NVARCHAR(500);
GO

-- Drop and recreate items status constraint (adds 'returned' and 'archived')
DECLARE @item_constraint_name SYSNAME;

SELECT @item_constraint_name = cc.name
FROM sys.check_constraints cc
JOIN sys.columns c
  ON c.object_id = cc.parent_object_id
WHERE cc.parent_object_id = OBJECT_ID('items')
  AND c.name = 'status'
  AND cc.definition LIKE '%status%';

IF @item_constraint_name IS NOT NULL
BEGIN
    EXEC('ALTER TABLE items DROP CONSTRAINT ' + QUOTENAME(@item_constraint_name));
END
GO

ALTER TABLE items ADD CONSTRAINT chk_item_status
CHECK (status IN ('pending', 'approved', 'rejected', 'claimed', 'resolved', 'returned', 'archived'));
GO

-- Drop and recreate claims status constraint
DECLARE @constraint_name SYSNAME;

SELECT @constraint_name = cc.name
FROM sys.check_constraints cc
JOIN sys.columns c
  ON c.object_id = cc.parent_object_id
WHERE cc.parent_object_id = OBJECT_ID('claims')
  AND c.name = 'claim_status'
  AND cc.definition LIKE '%claim_status%';

IF @constraint_name IS NOT NULL
BEGIN
    EXEC('ALTER TABLE claims DROP CONSTRAINT ' + QUOTENAME(@constraint_name));
END
GO

ALTER TABLE claims ADD CONSTRAINT chk_claim_status
CHECK (claim_status IN ('pending', 'verified', 'approved', 'rejected'));
GO

-- Fix proof columns to VARCHAR(MAX) so base64 image/document strings are not truncated
ALTER TABLE project.dbo.claims
ALTER COLUMN proof_image VARCHAR(MAX) NULL;
GO

ALTER TABLE project.dbo.claims
ALTER COLUMN proof_document VARCHAR(MAX) NULL;
GO

ALTER TABLE project.dbo.claims
ALTER COLUMN proof_document_name NVARCHAR(255) NULL;
GO

-- ============================================================
-- FIX 1: Add lost_date column to claims table
-- ============================================================
IF NOT EXISTS (
  SELECT 1 FROM sys.columns
  WHERE object_id = OBJECT_ID('claims') AND name = 'lost_date'
)
BEGIN
  ALTER TABLE claims ADD lost_date DATE NULL;
END
GO

-- ============================================================
-- FIX 2: Rebuild duplicatereports to track conflicting CLAIMS
-- ============================================================
IF OBJECT_ID('duplicatereports', 'U') IS NOT NULL
  DROP TABLE duplicatereports;
GO

CREATE TABLE duplicatereports (
  duplicate_id  INT PRIMARY KEY IDENTITY(1,1),
  claim1_id     INT NOT NULL,
  claim2_id     INT NOT NULL,
  detected_date DATETIME DEFAULT GETDATE(),
  CONSTRAINT fk_dr_claim1  FOREIGN KEY (claim1_id) REFERENCES claims(claim_id) ON DELETE NO ACTION,
  CONSTRAINT fk_dr_claim2  FOREIGN KEY (claim2_id) REFERENCES claims(claim_id) ON DELETE NO ACTION,
  CONSTRAINT chk_dr_no_self CHECK (claim1_id <> claim2_id),
  CONSTRAINT uq_dr_pair     UNIQUE (claim1_id, claim2_id)
);
GO

-- ============================================================
-- FIX 3: Notification isolation — no schema change needed.
-- Bug is frontend-side (shared localStorage key "user").
-- ============================================================

-- ============================================================
-- FIX 4: Delete user cleanup — no schema change needed.
-- Existing ON DELETE CASCADE / SET NULL handles it correctly.
-- ============================================================

-- ============================================================
-- FIX 5: Auth bug — "no account found for this role" on login
-- ============================================================

-- Step 1: drop the old single-column unique index on email
DECLARE @uq_email_name SYSNAME;

SELECT @uq_email_name = i.name
FROM sys.indexes i
JOIN sys.index_columns ic ON i.object_id = ic.object_id AND i.index_id = ic.index_id
JOIN sys.columns c        ON ic.object_id = c.object_id  AND ic.column_id = c.column_id
WHERE i.object_id = OBJECT_ID('users')
  AND i.is_unique = 1
  AND c.name = 'email'
  AND i.index_id NOT IN (
      SELECT index_id FROM sys.index_columns
      WHERE object_id = OBJECT_ID('users')
      GROUP BY index_id HAVING COUNT(*) > 1
  );

IF @uq_email_name IS NOT NULL
    EXEC('DROP INDEX ' + QUOTENAME(@uq_email_name) + ' ON users');
GO

-- Step 2: composite unique index — one account per email per role
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('users') AND name = 'uq_users_email_role'
)
    CREATE UNIQUE INDEX uq_users_email_role ON users (email, role);
GO

-- Step 3: recreate sp_signup with corrected duplicate check
IF OBJECT_ID('sp_signup', 'P') IS NOT NULL
    DROP PROCEDURE sp_signup;
GO

CREATE PROCEDURE sp_signup
    @name     VARCHAR(100),
    @email    VARCHAR(100),
    @password VARCHAR(255),
    @phone    VARCHAR(20)  = NULL,
    @role     VARCHAR(20)  = 'user'
AS
BEGIN
    SET NOCOUNT ON;

    IF @role NOT IN ('user', 'admin')
    BEGIN
        RAISERROR('Invalid role. Must be user or admin.', 16, 1);
        RETURN;
    END

    IF LEN(LTRIM(RTRIM(@name))) = 0 OR LEN(LTRIM(RTRIM(@email))) = 0 OR LEN(LTRIM(RTRIM(@password))) = 0
    BEGIN
        RAISERROR('Name, email and password are required.', 16, 1);
        RETURN;
    END

    IF @email NOT LIKE '%_@__%.__%'
    BEGIN
        RAISERROR('Invalid email format.', 16, 1);
        RETURN;
    END

    IF LEN(@password) < 6
    BEGIN
        RAISERROR('Password must be at least 6 characters.', 16, 1);
        RETURN;
    END

    IF EXISTS (
        SELECT 1 FROM users
        WHERE email = LOWER(LTRIM(RTRIM(@email)))
          AND role  = @role
    )
    BEGIN
        RAISERROR('An account with this email already exists for this role.', 16, 1);
        RETURN;
    END

    INSERT INTO users (name, email, password, phone, role)
    VALUES (
        LTRIM(RTRIM(@name)),
        LOWER(LTRIM(RTRIM(@email))),
        @password,
        @phone,
        @role
    );

    SELECT SCOPE_IDENTITY() AS new_user_id;
END
GO

PRINT 'Migration complete.';
GO

-- ============================================================
-- VIEWS
-- ============================================================

-- VIEW 1: vw_active_items
IF OBJECT_ID('vw_active_items', 'V') IS NOT NULL
    DROP VIEW vw_active_items;
GO

CREATE VIEW vw_active_items AS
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
        i.user_id,
        c.category_id,
        c.category_name,
        l.location_id,
        l.location_name,
        u.name  AS reported_by,
        u.email AS reporter_email
    FROM items i
    JOIN categories c ON i.category_id = c.category_id
    JOIN locations  l ON i.location_id  = l.location_id
    LEFT JOIN users u ON i.user_id      = u.user_id
    WHERE i.status NOT IN ('archived', 'returned', 'resolved', 'rejected');
GO

-- VIEW 2: vw_claim_overview
IF OBJECT_ID('vw_claim_overview', 'V') IS NOT NULL
    DROP VIEW vw_claim_overview;
GO

CREATE VIEW vw_claim_overview AS
    SELECT
        c.claim_id,
        c.item_id,
        c.claimant_id,
        c.proof_description,
        c.proof_image,
        c.lost_date,
        c.claim_status,
        c.claim_date,
        i.item_name,
        i.item_type,
        i.report_date           AS found_date,
        i.status                AS item_status,
        i.priority,
        i.category_id,
        i.location_id,
        u.name                  AS claimant_name,
        u.email                 AS claimant_email,
        CAST(
          CASE WHEN EXISTS (
            SELECT 1 FROM items lost_item
            WHERE lost_item.user_id     = c.claimant_id
              AND lost_item.item_type   = 'lost'
              AND lost_item.category_id = i.category_id
              AND lost_item.location_id = i.location_id
              AND lost_item.report_date <= i.report_date
              AND lost_item.status NOT IN ('rejected', 'archived')
          ) THEN 1 ELSE 0 END
        AS BIT) AS has_matching_lost_report
    FROM claims c
    JOIN items i ON c.item_id     = i.item_id
    JOIN users u ON c.claimant_id = u.user_id;
GO

-- VIEW 3: vw_user_risk_summary
IF OBJECT_ID('vw_user_risk_summary', 'V') IS NOT NULL
    DROP VIEW vw_user_risk_summary;
GO

CREATE VIEW vw_user_risk_summary AS
    SELECT
        u.user_id,
        u.name,
        u.email,
        u.role,
        u.created_at,
        COUNT(DISTINCT i.item_id)                                                    AS total_items,
        COUNT(DISTINCT CASE WHEN i.status      = 'rejected' THEN i.item_id  END)    AS rejected_items,
        COUNT(DISTINCT CASE WHEN i.status      = 'approved' THEN i.item_id  END)    AS approved_items,
        COUNT(DISTINCT c.claim_id)                                                   AS total_claims,
        COUNT(DISTINCT CASE WHEN c.claim_status = 'rejected' THEN c.claim_id END)   AS rejected_claims,
        COUNT(DISTINCT CASE WHEN c.claim_status = 'approved' THEN c.claim_id END)   AS approved_claims,
        COUNT(DISTINCT
          CASE WHEN c.claim_id IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM items lx
            WHERE lx.user_id     = u.user_id
              AND lx.item_type   = 'lost'
              AND lx.category_id = (SELECT category_id FROM items WHERE item_id = c.item_id)
              AND lx.location_id = (SELECT location_id FROM items WHERE item_id = c.item_id)
              AND lx.status NOT IN ('rejected','archived')
          ) THEN c.claim_id END
        ) AS claims_without_lost_report,
        CASE
          WHEN COUNT(DISTINCT c.claim_id) > 0
          THEN CAST(
            COUNT(DISTINCT CASE WHEN c.claim_status = 'rejected' THEN c.claim_id END) AS FLOAT
          ) / COUNT(DISTINCT c.claim_id) * 100
          ELSE 0
        END AS claim_rejection_rate_pct
    FROM users u
    LEFT JOIN items  i ON u.user_id = i.user_id
    LEFT JOIN claims c ON u.user_id = c.claimant_id
    WHERE u.role = 'user'
    GROUP BY u.user_id, u.name, u.email, u.role, u.created_at;
GO

-- ============================================================
-- STORED PROCEDURES
-- ============================================================

-- PROCEDURE 1: sp_submit_claim  (TRANSACTION 1 of 3)
IF OBJECT_ID('sp_submit_claim', 'P') IS NOT NULL DROP PROCEDURE sp_submit_claim;
GO

CREATE PROCEDURE sp_submit_claim
    @item_id           INT,
    @claimant_id       INT,
    @proof_description NVARCHAR(MAX),
    @proof_image       NVARCHAR(MAX) = NULL,
    @lost_date         DATE
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (
        SELECT 1 FROM items
        WHERE item_id   = @item_id
          AND item_type = 'found'
          AND status NOT IN ('rejected', 'returned', 'archived', 'pending')
    )
    BEGIN
        RAISERROR('Item is not available for claims.', 16, 1);
        RETURN;
    END

    IF EXISTS (
        SELECT 1 FROM claims
        WHERE item_id = @item_id AND claimant_id = @claimant_id
    )
    BEGIN
        RAISERROR('You have already submitted a claim for this item.', 16, 1);
        RETURN;
    END

    -- TRANSACTION 1: claim insert + item status update
    BEGIN TRANSACTION;
    BEGIN TRY
        INSERT INTO claims (item_id, claimant_id, proof_description, proof_image, lost_date, claim_status)
        VALUES (@item_id, @claimant_id, @proof_description, @proof_image, @lost_date, 'pending');

        UPDATE items
        SET status = 'claimed'
        WHERE item_id = @item_id
          AND status NOT IN ('returned', 'archived');

        INSERT INTO auditlogs (admin_id, action)
        VALUES (NULL, 'Claim submitted for item #' + CAST(@item_id AS VARCHAR) +
                      ' by user #' + CAST(@claimant_id AS VARCHAR));

        COMMIT TRANSACTION;
        SELECT SCOPE_IDENTITY() AS new_claim_id;
    END TRY
    BEGIN CATCH
        ROLLBACK TRANSACTION;
        DECLARE @msg  NVARCHAR(4000) = ERROR_MESSAGE();
        DECLARE @sev  INT            = ERROR_SEVERITY();
        DECLARE @st   INT            = ERROR_STATE();
        RAISERROR(@msg, @sev, @st);
    END CATCH
END
GO

-- PROCEDURE 2: sp_auto_resolve_item  (TRANSACTION 2 of 3)
IF OBJECT_ID('sp_auto_resolve_item', 'P') IS NOT NULL DROP PROCEDURE sp_auto_resolve_item;
GO

CREATE PROCEDURE sp_auto_resolve_item
    @lost_item_id  INT,
    @found_item_id INT,
    @user_id       INT
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM items WHERE item_id = @lost_item_id  AND user_id = @user_id)
    OR NOT EXISTS (SELECT 1 FROM items WHERE item_id = @found_item_id AND user_id = @user_id)
    BEGIN
        RAISERROR('Both items must belong to the same user for auto-resolution.', 16, 1);
        RETURN;
    END

    -- TRANSACTION 2: both item updates happen together or neither does
    BEGIN TRANSACTION;
    BEGIN TRY
        UPDATE items
        SET status = 'resolved'
        WHERE item_id IN (@lost_item_id, @found_item_id);

        INSERT INTO auditlogs (admin_id, action)
        VALUES (NULL,
            'Auto-resolved: lost item #' + CAST(@lost_item_id AS VARCHAR) +
            ' and found item #' + CAST(@found_item_id AS VARCHAR) +
            ' for user #' + CAST(@user_id AS VARCHAR));

        COMMIT TRANSACTION;
        SELECT 'auto_resolved' AS result;
    END TRY
    BEGIN CATCH
        ROLLBACK TRANSACTION;
        DECLARE @msg  NVARCHAR(4000) = ERROR_MESSAGE();
        DECLARE @sev  INT            = ERROR_SEVERITY();
        DECLARE @st   INT            = ERROR_STATE();
        RAISERROR(@msg, @sev, @st);
    END CATCH
END
GO

-- PROCEDURE 3: sp_approve_claim  (TRANSACTION 3 of 3)
IF OBJECT_ID('sp_approve_claim', 'P') IS NOT NULL DROP PROCEDURE sp_approve_claim;
GO

CREATE PROCEDURE sp_approve_claim
    @claim_id INT,
    @admin_id INT
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @item_id    INT;
    DECLARE @claimant   INT;

    SELECT @item_id = item_id, @claimant = claimant_id
    FROM claims
    WHERE claim_id = @claim_id;

    IF @item_id IS NULL
    BEGIN
        RAISERROR('Claim not found.', 16, 1);
        RETURN;
    END

    -- TRANSACTION 3: approve + mark returned + reject competing claims
    BEGIN TRANSACTION;
    BEGIN TRY
        UPDATE claims
        SET claim_status = 'approved'
        WHERE claim_id = @claim_id;

        UPDATE items
        SET status = 'returned'
        WHERE item_id = @item_id;

        UPDATE claims
        SET claim_status = 'rejected'
        WHERE item_id    = @item_id
          AND claim_id  <> @claim_id
          AND claim_status IN ('pending', 'verified');

        INSERT INTO auditlogs (admin_id, action)
        VALUES (@admin_id,
            'Claim #' + CAST(@claim_id AS VARCHAR) +
            ' approved. Item #' + CAST(@item_id AS VARCHAR) +
            ' marked returned. Competing claims rejected.');

        COMMIT TRANSACTION;
        SELECT 'approved' AS result, @item_id AS item_id, @claimant AS claimant_id;
    END TRY
    BEGIN CATCH
        ROLLBACK TRANSACTION;
        DECLARE @msg  NVARCHAR(4000) = ERROR_MESSAGE();
        DECLARE @sev  INT            = ERROR_SEVERITY();
        DECLARE @st   INT            = ERROR_STATE();
        RAISERROR(@msg, @sev, @st);
    END CATCH
END
GO

-- PROCEDURE 4: sp_delete_user_safe
IF OBJECT_ID('sp_delete_user_safe', 'P') IS NOT NULL DROP PROCEDURE sp_delete_user_safe;
GO

CREATE PROCEDURE sp_delete_user_safe
    @user_id  INT,
    @admin_id INT
AS
BEGIN
    SET NOCOUNT ON;

    IF @user_id = @admin_id
    BEGIN
        RAISERROR('You cannot delete your own account.', 16, 1);
        RETURN;
    END

    IF NOT EXISTS (SELECT 1 FROM users WHERE user_id = @user_id)
    BEGIN
        RAISERROR('User not found.', 16, 1);
        RETURN;
    END

    IF EXISTS (SELECT 1 FROM users WHERE user_id = @user_id AND role = 'admin')
    BEGIN
        RAISERROR('Admin accounts are protected and cannot be deleted.', 16, 1);
        RETURN;
    END

    BEGIN TRANSACTION;
    BEGIN TRY
        DELETE FROM claims WHERE claimant_id = @user_id;
        DELETE FROM users  WHERE user_id     = @user_id;

        INSERT INTO auditlogs (admin_id, action)
        VALUES (@admin_id, 'User #' + CAST(@user_id AS VARCHAR) + ' deleted by admin #' + CAST(@admin_id AS VARCHAR));

        COMMIT TRANSACTION;
        SELECT 'deleted' AS result;
    END TRY
    BEGIN CATCH
        ROLLBACK TRANSACTION;
        DECLARE @msg  NVARCHAR(4000) = ERROR_MESSAGE();
        DECLARE @sev  INT            = ERROR_SEVERITY();
        DECLARE @st   INT            = ERROR_STATE();
        RAISERROR(@msg, @sev, @st);
    END CATCH
END
GO

-- ============================================================
-- TRIGGERS
-- ============================================================

-- TRIGGER 1: tr_auto_flag_duplicate_claims
IF OBJECT_ID('tr_auto_flag_duplicate_claims', 'TR') IS NOT NULL
    DROP TRIGGER tr_auto_flag_duplicate_claims;
GO

CREATE TRIGGER tr_auto_flag_duplicate_claims
ON claims
AFTER INSERT
AS
BEGIN
    SET NOCOUNT ON;

    INSERT INTO duplicatereports (claim1_id, claim2_id)
    SELECT
        existing.claim_id  AS claim1_id,
        ins.claim_id       AS claim2_id
    FROM inserted ins
    JOIN claims existing
      ON  existing.item_id    = ins.item_id
      AND existing.claim_id   < ins.claim_id
      AND existing.claim_id  <> ins.claim_id
      AND existing.claim_status NOT IN ('rejected')
      AND ins.claim_status        NOT IN ('rejected')
    WHERE NOT EXISTS (
        SELECT 1 FROM duplicatereports dr
        WHERE (dr.claim1_id = existing.claim_id AND dr.claim2_id = ins.claim_id)
           OR (dr.claim1_id = ins.claim_id      AND dr.claim2_id = existing.claim_id)
    );
END;
GO

-- TRIGGER 2: tr_audit_item_status_change
IF OBJECT_ID('tr_audit_item_status_change', 'TR') IS NOT NULL
    DROP TRIGGER tr_audit_item_status_change;
GO

CREATE TRIGGER tr_audit_item_status_change
ON items
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT UPDATE(status) RETURN;

    INSERT INTO auditlogs (admin_id, action)
    SELECT
        NULL,
        'Item #' + CAST(i.item_id AS VARCHAR(20)) +
        ' ("' + i.item_name + '") status changed: ' +
        d.status + ' → ' + i.status
    FROM inserted i
    JOIN deleted  d ON i.item_id = d.item_id
    WHERE i.status <> d.status;
END;
GO

-- TRIGGER 3: tr_prevent_self_claim
IF OBJECT_ID('tr_prevent_self_claim', 'TR') IS NOT NULL
    DROP TRIGGER tr_prevent_self_claim;
GO

CREATE TRIGGER tr_prevent_self_claim
ON claims
INSTEAD OF INSERT
AS
BEGIN
    SET NOCOUNT ON;

    IF EXISTS (
        SELECT 1
        FROM inserted ins
        JOIN items i ON i.item_id = ins.item_id
        WHERE i.user_id = ins.claimant_id
    )
    BEGIN
        RAISERROR('You cannot claim an item that you yourself reported as found.', 16, 1);
        RETURN;
    END

    INSERT INTO claims
        (item_id, claimant_id, proof_description, proof_image, lost_date, claim_status)
    SELECT
        item_id, claimant_id, proof_description, proof_image, lost_date, claim_status
    FROM inserted;
END;
GO

PRINT 'database_additions complete. Views, procedures, and triggers installed.';
GO

-- ============================================================
-- FIX 6: Rebuild claims → items FK with ON DELETE CASCADE
-- ============================================================
DECLARE @fk_claims_item SYSNAME;

SELECT @fk_claims_item = fk.name
FROM sys.foreign_keys fk
JOIN sys.foreign_key_columns fkc ON fk.object_id = fkc.constraint_object_id
JOIN sys.columns c ON fkc.parent_object_id = c.object_id AND fkc.parent_column_id = c.column_id
WHERE fk.parent_object_id = OBJECT_ID('claims')
  AND c.name              = 'item_id';

IF @fk_claims_item IS NOT NULL
    EXEC('ALTER TABLE claims DROP CONSTRAINT ' + QUOTENAME(@fk_claims_item));
GO

ALTER TABLE claims
ADD CONSTRAINT fk_claims_item
FOREIGN KEY (item_id) REFERENCES items(item_id) ON DELETE CASCADE;
GO

PRINT 'FIX 6: claims → items FK rebuilt with ON DELETE CASCADE.';
GO

-- ============================================================
-- NEW FEATURES (merged from new_features.sql)
-- ============================================================

-- BAN SYSTEM
IF NOT EXISTS (
  SELECT 1 FROM sys.columns
  WHERE object_id = OBJECT_ID('users') AND name = 'is_banned'
)
BEGIN
  ALTER TABLE users ADD is_banned BIT NOT NULL DEFAULT 0;
END
GO

-- IS_SUSPICIOUS FLAG — admin-controlled, not cleared by user activity deletions
IF NOT EXISTS (
  SELECT 1 FROM sys.columns
  WHERE object_id = OBJECT_ID('users') AND name = 'is_suspicious'
)
BEGIN
  ALTER TABLE users ADD is_suspicious BIT NOT NULL DEFAULT 0;
END
GO

-- ITEM DATE COLUMNS — separate lost_date and found_date from report_date
IF NOT EXISTS (
  SELECT 1 FROM sys.columns
  WHERE object_id = OBJECT_ID('items') AND name = 'lost_date'
)
BEGIN
  ALTER TABLE items ADD lost_date DATE NULL;
END
GO

IF NOT EXISTS (
  SELECT 1 FROM sys.columns
  WHERE object_id = OBJECT_ID('items') AND name = 'found_date'
)
BEGIN
  ALTER TABLE items ADD found_date DATE NULL;
END
GO

-- ADD "Other" CATEGORY AND LOCATION
IF NOT EXISTS (SELECT 1 FROM categories WHERE category_name = 'Other')
  INSERT INTO categories (category_name) VALUES ('Other');
GO

IF NOT EXISTS (SELECT 1 FROM locations WHERE location_name = 'Other')
  INSERT INTO locations (location_name) VALUES ('Other');
GO

-- MAP COORDINATES — lat/lng on locations for FAST NUCES Lahore campus
IF NOT EXISTS (
  SELECT 1 FROM sys.columns
  WHERE object_id = OBJECT_ID('locations') AND name = 'latitude'
)
BEGIN
  ALTER TABLE locations ADD latitude  DECIMAL(10,7) NULL;
  ALTER TABLE locations ADD longitude DECIMAL(10,7) NULL;
END
GO

UPDATE locations SET latitude = 31.4822000, longitude = 74.3023000 WHERE location_name = 'Library';
UPDATE locations SET latitude = 31.4815000, longitude = 74.3035000 WHERE location_name = 'Cafeteria';
UPDATE locations SET latitude = 31.4808000, longitude = 74.3027000 WHERE location_name = 'Parking Area';
UPDATE locations SET latitude = 31.4819000, longitude = 74.3040000 WHERE location_name = 'Lecture Hall A';
UPDATE locations SET latitude = 31.4807000, longitude = 74.3030000 WHERE location_name = 'Main Gate';
UPDATE locations SET latitude = 31.4815212, longitude = 74.3030141 WHERE location_name = 'Other';
GO

-- VIEW: vw_map_items — feeds the /items/map API endpoint (uses DISTINCT)
IF OBJECT_ID('vw_map_items', 'V') IS NOT NULL DROP VIEW vw_map_items;
GO

CREATE VIEW vw_map_items AS
  SELECT DISTINCT
      i.item_id,
      i.item_name,
      i.description,
      i.item_type,
      i.status,
      i.priority,
      i.image_url,
      i.report_date,
      i.lost_date,
      i.found_date,
      c.category_name,
      l.location_name,
      l.latitude,
      l.longitude,
      u.name AS reported_by
  FROM items i
  JOIN categories c ON i.category_id = c.category_id
  JOIN locations  l ON i.location_id  = l.location_id
  LEFT JOIN users u ON i.user_id      = u.user_id
  WHERE i.status NOT IN ('archived', 'returned', 'resolved', 'rejected')
    AND l.latitude  IS NOT NULL
    AND l.longitude IS NOT NULL;
GO

-- VIEW: vw_banned_users — admin overview of banned accounts
IF OBJECT_ID('vw_banned_users', 'V') IS NOT NULL DROP VIEW vw_banned_users;
GO

CREATE VIEW vw_banned_users AS
  SELECT user_id, name, email, role, created_at
  FROM users
  WHERE is_banned = 1 AND role = 'user';
GO

-- PROCEDURE: sp_ban_user
IF OBJECT_ID('sp_ban_user', 'P') IS NOT NULL DROP PROCEDURE sp_ban_user;
GO

CREATE PROCEDURE sp_ban_user
    @user_id  INT,
    @admin_id INT,
    @ban      BIT
AS
BEGIN
  SET NOCOUNT ON;

  IF NOT EXISTS (SELECT 1 FROM users WHERE user_id = @user_id AND role = 'user')
  BEGIN
    RAISERROR('User not found or is an admin (admins cannot be banned).', 16, 1);
    RETURN;
  END

  UPDATE users
  SET is_banned     = @ban,
      is_suspicious = CASE WHEN @ban = 1 THEN 1 ELSE is_suspicious END
  WHERE user_id = @user_id;

  INSERT INTO auditlogs (admin_id, action)
  VALUES (
    @admin_id,
    CASE WHEN @ban = 1
         THEN 'User #' + CAST(@user_id AS VARCHAR) + ' BANNED by admin #' + CAST(@admin_id AS VARCHAR)
         ELSE 'User #' + CAST(@user_id AS VARCHAR) + ' UNBANNED by admin #' + CAST(@admin_id AS VARCHAR)
    END
  );

  SELECT user_id, name, email, is_banned, is_suspicious
  FROM users
  WHERE user_id = @user_id;
END
GO

-- TRIGGER 4: tr_flag_suspicious_on_duplicate_claim
-- AFTER INSERT on duplicatereports — auto-marks the newer claimant as suspicious
IF OBJECT_ID('tr_flag_suspicious_on_duplicate_claim', 'TR') IS NOT NULL
  DROP TRIGGER tr_flag_suspicious_on_duplicate_claim;
GO

CREATE TRIGGER tr_flag_suspicious_on_duplicate_claim
ON duplicatereports
AFTER INSERT
AS
BEGIN
  SET NOCOUNT ON;

  UPDATE users
  SET is_suspicious = 1
  WHERE user_id IN (
    SELECT c.claimant_id
    FROM inserted ins
    JOIN claims c ON c.claim_id = ins.claim2_id
  );
END;
GO

-- CASCADE UPDATE: locations.location_id → items (ON UPDATE CASCADE)
DECLARE @fk_items_loc SYSNAME;

SELECT @fk_items_loc = fk.name
FROM sys.foreign_keys fk
JOIN sys.foreign_key_columns fkc ON fk.object_id = fkc.constraint_object_id
JOIN sys.columns c ON fkc.parent_object_id = c.object_id AND fkc.parent_column_id = c.column_id
WHERE fk.parent_object_id = OBJECT_ID('items') AND c.name = 'location_id';

IF @fk_items_loc IS NOT NULL
  EXEC('ALTER TABLE items DROP CONSTRAINT ' + QUOTENAME(@fk_items_loc));
GO

ALTER TABLE items
ADD CONSTRAINT fk_items_location
FOREIGN KEY (location_id) REFERENCES locations(location_id)
ON DELETE NO ACTION
ON UPDATE CASCADE;
GO

PRINT 'New features complete.';
GO

-- ============================================================
-- SOFT DELETE FIX (merged from add_hidden_flag.sql)
-- hidden_by_user = 1 hides a rejected/approved claim from the
-- user's activity view without deleting it from the database.
-- Admin's view and duplicatereports are completely unaffected.
-- ============================================================
IF NOT EXISTS (
  SELECT 1 FROM sys.columns
  WHERE object_id = OBJECT_ID('claims') AND name = 'hidden_by_user'
)
BEGIN
  ALTER TABLE claims ADD hidden_by_user BIT NOT NULL DEFAULT 0;
END
GO

PRINT 'hidden_by_user column added to claims.';
GO

-- ============================================================
-- COMPLETE DATABASE CONCEPTS SUMMARY
-- ============================================================
--
-- VIEWS (5 total):
--   vw_active_items                    — active items pre-joined
--   vw_claim_overview                  — claims with legitimacy flag
--   vw_user_risk_summary               — per-user fraud stats
--   vw_map_items                       — items + coordinates (uses DISTINCT)
--   vw_banned_users                    — banned account overview
--
-- STORED PROCEDURES (5 total):
--   sp_submit_claim      — TRANSACTION 1: claim insert + item status update
--   sp_auto_resolve_item — TRANSACTION 2: dual item resolve
--   sp_approve_claim     — TRANSACTION 3: approve + return + reject others
--   sp_delete_user_safe  — safe user deletion with admin guard + audit
--   sp_ban_user          — ban/unban user + audit log
--
-- TRIGGERS (4 total):
--   tr_auto_flag_duplicate_claims        — AFTER INSERT on claims
--   tr_audit_item_status_change          — AFTER UPDATE on items
--   tr_prevent_self_claim                — INSTEAD OF INSERT on claims
--   tr_flag_suspicious_on_duplicate_claim— AFTER INSERT on duplicatereports
--
-- TRANSACTIONS (exactly 3, inside procedures):
--   TRANSACTION 1 — sp_submit_claim
--   TRANSACTION 2 — sp_auto_resolve_item
--   TRANSACTION 3 — sp_approve_claim
--
-- CASCADE:
--   claims.item_id    → items     ON DELETE CASCADE
--   items.location_id → locations ON UPDATE CASCADE
--   notifications.user_id → users ON DELETE CASCADE  (base schema)
--   items.user_id     → users     ON DELETE SET NULL  (base schema)
--
-- DISTINCT:
--   Used in vw_map_items to prevent duplicate rows
--
-- ============================================================

PRINT 'feature_updates.sql fully complete.';
GO