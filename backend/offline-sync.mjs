import { createHash } from 'node:crypto';

// ======================================================
// AMMA FAMILY RESTAURANT
// OFFLINE BILLING SYNCHRONIZATION
// ======================================================

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ORDER_NUMBER_PATTERN =
  /^ORD-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ORDER_TYPES = new Set([
  'Takeaway',
  'Dine In',
]);

// Initially support cash-only offline billing.

const OFFLINE_PAYMENT_METHODS = new Set([
  'Cash',
]);

// ======================================================
// ERROR HANDLING
// ======================================================

function invalid(message, status = 400) {
  const error = new Error(message);

  error.publicStatus = status;

  throw error;
}

// ======================================================
// DETERMINISTIC DATABASE UUID
// Compatible with relational.mjs
// ======================================================

function uuid(value) {
  if (!value) {
    return null;
  }

  const input = String(value);

  if (UUID_PATTERN.test(input)) {
    return input.toLowerCase();
  }

  const hash = createHash('sha256')
    .update(input)
    .digest('hex');

  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    `4${hash.slice(13, 16)}`,
    `a${hash.slice(17, 20)}`,
    hash.slice(20, 32),
  ].join('-');
}

// ======================================================
// MONEY VALIDATION
// ======================================================

function money(value, field) {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 100000000
  ) {
    invalid(`Invalid ${field}.`);
  }

  return Math.round(value * 100) / 100;
}

// ======================================================
// TEXT VALIDATION
// ======================================================

function cleanText(value, maxLength = 255) {
  return String(value ?? '')
    .trim()
    .slice(0, maxLength);
}

// ======================================================
// CASHIER PERMISSION VALIDATION
// ======================================================

function validateCashier(user, cashierId) {
  if (!user) {
    invalid('Sign in required.', 401);
  }

  const permissions = new Set(
    user.permissions || []
  );

  if (
    user.role !== 'Admin' &&
    !permissions.has('pos')
  ) {
    invalid(
      'You do not have billing permission.',
      403
    );
  }

  if (
    !UUID_PATTERN.test(String(user.id)) ||
    cashierId !== user.id
  ) {
    invalid(
      'Sign in using the original cashier account.',
      403
    );
  }
}

// ======================================================
// PREPARE OFFLINE ORDER
// ======================================================

