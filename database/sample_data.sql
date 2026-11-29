-- ============================================================================
-- DataTrace AI - Fictional Sample Data (ecommerce_db)
-- Target Engine : PostgreSQL 19.0 (compatible with PostgreSQL 15+)
-- Execution DB  : ecommerce_db (run as PostgreSQL admin / database owner)
-- Tooling       : pgAdmin 4 Query Tool or psql
--
-- Record counts:
--   - 10 customers
--   -  5 categories (2 root + 3 subcategories)
--   - 15 products
--   - 20 orders
--   - 40 order_items (exactly 2 items per order; totals match order subtotals)
--   - 20 payments (1 per order; amounts match order total_amount)
--   - 16 shipments (for confirmed, shipped, and delivered orders)
--
-- Idempotency & Limitations:
--   - Uses ON CONFLICT DO NOTHING on unique business keys (customer_code,
--     category_code, sku, order_number, (order_id, product_id),
--     payment_reference, tracking_number) so re-running the script is safe
--     and will not insert duplicate rows or fail on unique constraints.
--   - Limitation: Existing rows are preserved as-is rather than overwritten;
--     if you manually modified a seeded row, re-running this script will not
--     reset that row. Also, PostgreSQL identity sequences may still increment
--     when an INSERT hits ON CONFLICT DO NOTHING.
--   - All names, emails, phone numbers, and addresses are strictly fictional.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Customers (10 fictional records)
-- ----------------------------------------------------------------------------
INSERT INTO public.customers (
    customer_code, first_name, last_name, email, phone, city, state, country, account_status
)
VALUES
    ('CUST-1001', 'Aarav',   'Mehta',    'aarav.mehta@example.com',    '+91-90000-00101', 'Pune',       'Maharashtra', 'India', 'ACTIVE'),
    ('CUST-1002', 'Diya',    'Kulkarni', 'diya.kulkarni@example.com',  '+91-90000-00102', 'Bengaluru',  'Karnataka',   'India', 'ACTIVE'),
    ('CUST-1003', 'Rohan',   'Nair',     'rohan.nair@example.com',     '+91-90000-00103', 'Kochi',      'Kerala',      'India', 'ACTIVE'),
    ('CUST-1004', 'Sneha',   'Iyer',     'sneha.iyer@example.com',     '+91-90000-00104', 'Chennai',    'Tamil Nadu',  'India', 'ACTIVE'),
    ('CUST-1005', 'Kabir',   'Verma',    'kabir.verma@example.com',    '+91-90000-00105', 'Jaipur',     'Rajasthan',   'India', 'ACTIVE'),
    ('CUST-1006', 'Meera',   'Desai',    'meera.desai@example.com',    '+91-90000-00106', 'Ahmedabad',  'Gujarat',     'India', 'ACTIVE'),
    ('CUST-1007', 'Vikram',  'Rao',      'vikram.rao@example.com',     '+91-90000-00107', 'Hyderabad',  'Telangana',   'India', 'ACTIVE'),
    ('CUST-1008', 'Ananya',  'Sen',      'ananya.sen@example.com',     '+91-90000-00108', 'Kolkata',    'West Bengal', 'India', 'ACTIVE'),
    ('CUST-1009', 'Siddharth', 'Joshi',  'siddharth.joshi@example.com','+91-90000-00109', 'Nagpur',     'Maharashtra', 'India', 'INACTIVE'),
    ('CUST-1010', 'Neha',    'Kapoor',   'neha.kapoor@example.com',    '+91-90000-00110', 'Chandigarh', 'Punjab',      'India', 'ACTIVE')
ON CONFLICT (customer_code) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 2. Categories (5 records: 2 top-level + 3 subcategories)
-- ----------------------------------------------------------------------------
INSERT INTO public.categories (
    category_code, category_name, description, parent_category_id, is_active
)
VALUES
    ('CAT-ELEC', 'Electronics',      'Consumer electronics and computing devices', NULL, TRUE),
    ('CAT-HOME', 'Home & Living',    'Everyday home, kitchen, and desk essentials', NULL, TRUE)
