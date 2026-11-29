import type { SchemaInspectionData } from '../types/api';

/**
 * Centralized mock catalog dataset derived from DATABASE_SPEC.md (demo_company schema).
 * Shared across Schema Discovery and Dashboard aggregates so counts remain consistent:
 * - 5 tables (31 columns) + 2 views (14 columns) = 7 assets, 45 columns
 * - 4 foreign keys + 5 view dependencies = 9 dependencies
 */
export const MOCK_DEMO_COMPANY_SCHEMA: SchemaInspectionData = {
  schema_name: 'demo_company',
  tables: [
    {
      asset_name: 'customers',
      asset_type: 'TABLE',
      column_count: 7,
      columns: [
        { column_name: 'customer_id', data_type: 'integer', is_nullable: false, is_primary_key: true, is_foreign_key: false, ordinal_position: 1 },
        { column_name: 'full_name', data_type: 'varchar(120)', is_nullable: false, is_primary_key: false, is_foreign_key: false, ordinal_position: 2 },
        { column_name: 'email', data_type: 'varchar(150)', is_nullable: false, is_primary_key: false, is_foreign_key: false, ordinal_position: 3 },
        { column_name: 'phone', data_type: 'varchar(30)', is_nullable: true, is_primary_key: false, is_foreign_key: false, ordinal_position: 4 },
        { column_name: 'city', data_type: 'varchar(80)', is_nullable: false, is_primary_key: false, is_foreign_key: false, ordinal_position: 5 },
        { column_name: 'status', data_type: 'varchar(20)', is_nullable: false, is_primary_key: false, is_foreign_key: false, ordinal_position: 6 },
        { column_name: 'created_at', data_type: 'timestamptz', is_nullable: false, is_primary_key: false, is_foreign_key: false, ordinal_position: 7 },
      ],
    },
    {
      asset_name: 'products',
      asset_type: 'TABLE',
      column_count: 8,
      columns: [
        { column_name: 'product_id', data_type: 'integer', is_nullable: false, is_primary_key: true, is_foreign_key: false, ordinal_position: 1 },
        { column_name: 'sku', data_type: 'varchar(50)', is_nullable: false, is_primary_key: false, is_foreign_key: false, ordinal_position: 2 },
        { column_name: 'product_name', data_type: 'varchar(150)', is_nullable: false, is_primary_key: false, is_foreign_key: false, ordinal_position: 3 },
        { column_name: 'category', data_type: 'varchar(80)', is_nullable: false, is_primary_key: false, is_foreign_key: false, ordinal_position: 4 },
        { column_name: 'unit_price', data_type: 'numeric(10,2)', is_nullable: false, is_primary_key: false, is_foreign_key: false, ordinal_position: 5 },
        { column_name: 'stock_quantity', data_type: 'integer', is_nullable: false, is_primary_key: false, is_foreign_key: false, ordinal_position: 6 },
        { column_name: 'is_active', data_type: 'boolean', is_nullable: false, is_primary_key: false, is_foreign_key: false, ordinal_position: 7 },
        { column_name: 'created_at', data_type: 'timestamptz', is_nullable: false, is_primary_key: false, is_foreign_key: false, ordinal_position: 8 },
      ],
    },
    {
      asset_name: 'orders',
      asset_type: 'TABLE',
      column_count: 5,
      columns: [
        { column_name: 'order_id', data_type: 'integer', is_nullable: false, is_primary_key: true, is_foreign_key: false, ordinal_position: 1 },
        { column_name: 'customer_id', data_type: 'integer', is_nullable: false, is_primary_key: false, is_foreign_key: true, ordinal_position: 2 },
        { column_name: 'order_date', data_type: 'timestamptz', is_nullable: false, is_primary_key: false, is_foreign_key: false, ordinal_position: 3 },
        { column_name: 'order_status', data_type: 'varchar(20)', is_nullable: false, is_primary_key: false, is_foreign_key: false, ordinal_position: 4 },
        { column_name: 'total_amount', data_type: 'numeric(12,2)', is_nullable: false, is_primary_key: false, is_foreign_key: false, ordinal_position: 5 },
      ],
    },
    {
      asset_name: 'order_items',
      asset_type: 'TABLE',
      column_count: 5,
      columns: [
        { column_name: 'order_item_id', data_type: 'integer', is_nullable: false, is_primary_key: true, is_foreign_key: false, ordinal_position: 1 },
        { column_name: 'order_id', data_type: 'integer', is_nullable: false, is_primary_key: false, is_foreign_key: true, ordinal_position: 2 },
        { column_name: 'product_id', data_type: 'integer', is_nullable: false, is_primary_key: false, is_foreign_key: true, ordinal_position: 3 },
        { column_name: 'quantity', data_type: 'integer', is_nullable: false, is_primary_key: false, is_foreign_key: false, ordinal_position: 4 },
        { column_name: 'unit_price', data_type: 'numeric(10,2)', is_nullable: false, is_primary_key: false, is_foreign_key: false, ordinal_position: 5 },
      ],
    },
    {
      asset_name: 'payments',
      asset_type: 'TABLE',
      column_count: 6,
      columns: [
        { column_name: 'payment_id', data_type: 'integer', is_nullable: false, is_primary_key: true, is_foreign_key: false, ordinal_position: 1 },
        { column_name: 'order_id', data_type: 'integer', is_nullable: false, is_primary_key: false, is_foreign_key: true, ordinal_position: 2 },
        { column_name: 'payment_date', data_type: 'timestamptz', is_nullable: false, is_primary_key: false, is_foreign_key: false, ordinal_position: 3 },
        { column_name: 'payment_method', data_type: 'varchar(30)', is_nullable: false, is_primary_key: false, is_foreign_key: false, ordinal_position: 4 },
        { column_name: 'amount', data_type: 'numeric(12,2)', is_nullable: false, is_primary_key: false, is_foreign_key: false, ordinal_position: 5 },
        { column_name: 'payment_status', data_type: 'varchar(20)', is_nullable: false, is_primary_key: false, is_foreign_key: false, ordinal_position: 6 },
      ],
    },
  ],
  views: [
    {
      asset_name: 'order_summary',
      asset_type: 'VIEW',
      column_count: 9,
      columns: [
        { column_name: 'order_id', data_type: 'integer', is_nullable: true, is_primary_key: false, is_foreign_key: false, ordinal_position: 1 },
        { column_name: 'order_date', data_type: 'timestamptz', is_nullable: true, is_primary_key: false, is_foreign_key: false, ordinal_position: 2 },
        { column_name: 'order_status', data_type: 'varchar(20)', is_nullable: true, is_primary_key: false, is_foreign_key: false, ordinal_position: 3 },
        { column_name: 'customer_id', data_type: 'integer', is_nullable: true, is_primary_key: false, is_foreign_key: false, ordinal_position: 4 },
        { column_name: 'customer_name', data_type: 'varchar(120)', is_nullable: true, is_primary_key: false, is_foreign_key: false, ordinal_position: 5 },
        { column_name: 'customer_city', data_type: 'varchar(80)', is_nullable: true, is_primary_key: false, is_foreign_key: false, ordinal_position: 6 },
        { column_name: 'item_count', data_type: 'bigint', is_nullable: true, is_primary_key: false, is_foreign_key: false, ordinal_position: 7 },
        { column_name: 'computed_subtotal', data_type: 'numeric', is_nullable: true, is_primary_key: false, is_foreign_key: false, ordinal_position: 8 },
        { column_name: 'payment_status', data_type: 'varchar(20)', is_nullable: true, is_primary_key: false, is_foreign_key: false, ordinal_position: 9 },
      ],
    },
    {
      asset_name: 'sales_report',
      asset_type: 'VIEW',
      column_count: 5,
      columns: [
        { column_name: 'customer_city', data_type: 'varchar(80)', is_nullable: true, is_primary_key: false, is_foreign_key: false, ordinal_position: 1 },
        { column_name: 'sales_month', data_type: 'timestamptz', is_nullable: true, is_primary_key: false, is_foreign_key: false, ordinal_position: 2 },
        { column_name: 'total_orders', data_type: 'bigint', is_nullable: true, is_primary_key: false, is_foreign_key: false, ordinal_position: 3 },
        { column_name: 'paid_orders', data_type: 'bigint', is_nullable: true, is_primary_key: false, is_foreign_key: false, ordinal_position: 4 },
        { column_name: 'total_revenue', data_type: 'numeric', is_nullable: true, is_primary_key: false, is_foreign_key: false, ordinal_position: 5 },
      ],
    },
  ],
  foreign_keys: [
    {
      constraint_name: 'orders_customer_id_fkey',
      source_table: 'customers',
      source_column: 'customer_id',
      target_table: 'orders',
      target_column: 'customer_id',
    },
    {
      constraint_name: 'order_items_order_id_fkey',
      source_table: 'orders',
      source_column: 'order_id',
      target_table: 'order_items',
      target_column: 'order_id',
    },
    {
      constraint_name: 'order_items_product_id_fkey',
      source_table: 'products',
      source_column: 'product_id',
      target_table: 'order_items',
      target_column: 'product_id',
    },
    {
      constraint_name: 'payments_order_id_fkey',
      source_table: 'orders',
      source_column: 'order_id',
      target_table: 'payments',
      target_column: 'order_id',
    },
  ],
  view_dependencies: [
    { source_asset: 'customers', target_view: 'order_summary' },
    { source_asset: 'orders', target_view: 'order_summary' },
    { source_asset: 'order_items', target_view: 'order_summary' },
    { source_asset: 'payments', target_view: 'order_summary' },
    { source_asset: 'order_summary', target_view: 'sales_report' },
  ],
};

export const MOCK_PUBLIC_EMPTY_SCHEMA: SchemaInspectionData = {
  schema_name: 'public',
  tables: [],
  views: [],
  foreign_keys: [],
  view_dependencies: [],
};

export const AVAILABLE_DEMO_SCHEMAS = ['demo_company', 'public'] as const;
