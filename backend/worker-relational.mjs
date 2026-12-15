import {createHash} from 'node:crypto';
import cols from './columns.json' with { type: 'json' };
const map={categories:'category',products:'products',customers:'customers',orders:'orders',employees:'staff_members',expenses:'expenses',salaries:'salary_payments',offers:'offers',combos:'combo_deals',suppliers:'suppliers',inventory_items:'inventory_items',inventory_movements:'inventory_movements',sales_sessions:'sales_sessions',store_settings:'store_settings'};
const uuid=v=>{if(!v)return null;const s=String(v);if(/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(s))return s;const h=createHash('sha256').update(s).digest('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;};
const snake=s=>s.replace(/[A-Z]/g,m=>'_'+m.toLowerCase());
export function createStorage(env) {
  const bucket = env.POS_IMAGES;
  async function imageGet(key) {
    const object = await bucket.get(key);
    if (!object) { const error = new Error('Image not found'); error.publicStatus = 404; throw error; }
    return object;
  }
  async function images(value, prefix) {
    if (Array.isArray(value)) return Promise.all(value.map(v => images(v, prefix)));
    if (value && typeof value === 'object') {
      const out = {};
      for (const [k,v] of Object.entries(value)) out[k] = await images(v,prefix);
      return out;
    }
    if (typeof value === 'string' && value.startsWith('data:image/')) {
      const m = value.match(/^data:image\/(png|jpeg|webp|gif);base64,([\s\S]+)$/);
      if (!m) throw Error('Unsupported image');
      const bytes = Buffer.from(m[2], 'base64');
      if (bytes.length > 5 * 1024 * 1024) throw Error('Image exceeds 5 MB');
      const key = `${prefix}/${createHash('sha256').update(bytes).digest('hex')}.${m[1]}`;
      await bucket.put(key, bytes, { httpMetadata: { contentType: `image/${m[1]}` } });
      return `/api/images/${key}`;
    }
    return value;
  }
  return { imageGet, images };
}
function row(table,x,user){const r={};for(const [k,v] of Object.entries(x)){const c=snake(k);if(cols[table].includes(c))r[c]=v;}r.id=uuid(x.id||'amma-settings');if(table==='products')r.category_id=uuid(x.categoryId);if(table==='staff_members'){r.full_name=x.name;r.date_of_birth=x.dateOfBirth||null; r.gender=x.gender||null;r.working_type=x.workingType||null;delete r.auth_user_id;}if(table==='expenses'){r.expense_date=x.date;r.added_by_name=x.addedBy||user.name;r.added_by_id=user.id;}if(table==='salary_payments'){r.payment_date=x.date;r.created_by=user.id;}if(table==='orders'){Object.assign(r,{order_number:x.id,order_type:x.type,order_status:x.status,cashier_id:user.id,cashier_name:x.cashierName||user.name});}if(table==='inventory_movements')r.performed_by=user.id;if(table==='sales_sessions'){r.opened_by=user.id;if(r.closed_by)r.closed_by=user.id;}for(const k of ['category_id','customer_id','product_id','employee_id','inventory_item_id'])if(k in r)r[k]=uuid(r[k]);for(const k of ['dob','date_of_birth'])if(r[k]==='')r[k]=null;return r;}
export function createSave(env, images) {
return async function save(remote, k, value, user, expectedValue) {
  const checked = ['products', 'customers', 'orders'].includes(k) &&
    env.COLLECTION_WRITE_PROTECTION === '1';

  if (checked && !Array.isArray(expectedValue)) {
    const error = new Error('Original collection snapshot is required.');
    error.publicStatus = 428;
    throw error;
  }

  value = await images(value, k);
  const table = map[k];
  const rows = table
    ? (Array.isArray(value) ? value : [value]).map(x => row(table, x, user))
    : [];
  const children = [];

  if (k === 'orders') {
    for (const x of value) {
      for (const [i, item] of (x.items || []).entries()) {
        children.push({
          id: uuid(x.id + ':' + (item.itemId || i)),
          order_id: uuid(x.id),
          product_id: uuid(item.productId || item.product?.id),
          product_name: item.product?.name || 'Item',
          quantity: item.quantity,
          unit_price: item.price ?? item.product?.price
        });
      }
    }
  }

  if (k === 'combos') {
    for (const x of value) {
      for (const item of (x.productItems || [])) {
        children.push({
          id: uuid(x.id + ':' + item.productId),
          combo_id: uuid(x.id),
          product_id: uuid(item.productId),
          quantity: item.quantity
        });
      }
    }
  }

  const payload = {
    p_name: k,
    p_value: value,
    p_table: table || null,
    p_rows: rows,
    p_children: children
  };

  if (checked) {
    const result = await remote(
      k === 'orders'
        ? '/rest/v1/rpc/amma_save_orders_checked'
        : '/rest/v1/rpc/amma_save_collection_checked',
      'POST',
      { ...payload, p_expected_value: expectedValue }
    );
    if (result?.success !== true) {
      const error = new Error('Protected collection save was not confirmed.');
      error.publicStatus = 502;
      throw error;
    }
    return result;
  }

  await remote('/rest/v1/rpc/amma_save_collection', 'POST', payload);
  return value;
}

}
