const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();

const app = express();
const port = 5001;

app.use(cors({ origin: 'http://localhost:5173', credentials: true }));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// 🟢 Подключение БД + СОЗДАНИЕ ВСЕХ ТАБЛИЦ
const db = new sqlite3.Database('crm.db', (err) => {
  if (err) console.error('❌ Ошибка БД:', err.message);
  else console.log('✅ SQLite подключена: crm.db');

  // 1. Таблица клиентов
  db.run(`
    CREATE TABLE IF NOT EXISTS clients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      first_name TEXT NOT NULL,
      middle_name TEXT,
      last_name TEXT NOT NULL,
      email TEXT UNIQUE,
      phone TEXT,
      city TEXT, street TEXT, house TEXT, building TEXT, 
      apartment TEXT, postcode TEXT, entrance TEXT, floor TEXT,
      status TEXT DEFAULT 'new',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`, (err) => {
    if (err) console.error('❌ Ошибка clients:', err.message);
    else console.log('✅ Таблица clients готова');
  });

  // 1a. Таблица адресов клиентов (несколько адресов на одного клиента)
  db.run(`
    CREATE TABLE IF NOT EXISTS client_addresses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id INTEGER NOT NULL,
      label TEXT,
      city TEXT,
      street TEXT,
      house TEXT,
      building TEXT,
      apartment TEXT,
      postcode TEXT,
      entrance TEXT,
      floor TEXT,
      is_default INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (client_id) REFERENCES clients (id) ON DELETE CASCADE
    )`, (err) => {
    if (err) console.error('❌ Ошибка client_addresses:', err.message);
    else console.log('✅ Таблица client_addresses готова');
  });

  // 2. Таблица категорий
  db.run(`
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT UNIQUE,
      description TEXT,
      image_url TEXT,
      parent_id INTEGER,
      sort_order INTEGER DEFAULT 0,
      is_active BOOLEAN DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (parent_id) REFERENCES categories (id)
    )`, (err) => {
    if (err) console.error('❌ Ошибка categories:', err.message);
    else {
      console.log('✅ Таблица categories готова');
      // Категории по умолчанию (slug совпадает с фронтом: data/categories)
      const defaultCategories = [
        { name: 'Столы', slug: 'tables' },
        { name: 'Шкафы, комоды', slug: 'cabinets' },
        { name: 'Стулья', slug: 'chairs' },
        { name: 'Оригинальные изделия', slug: 'original' },
        { name: 'Кухонный гарнитур', slug: 'kitchen' },
      ];
      defaultCategories.forEach((cat, i) => {
        db.run(
          'INSERT OR IGNORE INTO categories (name, slug, sort_order) VALUES (?, ?, ?)',
          [cat.name, cat.slug, i],
          (e) => { if (e) console.error('Категория:', e.message); }
        );
      });
    }
  });

  // 3. Таблица товаров
  db.run(`
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      category_id INTEGER NOT NULL,
      price REAL NOT NULL,
      old_price REAL,
      material TEXT,
      dimensions TEXT,
      stock INTEGER DEFAULT 0,
      status TEXT DEFAULT 'available',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (category_id) REFERENCES categories (id)
    )`, (err) => {
    if (err) console.error('❌ Ошибка products:', err.message);
    else console.log('✅ Таблица products готова');
  });

  // 4. Таблица изображений товаров
  db.run(`
    CREATE TABLE IF NOT EXISTS product_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      image_url TEXT NOT NULL,
      color TEXT NOT NULL,
      is_main BOOLEAN DEFAULT 0,
      FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE
    )`, (err) => {
    if (err) console.error('❌ Ошибка product_images:', err.message);
    else console.log('✅ Таблица product_images готова');
  });

  // 5. Таблица запросов проектов (брифы с сайта «Производство»)
  db.run(`
    CREATE TABLE IF NOT EXISTS project_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      task_tags TEXT,
      description TEXT,
      budget TEXT,
      images_json TEXT,
      name TEXT NOT NULL,
      company TEXT,
      phone TEXT,
      email TEXT NOT NULL,
      comment TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`, (err) => {
    if (err) console.error('❌ Ошибка project_requests:', err.message);
    else console.log('✅ Таблица project_requests готова');
  });

  // 6. Таблица пользователей для авторизации
  db.run(`
    CREATE TABLE IF NOT EXISTS auth_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      client_id INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (client_id) REFERENCES clients (id)
    )`, (err) => {
    if (err) console.error('❌ Ошибка auth_users:', err.message);
    else console.log('✅ Таблица auth_users готова');
  });
  // Миграция: добавляем колонку images_json, если её ещё нет
  db.run('ALTER TABLE project_requests ADD COLUMN images_json TEXT', (err) => {
    if (err && !String(err.message).includes('duplicate column name')) {
      console.error('❌ Ошибка миграции project_requests.images_json:', err.message);
    }
  });
  // Нормализация: product.category_id как slug (строка) → числовой id категории
  db.run(
    `UPDATE products SET category_id = (SELECT id FROM categories WHERE slug = products.category_id LIMIT 1) WHERE typeof(category_id) = 'text'`,
    (err) => {
      if (err) console.error('❌ Ошибка миграции products.category_id:', err.message);
    }
  );
});

