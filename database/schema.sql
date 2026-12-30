-- MakeNear AI – MySQL database schema
-- Run this whole file once (phpMyAdmin > SQL tab, or MySQL Workbench).
-- Version 2: 11 tables. Added order_status_history, orders.updated_at,
-- orders.request_id (one order per request) and ON DELETE RESTRICT for orders.
-- If you ran version 1 before, delete the old database first (see the steps),
-- or remove the two dashes on the next line. WARNING: this deletes all data!
-- DROP DATABASE IF EXISTS makenear_ai;

CREATE DATABASE IF NOT EXISTS makenear_ai
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE makenear_ai;

-- 1. Categories (only Tailoring and Woodworking at the start)
CREATE TABLE categories (
  category_id INT AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(50) NOT NULL UNIQUE,
  status      ENUM('active','inactive') NOT NULL DEFAULT 'active'
) ENGINE=InnoDB;

-- 2. Users (everyone who logs in)
CREATE TABLE users (
  user_id       INT AUTO_INCREMENT PRIMARY KEY,
  full_name     VARCHAR(100) NOT NULL,
  email         VARCHAR(120) NOT NULL UNIQUE,
  phone         VARCHAR(20),
  profile_image VARCHAR(255),
  password_hash VARCHAR(255) NOT NULL,
  role          ENUM('customer','business','admin') NOT NULL,
  status        ENUM('active','inactive') NOT NULL DEFAULT 'active',
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 3. Customers
CREATE TABLE customers (
  customer_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL UNIQUE,
  address     VARCHAR(255),
  district    VARCHAR(60),
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 4. Businesses
CREATE TABLE businesses (
  business_id   INT AUTO_INCREMENT PRIMARY KEY,
  user_id       INT NOT NULL UNIQUE,
  category_id   INT NOT NULL,
  business_name VARCHAR(120) NOT NULL,
  district      VARCHAR(60) NOT NULL,
  city          VARCHAR(60) NOT NULL,
  phone         VARCHAR(20),
  description   TEXT,
  profile_image VARCHAR(255),
  status        ENUM('active','inactive') NOT NULL DEFAULT 'active',
  FOREIGN KEY (user_id)     REFERENCES users(user_id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES categories(category_id)
) ENGINE=InnoDB;

-- 5. Business skills and services (one row per skill)
CREATE TABLE business_skills (
  skill_id    INT AUTO_INCREMENT PRIMARY KEY,
  business_id INT NOT NULL,
  skill_name  VARCHAR(60) NOT NULL,
  FOREIGN KEY (business_id) REFERENCES businesses(business_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 6. Customer requests
CREATE TABLE requests (
  request_id        INT AUTO_INCREMENT PRIMARY KEY,
  customer_id       INT NOT NULL,
  category_id       INT NOT NULL,
  description       TEXT NOT NULL,
  reference_image   VARCHAR(255),
  requirements_json JSON NOT NULL,           -- the customer-confirmed AI fields
  status            ENUM('confirmed','sent','quotations_received','order_created') NOT NULL DEFAULT 'confirmed',
  created_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES customers(customer_id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES categories(category_id)
) ENGINE=InnoDB;

-- 7. Which business received which request
CREATE TABLE request_recipients (
  recipient_id INT AUTO_INCREMENT PRIMARY KEY,
  request_id   INT NOT NULL,
  business_id  INT NOT NULL,
  status       ENUM('new','accepted','rejected','quoted') NOT NULL DEFAULT 'new',
  sent_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY one_per_business (request_id, business_id),
  FOREIGN KEY (request_id)  REFERENCES requests(request_id) ON DELETE CASCADE,
  FOREIGN KEY (business_id) REFERENCES businesses(business_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 8. Quotations
CREATE TABLE quotations (
  quotation_id        INT AUTO_INCREMENT PRIMARY KEY,
  recipient_id        INT NOT NULL UNIQUE,
  quoted_price        DECIMAL(10,2) NOT NULL,
  product_description TEXT NOT NULL,
  estimated_days      INT NOT NULL,
  validity_days       INT NOT NULL,
  notes               TEXT,
  status              ENUM('pending','accepted','rejected','closed') NOT NULL DEFAULT 'pending',
  created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (recipient_id) REFERENCES request_recipients(recipient_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 9. Orders (one accepted quotation = one order, one order per request)
CREATE TABLE orders (
  order_id      INT AUTO_INCREMENT PRIMARY KEY,
  quotation_id  INT NOT NULL UNIQUE,         -- one quotation can make only one order
  request_id    INT NOT NULL UNIQUE,         -- one request can have only one order
  order_date    DATE NOT NULL,
  expected_date DATE NOT NULL,
  status        ENUM('confirmed','in_progress','ready','collected') NOT NULL DEFAULT 'confirmed',
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  -- RESTRICT: a quotation or request that has an order cannot be deleted by mistake
  FOREIGN KEY (quotation_id) REFERENCES quotations(quotation_id) ON DELETE RESTRICT,
  FOREIGN KEY (request_id)   REFERENCES requests(request_id)     ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 10. Order status history (gives the timeline: Confirmed > In Progress > Ready > Collected)
CREATE TABLE order_status_history (
  history_id INT AUTO_INCREMENT PRIMARY KEY,
  order_id   INT NOT NULL,
  status     ENUM('confirmed','in_progress','ready','collected') NOT NULL,
  changed_by INT NULL,                       -- the user who made the change
  changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (order_id)   REFERENCES orders(order_id) ON DELETE CASCADE,
  FOREIGN KEY (changed_by) REFERENCES users(user_id)   ON DELETE SET NULL
) ENGINE=InnoDB;

-- 11. Notifications (shown on the customer dashboard)
CREATE TABLE notifications (
  notification_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id         INT NOT NULL,
  message         VARCHAR(255) NOT NULL,
  is_read         TINYINT(1) NOT NULL DEFAULT 0,
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Starting data: the two allowed categories
INSERT INTO categories (name) VALUES ('Tailoring'), ('Woodworking');