ON CONFLICT (category_code) DO NOTHING;

INSERT INTO public.categories (
    category_code, category_name, description, parent_category_id, is_active
)
VALUES
    (
        'CAT-AUDIO',
        'Audio & Wearables',
        'Headphones, speakers, and smartwatches',
        (SELECT category_id FROM public.categories WHERE category_code = 'CAT-ELEC'),
        TRUE
    ),
    (
        'CAT-COMP',
        'Computer Accessories',
        'Keyboards, mice, hubs, and laptop stands',
        (SELECT category_id FROM public.categories WHERE category_code = 'CAT-ELEC'),
        TRUE
    ),
    (
        'CAT-KITCH',
        'Kitchen Appliances',
        'Smart kettles, coffee makers, and blenders',
        (SELECT category_id FROM public.categories WHERE category_code = 'CAT-HOME'),
        TRUE
    )
ON CONFLICT (category_code) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 3. Products (15 records across all 5 categories)
-- ----------------------------------------------------------------------------
INSERT INTO public.products (
    sku, product_name, category_id, unit_price, stock_quantity, is_active
)
VALUES
    ('SKU-101', 'NovaBook Air 14 Laptop',          (SELECT category_id FROM public.categories WHERE category_code = 'CAT-ELEC'),  55000.00, 18, TRUE),
    ('SKU-102', 'PixelView 27 4K Monitor',         (SELECT category_id FROM public.categories WHERE category_code = 'CAT-ELEC'),  22000.00, 24, TRUE),
    ('SKU-103', 'VoltCharge 65W GaN Adapter',      (SELECT category_id FROM public.categories WHERE category_code = 'CAT-ELEC'),   1800.00, 90, TRUE),
    ('SKU-104', 'AeroPods Pro Wireless Earbuds',   (SELECT category_id FROM public.categories WHERE category_code = 'CAT-AUDIO'),  4500.00, 65, TRUE),
    ('SKU-105', 'PulseFit Smart Watch S2',         (SELECT category_id FROM public.categories WHERE category_code = 'CAT-AUDIO'),  6000.00, 42, TRUE),
    ('SKU-106', 'BassCore Portable Speaker',       (SELECT category_id FROM public.categories WHERE category_code = 'CAT-AUDIO'),  3200.00, 50, TRUE),
    ('SKU-107', 'KeyCraft Mechanical Keyboard',    (SELECT category_id FROM public.categories WHERE category_code = 'CAT-COMP'),   3500.00, 40, TRUE),
    ('SKU-108', 'SwiftGlide Ergonomic Mouse',      (SELECT category_id FROM public.categories WHERE category_code = 'CAT-COMP'),   1200.00, 85, TRUE),
    ('SKU-109', 'DockPro 7-in-1 USB-C Hub',        (SELECT category_id FROM public.categories WHERE category_code = 'CAT-COMP'),   2400.00, 60, TRUE),
    ('SKU-110', 'ErgoRise Aluminum Laptop Stand',  (SELECT category_id FROM public.categories WHERE category_code = 'CAT-COMP'),   1500.00, 70, TRUE),
    ('SKU-111', 'LumiDesk LED Study Lamp',         (SELECT category_id FROM public.categories WHERE category_code = 'CAT-HOME'),   1400.00, 55, TRUE),
    ('SKU-112', 'PureAir Mini Desk Purifier',      (SELECT category_id FROM public.categories WHERE category_code = 'CAT-HOME'),   4800.00, 30, TRUE),
    ('SKU-113', 'BrewMaster Electric Kettle',      (SELECT category_id FROM public.categories WHERE category_code = 'CAT-KITCH'),  1600.00, 48, TRUE),
    ('SKU-114', 'RoastCraft Drip Coffee Maker',    (SELECT category_id FROM public.categories WHERE category_code = 'CAT-KITCH'),  3800.00, 25, TRUE),
    ('SKU-115', 'BlendSwift Compact Mixer',        (SELECT category_id FROM public.categories WHERE category_code = 'CAT-KITCH'),  2600.00, 35, TRUE)
