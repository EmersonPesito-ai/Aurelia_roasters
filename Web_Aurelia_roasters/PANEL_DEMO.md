# Panel Demo and Project Explanation

## Project / Topic

**Aurelia Roasters Coffee Blends Inventory** — a PHP and MySQL application for managing coffee blend records.

Before presenting, fill in your own details:

- **Student / Team:** ____________________
- **Panelist:** ____________________
- **Date:** ____________________

## Start the application

1. In XAMPP, start **Apache** and **MySQL**.
2. Import `aurelia_roasters.sql` through phpMyAdmin. This setup script drops and recreates the application's tables, so use it only for a fresh installation or after backing up existing data.
3. If your local MySQL credentials differ from the XAMPP defaults, update the `AURELIA_DB_HOST`, `AURELIA_DB_NAME`, `AURELIA_DB_USER`, and `AURELIA_DB_PASSWORD` settings used by `config/db.php`.
4. Open `http://localhost/Web_Aurelia_roasters/` and sign in with the local demo admin account:
   - Email: `admin@aurelia.coffee`
   - Password: `admin123`
5. Open **Coffee Blends & Promos** in the admin menu.

The demo credentials are for local classroom use only. Do not use them on a public server.

## CRUD demonstration

Use a blend code that is not already in the database. The basic form fields are visible by default; optional sensory, photo, and voucher features can remain collapsed during the presentation.

1. **Create:** Enter a unique blend code, blend name, category, roast level, roast date, origin, price, stock, and tasting notes. Save the blend and point out the success message.
2. **Read:** Search for the code in **Saved Coffee Blends**. Use **View** to show the stored details.
3. **Update:** Select **Edit**, change the price or stock, and save. Show the updated value in the table.
4. **Delete:** Select **Delete** and accept the JavaScript confirmation. Search for the code again to show it is no longer in active inventory.
5. **Validation:** Try saving a code already used by another blend. The PHP endpoint rejects duplicate codes and displays an error instead of silently saving the record.

Deletion archives a blend from active inventory (`is_active = 0`) rather than erasing its database row. This keeps past orders and their product references intact.

## How the PHP and MySQL flow works

1. `admin-inventory.html` displays the blend form and records table.
2. `assets/js/admin.js` sends create and update form data to the PHP endpoint, refreshes the table, and asks for confirmation before deletion.
3. `api/admin_actions.php` checks admin access, validates submitted values, and uses PDO prepared statements for database writes.
4. `config/db.php` opens the MySQL connection with PDO. `aurelia_roasters.sql` creates the tables and sample records.
5. The `products` table uses an auto-increment `id` primary key and a unique `blend_code`; price, stock, category, and roast date have database field types suited to their values.

## Screenshot evidence

The `screenshots/` folder contains earlier evidence (`01`–`04`) and a fresh capture of the streamlined screen, live CRUD flow, and server-side validation (`05`–`09`):

| Screenshot | Evidence |
| --- | --- |
| `05-streamlined-inventory.png` | Simplified create form with optional details collapsed |
| `06-product-created-live.png` | New record displayed in the MySQL-backed inventory |
| `07-product-edited-live.png` | Saved price and stock changes |
| `08-product-deleted-live.png` | Search confirms the archived record is no longer active |
| `09-duplicate-validation.png` | PHP rejects a duplicate blend code with a clear error |

## Short explanation to present in your own words

> “My project manages Aurelia Roasters coffee blends. The admin page collects the record details, JavaScript sends them to a PHP endpoint, and PHP validates the values before using PDO prepared statements to save them in MySQL. The table reads the saved records back from the database. Editing updates a record, and deleting archives it so old order history remains valid. The SQL file creates the database structure, and the screenshots show the create, read, update, and delete flow.”

Use this as a prompt, not a script to memorize. Be prepared to point out the form, endpoint, connection file, `products` table, and one validation rule in the actual project.
