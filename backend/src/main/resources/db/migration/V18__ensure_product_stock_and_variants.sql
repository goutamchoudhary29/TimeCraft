-- =====================================================================
-- TimeCraft V18: Ensure product variants, opening inventory stock,
-- and fallback image mappings for all products in production database.
-- =====================================================================

-- 1. Ensure every product has at least one active, non-deleted variant
INSERT INTO product_variants (
    product_id, sku, name, dial_color, strap_material, strap_color,
    regular_price_override, selling_price_override, display_order, active, deleted,
    created_at, updated_at
)
SELECT
    p.id,
    CONCAT(p.sku, '-DEF'),
    p.name,
    p.dial_color,
    p.strap_material,
    NULL,
    NULL,
    NULL,
    0,
    1,
    0,
    CURRENT_TIMESTAMP(6),
    CURRENT_TIMESTAMP(6)
FROM products p
WHERE NOT EXISTS (
    SELECT 1 FROM product_variants pv WHERE pv.product_id = p.id AND pv.deleted = 0
);

-- 2. Ensure every variant has an inventory record with vault stock
INSERT INTO inventory (variant_id, quantity_on_hand, quantity_reserved, low_stock_threshold, updated_at, version)
SELECT pv.id, 10, 0, 3, CURRENT_TIMESTAMP(6), 0
FROM product_variants pv
WHERE NOT EXISTS (
    SELECT 1 FROM inventory inv WHERE inv.variant_id = pv.id
);

-- 3. Restore any 0-stock inventory to vault availability (10 units)
UPDATE inventory
SET quantity_on_hand = 10, updated_at = CURRENT_TIMESTAMP(6)
WHERE quantity_on_hand <= 0;

-- 4. Ensure every product has at least one primary product image record
INSERT INTO product_images (product_id, url, alt_text, display_order, is_primary, created_at)
SELECT
    p.id,
    '/images/watch-placeholder.svg',
    p.name,
    0,
    1,
    CURRENT_TIMESTAMP(6)
FROM products p
WHERE NOT EXISTS (
    SELECT 1 FROM product_images pi WHERE pi.product_id = p.id
);
