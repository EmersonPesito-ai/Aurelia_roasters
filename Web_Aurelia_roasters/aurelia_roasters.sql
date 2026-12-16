CREATE DATABASE IF NOT EXISTS aurelia_roasters
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE aurelia_roasters;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS auth_login_attempts;
DROP TABLE IF EXISTS user_favorites;
DROP TABLE IF EXISTS stock_alert_subscriptions;
DROP TABLE IF EXISTS customer_notifications;
DROP TABLE IF EXISTS reviews;
DROP TABLE IF EXISTS loyalty_transactions;
DROP TABLE IF EXISTS loyalty_accounts;
DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS promo_codes;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS users;
SET FOREIGN_KEY_CHECKS = 1;

-- 1. Users Table
CREATE TABLE users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(160) NOT NULL UNIQUE,
    phone VARCHAR(40) DEFAULT '',
    saved_address VARCHAR(255) DEFAULT '',
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('customer', 'admin') NOT NULL DEFAULT 'customer',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE auth_login_attempts (
    ip_hash CHAR(64) PRIMARY KEY,
    failed_attempts SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    window_started_at BIGINT UNSIGNED NOT NULL,
    locked_until BIGINT UNSIGNED DEFAULT NULL
) ENGINE=InnoDB;

CREATE TABLE loyalty_accounts (
    user_id INT PRIMARY KEY,
    points INT UNSIGNED NOT NULL DEFAULT 0,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 2. Products Table
CREATE TABLE products (
    id INT AUTO_INCREMENT PRIMARY KEY,
    blend_code VARCHAR(30) NOT NULL UNIQUE,
    name VARCHAR(140) NOT NULL,
    category ENUM('Single Origin', 'Espresso', 'Cold Brew') NOT NULL DEFAULT 'Single Origin',
    roast_level VARCHAR(60) NOT NULL DEFAULT 'Medium Roast',
    roast_date DATE NOT NULL,
    origin_region VARCHAR(120) NOT NULL DEFAULT 'Single Estate',
    altitude VARCHAR(60) NOT NULL DEFAULT '1,800 MASL',
    process_method VARCHAR(80) NOT NULL DEFAULT 'Washed',
    acidity TINYINT NOT NULL DEFAULT 3,
    body TINYINT NOT NULL DEFAULT 3,
    sweetness TINYINT NOT NULL DEFAULT 4,
    price DECIMAL(10, 2) NOT NULL,
    stock INT NOT NULL DEFAULT 25,
    rating DECIMAL(3, 1) NOT NULL DEFAULT 4.9,
    notes TEXT NOT NULL,
    allergen_info VARCHAR(500) NOT NULL DEFAULT 'Not specified; contact the roastery to confirm.',
    image_url VARCHAR(500) NOT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 3. Promo Codes Table
CREATE TABLE promo_codes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(30) NOT NULL UNIQUE,
    discount_type ENUM('percent', 'fixed', 'freeship') NOT NULL DEFAULT 'percent',
    discount_value DECIMAL(10, 2) NOT NULL DEFAULT 10.00,
    min_order DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    max_uses INT NOT NULL DEFAULT 0,
    used_count INT NOT NULL DEFAULT 0,
    expires_at DATE NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 4. Orders Table: Branch Routing & Live Map Coordinates
CREATE TABLE orders (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_code VARCHAR(32) NOT NULL UNIQUE,
    user_id INT NOT NULL,
    branch ENUM('Cabadbaran City', 'Butuan City') NOT NULL DEFAULT 'Butuan City',
    delivery_city ENUM('Cabadbaran City', 'Butuan City') NOT NULL DEFAULT 'Butuan City',
    fulfillment_type ENUM('delivery', 'pickup') NOT NULL DEFAULT 'delivery',
    pickup_at DATETIME NULL,
    total_amount DECIMAL(10, 2) NOT NULL,
    discount_amount DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    loyalty_points_redeemed INT UNSIGNED NOT NULL DEFAULT 0,
    loyalty_points_earned INT UNSIGNED NOT NULL DEFAULT 0,
    promo_code VARCHAR(30) DEFAULT '',
    customer_phone VARCHAR(40) NOT NULL,
    delivery_address VARCHAR(255) NOT NULL,
    delivery_lat DECIMAL(10, 7) NOT NULL DEFAULT 8.9515000,
    delivery_lng DECIMAL(10, 7) NOT NULL DEFAULT 125.5446000,
    rider_lat DECIMAL(10, 7) NOT NULL DEFAULT 8.9475000,
    rider_lng DECIMAL(10, 7) NOT NULL DEFAULT 125.5406000,
    payment_method VARCHAR(60) NOT NULL DEFAULT 'Cash on Delivery',
    payment_reference VARCHAR(100) DEFAULT '',
    payment_proof VARCHAR(500) DEFAULT '',
    status ENUM('Pending', 'Brewing & Roasting', 'Out for Delivery', 'Ready for Pickup', 'Completed', 'Cancelled') NOT NULL DEFAULT 'Pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE loyalty_transactions (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    order_id INT NOT NULL,
    points_delta INT NOT NULL,
    reason ENUM('earned', 'redeemed', 'refund') NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_loyalty_transactions_user (user_id, created_at),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 5. Order Items Table
CREATE TABLE order_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_id INT NOT NULL,
    product_id INT NOT NULL,
    grind_size VARCHAR(60) NOT NULL DEFAULT 'Whole Bean',
    bag_weight VARCHAR(20) NOT NULL DEFAULT '250g',
    quantity INT NOT NULL DEFAULT 1,
    unit_price DECIMAL(10, 2) NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 6. Reviews Table
CREATE TABLE reviews (
    id INT AUTO_INCREMENT PRIMARY KEY,
    product_id INT NOT NULL,
    user_id INT NOT NULL,
    order_id INT NOT NULL,
    rating TINYINT NOT NULL,
    comment VARCHAR(300) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY unique_order_product (order_id, product_id),
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 7. Favorites Table
CREATE TABLE user_favorites (
    user_id INT NOT NULL,
    product_id INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, product_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE stock_alert_subscriptions (
    user_id INT NOT NULL,
    product_id INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, product_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE customer_notifications (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    product_id INT NULL,
    message VARCHAR(255) NOT NULL,
    is_read TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_customer_notifications_user (user_id, is_read, created_at),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Seed Users (Admin: admin@aurelia.coffee / admin123 | Customer: alex@example.com / customer123)
INSERT INTO users (full_name, email, phone, saved_address, password_hash, role) VALUES
('Aurelia Head Roaster', 'admin@aurelia.coffee', '+63 917 888 2873', 'J.C. Aquino Ave., Butuan City', 'SETUP_DEFAULT_ADMIN', 'admin'),
('Alex Rivera', 'alex@example.com', '+63 917 555 0192', 'Purok 4, Brgy. Libertad, Butuan City', 'SETUP_DEFAULT_CUST', 'customer');

INSERT INTO loyalty_accounts (user_id)
SELECT id FROM users;

-- Seed Specialty Coffee Blends
INSERT INTO products (blend_code, name, category, roast_level, roast_date, origin_region, altitude, process_method, acidity, body, sweetness, price, stock, rating, notes, image_url) VALUES
('AUR-ETH-01', 'Ethiopia Yirgacheffe Halo', 'Single Origin', 'Light Roast', '2026-12-05', 'Gedeb, Yirgacheffe', '2,150 MASL', 'Washed Heirloom', 5, 2, 4, 950.00, 28, 4.9, 'Jasmine blossom, bergamot zest, white peach, and sparkling honey finish.', 'https://images.unsplash.com/photo-1559525839-b184a4d698c7?auto=format&fit=crop&w=800&q=80'),
('AUR-NOC-02', 'Aurelia Nocturne Espresso', 'Espresso', 'Dark Roast', '2026-12-06', 'Cerrado & Sumatra', '1,350 MASL', 'Pulped Natural', 2, 5, 4, 880.00, 34, 4.9, '70% dark cacao, toasted hazelnut, molasses, and thick tiger-striped crema.', 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=800&q=80'),
('AUR-COL-03', 'Colombia Huila Pink Bourbon', 'Single Origin', 'Medium Roast', '2026-12-06', 'Palestina, Huila', '1,850 MASL', 'Honey Process', 4, 4, 5, 1050.00, 18, 5.0, 'Ripe blood orange, panela cane sugar, red plum, and silky caramel body.', 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=800&q=80'),
('AUR-KYO-04', 'Kyoto Slow-Drip Reserve', 'Cold Brew', 'Medium-Dark Roast', '2026-12-04', 'Mt. Apo & Brazil', '1,550 MASL', 'Natural Sundried', 2, 4, 5, 860.00, 22, 4.8, 'Bourbon vanilla, dried fig, roasted almond, crafted for 16-hour cold extraction.', 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=800&q=80'),
('AUR-GUA-05', 'Guatemala Antigua Bella Vista', 'Single Origin', 'Medium Roast', '2026-12-07', 'Antigua Valley', '1,700 MASL', 'Volcanic Washed', 3, 4, 4, 920.00, 8, 4.8, 'Crisp red apple, milk chocolate, warm cinnamon spice, and clean nutty finish.', 'https://images.unsplash.com/photo-1511920170033-f8396924c348?auto=format&fit=crop&w=800&q=80'),
('AUR-CRE-06', 'Velvet Crema Classico', 'Espresso', 'Medium-Dark Roast', '2026-12-08', 'Minas Gerais & Bukidnon', '1,450 MASL', 'Natural & Washed', 3, 5, 4, 840.00, 30, 4.9, 'Butterscotch toffee, roasted walnut, cocoa nibs—balanced for milk or straight shots.', 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=800&q=80');

-- Seed Promo Codes
INSERT INTO promo_codes (code, discount_type, discount_value, min_order, max_uses, used_count, expires_at, is_active) VALUES
('WELCOME10', 'percent', 10.00, 1000.00, 100, 1, '2027-12-31', 1),
('FREESHIP', 'freeship', 150.00, 0.00, 0, 0, NULL, 1);

-- Seed Sample Orders (Butuan City & Cabadbaran City)
INSERT INTO orders (order_code, user_id, branch, delivery_city, total_amount, discount_amount, promo_code, customer_phone, delivery_address, delivery_lat, delivery_lng, rider_lat, rider_lng, payment_method, payment_reference, status, created_at) VALUES
('AUR-261206-A1B2', 2, 'Butuan City', 'Butuan City', 1791.00, 199.00, 'WELCOME10', '+63 917 555 0192', 'Purok 4, Brgy. Libertad, Butuan City', 8.9522000, 125.5284000, 8.9522000, 125.5284000, 'GCash / E-Wallet', '801499214402', 'Completed', DATE_SUB(NOW(), INTERVAL 2 DAY)),
('AUR-261208-C3D4', 2, 'Cabadbaran City', 'Cabadbaran City', 1030.00, 0.00, '', '+63 917 555 0192', 'Brgy. 9 Poblacion, Cabadbaran City', 9.1265000, 125.5390000, 9.1246500, 125.5368500, 'Cash on Delivery', '', 'Out for Delivery', DATE_SUB(NOW(), INTERVAL 1 HOUR));

INSERT INTO order_items (order_id, product_id, grind_size, bag_weight, quantity, unit_price) VALUES
(1, 1, 'Pour-Over / V60', '250g', 1, 950.00),
(1, 3, 'Whole Bean', '250g', 1, 1040.00),
(2, 2, 'Espresso', '250g', 1, 880.00);

INSERT INTO reviews (product_id, user_id, order_id, rating, comment) VALUES
(1, 2, 1, 5, 'Incredible floral aroma on V60! Super clean peach sweetness.');