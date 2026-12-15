BEGIN;

-- =====================================================
-- AMMA FAMILY RESTAURANT POS
-- OFFLINE STOCK RECONCILIATION
-- =====================================================

CREATE TABLE IF NOT EXISTS public.amma_stock_reconciliation (

    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    order_id uuid NOT NULL,

    order_number text NOT NULL,

    product_id uuid NOT NULL,

    product_name text NOT NULL,

    requested_quantity numeric NOT NULL,

    available_quantity numeric NOT NULL,

    deducted_quantity numeric NOT NULL,

    shortage_quantity numeric NOT NULL,

    status text NOT NULL DEFAULT 'Pending',

    resolution_notes text,

    resolved_by uuid,

    resolved_at timestamptz,

    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT amma_stock_reconciliation_unique
        UNIQUE (order_id, product_id),

    CONSTRAINT amma_stock_requested_positive
        CHECK (requested_quantity > 0),

    CONSTRAINT amma_stock_available_nonnegative
        CHECK (available_quantity >= 0),

    CONSTRAINT amma_stock_deducted_nonnegative
        CHECK (deducted_quantity >= 0),

    CONSTRAINT amma_stock_shortage_positive
        CHECK (shortage_quantity > 0),

    CONSTRAINT amma_stock_quantity_consistency
        CHECK (
            requested_quantity =
                deducted_quantity + shortage_quantity

            AND deducted_quantity <= available_quantity
        ),

    CONSTRAINT amma_stock_reconciliation_status
        CHECK (
            status IN (
                'Pending',
                'Resolved'
            )
        )

);

-- =====================================================
-- INDEXES
-- =====================================================

CREATE INDEX IF NOT EXISTS
    idx_amma_stock_reconciliation_status
ON public.amma_stock_reconciliation (
    status,
    created_at
);

CREATE INDEX IF NOT EXISTS
    idx_amma_stock_reconciliation_product
ON public.amma_stock_reconciliation (
    product_id
);

CREATE INDEX IF NOT EXISTS
    idx_amma_stock_reconciliation_order
ON public.amma_stock_reconciliation (
    order_number
);

-- =====================================================
-- SECURITY
-- =====================================================

ALTER TABLE public.amma_stock_reconciliation
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL
ON TABLE public.amma_stock_reconciliation
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE
ON TABLE public.amma_stock_reconciliation
TO service_role;

COMMIT;