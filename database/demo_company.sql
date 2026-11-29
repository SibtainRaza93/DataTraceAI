-- ============================================================================
-- DataTrace AI - Target Demo Company Schema (ecommerce_db)
-- Target Engine : PostgreSQL 19.0 (compatible with PostgreSQL 15+)
-- Execution DB  : ecommerce_db (run as PostgreSQL admin / database owner)
-- Tooling       : pgAdmin 4 Query Tool or psql
-- Notes         : Fictional e-commerce database used purely for metadata
--                 discovery, lineage visualization, and impact simulation.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. customers
-- Root entity for customer orders.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.customers (
    customer_id     INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    customer_code   VARCHAR(20)  NOT NULL,
    first_name      VARCHAR(80)  NOT NULL,
    last_name       VARCHAR(80)  NOT NULL,
    email           VARCHAR(150) NOT NULL,
    phone           VARCHAR(25),
    city            VARCHAR(80)  NOT NULL,
    state           VARCHAR(80)  NOT NULL,
    country         VARCHAR(80)  NOT NULL DEFAULT 'India',
    account_status  VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE',
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_customers_code UNIQUE (customer_code),
    CONSTRAINT uq_customers_email UNIQUE (email),
    CONSTRAINT chk_customers_status CHECK (
        account_status IN ('ACTIVE', 'INACTIVE', 'SUSPENDED')
    )
);

-- ----------------------------------------------------------------------------
-- 2. categories
-- Product catalog categories, including an optional self-referencing hierarchy
-- (parent_category_id) that demonstrates cycle-safe lineage traversal.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.categories (
    category_id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    category_code       VARCHAR(20)  NOT NULL,
    category_name       VARCHAR(100) NOT NULL,
    description         TEXT,
    parent_category_id  INTEGER,
    is_active           BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_categories_code UNIQUE (category_code),
    CONSTRAINT uq_categories_name UNIQUE (category_name),
    CONSTRAINT fk_categories_parent
        FOREIGN KEY (parent_category_id)
        REFERENCES public.categories (category_id)
        ON DELETE SET NULL
);

-- ----------------------------------------------------------------------------
-- 3. products
-- Depends on categories (categories -> products).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.products (
    product_id      INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sku             VARCHAR(40)    NOT NULL,
    product_name    VARCHAR(150)   NOT NULL,
    category_id     INTEGER        NOT NULL,
    unit_price      NUMERIC(10,2)  NOT NULL,
    stock_quantity  INTEGER        NOT NULL DEFAULT 0,
    is_active       BOOLEAN        NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ    NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_products_sku UNIQUE (sku),
    CONSTRAINT fk_products_category
        FOREIGN KEY (category_id)
        REFERENCES public.categories (category_id)
        ON DELETE RESTRICT,
    CONSTRAINT chk_products_unit_price CHECK (unit_price > 0),
    CONSTRAINT chk_products_stock CHECK (stock_quantity >= 0)
);