ON CONFLICT (sku) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 4. Orders (20 records)
-- Every total_amount = subtotal_amount + tax_amount + shipping_fee,
-- and subtotal_amount equals the exact sum of its order_items.line_total.
-- ----------------------------------------------------------------------------
INSERT INTO public.orders (
    order_number, customer_id, order_status, order_date,
    subtotal_amount, tax_amount, shipping_fee, total_amount, shipping_address
)
VALUES
    ('ORD-2026-0001', (SELECT customer_id FROM public.customers WHERE customer_code = 'CUST-1001'), 'DELIVERED', '2026-10-01 10:15:00+05:30', 58500.00, 5850.00,   0.00, 64350.00, '12 MG Road, Pune, Maharashtra'),
    ('ORD-2026-0002', (SELECT customer_id FROM public.customers WHERE customer_code = 'CUST-1002'), 'DELIVERED', '2026-10-02 14:20:00+05:30',  6900.00,  690.00, 100.00,  7690.00, '45 Indiranagar, Bengaluru, Karnataka'),
    ('ORD-2026-0003', (SELECT customer_id FROM public.customers WHERE customer_code = 'CUST-1003'), 'DELIVERED', '2026-10-03 11:05:00+05:30', 25600.00, 2560.00,   0.00, 28160.00, '8 Marine Drive, Kochi, Kerala'),
    ('ORD-2026-0004', (SELECT customer_id FROM public.customers WHERE customer_code = 'CUST-1004'), 'DELIVERED', '2026-10-05 16:40:00+05:30',  7600.00,  760.00, 100.00,  8460.00, '21 Adyar Main Rd, Chennai, Tamil Nadu'),
    ('ORD-2026-0005', (SELECT customer_id FROM public.customers WHERE customer_code = 'CUST-1005'), 'DELIVERED', '2026-10-06 09:30:00+05:30',  5400.00,  540.00, 100.00,  6040.00, '33 MI Road, Jaipur, Rajasthan'),
    ('ORD-2026-0006', (SELECT customer_id FROM public.customers WHERE customer_code = 'CUST-1006'), 'DELIVERED', '2026-10-08 18:10:00+05:30',  6400.00,  640.00, 100.00,  7140.00, '19 CG Road, Ahmedabad, Gujarat'),
    ('ORD-2026-0007', (SELECT customer_id FROM public.customers WHERE customer_code = 'CUST-1007'), 'DELIVERED', '2026-10-10 12:00:00+05:30', 56200.00, 5620.00,   0.00, 61820.00, '77 Jubilee Hills, Hyderabad, Telangana'),
    ('ORD-2026-0008', (SELECT customer_id FROM public.customers WHERE customer_code = 'CUST-1008'), 'DELIVERED', '2026-10-12 15:45:00+05:30',  6200.00,  620.00, 100.00,  6920.00, '14 Park Street, Kolkata, West Bengal'),
    ('ORD-2026-0009', (SELECT customer_id FROM public.customers WHERE customer_code = 'CUST-1001'), 'DELIVERED', '2026-10-14 13:15:00+05:30',  3900.00,  390.00, 100.00,  4390.00, '12 MG Road, Pune, Maharashtra'),
    ('ORD-2026-0010', (SELECT customer_id FROM public.customers WHERE customer_code = 'CUST-1010'), 'DELIVERED', '2026-10-15 17:30:00+05:30',  9200.00,  920.00,   0.00, 10120.00, '5 Sector 17, Chandigarh, Punjab'),
    ('ORD-2026-0011', (SELECT customer_id FROM public.customers WHERE customer_code = 'CUST-1002'), 'SHIPPED',   '2026-10-18 10:00:00+05:30', 23800.00, 2380.00,   0.00, 26180.00, '45 Indiranagar, Bengaluru, Karnataka'),
    ('ORD-2026-0012', (SELECT customer_id FROM public.customers WHERE customer_code = 'CUST-1003'), 'SHIPPED',   '2026-10-19 11:25:00+05:30',  6800.00,  680.00, 100.00,  7580.00, '8 Marine Drive, Kochi, Kerala'),
    ('ORD-2026-0013', (SELECT customer_id FROM public.customers WHERE customer_code = 'CUST-1004'), 'SHIPPED',   '2026-10-20 14:50:00+05:30',  5100.00,  510.00, 100.00,  5710.00, '21 Adyar Main Rd, Chennai, Tamil Nadu'),
    ('ORD-2026-0014', (SELECT customer_id FROM public.customers WHERE customer_code = 'CUST-1005'), 'CONFIRMED', '2026-10-21 09:40:00+05:30', 10500.00, 1050.00,   0.00, 11550.00, '33 MI Road, Jaipur, Rajasthan'),
    ('ORD-2026-0015', (SELECT customer_id FROM public.customers WHERE customer_code = 'CUST-1006'), 'CONFIRMED', '2026-10-22 16:05:00+05:30',  7200.00,  720.00, 100.00,  8020.00, '19 CG Road, Ahmedabad, Gujarat'),
    ('ORD-2026-0016', (SELECT customer_id FROM public.customers WHERE customer_code = 'CUST-1007'), 'CONFIRMED', '2026-10-23 19:20:00+05:30',  5000.00,  500.00, 100.00,  5600.00, '77 Jubilee Hills, Hyderabad, Telangana'),
    ('ORD-2026-0017', (SELECT customer_id FROM public.customers WHERE customer_code = 'CUST-1008'), 'PLACED',    '2026-10-24 10:30:00+05:30',  6300.00,  630.00, 100.00,  7030.00, '14 Park Street, Kolkata, West Bengal'),
    ('ORD-2026-0018', (SELECT customer_id FROM public.customers WHERE customer_code = 'CUST-1010'), 'PLACED',    '2026-10-25 12:15:00+05:30',  4000.00,  400.00, 100.00,  4500.00, '5 Sector 17, Chandigarh, Punjab'),
    ('ORD-2026-0019', (SELECT customer_id FROM public.customers WHERE customer_code = 'CUST-1009'), 'CANCELLED', '2026-10-04 08:45:00+05:30',  7200.00,  720.00,   0.00,  7920.00, '90 Civil Lines, Nagpur, Maharashtra'),
    ('ORD-2026-0020', (SELECT customer_id FROM public.customers WHERE customer_code = 'CUST-1001'), 'CANCELLED', '2026-10-16 20:00:00+05:30',  4600.00,  460.00, 100.00,  5160.00, '12 MG Road, Pune, Maharashtra')
