-- Amma's Restaurant | Run once in the new Supabase project's SQL Editor.
-- Empty structure only. Requires Supabase auth.users. Existing table names cause rollback.
-- RLS is enabled without policies. Configure app access separately before use.
-- Store and receipt names updated, tea tagline cleared.
BEGIN;
SET LOCAL search_path = public, pg_catalog;

CREATE TABLE public."category" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL,
    "name" text NOT NULL,
    "description" text,
    "created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    "updated_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    "image" text
);
ALTER TABLE public."category" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."combo_deal_items" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL,
    "combo_id" uuid NOT NULL,
    "product_id" uuid NOT NULL,
    "quantity" integer DEFAULT 1 NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."combo_deal_items" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."combo_deals" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL,
    "name" text NOT NULL,
    "price" numeric(12,2) NOT NULL,
    "discount" numeric(5,2) DEFAULT 0 NOT NULL,
    "image" text,
    "start_date" date NOT NULL,
    "end_date" date NOT NULL,
    "status" text DEFAULT 'Active'::text NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."combo_deals" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."customers" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL,
    "name" text NOT NULL,
    "mobile" text NOT NULL,
    "email" text,
    "dob" date,
    "gender" text,
    "address" text,
    "photo" text,
    "wallet_balance" numeric(12,2) DEFAULT 0 NOT NULL,
    "total_orders" integer DEFAULT 0 NOT NULL,
    "total_spent" numeric(12,2) DEFAULT 0 NOT NULL,
    "status" text DEFAULT 'Active'::text NOT NULL,
    "notes" text,
    "created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    "updated_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);
