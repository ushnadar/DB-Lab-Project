CREATE DATABASE IF NOT EXISTS project;
GO
USE project;
GO

-- users table
-- NOTE: email is NOT unique by itself — the same email can exist for 'user' and 'admin' roles.
--       Uniqueness is enforced by the composite index uq_users_email_role below.
CREATE TABLE users (
    user_id     INT PRIMARY KEY IDENTITY(1,1),
    name        VARCHAR(100)  NOT NULL,
    email       VARCHAR(100)  NOT NULL,             -- removed UNIQUE here (see index below)
    password    VARCHAR(255)  NOT NULL,
    phone       VARCHAR(20),
    role        VARCHAR(20)   NOT NULL DEFAULT 'user'
                              CHECK (role IN ('user', 'admin')),
    created_at  DATETIME      DEFAULT GETDATE(),

    CONSTRAINT chk_email_format
        CHECK (email LIKE '%_@__%.__%'),

    CONSTRAINT chk_name_not_empty
        CHECK (LEN(LTRIM(RTRIM(name))) > 0)
);
GO

-- Composite unique: one account per email per role
CREATE UNIQUE INDEX uq_users_email_role ON users (email, role);
GO

-- categories table
CREATE TABLE categories (
    category_id   INT PRIMARY KEY IDENTITY(1,1),
    category_name VARCHAR(100) UNIQUE NOT NULL
);

-- locations table
CREATE TABLE locations (
    location_id   INT PRIMARY KEY IDENTITY(1,1),
    location_name VARCHAR(150) NOT NULL
);

-- items table
CREATE TABLE items (
    item_id     INT PRIMARY KEY IDENTITY(1,1),
    user_id     INT,
    category_id INT,
    location_id INT,
    item_name   VARCHAR(150) NOT NULL,
    description TEXT,
    item_type   VARCHAR(10)  CHECK (item_type IN ('lost', 'found')),
    priority    VARCHAR(10)  CHECK (priority   IN ('low', 'medium', 'high')),
    status      VARCHAR(20)  DEFAULT 'pending'
                             CHECK (status IN ('pending', 'approved', 'rejected', 'claimed', 'resolved', 'returned', 'archived')),
    image_url   NVARCHAR(500),
    report_date DATE,
    created_at  DATETIME     DEFAULT GETDATE(),

    FOREIGN KEY (user_id)     REFERENCES users(user_id)           ON DELETE SET NULL,
    FOREIGN KEY (category_id) REFERENCES categories(category_id),
    FOREIGN KEY (location_id) REFERENCES locations(location_id)
);

-- claims table
CREATE TABLE claims (
    claim_id            INT PRIMARY KEY IDENTITY(1,1),
    item_id             INT,
    claimant_id         INT,
    proof_description   TEXT,
    proof_image         VARCHAR(MAX),
    proof_document      VARCHAR(MAX),
    proof_document_name NVARCHAR(255),
    lost_date           DATE NULL,                  -- FIX 1: date claimant says they lost the item
    claim_status        VARCHAR(20) DEFAULT 'pending'
                                    CHECK (claim_status IN ('pending', 'verified', 'approved', 'rejected')),
    claim_date          DATETIME    DEFAULT GETDATE(),

    FOREIGN KEY (item_id)     REFERENCES items(item_id) ON DELETE CASCADE,
    FOREIGN KEY (claimant_id) REFERENCES users(user_id) ON DELETE NO ACTION
);

-- itemmatches table
CREATE TABLE itemmatches (
    match_id      INT PRIMARY KEY IDENTITY(1,1),
    lost_item_id  INT,
    found_item_id INT,
    match_score   DECIMAL(5,2) CHECK (match_score BETWEEN 0 AND 100),
    match_date    DATETIME DEFAULT GETDATE(),

    FOREIGN KEY (lost_item_id)  REFERENCES items(item_id),
    FOREIGN KEY (found_item_id) REFERENCES items(item_id)
);

-- notifications table
CREATE TABLE notifications (
    notification_id INT PRIMARY KEY IDENTITY(1,1),
    user_id         INT,
    message         TEXT     NOT NULL,
    is_read         BIT      DEFAULT 0,
    created_at      DATETIME DEFAULT GETDATE(),

    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- auditlogs table
CREATE TABLE auditlogs (
    log_id      INT PRIMARY KEY IDENTITY(1,1),
    admin_id    INT,
    action      VARCHAR(255) NOT NULL,
    action_time DATETIME     DEFAULT GETDATE(),

    FOREIGN KEY (admin_id) REFERENCES users(user_id) ON DELETE SET NULL
);

-- duplicatereports table — tracks conflicting CLAIMS on the same found item (FIX 2)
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
-- Stored procedure: sp_signup
-- Fix: duplicate check now uses LOWER() to match stored value,
--      and checks (email, role) together — not email alone.
-- ============================================================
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

    -- FIX: check against the normalised (lowercased) email AND the role together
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
        LOWER(LTRIM(RTRIM(@email))),   -- always store lowercase
        @password,
        @phone,
        @role
    );

    SELECT SCOPE_IDENTITY() AS new_user_id;
END
GO


-- ============================================================
-- Stored procedure: sp_login
-- No logic change needed here — it already normalises the email
-- and filters by role. The signup fix above ensures the row
-- actually exists when login runs.
-- ============================================================
CREATE PROCEDURE sp_login
    @email VARCHAR(100),
    @role  VARCHAR(20)
AS
BEGIN
    SET NOCOUNT ON;

    IF LEN(LTRIM(RTRIM(@email))) = 0 OR LEN(LTRIM(RTRIM(@role))) = 0
    BEGIN
        RAISERROR('Email and role are required.', 16, 1);
        RETURN;
    END

    IF @role NOT IN ('user', 'admin')
    BEGIN
        RAISERROR('Invalid role.', 16, 1);
        RETURN;
    END

    SELECT user_id, name, email, password, role
    FROM   users
    WHERE  email = LOWER(LTRIM(RTRIM(@email)))
      AND  role  = @role;
    -- Returns 0 rows if not found; backend should treat empty result as "no account found"
END
GO