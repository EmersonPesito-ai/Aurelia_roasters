USE aurelia_roasters;

CREATE TABLE IF NOT EXISTS auth_login_attempts (
    ip_hash CHAR(64) PRIMARY KEY,
    failed_attempts SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    window_started_at BIGINT UNSIGNED NOT NULL,
    locked_until BIGINT UNSIGNED DEFAULT NULL
) ENGINE=InnoDB;