ALTER TABLE public."customers" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."expenses" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL,
    "category" text NOT NULL,
    "amount" numeric(12,2) NOT NULL,
    "expense_date" date NOT NULL,
    "notes" text,
    "receipt_image" text,
    "added_by_id" uuid,
    "added_by_name" text NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."expenses" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."inventory_items" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL,
    "name" text NOT NULL,
    "category" text NOT NULL,
    "stock" numeric(12,3) DEFAULT 0 NOT NULL,
    "low_stock_alert" numeric(12,3) DEFAULT 0 NOT NULL,
    "unit" text DEFAULT 'Piece'::text NOT NULL,
    "sku" text,
    "price" numeric(12,2) DEFAULT 0 NOT NULL,
    "status" text DEFAULT 'Active'::text NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."inventory_items" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."inventory_movements" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL,
    "inventory_item_id" uuid,
    "item_name" text NOT NULL,
    "movement_type" text NOT NULL,
    "quantity" numeric(12,3) NOT NULL,
    "previous_stock" numeric(12,3) NOT NULL,
    "new_stock" numeric(12,3) NOT NULL,
    "reason" text,
    "performed_by" uuid,
    "performed_by_name" text NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."inventory_movements" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."offers" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL,
    "name" text NOT NULL,
    "type" text NOT NULL,
    "discount" numeric(10,2) NOT NULL,
    "product_id" uuid,
    "start_date" date NOT NULL,
    "end_date" date NOT NULL,
    "status" text DEFAULT 'Active'::text NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    "category_id" uuid
);
ALTER TABLE public."offers" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."order_items" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL,
    "order_id" uuid NOT NULL,
    "product_id" uuid,
    "product_name" text NOT NULL,
    "quantity" integer NOT NULL,
    "unit_price" numeric(12,2) NOT NULL,
    "line_total" numeric(12,2),
    "notes" text,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."order_items" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."orders" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL,
    "order_number" text NOT NULL,
    "customer_id" uuid,
    "customer_name" text DEFAULT 'Walk-in Customer'::text NOT NULL,
    "customer_phone" text,
    "cashier_id" uuid,
    "cashier_name" text NOT NULL,
    "subtotal" numeric(12,2) NOT NULL,
    "discount" numeric(12,2) DEFAULT 0 NOT NULL,
    "tax" numeric(12,2) DEFAULT 0 NOT NULL,
    "total" numeric(12,2) NOT NULL,
    "order_type" text NOT NULL,
    "order_status" text DEFAULT 'Completed'::text NOT NULL,
    "payment_method" text NOT NULL,
    "payment_status" text DEFAULT 'Paid'::text NOT NULL,
    "notes" text,
    "qr_code_url" text,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    "is_deleted" boolean DEFAULT false NOT NULL,
    "deleted_at" timestamp with time zone,
    "deleted_by" uuid
);
ALTER TABLE public."orders" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."pos_order_edit_audit" (
    "request_id" uuid NOT NULL,
    "order_id" uuid NOT NULL,
    "actor_id" uuid NOT NULL,
    "edited_at" timestamp with time zone DEFAULT now() NOT NULL,
    "request_body" jsonb NOT NULL,
    "before_sale" jsonb NOT NULL,
    "after_sale" jsonb NOT NULL
);
ALTER TABLE public."pos_order_edit_audit" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."products" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL,
    "name" text NOT NULL,
    "category_id" uuid NOT NULL,
    "description" text,
    "price" numeric(12,2) NOT NULL,
    "image" text,
    "created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    "updated_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    "image_object_key" text,
    "purchase_price" numeric(14,2) DEFAULT 0 NOT NULL,
    "stock" numeric(14,3) DEFAULT 9999 NOT NULL,
    "low_stock_alert" numeric(14,3) DEFAULT 0 NOT NULL,
    "barcode" text,
    "sku" text,
    "tax" numeric(8,3) DEFAULT 0 NOT NULL,
    "unit" text DEFAULT 'Cup'::text NOT NULL,
    "status" text DEFAULT 'Active'::text NOT NULL,
    "is_stock_item" boolean DEFAULT false NOT NULL
);
ALTER TABLE public."products" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."salary_payments" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL,
    "employee_id" uuid NOT NULL,
    "employee_name" text NOT NULL,
    "amount" numeric(12,2) NOT NULL,
    "payment_date" date NOT NULL,
    "notes" text,
    "created_by" uuid,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."salary_payments" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."sales_sessions" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL,
    "business_date" date NOT NULL,
    "opened_at" timestamp with time zone NOT NULL,
    "closed_at" timestamp with time zone,
    "opened_by" uuid NOT NULL,
    "closed_by" uuid,
    "closing_snapshot" jsonb
);
ALTER TABLE public."sales_sessions" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."staff_members" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL,
    "auth_user_id" uuid,
    "user_type" text NOT NULL,
    "full_name" text NOT NULL,
    "email" text,
    "phone" text DEFAULT ''::text NOT NULL,
    "role" text NOT NULL,
    "photo" text DEFAULT ''::text NOT NULL,
    "salary" numeric(12,2) DEFAULT 0 NOT NULL,
    "date_of_birth" date NOT NULL,
    "gender" text NOT NULL,
    "working_type" text NOT NULL,
    "attendance" text DEFAULT 'Present'::text NOT NULL,
    "status" text DEFAULT 'Active'::text NOT NULL,
    "permissions" text[] DEFAULT '{}'::text[] NOT NULL,
    "created_by" uuid,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."staff_members" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."store_settings" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL,
    "store_name" text DEFAULT 'Amma''s Restaurant'::text NOT NULL,
    "address" text DEFAULT ''::text NOT NULL,
    "phone" text DEFAULT ''::text NOT NULL,
    "email" text DEFAULT ''::text NOT NULL,
    "logo" text DEFAULT ''::text,
    "banner" text DEFAULT ''::text,
    "currency" text DEFAULT 'LKR'::text NOT NULL,
    "tax_percentage" numeric(5,2) DEFAULT 0 NOT NULL,
    "default_discount" numeric(5,2) DEFAULT 0 NOT NULL,
    "receipt_footer" text DEFAULT 'Thank You! Visit Again'::text NOT NULL,
    "enable_notifications" boolean DEFAULT true NOT NULL,
    "low_stock_threshold" numeric DEFAULT 5 NOT NULL,
    "printer_name" text DEFAULT ''::text,
    "auto_print_receipt" boolean DEFAULT false NOT NULL,
    "show_logo_on_receipt" boolean DEFAULT true NOT NULL,
    "show_address_on_receipt" boolean DEFAULT true NOT NULL,
    "show_points_on_receipt" boolean DEFAULT true NOT NULL,
    "show_qr_code_on_receipt" boolean DEFAULT true NOT NULL,
    "show_cashier_on_receipt" boolean DEFAULT true NOT NULL,
    "show_customer_on_receipt" boolean DEFAULT true NOT NULL,
    "show_notes_on_receipt" boolean DEFAULT true NOT NULL,
    "show_payment_method_on_receipt" boolean DEFAULT true NOT NULL,
    "show_tax_breakdown_on_receipt" boolean DEFAULT true NOT NULL,
    "receipt_paper_width" text DEFAULT '80mm'::text NOT NULL,
    "receipt_font_size" text DEFAULT 'Standard'::text NOT NULL,
    "receipt_header_title" text DEFAULT 'Amma''s Restaurant'::text,
    "receipt_header_tagline" text DEFAULT ''::text,
    "updated_by" uuid,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."store_settings" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."suppliers" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL,
    "company_name" text NOT NULL,
    "owner" text DEFAULT ''::text NOT NULL,
    "phone" text DEFAULT ''::text NOT NULL,
    "email" text DEFAULT ''::text NOT NULL,
    "address" text DEFAULT ''::text NOT NULL,
    "products" text DEFAULT ''::text NOT NULL,
    "quantity_supplied" text DEFAULT ''::text NOT NULL,
    "buying_price" numeric(12,2) DEFAULT 0 NOT NULL,
    "payment_type" text DEFAULT 'Pending'::text NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."suppliers" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."users" (
    "id" uuid NOT NULL,
    "name" text NOT NULL,
    "email" text NOT NULL,
    "status" text DEFAULT 'Active'::text NOT NULL,
    "role" text DEFAULT 'Cashier'::text NOT NULL,
    "staff_id" text,
    "phone_number" text,
    "dob" date,
    "profile" text,
    "gender" text,
    "created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    "updated_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);
