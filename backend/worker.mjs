import { createStorage, createSave } from './worker-relational.mjs';
import { randomBytes, createHash } from 'node:crypto';
import { syncOfflineOrder } from './worker-offline-sync.mjs';
export default { async fetch(request, env) {
const { imageGet, images } = createStorage(env);
const save = createSave(env, images);
const url=(env.SUPABASE_URL||'').replace(/\/$/,'');
const key=env.SUPABASE_SERVICE_ROLE_KEY;
const anon=(env.SUPABASE_ANON_KEY||'').trim();
const admin=(env.ADMIN_EMAIL||'').trim().toLowerCase();
if(!url.startsWith('https://')||!key||!anon||!admin||url.includes('YOUR_PROJECT_ID')||key.includes('YOUR_')||anon.includes('YOUR_')) throw Error('Configure backend/.env');
const keys=new Set('products categories orders customers offers combos suppliers employees expenses salaries store_settings inventory_items inventory_movements sales_sessions held_orders notifications cashier_permissions'.split(' '));

async function remote(path,method='GET',body,token=key,extra={}){
const isAuth = path.startsWith('/auth/v1/');

const isAdminAuth =
  path.startsWith('/auth/v1/admin/');

const apiKey =
  isAuth && !isAdminAuth ? anon : key;

const bearer =
  token === key ? apiKey : token;
 const headers={apikey:apiKey,'Content-Type':'application/json',...extra};
 if(!bearer.startsWith('sb_')) headers.Authorization=`Bearer ${bearer}`;
 const r=await fetch(url+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 const t=await r.text(); if(!r.ok){const e=new Error(`Supabase request failed (${r.status})`);e.status=r.status;try{e.remoteCode=JSON.parse(t).error_code||JSON.parse(t).code;e.message+= ' '+(JSON.parse(t).message||'');}catch{} throw e;} return t?JSON.parse(t):null;
}
const sessionPath = '/rest/v1/amma_worker_sessions';
const hashToken = token => createHash('sha256').update(token).digest('hex');
async function deleteSession(token) {
  if (token) await remote(sessionPath + '?token_hash=eq.' + hashToken(token), 'DELETE');
}
async function deleteUserSessions(id) {
  await remote(sessionPath + '?user_id=eq.' + id, 'DELETE');
}
const cookie=(t,age)=>`amma_session=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${env.SECURE_COOKIE==='1'?'; Secure':''}`;
// ======================================================
// STAFF MANAGEMENT
// ======================================================

const staff = '/rest/v1/staff_members';

const authUsers = '/auth/v1/admin/users';

const mail = value =>
  String(value ?? '').trim().toLowerCase();

function invalid(message, status = 400) {
  const error = new Error(message);
  error.publicStatus = status;
  throw error;
}

// Convert database staff records into frontend format.

function employee(row) {
  return {
    id: row.id,
    name: row.full_name,
    userType: row.user_type,
    username: row.email || '',
    email: row.email || '',
    phone: row.phone || '',
    role: row.role,
    salary: Number(row.salary || 0),
    photo: row.photo || '',
    dateOfBirth: row.date_of_birth,
    workingType: row.working_type,
    gender: row.gender,
    attendance: row.attendance,
    status: row.status,

    permissions:
      row.user_type === 'POS Access'
        ? row.permissions || []
        : [],

    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

// ======================================================
// CHECK POS LOGIN ACCESS
// ======================================================

async function account(id, email) {

  // Preserve existing main admin login.

  if (email === admin) {
    return {
      id,
      email,
      username: email,
      name: 'Admin',
      role: 'Admin',
      userType: 'POS Access',
      status: 'Active',
      permissions: [],
      phone: '',
      photo: '',
      salary: 0,
      workingType: 'Full-time',
      attendance: 'Present'
    };
  }

  const rows = await remote(
    staff + '?auth_user_id=eq.' + id
  );

  const row = rows[0];

  if (
    !row ||
    row.user_type !== 'POS Access' ||
    row.status !== 'Active' ||
    mail(row.email) !== email
  ) {
    return null;
  }

  return {
    ...employee(row),
    id,
    staffId: row.id
  };
}

// ======================================================
// CREATE / UPDATE / STATUS / PERMISSIONS
// ======================================================

async function manage(
  actor,
  { action, id, input: p = {} }
) {

  if (actor.role !== 'Admin') {

    if (action === 'list') {
      return [];
    }

    invalid('Admin access required.', 403);
  }

  // Get all staff members.

  if (action === 'list') {

    const rows = await remote(
      staff + '?order=created_at.desc'
    );

    return rows.map(employee);
  }

  const create = action === 'create';

  if (
    ![
      'create',
      'update',
      'status',
      'permissions',
      'delete'
    ].includes(action)
  ) {
    invalid('Invalid staff action.');
  }

  if (
    !create &&
    !/^[a-f0-9-]{36}$/i.test(id)
  ) {
    invalid('Invalid staff ID.');
  }

  const path = create
    ? staff
    : staff + '?id=eq.' + id;

  const old = create
    ? null
    : (await remote(path))[0];

  if (!create && !old) {
    invalid('Staff member not found.', 404);
  }

  // Protect the primary admin and signed-in account.

  if (
    old &&
    (
      old.auth_user_id === actor.id ||
      mail(old.email) === admin
    )
  ) {
    invalid(
      'Do not edit the signed-in or primary admin here.'
    );
  }

  if (action === 'delete') {
    if (old.status !== 'Inactive' || old.user_type !== 'Normal' || old.auth_user_id || old.role === 'Admin') {
      invalid('Only inactive non-admin staff without a linked login can be permanently deleted.');
    }
    await remote('/rest/v1/rpc/amma_delete_inactive_staff', 'POST', { p_id: id });
    return { ok: true };
  }

  const type = old
    ? old.user_type
    : p.userType;

  if (
    !['Normal', 'POS Access'].includes(type)
  ) {
    invalid('Invalid user type.');
  }

  const pos = type === 'POS Access';

  const fields = {
    updated_at: new Date().toISOString()
  };

  if (create) {

    Object.assign(fields, {
      user_type: type,
      status: 'Active',
      salary: Number(p.salary ?? 0),
      created_by: actor.id
    });
  }

  if (
    !create &&
    ['status', 'update'].includes(action) &&
    p.status !== undefined
  ) {

    if (
      !['Active', 'Inactive'].includes(p.status)
    ) {
      invalid('Invalid account status.');
    }

    fields.status = p.status;
  }

  // Staff permissions.

  if (
    action !== 'status' &&
    p.permissions !== undefined
  ) {

    if (
      !Array.isArray(p.permissions) ||
      p.permissions.some(
        value => typeof value !== 'string'
      )
    ) {
      invalid('Invalid permissions.');
    }

    fields.permissions = pos
      ? p.permissions
      : [];
  }

  let createdId;
  let changed = false;

  try {

    if (create || action === 'update') {

      const map = {
        name: 'full_name',
        phone: 'phone',
        role: 'role',
        dateOfBirth: 'date_of_birth',
        gender: 'gender',
        workingType: 'working_type'
      };

      for (
        const [field, column] of Object.entries(map)
      ) {

        if (p[field] !== undefined) {

          fields[column] =
            String(p[field] ?? '').trim();
        }
      }

      if (
        !(fields.full_name ?? old?.full_name)
      ) {
        invalid('Staff name is required.');
      }

      // Existing Cloudflare R2 image upload.

      if (p.photo !== undefined) {

        fields.photo = await images(
          p.photo || '',
          'employees'
        );
      }

      // ==============================================
      // POS ACCESS STAFF
      // ==============================================

      if (pos) {

        const email = mail(
          p.email ?? old?.email
        );

        const password = create
          ? p.password
          : p.newPassword;

        if (!email || email === admin) {

          invalid(
            'Enter a separate staff login email.'
          );
        }

        if (
          create ||
          password ||
          email !== mail(old.email)
        ) {

          if (
            typeof password !== 'string' ||
            password.length < 8
          ) {

            invalid(
              'Enter a password of at least 8 characters.'
            );
          }

          if (create) {

            // Create Supabase Authentication account.

            const auth = await remote(
              authUsers,
              'POST',
              {
                email,
                password,
                email_confirm: true
              }
            );

            createdId = auth.id;

            if (!createdId) {

              invalid(
                'Authentication account creation failed.',
                502
              );
            }

            fields.auth_user_id = createdId;

          } else {

            // Update existing login credentials.

            if (!old.auth_user_id) {

              invalid(
                'This staff member has no linked authentication account.'
              );
            }

            const target =
              authUsers + '/' + old.auth_user_id;

            const identity = await remote(target);

            if (
              mail(identity.email) === admin ||
              mail(identity.email) !== mail(old.email)
            ) {

              invalid(
                'Check the linked authentication account before editing.'
              );
            }

            await remote(
              target,
              'PUT',
              {
                email,
                password,
                email_confirm: true
              }
            );

            changed = true;
          }
        }

        fields.email = email;

      } else {

        // ============================================
        // NORMAL STAFF â€” NO LOGIN ACCOUNT
        // ============================================

        fields.email = null;
        fields.permissions = [];

        if (create) {
          fields.auth_user_id = null;
        }
      }
    }

    // Save directly into staff_members.

    const rows = await remote(
      path,
      create ? 'POST' : 'PATCH',
      fields,
      key,
      {
        Prefer: 'return=representation'
      }
    );

    const saved = rows[0];

    if (!saved) {

      invalid(
        'Staff save was not confirmed.',
        502
      );
    }

    return {
      employee: employee(saved),
      emailSent: false
    };

  } catch (error) {

    // Clean up a newly created login only when
    // its staff record was confirmed absent.

    if (createdId) {

      try {

        const linked = await remote(
          staff +
          '?select=id&auth_user_id=eq.' +
          createdId
        );

        if (!linked.length) {

          await remote(
            authUsers + '/' + createdId,
            'DELETE'
          );
        }

      } catch {

        invalid(
          'Check the new authentication account and staff record before retrying.',
          502
        );
      }
    }

    if (changed) {

      invalid(
        'Login credentials changed. Verify the staff record before retrying.',
        502
      );
    }

    throw error;

  } finally {

    // Invalidate existing sessions after staff changes.

    if (old?.auth_user_id) {

      await deleteUserSessions(old.auth_user_id);
    }
  }
}
const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
const send = (status, data) => new Response(JSON.stringify(data), { status, headers });
const res = { setHeader: (name, value) => headers.set(name, value) };
try {
const path = new URL(request.url).pathname.replace(/\/$/, '');
const method = request.method;
if (!path.startsWith('/api/')) return env.ASSETS.fetch(request);
if (!['GET','HEAD'].includes(method) && request.headers.get('Origin') !== new URL(request.url).origin) {
  return send(403, { error: 'Invalid request origin' });
}


// ======================================================
// DATABASE CONNECTIVITY CHECK
// ======================================================

if (path === '/api/health/database') {
  if (method !== 'GET') {
    return send(405, {
      error: 'Method not allowed'
    });
  }

  try {
    await remote(
      '/rest/v1/amma_pos_collections?select=name&limit=1'
    );

    return send(200, {
      ok: true,
      database: 'connected',
      timestamp: new Date().toISOString()
    });
  } catch {
    return send(503, {
      ok: false,
      database: 'disconnected',
      timestamp: new Date().toISOString()
    });
  }
}


console.log('API REQUEST:', method, path);

if (path === '/api/staff/test') {
  return send(200, {
    success: true,
    message: 'Staff API connected successfully',
    version: 'AMMA-V4'
  });
}
 const token = (request.headers.get('Cookie') || '').match(/(?:^|; )amma_session=([a-f0-9]{64})(?:;|$)/)?.[1];
 const session = token ? (await remote(sessionPath + '?token_hash=eq.' + hashToken(token) + '&expires_at=gt.' + encodeURIComponent(new Date().toISOString())))[0] : null;
 let user = session ? await account(session.user_id, session.email) : null;

 let body={};if(['POST','PUT'].includes(method)){let raw='';const reader=request.body?.getReader(); if(reader){const decoder=new TextDecoder();let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>10000000){await reader.cancel();return send(413,{error:'Request too large'});}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}try{body=JSON.parse(raw||'{}');}catch{return send(400,{error:'Invalid JSON'});}}
 if (path === '/api/health') {
  return send(200, {
    ok: true,
    staffApi: 'v3'
  });
}
 if(path==='/api/auth/me')return send(200,user);
 if (
  path === '/api/auth/login' &&
  method === 'POST'
) {

  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const now = Date.now();
  const limit = await env.LOGIN_LIMITER.limit({ key: ip });
  if (!limit.success) return send(429, { error: 'Too many attempts. Try again later.' });

  const email = mail(body.email);

  if (
    !email ||
    typeof body.password !== 'string' ||
    !body.password
  ) {

    return send(401, {
      error: 'Email and password are required.'
    });
  }

  let auth;

  try {

    auth = await remote(
      '/auth/v1/token?grant_type=password',
      'POST',
      {
        email,
        password: body.password
      }
    );

  } catch (error) {

    if (
      [400, 422].includes(error.status) ||
      error.remoteCode === 'invalid_credentials'
    ) {

      return send(401, {
        error: 'Invalid email or password.'
      });
    }

    throw error;
  }

  // Verify main admin or active POS staff.

  const authenticatedEmail =
    mail(auth.user.email);

  const u = await account(
    auth.user.id,
    authenticatedEmail
  );

  if (!u) {

    return send(403, {
      error:
        'POS access denied. Your account is inactive or does not have POS Access.'
    });
  }

  // Keep public.users linked for cashier/order records.

  await remote(
    '/rest/v1/users?on_conflict=id',
    'POST',
    {
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      status: 'Active',
      phone_number: u.phone || '',
      ...(u.staffId
        ? { staff_id: u.staffId }
        : {})
    },
    key,
    {
      Prefer:
        'resolution=merge-duplicates,return=minimal'
    }
  );

  const sessionToken =
    randomBytes(32).toString('hex');

  const lifetime = Math.min(
    auth.expires_in || 3600,
    3600
  );

  await remote(sessionPath, 'POST', {
    token_hash: hashToken(sessionToken), user_id: u.id, email: authenticatedEmail,
    expires_at: new Date(now + lifetime * 1000).toISOString()
  });

  res.setHeader(
    'Set-Cookie',
    cookie(sessionToken, lifetime)
  );



  return send(200, u);
}
 if(path==='/api/auth/logout'&&method==='POST'){await deleteSession(token);res.setHeader('Set-Cookie',cookie('',0));return send(200,{ok:true});}
// ======================================================
// AUTHENTICATION CHECK
// ======================================================

if (!user) {
  return send(401, {
    error: 'Sign in required'
  });
}
// ======================================================
// OFFLINE ORDER SYNCHRONIZATION API
// ======================================================

if (path === '/api/orders/sync') {
  if (method !== 'POST') {
    return send(405, {
      error: 'Method not allowed'
    });
  }

  const result = await syncOfflineOrder(
    remote,
    body,
    user, env
  );

  return send(200, result);
}

// ======================================================
// STAFF MANAGEMENT API
// ======================================================

if (path === '/api/staff/manage') {

  if (method !== 'POST') {
    return send(405, {
      error: 'POST required'
    });
  }

  console.log('Staff API:', body.action);

  const result = await manage(user, body);

  return send(200, result);
}

// Prevent generic collection writes from changing staff.

if (path === '/api/collections/employees') {

  return send(403, {
    error: 'Use the staff management endpoint.'
  });
}

// Protect administrative operations.

if (
  (
    path === '/api/admin/migrate' ||
    path === '/api/auth/email'
  ) &&
  mail(user.email) !== admin
) {

  return send(403, {
    error: 'Primary administrator access required.'
  });
}

// Restrict staff collection access.

if (
  user.role !== 'Admin' &&
  path.startsWith('/api/collections/')
) {

  const collection = path.split('/').pop();

  const permissions = new Set(
    user.permissions || []
  );

  const readable = new Set([
    'store_settings',
    'products',
    'categories',
    'offers',
    'combos',
    'notifications'
  ]);

  const permissionMap = {
    products: 'products',
    categories: 'categories',
    customers: 'customers',
    offers: 'offers',
    combos: 'offers',
    orders: 'orders',
    inventory_items: 'inventory',
    inventory_movements: 'inventory',
    suppliers: 'suppliers',
    expenses: 'expenses',
    held_orders: 'holdBills',
    sales_sessions: 'orders'
  };

  const allowed =
    (
      method === 'GET' &&
      readable.has(collection)
    ) ||
    (
      permissionMap[collection] &&
      permissions.has(permissionMap[collection])
    ) ||
    (
      permissions.has('pos') &&
      [
        'orders',
        'customers',
        'held_orders'
      ].includes(collection)
    );

  if (!allowed) {

    if (method === 'GET') {
      return send(200, []);
    }

    return send(403, {
      error: 'You do not have permission.'
    });
  }
}
 
  

 if(path.startsWith('/api/images/') && method==='GET') {
   const object = await imageGet(path.slice('/api/images/'.length));
   return new Response(object.body, { headers: { 'Content-Type': object.httpMetadata?.contentType || 'application/octet-stream', 'Cache-Control': 'private, max-age=300', 'X-Content-Type-Options': 'nosniff' } });
 }

 if (path === '/api/admin/migrate' && method === 'POST' &&
     (env.COLLECTION_WRITE_PROTECTION === '1' || env.OFFLINE_BILLING_ENABLED === '1')) {
   return send(409, { error: 'Legacy migration is disabled while billing protection is enabled.' });
 }
 if(path==='/api/admin/migrate'&&method==='POST'){const rows=await remote('/rest/v1/amma_pos_collections?select=name,value');const done=[];for(const k of ['categories','customers','suppliers','products','inventory_items','offers','combos','orders','expenses','salaries','inventory_movements','sales_sessions','store_settings']){const r=rows.find(x=>x.name===k);if(r){await save(remote,k,r.value,user);done.push(k);}}return send(200,{done});}
 if(path==='/api/auth/password'&&method==='POST'){
 if(user.role !== 'Admin') return send(403,{error:'Administrator access required'});
 if(typeof body.currentPassword !== 'string' || !body.currentPassword) return send(400,{error:'Current password required'});
 if(typeof body.newPassword!=='string'||body.newPassword.length<12)return send(400,{error:'Password must have 12+ characters'});
 let auth;try{auth=await remote('/auth/v1/token?grant_type=password','POST',{email:user.email,password:body.currentPassword});}catch(e){if([400,401,422].includes(e.status))return send(400,{error:'Incorrect current password'});throw e;}
 if(auth.user?.id !== user.id) return send(403,{error:'Account verification failed'});
 await remote('/auth/v1/user','PUT',{password:body.newPassword},auth.access_token);await deleteUserSessions(user.id);res.setHeader('Set-Cookie',cookie('',0));return send(200,{ok:true});}
 if(path==='/api/auth/email')return send(400,{error:'Change admin email in Supabase Auth and backend .env, then restart'});
 const k=path.match(/^\/api\/collections\/([a-z_]+)$/)?.[1];if(!keys.has(k))return send(404,{error:'Not found'});
 if(method==='GET'){const rows=await remote('/rest/v1/amma_pos_collections?select=value&name=eq.'+k);return send(200,rows[0]?.value??null);}
 if (method === 'PUT') {
   const value = body?.value;
   const protectedCollections = new Set(['products', 'customers', 'orders']);
   const protectionEnabled = env.COLLECTION_WRITE_PROTECTION === '1';

   if (!value || typeof value !== 'object' ||
       (!['store_settings', 'cashier_permissions'].includes(k) && !Array.isArray(value))) {
     return send(400, { error: 'Invalid collection' });
   }

   if (protectionEnabled && protectedCollections.has(k)) {
     if (!Array.isArray(body.expectedValue)) {
       return send(428, {
         error: 'Original collection snapshot is required.',
         code: 'COLLECTION_SNAPSHOT_REQUIRED'
       });
     }

     if (save.length < 5) {
       return send(503, { error: 'Protected collection writes are not configured.' });
     }

     const result = await save(remote, k, value, user, body.expectedValue);
     if (result?.success !== true) {
       return send(503, { error: 'Protected collection save was not confirmed.' });
     }
     return send(200, { ok: true });
   }

   await save(remote, k, value, user);
   return send(200, { ok: true });
 }
 return send(405,{error:'Method not allowed'});
} catch (error) {

  console.error(
    'Backend error:',
    error.status,
    error.remoteCode,
    error.message
  );

  if (error.remoteCode === '40001') {
    return send(409, {
      error: 'The data has changed. Please refresh and try again.',
      code: 'CONCURRENT_UPDATE'
    });
  }

  if (error.publicStatus) {

    return send(error.publicStatus, {
      error: error.message
    });
  }

  if (
    [
      'email_exists',
      'user_already_exists',
      '23505'
    ].includes(error.remoteCode)
  ) {

    return send(409, {
      error: 'This email or account already exists.'
    });
  }

  if (error.remoteCode === 'weak_password') {

    return send(400, {
      error: 'Please enter a stronger password.'
    });
  }

  if (error.remoteCode === '23514') {

    return send(400, {
      error: 'The supplied details violate a database validation rule.'
    });
  }

  if (error.remoteCode === '23503') {

    return send(400, {
      error: 'The linked database record does not exist.'
    });
  }

  if (error.remoteCode === '23502') {

    return send(400, {
      error: 'A required database field is missing.'
    });
  }

  if (error.message === 'fetch failed') {

    return send(503, {
      error: 'Unable to connect to Supabase. Check the backend connection.'
    });
  }

  return send(502, {
    error: 'Database or authentication request failed. Check the backend terminal.'
  });
}

} };