// 🟡 КЛИЕНТЫ (CRUD)
app.get('/api/clients', (req, res) => {
  db.all(`
    SELECT id, first_name || ' ' || COALESCE(middle_name, '') || ' ' || last_name AS full_name,
           email, phone,
           postcode || ' ' || COALESCE(city, '') || ', ' || COALESCE(street, '') || ', д. ' || COALESCE(house, '') ||
           CASE WHEN building != '' THEN ' к' || building ELSE '' END ||
           CASE WHEN apartment != '' THEN ', кв ' || apartment ELSE '' END ||
           CASE WHEN entrance != '' THEN ', пд' || entrance ELSE '' END ||
           CASE WHEN floor != '' THEN ', эт ' || floor ELSE '' END AS address,
           status, created_at
    FROM clients ORDER BY created_at DESC
  `, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/clients', (req, res) => {
  const { first_name, middle_name, last_name, email, phone, city, street, house, building, apartment, postcode, entrance, floor } = req.body;
  db.run(`INSERT INTO clients (first_name, middle_name, last_name, email, phone, city, street, house, building, apartment, postcode, entrance, floor)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [first_name, middle_name, last_name, email, phone, city, street, house, building, apartment, postcode, entrance, floor],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID, message: 'Клиент добавлен' });
    });
});

app.delete('/api/clients/:id', (req, res) => {
  const { id } = req.params;
  db.run('DELETE FROM clients WHERE id = ?', [id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ deleted: this.changes });
  });
});

app.put('/api/clients/:id', (req, res) => {
  const { id } = req.params;
  const { first_name, middle_name, last_name, email, phone, city, street, house, building, apartment, postcode, entrance, floor } = req.body;
  db.run(`UPDATE clients SET first_name = ?, middle_name = ?, last_name = ?, email = ?, phone = ?,
          city = ?, street = ?, house = ?, building = ?, apartment = ?, postcode = ?, entrance = ?, floor = ?
          WHERE id = ?`,
    [first_name, middle_name, last_name, email, phone, city, street, house, building, apartment, postcode, entrance, floor, id],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ updated: this.changes });
    });
});

// 🟢 КАТЕГОРИИ (CRUD)
app.get('/api/categories', (req, res) => {
  db.all(`SELECT id, name, slug, description, image_url, sort_order, is_active 
          FROM categories WHERE is_active = 1 ORDER BY sort_order, name`, 
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    });
});

app.post('/api/categories', (req, res) => {
  const { name, slug, description, image_url } = req.body;
  const safeSlug = slug || name.toLowerCase().replace(/[^a-zа-я0-9\s-]/g, '').trim().replace(/\s+/g, '-');
  
  db.run(
    'INSERT INTO categories (name, slug, description, image_url) VALUES (?, ?, ?, ?)',
    [name, safeSlug, description, image_url],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID, message: 'Категория добавлена' });
    }
  );
});

// 🟢 ТОВАРЫ (полная логика с фильтрами ?category=divany&color=серый)
app.get('/api/products', (req, res) => {
  const { category, color } = req.query;
  
  let sql = `
    SELECT 
      p.id, p.name, p.description, p.price, p.old_price, p.material, p.dimensions, p.stock, p.status, p.created_at,
      c.name as category_name, c.slug as category_slug,
      CASE WHEN p.old_price > 0 THEN 
        ROUND(100 - (p.price/p.old_price)*100) || '%' 
      ELSE NULL END AS discount
    FROM products p 
    LEFT JOIN categories c ON (c.id = p.category_id OR (typeof(p.category_id) = 'text' AND c.slug = p.category_id))
  `;
  let params = [];
  
  if (category) {
    sql += ` WHERE c.slug = ?`;
    params.push(category);
  }
  sql += ` ORDER BY p.created_at DESC`;
  
  db.all(sql, params, (err, products) => {
    if (err) return res.status(500).json({ error: err.message });
    
    const productIds = products.map(p => p.id);
    if (productIds.length === 0) return res.json([]);
    
    const colorFilter = color ? 'AND color = ?' : '';
    db.all(`
      SELECT product_id, image_url, color, is_main 
      FROM product_images 
      WHERE product_id IN (${productIds.map(() => '?').join(',')}) ${colorFilter}
      ORDER BY is_main DESC, id
    `, [...productIds, ...(color ? [color] : [])], (err, images) => {
      if (err) return res.status(500).json({ error: err.message });
      
      const imagesByProduct = {};
      images.forEach(img => {
        if (!imagesByProduct[img.product_id]) imagesByProduct[img.product_id] = [];
        imagesByProduct[img.product_id].push({ ...img, url: img.image_url });
      });

      const result = products.map(product => ({
        ...product,
        images: imagesByProduct[product.id] || []
      }));

      res.json(result);
    });
  });
});

// 🟢 POST ТОВАР (🎯 ГЛАВНЫЙ ФИКС!)
app.post('/api/products', (req, res) => {
  let { name, description, category_id, category_slug, price, old_price, material, dimensions, stock, status, images = [] } = req.body;
  
  // Если передан slug категории (строка) — находим id по slug
  const resolveCategoryId = (done) => {
    if (category_id != null && Number.isInteger(Number(category_id))) {
      return done(null, Number(category_id));
    }
    const slug = category_slug || category_id;
    if (!slug) return done(null, null);
    db.get('SELECT id FROM categories WHERE slug = ?', [String(slug)], (err, row) => {
      if (err) return done(err, null);
      done(null, row ? row.id : null);
    });
  };

  resolveCategoryId((err, resolvedCategoryId) => {
    if (err) return res.status(500).json({ error: err.message });
    category_id = resolvedCategoryId;

    console.log('📤 Создание товара:', { name, category_id, price, images: images.length });

    if (!name || category_id == null || !price || price <= 0) {
      const msg = category_id == null && (category_slug || req.body.category_id)
        ? 'Категория не найдена в БД. Перезапустите бэкенд, чтобы подгрузить категории по умолчанию.'
        : 'Заполните название, категорию и цену';
      return res.status(400).json({ error: msg });
    }

    const finalStatus = typeof status === 'string' && status.length ? status : 'available';

    db.run(
    `INSERT INTO products (name, description, category_id, price, old_price, material, dimensions, stock, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [name, description || null, category_id, price, old_price || null, material || null, dimensions || null, stock || 0, finalStatus],
    function(err) {
      if (err) {
        console.error('❌ Ошибка создания товара:', err);
        return res.status(500).json({ error: err.message });
      }
      
      const productId = this.lastID;
      console.log('✅ Товар создан ID:', productId);
      
      // Добавляем изображения
      if (images && images.length > 0) {
        images.forEach((img, index) => {
          // фронт сейчас может не передавать цвет — подставляем дефолтный,
          // иначе картинка вообще не сохранится
          if (img && img.url) {
            const color = img.color && String(img.color).trim().length > 0
              ? String(img.color).trim()
              : 'универсальный';

            db.run(
              'INSERT INTO product_images (product_id, image_url, color, is_main) VALUES (?, ?, ?, ?)',
              [productId, img.url, color, img.is_main ? 1 : (index === 0 ? 1 : 0)],
              function(err) {
                if (err) console.error('❌ Ошибка изображения:', err);
              }
            );
          }
        });
      }
      
      res.json({ id: productId, message: 'Товар добавлен успешно!' });
    }
  );
  });
});

