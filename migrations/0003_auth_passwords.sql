-- Migration 0003: Add password_hash for therapist email/password login

ALTER TABLE therapists ADD COLUMN password_hash TEXT;