ALTER TABLE public."users" ENABLE ROW LEVEL SECURITY;

ALTER TABLE public."category" ADD CONSTRAINT "category_pkey" PRIMARY KEY (id);
ALTER TABLE public."combo_deal_items" ADD CONSTRAINT "combo_deal_items_pkey" PRIMARY KEY (id);
ALTER TABLE public."combo_deals" ADD CONSTRAINT "combo_deals_pkey" PRIMARY KEY (id);
ALTER TABLE public."customers" ADD CONSTRAINT "customers_pkey" PRIMARY KEY (id);
ALTER TABLE public."expenses" ADD CONSTRAINT "expenses_pkey" PRIMARY KEY (id);
ALTER TABLE public."inventory_items" ADD CONSTRAINT "inventory_items_pkey" PRIMARY KEY (id);
ALTER TABLE public."inventory_movements" ADD CONSTRAINT "inventory_movements_pkey" PRIMARY KEY (id);
ALTER TABLE public."offers" ADD CONSTRAINT "offers_pkey" PRIMARY KEY (id);
ALTER TABLE public."order_items" ADD CONSTRAINT "order_items_pkey" PRIMARY KEY (id);
ALTER TABLE public."orders" ADD CONSTRAINT "orders_pkey" PRIMARY KEY (id);
ALTER TABLE public."pos_order_edit_audit" ADD CONSTRAINT "pos_order_edit_audit_pkey" PRIMARY KEY (request_id);
ALTER TABLE public."products" ADD CONSTRAINT "products_pkey" PRIMARY KEY (id);
ALTER TABLE public."salary_payments" ADD CONSTRAINT "salary_payments_pkey" PRIMARY KEY (id);
ALTER TABLE public."sales_sessions" ADD CONSTRAINT "sales_sessions_pkey" PRIMARY KEY (id);
ALTER TABLE public."staff_members" ADD CONSTRAINT "staff_members_pkey" PRIMARY KEY (id);
ALTER TABLE public."store_settings" ADD CONSTRAINT "store_settings_pkey" PRIMARY KEY (id);
ALTER TABLE public."suppliers" ADD CONSTRAINT "suppliers_pkey" PRIMARY KEY (id);
ALTER TABLE public."users" ADD CONSTRAINT "users_pkey" PRIMARY KEY (id);