-- ----------------------------------------------------------------------------
-- 4. orders
-- Depends on customers (customers -> orders).
-- Upstream to order_items, payments, and shipments.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.orders (
    order_id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_number      VARCHAR(30)    NOT NULL,
    customer_id       INTEGER        NOT NULL,
    order_status      VARCHAR(25)    NOT NULL DEFAULT 'PLACED',
    order_date        TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
    subtotal_amount   NUMERIC(12,2)  NOT NULL,
    tax_amount        NUMERIC(12,2)  NOT NULL DEFAULT 0,
    shipping_fee      NUMERIC(10,2)  NOT NULL DEFAULT 0,
    total_amount      NUMERIC(12,2)  NOT NULL,
    shipping_address  VARCHAR(255)   NOT NULL,

    CONSTRAINT uq_orders_number UNIQUE (order_number),
    CONSTRAINT fk_orders_customer
        FOREIGN KEY (customer_id)
        REFERENCES public.customers (customer_id)
        ON DELETE RESTRICT,
    CONSTRAINT chk_orders_status CHECK (
        order_status IN ('PLACED', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED')
    ),
    CONSTRAINT chk_orders_amounts_non_negative CHECK (
        subtotal_amount >= 0
        AND tax_amount >= 0
        AND shipping_fee >= 0
        AND total_amount >= 0
    ),
    CONSTRAINT chk_orders_total_consistent CHECK (
        total_amount = subtotal_amount + tax_amount + shipping_fee
    )
);

-- ----------------------------------------------------------------------------
-- 5. order_items
-- Junction/detail table creating multi-level paths:
--   customers -> orders -> order_items
--   categories -> products -> order_items
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.order_items (
    order_item_id  INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id       INTEGER        NOT NULL,
    product_id     INTEGER        NOT NULL,
    quantity       INTEGER        NOT NULL,
    unit_price     NUMERIC(10,2)  NOT NULL,
    line_total     NUMERIC(12,2)  NOT NULL,

    CONSTRAINT fk_order_items_order
        FOREIGN KEY (order_id)
        REFERENCES public.orders (order_id)
        ON DELETE CASCADE,
    CONSTRAINT fk_order_items_product
        FOREIGN KEY (product_id)
        REFERENCES public.products (product_id)
        ON DELETE RESTRICT,
    CONSTRAINT uq_order_items_order_product
        UNIQUE (order_id, product_id),
    CONSTRAINT chk_order_items_quantity CHECK (quantity > 0),
    CONSTRAINT chk_order_items_unit_price CHECK (unit_price > 0),
    CONSTRAINT chk_order_items_line_total CHECK (line_total = quantity * unit_price)
);

-- ----------------------------------------------------------------------------
-- 6. payments
-- Depends on orders (customers -> orders -> payments).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payments (
    payment_id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    payment_reference  VARCHAR(40)    NOT NULL,
    order_id           INTEGER        NOT NULL,
    payment_method     VARCHAR(25)    NOT NULL,
    payment_status     VARCHAR(20)    NOT NULL,
    amount             NUMERIC(12,2)  NOT NULL,
    paid_at            TIMESTAMPTZ,
    created_at         TIMESTAMPTZ    NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_payments_reference UNIQUE (payment_reference),
    CONSTRAINT fk_payments_order
        FOREIGN KEY (order_id)
        REFERENCES public.orders (order_id)
        ON DELETE RESTRICT,
    CONSTRAINT chk_payments_method CHECK (
        payment_method IN ('UPI', 'CREDIT_CARD', 'DEBIT_CARD', 'NET_BANKING', 'COD')
    ),
    CONSTRAINT chk_payments_status CHECK (
        payment_status IN ('PENDING', 'PAID', 'FAILED', 'REFUNDED')
    ),
    CONSTRAINT chk_payments_amount CHECK (amount > 0)
);

-- ----------------------------------------------------------------------------
-- 7. shipments
-- Depends on orders (customers -> orders -> shipments).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.shipments (
    shipment_id      INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tracking_number  VARCHAR(40)  NOT NULL,
    order_id         INTEGER      NOT NULL,
    carrier_name     VARCHAR(80)  NOT NULL,
    shipment_status  VARCHAR(25)  NOT NULL,
    shipped_at       TIMESTAMPTZ,
    delivered_at     TIMESTAMPTZ,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_shipments_tracking UNIQUE (tracking_number),
    CONSTRAINT fk_shipments_order
        FOREIGN KEY (order_id)
        REFERENCES public.orders (order_id)
        ON DELETE RESTRICT,
    CONSTRAINT chk_shipments_status CHECK (
        shipment_status IN (
            'PREPARING',
            'IN_TRANSIT',
            'OUT_FOR_DELIVERY',
            'DELIVERED',
            'RETURNED'
        )
    ),
    CONSTRAINT chk_shipments_dates CHECK (
        delivered_at IS NULL
        OR shipped_at IS NULL
        OR delivered_at >= shipped_at
    )
);

-- ----------------------------------------------------------------------------
-- Reporting View: order_fulfillment_summary
-- Demonstrates VIEW discovery and view dependency tracking via pg_depend.
-- Depends on: customers, orders, payments, shipments.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.order_fulfillment_summary AS
SELECT
    o.order_id,
    o.order_number,
    c.customer_id,
    c.first_name || ' ' || c.last_name AS customer_name,
    c.city AS customer_city,
    o.order_status,
    o.total_amount,
    p.payment_method,
    p.payment_status,
    s.carrier_name,
    s.shipment_status,
    o.order_date
FROM public.orders o
JOIN public.customers c
    ON c.customer_id = o.customer_id
LEFT JOIN public.payments p
    ON p.order_id = o.order_id
LEFT JOIN public.shipments s
    ON s.order_id = o.order_id;

-- ----------------------------------------------------------------------------
-- Supporting Indexes on Foreign Keys
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_categories_parent
    ON public.categories (parent_category_id);

CREATE INDEX IF NOT EXISTS idx_products_category
    ON public.products (category_id);

CREATE INDEX IF NOT EXISTS idx_orders_customer
    ON public.orders (customer_id);

CREATE INDEX IF NOT EXISTS idx_order_items_order
    ON public.order_items (order_id);

CREATE INDEX IF NOT EXISTS idx_order_items_product
    ON public.order_items (product_id);

CREATE INDEX IF NOT EXISTS idx_payments_order
    ON public.payments (order_id);

CREATE INDEX IF NOT EXISTS idx_shipments_order
    ON public.shipments (order_id);

COMMIT;