export function prepareOfflineOrder(payload, user) {
  if (
    !payload ||
    typeof payload !== 'object' ||
    Array.isArray(payload)
  ) {
    invalid('Invalid synchronization payload.');
  }

  const { order, cashierId } = payload;

  validateCashier(user, cashierId);

  if (
    !order ||
    typeof order !== 'object' ||
    Array.isArray(order)
  ) {
    invalid('Order details are required.');
  }

  if (!ORDER_NUMBER_PATTERN.test(order.id)) {
    invalid('Invalid order number.');
  }

  if (
    !Array.isArray(order.items) ||
    order.items.length === 0 ||
    order.items.length > 500
  ) {
    invalid('Invalid order items.');
  }

  if (!ORDER_TYPES.has(order.type)) {
    invalid('Invalid order type.');
  }

  if (
    !OFFLINE_PAYMENT_METHODS.has(
      order.paymentMethod
    )
  ) {
    invalid(
      'Only cash payments are supported offline.'
    );
  }

  if (
    order.status !== 'Completed' ||
    order.paymentStatus !== 'Paid'
  ) {
    invalid('Invalid offline payment status.');
  }

  // Preserve the original billing timestamp.

  const createdAt = new Date(order.createdAt);

  if (
    !order.createdAt ||
    Number.isNaN(createdAt.getTime())
  ) {
    invalid('Invalid billing date.');
  }

  if (
    createdAt.getTime() >
    Date.now() + 5 * 60 * 1000
  ) {
    invalid('Billing date cannot be in the future.');
  }

  const timestamp = createdAt.toISOString();

  const orderId = uuid(order.id);

  const itemIds = new Set();

  let calculatedSubtotal = 0;

  // ====================================================
  // VALIDATE ORDER ITEMS
  // ====================================================

  const items = order.items.map((item, index) => {
    if (
      !item ||
      !item.product ||
      typeof item.product !== 'object'
    ) {
      invalid(`Invalid product at item ${index + 1}.`);
    }

    const quantity = item.quantity;

    if (
      !Number.isSafeInteger(quantity) ||
      quantity <= 0 ||
      quantity > 1000
    ) {
      invalid(`Invalid quantity at item ${index + 1}.`);
    }

    const price = money(
      item.price ?? item.product.price,
      `item ${index + 1} price`
    );

    const itemId =
      cleanText(item.itemId, 150) ||
      `${order.id}-item-${index}`;

    if (itemIds.has(itemId)) {
      invalid('Duplicate order item ID.');
    }

    itemIds.add(itemId);

    const productName = cleanText(
      item.product.name
    );

    if (!productName) {
      invalid('Product name is required.');
    }

    calculatedSubtotal += Math.round(
      price * quantity * 100
    );

    return {
      ...item,
      itemId,
      productId:
        item.productId ?? item.product.id ?? null,
      product: {
        ...item.product,
        name: productName,
      },
      quantity,
      price,
    };
  });

  calculatedSubtotal /= 100;

  // ====================================================
  // VALIDATE BILL TOTALS
  // ====================================================

  const subtotal = money(
    order.subtotal,
    'subtotal'
  );

  const discount = money(
    order.discount,
    'discount'
  );

  const tax = money(
    order.tax,
    'tax'
  );

  const total = money(
    order.total,
    'total'
  );

  if (
    Math.round(subtotal * 100) !==
    Math.round(calculatedSubtotal * 100)
  ) {
    invalid('Order subtotal does not match its items.');
  }

  if (discount > subtotal) {
    invalid('Discount cannot exceed subtotal.');
  }

  const expectedTotal =
    Math.round(
      (subtotal - discount + tax) * 100
    ) / 100;

  if (
    Math.round(total * 100) !==
    Math.round(expectedTotal * 100)
  ) {
    invalid('Order total is incorrect.');
  }

  // ====================================================
  // NORMALIZED ORDER
  // ====================================================

  const normalizedOrder = {
    id: order.id,

    customerId: order.customerId || null,

    customerName:
      cleanText(order.customerName) ||
      'Walk-in Customer',

    customerPhone: cleanText(
      order.customerPhone,
      30
    ),

    cashierId: user.id,

    cashierName: cleanText(
      order.cashierName || user.name
    ),

    items,

    subtotal,
    discount,
    tax,
    total,

    type: order.type,

    status: 'Completed',

    paymentMethod: order.paymentMethod,

    paymentStatus: 'Paid',

    date: cleanText(order.date, 50),

    time: cleanText(order.time, 50),

    createdAt: timestamp,

    notes: cleanText(order.notes, 2000),
  };

  // ====================================================
  // RELATIONAL DATABASE ORDER
  // ====================================================

  const row = {
    id: orderId,

    order_number: normalizedOrder.id,

    customer_id: uuid(
      normalizedOrder.customerId
    ),

    customer_name:
      normalizedOrder.customerName,

    customer_phone:
      normalizedOrder.customerPhone,

    cashier_id: user.id,

    cashier_name:
      normalizedOrder.cashierName,

    subtotal,
    discount,
    tax,
    total,

    order_type: normalizedOrder.type,

    order_status: 'Completed',

    payment_method:
      normalizedOrder.paymentMethod,

    payment_status: 'Paid',

    notes: normalizedOrder.notes,

    created_at: timestamp,

    updated_at: timestamp,

    is_deleted: false,
  };

  // ====================================================
  // RELATIONAL DATABASE ORDER ITEMS
  // ====================================================

  const orderItems = items.map((item) => ({
    id: uuid(
      `${order.id}:${item.itemId}`
    ),

    order_id: orderId,

    product_id: uuid(item.productId),

    product_name: item.product.name,

    quantity: item.quantity,

    unit_price: item.price,

    notes: cleanText(item.notes, 1000),

    created_at: timestamp,
  }));

  return {
    p_order: normalizedOrder,
    p_row: row,
    p_items: orderItems,
  };
}

// ======================================================
// SYNCHRONIZE ORDER WITH SUPABASE
// ======================================================

export async function syncOfflineOrder(
  remote,
  payload,
  user
) {
  // Safety guard: keep synchronization disabled
  // until all database protections are ready.

  if (process.env.OFFLINE_BILLING_ENABLED !== '1') {
    invalid(
      'Offline billing synchronization is not enabled.',
      503
    );
  }

  if (process.env.COLLECTION_WRITE_PROTECTION !== '1' ||
      process.env.ORDER_MUTATIONS_MIGRATED !== '1') {
    invalid('Billing write protections are not ready.', 503);
  }

  const request = prepareOfflineOrder(
    payload,
    user
  );

  const result = await remote(
    '/rest/v1/rpc/amma_sync_order',
    'POST',
    request
  );

  if (
    !result ||
    result.success !== true
  ) {
    invalid(
      'Unable to confirm order synchronization.',
      502
    );
  }

  return { ...result, orderId: request.p_order.id };
}
