-- Run this ONCE in phpMyAdmin for an existing MakeNear AI database.
USE makenear_ai;
ALTER TABLE users ADD COLUMN profile_image VARCHAR(255) NULL AFTER phone;