// 🟢 POST запрос проекта из формы «Заказать проект»
app.post('/api/project-requests', (req, res) => {
  const {
    title,
    taskTags = [],
    description,
    budget,
    images = [],
    name,
    company,
    phone,
    email,
    comment,
  } = req.body;

  if (!title || !name || !email) {
    return res.status(400).json({ error: 'Заполните название проекта, имя и email' });
  }

  const task_tags = Array.isArray(taskTags) ? taskTags.join(',') : (taskTags || null);
  const images_json = Array.isArray(images) && images.length ? JSON.stringify(images) : null;

  db.run(
    `INSERT INTO project_requests (title, task_tags, description, budget, images_json, name, company, phone, email, comment)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [title, task_tags, description || null, budget || null, images_json, name, company || null, phone || null, email, comment || null],
    function(err) {
      if (err) {
        console.error('❌ Ошибка project_requests:', err);
        return res.status(500).json({ error: err.message });
      }
      res.status(201).json({ id: this.lastID, message: 'Запрос проекта сохранён' });
    }
  );
});

// 🟢 GET список запросов проектов (для CRM)
app.get('/api/project-requests', (req, res) => {
  db.all(
    `SELECT id, title, task_tags, description, budget, images_json, name, company, phone, email, comment, created_at
     FROM project_requests
     ORDER BY created_at DESC`,
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    }
  );
});

// 🟢 Регистрация пользователя (создаёт запись в clients)
app.post('/api/auth/register', (req, res) => {
  const { full_name, email, phone, password } = req.body;
  if (!full_name || !email || !password) {
    return res.status(400).json({ error: 'Укажите ФИО, email и пароль' });
  }

  db.get('SELECT id FROM auth_users WHERE email = ?', [email], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (row) return res.status(409).json({ error: 'Пользователь с таким email уже существует' });

    const parts = full_name.trim().split(/\s+/);
    const first_name = parts[0] || '';
    const last_name = parts.slice(1).join(' ') || first_name;

    db.run(
      `INSERT INTO clients (first_name, middle_name, last_name, email, phone, city, street, house, building, apartment, postcode, entrance, floor)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [first_name, null, last_name, email, phone || null, null, null, null, null, null, null, null, null],
      function(clientErr) {
        if (clientErr) return res.status(500).json({ error: clientErr.message });

        const client_id = this.lastID;
        db.run(
          'INSERT INTO auth_users (email, password, client_id) VALUES (?, ?, ?)',
          [email, password, client_id],
          function(authErr) {
            if (authErr) return res.status(500).json({ error: authErr.message });
            const fullNameForResponse = [first_name, last_name].filter(Boolean).join(' ');
            res.status(201).json({
              client_id,
              email,
              full_name: fullNameForResponse,
              phone: phone || null,
            });
          }
        );
      }
    );
  });
});