ALTER TABLE public."category" ADD CONSTRAINT "category_name_key" UNIQUE (name);
ALTER TABLE public."combo_deal_items" ADD CONSTRAINT "combo_deal_items_combo_id_product_id_key" UNIQUE (combo_id, product_id);
ALTER TABLE public."customers" ADD CONSTRAINT "customers_mobile_key" UNIQUE (mobile);
ALTER TABLE public."inventory_items" ADD CONSTRAINT "inventory_items_sku_key" UNIQUE (sku);
ALTER TABLE public."orders" ADD CONSTRAINT "orders_order_number_key" UNIQUE (order_number);
ALTER TABLE public."staff_members" ADD CONSTRAINT "staff_members_auth_user_id_key" UNIQUE (auth_user_id);
ALTER TABLE public."users" ADD CONSTRAINT "users_email_key" UNIQUE (email);
ALTER TABLE public."users" ADD CONSTRAINT "users_staff_id_key" UNIQUE (staff_id);

ALTER TABLE public."category" ADD CONSTRAINT "category_name_check" CHECK (((char_length(TRIM(BOTH FROM name)) >= 2) AND (char_length(TRIM(BOTH FROM name)) <= 100)));
ALTER TABLE public."combo_deal_items" ADD CONSTRAINT "combo_deal_items_quantity_check" CHECK ((quantity > 0));
ALTER TABLE public."combo_deals" ADD CONSTRAINT "combo_deals_date_check" CHECK ((end_date >= start_date));
ALTER TABLE public."combo_deals" ADD CONSTRAINT "combo_deals_discount_check" CHECK (((discount >= (0)::numeric) AND (discount <= (100)::numeric)));
ALTER TABLE public."combo_deals" ADD CONSTRAINT "combo_deals_name_check" CHECK ((char_length(TRIM(BOTH FROM name)) > 0));
ALTER TABLE public."combo_deals" ADD CONSTRAINT "combo_deals_price_check" CHECK ((price >= (0)::numeric));
ALTER TABLE public."combo_deals" ADD CONSTRAINT "combo_deals_status_check" CHECK ((status = ANY (ARRAY['Active'::text, 'Inactive'::text])));
ALTER TABLE public."customers" ADD CONSTRAINT "customers_gender_check" CHECK (((gender IS NULL) OR (gender = ANY (ARRAY['Male'::text, 'Female'::text, 'Other'::text]))));
ALTER TABLE public."customers" ADD CONSTRAINT "customers_mobile_check" CHECK (((char_length(TRIM(BOTH FROM mobile)) >= 7) AND (char_length(TRIM(BOTH FROM mobile)) <= 20)));
ALTER TABLE public."customers" ADD CONSTRAINT "customers_name_check" CHECK (((char_length(TRIM(BOTH FROM name)) >= 2) AND (char_length(TRIM(BOTH FROM name)) <= 150)));
ALTER TABLE public."customers" ADD CONSTRAINT "customers_status_check" CHECK ((status = ANY (ARRAY['Active'::text, 'Inactive'::text])));
ALTER TABLE public."customers" ADD CONSTRAINT "customers_total_orders_check" CHECK ((total_orders >= 0));
ALTER TABLE public."customers" ADD CONSTRAINT "customers_total_spent_check" CHECK ((total_spent >= (0)::numeric));
ALTER TABLE public."customers" ADD CONSTRAINT "customers_wallet_balance_check" CHECK ((wallet_balance >= (0)::numeric));
ALTER TABLE public."expenses" ADD CONSTRAINT "expenses_amount_check" CHECK ((amount > (0)::numeric));
ALTER TABLE public."inventory_items" ADD CONSTRAINT "inventory_items_category_check" CHECK (((char_length(TRIM(BOTH FROM category)) >= 1) AND (char_length(TRIM(BOTH FROM category)) <= 100)));
ALTER TABLE public."inventory_items" ADD CONSTRAINT "inventory_items_low_stock_alert_check" CHECK ((low_stock_alert >= (0)::numeric));
ALTER TABLE public."inventory_items" ADD CONSTRAINT "inventory_items_name_check" CHECK (((char_length(TRIM(BOTH FROM name)) >= 1) AND (char_length(TRIM(BOTH FROM name)) <= 150)));
ALTER TABLE public."inventory_items" ADD CONSTRAINT "inventory_items_price_check" CHECK ((price >= (0)::numeric));
ALTER TABLE public."inventory_items" ADD CONSTRAINT "inventory_items_status_check" CHECK ((status = ANY (ARRAY['Active'::text, 'Inactive'::text])));
ALTER TABLE public."inventory_items" ADD CONSTRAINT "inventory_items_stock_check" CHECK ((stock >= (0)::numeric));
ALTER TABLE public."inventory_items" ADD CONSTRAINT "inventory_items_unit_check" CHECK (((char_length(TRIM(BOTH FROM unit)) >= 1) AND (char_length(TRIM(BOTH FROM unit)) <= 30)));
ALTER TABLE public."inventory_movements" ADD CONSTRAINT "inventory_movements_movement_type_check" CHECK ((movement_type = ANY (ARRAY['Stock In'::text, 'Stock Out'::text])));
ALTER TABLE public."inventory_movements" ADD CONSTRAINT "inventory_movements_new_stock_check" CHECK ((new_stock >= (0)::numeric));
ALTER TABLE public."inventory_movements" ADD CONSTRAINT "inventory_movements_previous_stock_check" CHECK ((previous_stock >= (0)::numeric));
ALTER TABLE public."inventory_movements" ADD CONSTRAINT "inventory_movements_quantity_check" CHECK ((quantity > (0)::numeric));
ALTER TABLE public."offers" ADD CONSTRAINT "offers_discount_check" CHECK ((discount >= (0)::numeric));
ALTER TABLE public."offers" ADD CONSTRAINT "offers_status_check" CHECK ((status = ANY (ARRAY['Active'::text, 'Inactive'::text])));
ALTER TABLE public."offers" ADD CONSTRAINT "offers_type_check" CHECK ((type = ANY (ARRAY['Percentage'::text, 'Flat'::text])));
ALTER TABLE public."offers" ADD CONSTRAINT "offers_valid_date_range" CHECK ((end_date >= start_date));
ALTER TABLE public."offers" ADD CONSTRAINT "offers_valid_percentage" CHECK (((type <> 'Percentage'::text) OR (discount <= (100)::numeric)));
ALTER TABLE public."order_items" ADD CONSTRAINT "order_items_quantity_check" CHECK (((quantity > 0) AND (quantity <= 1000)));
ALTER TABLE public."order_items" ADD CONSTRAINT "order_items_unit_price_check" CHECK ((unit_price >= (0)::numeric));
ALTER TABLE public."orders" ADD CONSTRAINT "orders_discount_check" CHECK ((discount >= (0)::numeric));
ALTER TABLE public."orders" ADD CONSTRAINT "orders_order_status_check" CHECK ((order_status = ANY (ARRAY['Completed'::text, 'Preparing'::text, 'Ready'::text, 'On the way'::text, 'Cancelled'::text])));
ALTER TABLE public."orders" ADD CONSTRAINT "orders_order_type_check" CHECK ((order_type = ANY (ARRAY['Takeaway'::text, 'Dine In'::text])));
ALTER TABLE public."orders" ADD CONSTRAINT "orders_payment_method_check" CHECK ((payment_method = ANY (ARRAY['Cash'::text, 'Card'::text, 'QR'::text, 'Bank Transfer'::text, 'Split Payment'::text, 'Credit Customer'::text, 'Gift Card'::text])));
ALTER TABLE public."orders" ADD CONSTRAINT "orders_payment_status_check" CHECK ((payment_status = ANY (ARRAY['Paid'::text, 'Pending'::text, 'Refunded'::text])));
ALTER TABLE public."orders" ADD CONSTRAINT "orders_subtotal_check" CHECK ((subtotal >= (0)::numeric));
ALTER TABLE public."orders" ADD CONSTRAINT "orders_tax_check" CHECK ((tax >= (0)::numeric));
ALTER TABLE public."orders" ADD CONSTRAINT "orders_total_check" CHECK ((total >= (0)::numeric));
ALTER TABLE public."products" ADD CONSTRAINT "products_name_check" CHECK (((char_length(TRIM(BOTH FROM name)) >= 2) AND (char_length(TRIM(BOTH FROM name)) <= 150)));
ALTER TABLE public."products" ADD CONSTRAINT "products_price_check" CHECK ((price >= (0)::numeric));
ALTER TABLE public."products" ADD CONSTRAINT "products_stock_nonnegative" CHECK ((stock >= (0)::numeric));
ALTER TABLE public."salary_payments" ADD CONSTRAINT "salary_payments_amount_check" CHECK ((amount > (0)::numeric));
ALTER TABLE public."sales_sessions" ADD CONSTRAINT "sales_sessions_valid_close" CHECK ((((closed_at IS NULL) AND (closed_by IS NULL) AND (closing_snapshot IS NULL)) OR ((closed_at > opened_at) AND (closed_by IS NOT NULL) AND (closing_snapshot IS NOT NULL))));
ALTER TABLE public."staff_members" ADD CONSTRAINT "staff_members_gender_check" CHECK ((gender = ANY (ARRAY['Male'::text, 'Female'::text, 'Other'::text])));
ALTER TABLE public."staff_members" ADD CONSTRAINT "staff_members_role_check" CHECK ((role = ANY (ARRAY['Admin'::text, 'Cashier'::text, 'Manager'::text, 'Delivery Boy'::text, 'Tea Master'::text, 'Worker'::text])));
ALTER TABLE public."staff_members" ADD CONSTRAINT "staff_members_status_check" CHECK ((status = ANY (ARRAY['Active'::text, 'Inactive'::text])));
ALTER TABLE public."staff_members" ADD CONSTRAINT "staff_members_user_type_check" CHECK ((user_type = ANY (ARRAY['Normal'::text, 'POS Access'::text])));
ALTER TABLE public."staff_members" ADD CONSTRAINT "staff_members_working_type_check" CHECK ((working_type = ANY (ARRAY['Full-time'::text, 'Part-time'::text])));
ALTER TABLE public."staff_members" ADD CONSTRAINT "staff_pos_email_required" CHECK (((user_type = 'Normal'::text) OR ((user_type = 'POS Access'::text) AND (email IS NOT NULL) AND (length(TRIM(BOTH FROM email)) > 0) AND (auth_user_id IS NOT NULL))));
ALTER TABLE public."store_settings" ADD CONSTRAINT "store_settings_receipt_font_size_check" CHECK ((receipt_font_size = ANY (ARRAY['Compact'::text, 'Standard'::text, 'Comfortable'::text])));
ALTER TABLE public."store_settings" ADD CONSTRAINT "store_settings_receipt_paper_width_check" CHECK ((receipt_paper_width = ANY (ARRAY['80mm'::text, '58mm'::text])));
ALTER TABLE public."suppliers" ADD CONSTRAINT "suppliers_buying_price_check" CHECK ((buying_price >= (0)::numeric));
ALTER TABLE public."suppliers" ADD CONSTRAINT "suppliers_company_name_check" CHECK (((char_length(TRIM(BOTH FROM company_name)) >= 1) AND (char_length(TRIM(BOTH FROM company_name)) <= 150)));
ALTER TABLE public."suppliers" ADD CONSTRAINT "suppliers_payment_type_check" CHECK ((payment_type = ANY (ARRAY['Paid'::text, 'Bank Transfer'::text, 'Pending'::text])));
ALTER TABLE public."users" ADD CONSTRAINT "users_gender_check" CHECK (((gender IS NULL) OR (gender = ANY (ARRAY['Male'::text, 'Female'::text, 'Other'::text]))));
ALTER TABLE public."users" ADD CONSTRAINT "users_role_check" CHECK ((role = ANY (ARRAY['Admin'::text, 'Manager'::text, 'Cashier'::text, 'Tea Master'::text, 'Delivery Boy'::text, 'Worker'::text])));
ALTER TABLE public."users" ADD CONSTRAINT "users_status_check" CHECK ((status = ANY (ARRAY['Active'::text, 'Inactive'::text])));

