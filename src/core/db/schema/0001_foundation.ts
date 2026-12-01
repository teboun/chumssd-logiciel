import type { Migration } from '../migrations'

/**
 * Phase 1 foundation: shop identity, users, append-only audit log,
 * versioned legal parameters, app settings.
 *
 * Timestamps are ISO-8601 UTC strings written by the application.
 */
export const m0001: Migration = {
  version: 1,
  name: 'foundation',
  sql: /* sql */ `
    CREATE TABLE shop (
      id               INTEGER PRIMARY KEY CHECK (id = 1),
      name             TEXT NOT NULL,
      legal_name       TEXT,
      address          TEXT,
      city             TEXT,
      phone            TEXT,
      email            TEXT,
      nif              TEXT,
      nis              TEXT,
      rc               TEXT,
      ai               TEXT,
      default_language TEXT NOT NULL DEFAULT 'fr' CHECK (default_language IN ('fr', 'ar')),
      currency         TEXT NOT NULL DEFAULT 'DZD',
      created_at       TEXT NOT NULL,
      updated_at       TEXT NOT NULL
    );

    CREATE TABLE users (
      id                   INTEGER PRIMARY KEY,
      username             TEXT NOT NULL COLLATE NOCASE UNIQUE,
      full_name            TEXT NOT NULL,
      role                 TEXT NOT NULL CHECK (role IN ('owner', 'seller')),
      password_hash        TEXT NOT NULL,
      language             TEXT CHECK (language IN ('fr', 'ar')),
      is_active            INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0, 1)),
      last_login_at        TEXT,
      created_at           TEXT NOT NULL,
      updated_at           TEXT NOT NULL
    );

    -- Append-only: the triggers below reject every UPDATE and DELETE.
    CREATE TABLE audit_log (
      id        INTEGER PRIMARY KEY,
      at        TEXT NOT NULL,
      user_id   INTEGER REFERENCES users (id),
      action    TEXT NOT NULL,
      entity    TEXT,
      entity_id TEXT,
      details   TEXT
    );
    CREATE INDEX audit_log_at ON audit_log (at);

    CREATE TRIGGER audit_log_no_update BEFORE UPDATE ON audit_log
    BEGIN
      SELECT RAISE(ABORT, 'audit_log is append-only');
    END;

    CREATE TRIGGER audit_log_no_delete BEFORE DELETE ON audit_log
    BEGIN
      SELECT RAISE(ABORT, 'audit_log is append-only');
    END;

    -- Versioned legal values (VAT, stamp duty, CNAS tariffs...). Never
    -- hard-coded in the application: entered by the owner from an official
    -- source. A value only counts for calculations once verified.
    CREATE TABLE legal_parameters (
      id          INTEGER PRIMARY KEY,
      key         TEXT NOT NULL,
      value       TEXT,
      status      TEXT NOT NULL CHECK (status IN ('legal_verification_required', 'verified')),
      source      TEXT,
      valid_from  TEXT NOT NULL,
      created_by  INTEGER REFERENCES users (id),
      created_at  TEXT NOT NULL,
      verified_by INTEGER REFERENCES users (id),
      verified_at TEXT,
      UNIQUE (key, valid_from),
      CHECK (status = 'legal_verification_required'
             OR (value IS NOT NULL AND source IS NOT NULL AND verified_at IS NOT NULL))
    );

    -- A verified version is history: it can never be changed or removed.
    CREATE TRIGGER legal_parameters_verified_immutable BEFORE UPDATE ON legal_parameters
    WHEN OLD.status = 'verified'
    BEGIN
      SELECT RAISE(ABORT, 'a verified legal parameter version cannot be changed');
    END;

    CREATE TRIGGER legal_parameters_verified_no_delete BEFORE DELETE ON legal_parameters
    WHEN OLD.status = 'verified'
    BEGIN
      SELECT RAISE(ABORT, 'a verified legal parameter version cannot be deleted');
    END;

    CREATE TABLE app_settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `,
}