// 🟢 Вход по email и паролю
app.post('/api/auth/login', (req, res) => {
  const { login, password } = req.body;
  if (!login || !password) {
    return res.status(400).json({ error: 'Укажите email и пароль' });
  }

  db.get(
    `SELECT a.id, a.email, a.password, a.client_id,
            c.first_name, c.middle_name, c.last_name, c.phone
     FROM auth_users a
     LEFT JOIN clients c ON a.client_id = c.id
     WHERE a.email = ?`,
    [login],
    (err, user) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!user || user.password !== password) {
        return res.status(401).json({ error: 'Неверный email или пароль' });
      }
      const fullName =
        [user.first_name, user.middle_name, user.last_name]
          .filter(Boolean)
          .join(' ') || null;
      res.json({
        success: true,
        email: user.email,
        client_id: user.client_id,
        full_name: fullName,
        phone: user.phone || null,
      });
    }
  );
});

// 🟡 Адреса клиентов (мульти-адреса для доставки)
app.get('/api/client-addresses', (req, res) => {
  const { client_id } = req.query;
  if (!client_id) {
    return res.status(400).json({ error: 'client_id обязателен' });
  }
  db.all(
    `SELECT id, client_id, label, city, street, house, building, apartment,
            postcode, entrance, floor, is_default, created_at
     FROM client_addresses
     WHERE client_id = ?
     ORDER BY is_default DESC, created_at DESC`,
    [client_id],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    }
  );
});