ALTER TABLE public."combo_deal_items" ADD CONSTRAINT "combo_deal_items_combo_id_fkey" FOREIGN KEY (combo_id) REFERENCES combo_deals(id) ON DELETE CASCADE;
ALTER TABLE public."combo_deal_items" ADD CONSTRAINT "combo_deal_items_product_id_fkey" FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT;
ALTER TABLE public."expenses" ADD CONSTRAINT "expenses_added_by_id_fkey" FOREIGN KEY (added_by_id) REFERENCES auth.users(id);
ALTER TABLE public."inventory_movements" ADD CONSTRAINT "inventory_movements_inventory_item_id_fkey" FOREIGN KEY (inventory_item_id) REFERENCES inventory_items(id) ON DELETE SET NULL;
ALTER TABLE public."inventory_movements" ADD CONSTRAINT "inventory_movements_performed_by_fkey" FOREIGN KEY (performed_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public."offers" ADD CONSTRAINT "offers_category_id_fkey" FOREIGN KEY (category_id) REFERENCES category(id) ON DELETE SET NULL;
ALTER TABLE public."offers" ADD CONSTRAINT "offers_product_id_fkey" FOREIGN KEY (product_id) REFERENCES products(id) ON UPDATE CASCADE ON DELETE SET NULL;
ALTER TABLE public."order_items" ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE;
ALTER TABLE public."order_items" ADD CONSTRAINT "order_items_product_id_fkey" FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE public."orders" ADD CONSTRAINT "orders_cashier_id_fkey" FOREIGN KEY (cashier_id) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE public."orders" ADD CONSTRAINT "orders_customer_id_fkey" FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL;
ALTER TABLE public."products" ADD CONSTRAINT "products_category_id_fkey" FOREIGN KEY (category_id) REFERENCES category(id) ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE public."salary_payments" ADD CONSTRAINT "salary_payments_created_by_fkey" FOREIGN KEY (created_by) REFERENCES auth.users(id);
ALTER TABLE public."salary_payments" ADD CONSTRAINT "salary_payments_employee_id_fkey" FOREIGN KEY (employee_id) REFERENCES staff_members(id) ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE public."staff_members" ADD CONSTRAINT "staff_members_auth_user_id_fkey" FOREIGN KEY (auth_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public."staff_members" ADD CONSTRAINT "staff_members_created_by_fkey" FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public."store_settings" ADD CONSTRAINT "store_settings_updated_by_fkey" FOREIGN KEY (updated_by) REFERENCES auth.users(id);
ALTER TABLE public."users" ADD CONSTRAINT "users_id_fkey" FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

COMMIT;
