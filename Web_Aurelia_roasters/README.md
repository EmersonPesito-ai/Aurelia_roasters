# Aurelia Roasters — PHP & MySQL CRUD Web Application

A complete small-batch specialty coffee e-commerce and roastery inventory management web application built with **HTML5, CSS3, Vanilla JavaScript, PHP (PDO), and MySQL**.

---

## 1. Software Requirements
- **Local Web Server:** XAMPP (Apache + MySQL/MariaDB + PHP 8.1 or newer)
- **Web Browser:** Google Chrome, Microsoft Edge, or Mozilla Firefox
- **Code Editor:** Visual Studio Code (optional)

For the focused panel walkthrough, CRUD explanation, and screenshot guide, see [`PANEL_DEMO.md`](PANEL_DEMO.md). The inventory screen keeps its required blend fields visible and places less-used product details and voucher management in collapsed optional sections.

---

## 2. MySQL Database Setup Instructions
> **Fresh installation only:** `aurelia_roasters.sql` drops and recreates the application tables. Import it only into a new/empty database; importing it over an existing installation deletes that installation's data. For an existing installation, back up first and use the migrations below instead.

1. Launch the **XAMPP Control Panel** and start **Apache** and **MySQL**.
2. Open your browser and navigate to `http://localhost/phpmyadmin`.
3. Click **Import** in the top menu bar (or create a database named `aurelia_roasters` first).
4. Click **Choose File**, select **`aurelia_roasters.sql`** from the root of this project folder, and click **Import** (or **Go**).
5. The SQL script automatically creates the `aurelia_roasters` database, builds the application tables, and loads sample coffee blends, promo codes, and demo accounts.

For an existing installation, import `storefront_features_migration.sql` once after backing up the database, then import `storefront_quality_migration.sql` once. The latter adds product allergen information and the `Ready for Pickup` order status. New database imports already include these changes.

---

## 3. PHP Database Connection Configuration
Database connectivity is configured in **`config/db.php`** using PHP Data Objects (**PDO**) with prepared statements and exception error handling. Defaults support a local XAMPP installation:
- **Host:** `127.0.0.1`
- **Database Name:** `aurelia_roasters`
- **Username:** `root`
- **Password:** `""` *(default blank password in XAMPP)*

For deployment, set `AURELIA_DB_HOST`, `AURELIA_DB_NAME`, `AURELIA_DB_USER`, and `AURELIA_DB_PASSWORD` in the PHP/Apache process environment instead of placing production credentials in source files. Do not use the blank-password XAMPP root account outside a local development machine.

### Database backups
- Run `powershell -NoProfile -ExecutionPolicy RemoteSigned -File scripts\backup-database.ps1` to create a timestamped backup under `%USERPROFILE%\AureliaRoastersBackups`. This setting applies only to that PowerShell process and remains subject to machine or organization policy; do not override a policy that blocks script execution.
- For a database that requires a password, create a MySQL client defaults file outside the web root (for example `%APPDATA%\Aurelia\mysql-backup.cnf`) with a `[client]` section and its `user` and `password`; restrict its Windows file permissions to the account running the backup. Set `AURELIA_MYSQL_DEFAULTS_FILE` to that file path. The password is not passed on the command line.
- Schedule the script daily with Windows Task Scheduler, monitor failed runs, and copy encrypted backups to a separate device or protected storage. Test restores periodically.

---

## 4. How to Run the Application
1. Extract and place the project folder at `C:\xampp\htdocs\Web_Aurelia_roasters\`.
2. Open `http://localhost/Web_Aurelia_roasters/index.html` in your web browser.
3. **Demo Login Credentials:**
   - **Admin Roastery Portal:** `admin@aurelia.coffee` / `admin123` *(redirects automatically to `admin.html`)*
   - **Customer Account:** `alex@example.com` / `customer123` *(or register a new account via **Sign In / Join → Create Account**)*

---

## 5. Key CRUD Features & Server-Side Validations
- **Primary CRUD Module — Coffee Blends Inventory (`admin-inventory.html` + `api/admin_actions.php`):**
  - **Create:** Add new specialty coffee blends with a unique `blend_code`, `name`, `category`, `roast_level`, `roast_date`, origin attributes, tasting scores, Philippine Peso (`₱`) price, stock count, and photo upload.
  - **Read:** View all active blends in a searchable admin table and on the customer storefront catalog (`index.html`).
  - **View Details:** Inspect full origin, elevation, sensory scores, and roast date via the **View** modal (Admin) and **Origin & Brew Calculator Quick-View** modal (Storefront).
  - **Update:** Edit existing coffee blends inline or restock fresh 250g batches.
  - **Delete:** Archive blends from active inventory with a JavaScript `confirm()` dialog before deletion, preserving historical order records.
- **CRUD demonstration evidence:** Screenshots in [`screenshots/`](screenshots/) document the original and streamlined inventory form, product creation, product editing, duplicate-code validation, and removal from active inventory. The live demonstration screenshots are [streamlined form](screenshots/05-streamlined-inventory.png), [created product](screenshots/06-product-created-live.png), [edited product](screenshots/07-product-edited-live.png), [archived product](screenshots/08-product-deleted-live.png), and [duplicate-code validation](screenshots/09-duplicate-validation.png). Temporary demo records were archived after capture and do not appear in active inventory.
- **PHP Server-Side Input & Format Checks:**
  - Required fields verification across all forms.
  - Email format validation (`FILTER_VALIDATE_EMAIL`) and password hashing (`password_hash` / `password_verify`).
  - Strict `YYYY-MM-DD` date validation (`DateTime::createFromFormat`) for `roast_date` and promo expiration dates.
  - Duplicate prevention for unique fields (`products.blend_code`, `products.name`, `users.email`, `promo_codes.code`).
  - Real binary MIME-type verification (`finfo`) for uploaded blend photos, GCash payment receipts, and lounge audio tracks.
- **Customer storefront features:** Mobile navigation, scheduled branch pickup, loyalty points (1 point per ₱100 eligible spend; 100 points redeem for ₱100 off), quick reorder using current stock/prices, and signed-in in-app restock alerts.
- **Product transparency:** The catalog shows existing roast/origin details and admin-maintained allergen/cross-contact notes. Unknown details remain explicitly marked as unverified.
- **Order tracking:** The customer tracker shows status progress and branch location; it does not claim to provide live rider GPS or reveal delivery addresses.
- **Regression tests:** Run `C:\xampp\php\php.exe tests\regression.php` to check password, pickup, loyalty, and restock business rules without changing the configured database.

---

## 6. Acknowledgment of External & AI Tools
In accordance with Section 7 of the Final Project Handbook, AI assistance tools were used during development for code organization, debugging, and UI refinement. All HTML, CSS, JavaScript, PHP, and SQL files have been reviewed, tested, and verified by the student author.