app.post('/api/client-addresses', (req, res) => {
  const {
    client_id,
    label,
    city,
    street,
    house,
    building,
    apartment,
    postcode,
    entrance,
    floor,
    is_default,
  } = req.body;

  if (!client_id) {
    return res.status(400).json({ error: 'client_id обязателен' });
  }

  const insertAddress = () => {
    db.run(
      `INSERT INTO client_addresses
       (client_id, label, city, street, house, building, apartment, postcode, entrance, floor, is_default)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        client_id,
        label || null,
        city || null,
        street || null,
        house || null,
        building || null,
        apartment || null,
        postcode || null,
        entrance || null,
        floor || null,
        is_default ? 1 : 0,
      ],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.status(201).json({ id: this.lastID });
      }
    );
  };

  if (is_default) {
    db.run(
      'UPDATE client_addresses SET is_default = 0 WHERE client_id = ?',
      [client_id],
      (err) => {
        if (err) return res.status(500).json({ error: err.message });
        insertAddress();
      }
    );
  } else {
    insertAddress();
  }
});

app.put('/api/client-addresses/:id', (req, res) => {
  const { id } = req.params;
  const {
    label,
    city,
    street,
    house,
    building,
    apartment,
    postcode,
    entrance,
    floor,
    is_default,
    client_id,
  } = req.body;

  const updateAddress = () => {
    db.run(
      `UPDATE client_addresses
       SET label = ?, city = ?, street = ?, house = ?, building = ?,
           apartment = ?, postcode = ?, entrance = ?, floor = ?, is_default = COALESCE(?, is_default)
       WHERE id = ?`,
      [
        label || null,
        city || null,
        street || null,
        house || null,
        building || null,
        apartment || null,
        postcode || null,
        entrance || null,
        floor || null,
        typeof is_default === 'number' || typeof is_default === 'boolean'
          ? (is_default ? 1 : 0)
          : null,
        id,
      ],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ updated: this.changes });
      }
    );
  };

  if (is_default && client_id) {
    db.run(
      'UPDATE client_addresses SET is_default = 0 WHERE client_id = ?',
      [client_id],
      (err) => {
        if (err) return res.status(500).json({ error: err.message });
        updateAddress();
      }
    );
  } else {
    updateAddress();
  }
});

// 🟢 GET товар по ID
app.get('/api/products/:id', (req, res) => {
  const { id } = req.params;
  db.get('SELECT * FROM products WHERE id = ?', [id], (err, product) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!product) return res.status(404).json({ error: 'Товар не найден' });
    
    db.all('SELECT * FROM product_images WHERE product_id = ? ORDER BY is_main DESC', [id], (err, images) => {
      if (err) return res.status(500).json({ error: err.message });
      const imagesWithUrl = (images || []).map(img => ({ ...img, url: img.image_url }));
      res.json({ ...product, images: imagesWithUrl });
    });
  });
});

// 🟢 PUT обновить товар (включая изображения)
app.put('/api/products/:id', (req, res) => {
  const { id } = req.params;
  const { name, description, category_id, price, old_price, material, dimensions, stock, status, images = [] } = req.body;

  db.run(
    `UPDATE products SET 
     name = ?, description = ?, category_id = ?, price = ?, old_price = ?,
     material = ?, dimensions = ?, stock = ?, status = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [name, description || null, category_id, price, old_price || null, material || null, dimensions || null, stock || 0, status || 'available', id],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });

      db.run('DELETE FROM product_images WHERE product_id = ?', [id], function(delErr) {
        if (delErr) return res.status(500).json({ error: delErr.message });

        const toInsert = (images || []).filter(img => img && img.url);
        if (toInsert.length === 0) return res.json({ updated: 1, message: 'Товар обновлен' });

        let done = 0;
        toInsert.forEach((img, index) => {
          const color = img.color && String(img.color).trim().length > 0
            ? String(img.color).trim()
            : 'универсальный';
          db.run(
            'INSERT INTO product_images (product_id, image_url, color, is_main) VALUES (?, ?, ?, ?)',
            [id, img.url, color, img.is_main ? 1 : (index === 0 ? 1 : 0)],
            function(insErr) {
              if (insErr) console.error('❌ Ошибка изображения при обновлении:', insErr);
              done++;
              if (done === toInsert.length) res.json({ updated: 1, message: 'Товар обновлен' });
            }
          );
        });
      });
    }
  );
});

// 🟢 DELETE товар (CASCADE удалит изображения)
app.delete('/api/products/:id', (req, res) => {
  const { id } = req.params;
  db.run('DELETE FROM products WHERE id = ?', [id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ deleted: this.changes, message: 'Товар удален' });
  });
});

app.listen(port, () => {
  console.log(`🚀 Backend: http://localhost:${port}`);
  console.log(`📱 Клиенты: GET/POST /api/clients`);
  console.log(`🛍️  Категории: GET/POST /api/categories`);
  console.log(`🛒 Товары: GET/POST /api/products?category=divany&color=серый`);
  console.log(`🖼️  Изображения: автоматом с товарами`);
});

process.on('SIGINT', () => {
  db.close((err) => {
    if (err) console.error(err.message);
    console.log('✅ БД закрыта');
    process.exit(0);
  });
});
