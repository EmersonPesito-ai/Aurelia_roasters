USE aurelia_roasters;

ALTER TABLE products
    ADD COLUMN allergen_info VARCHAR(500) NOT NULL
        DEFAULT 'Not specified; contact the roastery to confirm.'
        AFTER notes;

ALTER TABLE orders
    MODIFY COLUMN status ENUM(
        'Pending',
        'Brewing & Roasting',
        'Out for Delivery',
        'Ready for Pickup',
        'Completed',
        'Cancelled'
    ) NOT NULL DEFAULT 'Pending';