ON CONFLICT (order_number) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 5. Order Items (40 records: 2 line items per order)
-- ----------------------------------------------------------------------------
INSERT INTO public.order_items (
    order_id, product_id, quantity, unit_price, line_total
)
VALUES
    -- ORD-2026-0001: 55000 + 3500 = 58500
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0001'), (SELECT product_id FROM public.products WHERE sku = 'SKU-101'), 1, 55000.00, 55000.00),
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0001'), (SELECT product_id FROM public.products WHERE sku = 'SKU-107'), 1,  3500.00,  3500.00),
    -- ORD-2026-0002: 4500 + 2400 = 6900
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0002'), (SELECT product_id FROM public.products WHERE sku = 'SKU-104'), 1,  4500.00,  4500.00),
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0002'), (SELECT product_id FROM public.products WHERE sku = 'SKU-109'), 1,  2400.00,  2400.00),
    -- ORD-2026-0003: 22000 + 3600 = 25600
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0003'), (SELECT product_id FROM public.products WHERE sku = 'SKU-102'), 1, 22000.00, 22000.00),
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0003'), (SELECT product_id FROM public.products WHERE sku = 'SKU-103'), 2,  1800.00,  3600.00),
    -- ORD-2026-0004: 6000 + 1600 = 7600
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0004'), (SELECT product_id FROM public.products WHERE sku = 'SKU-105'), 1,  6000.00,  6000.00),
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0004'), (SELECT product_id FROM public.products WHERE sku = 'SKU-113'), 1,  1600.00,  1600.00),
    -- ORD-2026-0005: 3800 + 1600 = 5400
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0005'), (SELECT product_id FROM public.products WHERE sku = 'SKU-114'), 1,  3800.00,  3800.00),
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0005'), (SELECT product_id FROM public.products WHERE sku = 'SKU-113'), 1,  1600.00,  1600.00),
    -- ORD-2026-0006: 4800 + 1600 = 6400
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0006'), (SELECT product_id FROM public.products WHERE sku = 'SKU-112'), 1,  4800.00,  4800.00),
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0006'), (SELECT product_id FROM public.products WHERE sku = 'SKU-113'), 1,  1600.00,  1600.00),
    -- ORD-2026-0007: 55000 + 1200 = 56200
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0007'), (SELECT product_id FROM public.products WHERE sku = 'SKU-101'), 1, 55000.00, 55000.00),
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0007'), (SELECT product_id FROM public.products WHERE sku = 'SKU-108'), 1,  1200.00,  1200.00),
    -- ORD-2026-0008: 3200 + 3000 = 6200
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0008'), (SELECT product_id FROM public.products WHERE sku = 'SKU-106'), 1,  3200.00,  3200.00),
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0008'), (SELECT product_id FROM public.products WHERE sku = 'SKU-110'), 2,  1500.00,  3000.00),
    -- ORD-2026-0009: 2400 + 1500 = 3900
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0009'), (SELECT product_id FROM public.products WHERE sku = 'SKU-109'), 1,  2400.00,  2400.00),
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0009'), (SELECT product_id FROM public.products WHERE sku = 'SKU-110'), 1,  1500.00,  1500.00),
    -- ORD-2026-0010: 6000 + 3200 = 9200
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0010'), (SELECT product_id FROM public.products WHERE sku = 'SKU-105'), 1,  6000.00,  6000.00),
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0010'), (SELECT product_id FROM public.products WHERE sku = 'SKU-106'), 1,  3200.00,  3200.00),
    -- ORD-2026-0011: 22000 + 1800 = 23800
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0011'), (SELECT product_id FROM public.products WHERE sku = 'SKU-102'), 1, 22000.00, 22000.00),
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0011'), (SELECT product_id FROM public.products WHERE sku = 'SKU-103'), 1,  1800.00,  1800.00),
    -- ORD-2026-0012: 2600 + 4200 = 6800
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0012'), (SELECT product_id FROM public.products WHERE sku = 'SKU-115'), 1,  2600.00,  2600.00),
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0012'), (SELECT product_id FROM public.products WHERE sku = 'SKU-111'), 3,  1400.00,  4200.00),
    -- ORD-2026-0013: 3500 + 1600 = 5100
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0013'), (SELECT product_id FROM public.products WHERE sku = 'SKU-107'), 1,  3500.00,  3500.00),
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0013'), (SELECT product_id FROM public.products WHERE sku = 'SKU-113'), 1,  1600.00,  1600.00),
    -- ORD-2026-0014: 9000 + 1500 = 10500
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0014'), (SELECT product_id FROM public.products WHERE sku = 'SKU-104'), 2,  4500.00,  9000.00),
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0014'), (SELECT product_id FROM public.products WHERE sku = 'SKU-110'), 1,  1500.00,  1500.00),
    -- ORD-2026-0015: 4800 + 2400 = 7200
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0015'), (SELECT product_id FROM public.products WHERE sku = 'SKU-112'), 1,  4800.00,  4800.00),
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0015'), (SELECT product_id FROM public.products WHERE sku = 'SKU-109'), 1,  2400.00,  2400.00),
    -- ORD-2026-0016: 3800 + 1200 = 5000
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0016'), (SELECT product_id FROM public.products WHERE sku = 'SKU-114'), 1,  3800.00,  3800.00),
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0016'), (SELECT product_id FROM public.products WHERE sku = 'SKU-108'), 1,  1200.00,  1200.00),
    -- ORD-2026-0017: 3500 + 2800 = 6300
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0017'), (SELECT product_id FROM public.products WHERE sku = 'SKU-107'), 1,  3500.00,  3500.00),
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0017'), (SELECT product_id FROM public.products WHERE sku = 'SKU-111'), 2,  1400.00,  2800.00),
    -- ORD-2026-0018: 2600 + 1400 = 4000
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0018'), (SELECT product_id FROM public.products WHERE sku = 'SKU-115'), 1,  2600.00,  2600.00),
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0018'), (SELECT product_id FROM public.products WHERE sku = 'SKU-111'), 1,  1400.00,  1400.00),
    -- ORD-2026-0019: 6000 + 1200 = 7200
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0019'), (SELECT product_id FROM public.products WHERE sku = 'SKU-105'), 1,  6000.00,  6000.00),
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0019'), (SELECT product_id FROM public.products WHERE sku = 'SKU-108'), 1,  1200.00,  1200.00),
    -- ORD-2026-0020: 3200 + 1400 = 4600
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0020'), (SELECT product_id FROM public.products WHERE sku = 'SKU-106'), 1,  3200.00,  3200.00),
    ((SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0020'), (SELECT product_id FROM public.products WHERE sku = 'SKU-111'), 1,  1400.00,  1400.00)
ON CONFLICT (order_id, product_id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 6. Payments (20 records: 1 per order, matching orders.total_amount)
-- ----------------------------------------------------------------------------
INSERT INTO public.payments (
    payment_reference, order_id, payment_method, payment_status, amount, paid_at
)
VALUES
    ('PAY-2026-0001', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0001'), 'CREDIT_CARD', 'PAID',     64350.00, '2026-10-01 10:16:00+05:30'),
    ('PAY-2026-0002', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0002'), 'UPI',         'PAID',      7690.00, '2026-10-02 14:21:00+05:30'),
    ('PAY-2026-0003', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0003'), 'NET_BANKING', 'PAID',     28160.00, '2026-10-03 11:07:00+05:30'),
    ('PAY-2026-0004', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0004'), 'UPI',         'PAID',      8460.00, '2026-10-05 16:42:00+05:30'),
    ('PAY-2026-0005', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0005'), 'DEBIT_CARD',  'PAID',      6040.00, '2026-10-06 09:32:00+05:30'),
    ('PAY-2026-0006', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0006'), 'UPI',         'PAID',      7140.00, '2026-10-08 18:12:00+05:30'),
    ('PAY-2026-0007', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0007'), 'CREDIT_CARD', 'PAID',     61820.00, '2026-10-10 12:02:00+05:30'),
    ('PAY-2026-0008', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0008'), 'COD',         'PAID',      6920.00, '2026-10-16 14:00:00+05:30'),
    ('PAY-2026-0009', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0009'), 'UPI',         'PAID',      4390.00, '2026-10-14 13:16:00+05:30'),
    ('PAY-2026-0010', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0010'), 'DEBIT_CARD',  'PAID',     10120.00, '2026-10-15 17:32:00+05:30'),
    ('PAY-2026-0011', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0011'), 'CREDIT_CARD', 'PAID',     26180.00, '2026-10-18 10:02:00+05:30'),
    ('PAY-2026-0012', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0012'), 'UPI',         'PAID',      7580.00, '2026-10-19 11:27:00+05:30'),
    ('PAY-2026-0013', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0013'), 'NET_BANKING', 'PAID',      5710.00, '2026-10-20 14:52:00+05:30'),
    ('PAY-2026-0014', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0014'), 'UPI',         'PAID',     11550.00, '2026-10-21 09:42:00+05:30'),
    ('PAY-2026-0015', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0015'), 'DEBIT_CARD',  'PAID',      8020.00, '2026-10-22 16:07:00+05:30'),
    ('PAY-2026-0016', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0016'), 'UPI',         'PAID',      5600.00, '2026-10-23 19:22:00+05:30'),
    ('PAY-2026-0017', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0017'), 'COD',         'PENDING',   7030.00, NULL),
    ('PAY-2026-0018', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0018'), 'UPI',         'PENDING',   4500.00, NULL),
    ('PAY-2026-0019', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0019'), 'CREDIT_CARD', 'REFUNDED',  7920.00, '2026-10-04 08:47:00+05:30'),
    ('PAY-2026-0020', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0020'), 'UPI',         'FAILED',    5160.00, NULL)
ON CONFLICT (payment_reference) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 7. Shipments (16 records for DELIVERED, SHIPPED, and CONFIRMED orders)
-- ----------------------------------------------------------------------------
INSERT INTO public.shipments (
    tracking_number, order_id, carrier_name, shipment_status, shipped_at, delivered_at
)
VALUES
    ('TRK-IN-0001', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0001'), 'BlueDart Express', 'DELIVERED', '2026-10-01 18:00:00+05:30', '2026-10-04 11:30:00+05:30'),
    ('TRK-IN-0002', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0002'), 'Delhivery',        'DELIVERED', '2026-10-03 09:00:00+05:30', '2026-10-06 15:10:00+05:30'),
    ('TRK-IN-0003', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0003'), 'BlueDart Express', 'DELIVERED', '2026-10-04 10:30:00+05:30', '2026-10-07 13:45:00+05:30'),
    ('TRK-IN-0004', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0004'), 'DTDC Courier',     'DELIVERED', '2026-10-06 11:00:00+05:30', '2026-10-09 16:20:00+05:30'),
    ('TRK-IN-0005', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0005'), 'Delhivery',        'DELIVERED', '2026-10-07 09:45:00+05:30', '2026-10-10 12:15:00+05:30'),
    ('TRK-IN-0006', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0006'), 'Ecom Express',     'DELIVERED', '2026-10-09 10:15:00+05:30', '2026-10-12 17:00:00+05:30'),
    ('TRK-IN-0007', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0007'), 'BlueDart Express', 'DELIVERED', '2026-10-10 19:00:00+05:30', '2026-10-13 10:40:00+05:30'),
    ('TRK-IN-0008', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0008'), 'DTDC Courier',     'DELIVERED', '2026-10-13 08:30:00+05:30', '2026-10-16 14:00:00+05:30'),
    ('TRK-IN-0009', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0009'), 'Delhivery',        'DELIVERED', '2026-10-15 09:00:00+05:30', '2026-10-17 18:10:00+05:30'),
    ('TRK-IN-0010', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0010'), 'Ecom Express',     'DELIVERED', '2026-10-16 11:20:00+05:30', '2026-10-19 13:25:00+05:30'),
    ('TRK-IN-0011', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0011'), 'BlueDart Express', 'IN_TRANSIT',       '2026-10-19 08:00:00+05:30', NULL),
    ('TRK-IN-0012', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0012'), 'Delhivery',        'OUT_FOR_DELIVERY', '2026-10-20 09:15:00+05:30', NULL),
    ('TRK-IN-0013', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0013'), 'Ecom Express',     'IN_TRANSIT',       '2026-10-21 10:30:00+05:30', NULL),
    ('TRK-IN-0014', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0014'), 'BlueDart Express', 'PREPARING',        NULL, NULL),
    ('TRK-IN-0015', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0015'), 'Delhivery',        'PREPARING',        NULL, NULL),
    ('TRK-IN-0016', (SELECT order_id FROM public.orders WHERE order_number = 'ORD-2026-0016'), 'DTDC Courier',     'PREPARING',        NULL, NULL)
ON CONFLICT (tracking_number) DO NOTHING;

COMMIT;
