const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();

const app = express();
const port = 5001;

app.use(cors({ origin: 'http://localhost:5173', credentials: true }));
app.use(express.json());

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
    else console.log('✅ Таблица categories готова');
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
    JOIN categories c ON p.category_id = c.id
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
        imagesByProduct[img.product_id].push(img);
      });
      
      const result = products.map(product => ({
        ...product,
        images: imagesByProduct[product.id] || [],
        availableColors: [...new Set(imagesByProduct[product.id]?.map(img => img.color) || [])]
      }));
      
      res.json(result);
    });
  });
});

// 🟢 POST ТОВАР (🎯 ГЛАВНЫЙ ФИКС!)
app.post('/api/products', (req, res) => {
  const { name, description, category_id, price, old_price, material, dimensions, stock, images = [] } = req.body;
  
  console.log('📤 Создание товара:', { name, category_id, price, images: images.length });
  
  // Проверяем обязательные поля
  if (!name || !category_id || !price || price <= 0) {
    return res.status(400).json({ error: 'Заполните название, категорию и цену' });
  }
  
  db.run(
    `INSERT INTO products (name, description, category_id, price, old_price, material, dimensions, stock)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [name, description || null, category_id, price, old_price || null, material || null, dimensions || null, stock || 0],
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
          if (img.url && img.color) {
            db.run(
              'INSERT INTO product_images (product_id, image_url, color, is_main) VALUES (?, ?, ?, ?)',
              [productId, img.url, img.color, img.is_main ? 1 : (index === 0 ? 1 : 0)],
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

// 🟢 GET товар по ID
app.get('/api/products/:id', (req, res) => {
  const { id } = req.params;
  db.get('SELECT * FROM products WHERE id = ?', [id], (err, product) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!product) return res.status(404).json({ error: 'Товар не найден' });
    
    db.all('SELECT * FROM product_images WHERE product_id = ? ORDER BY is_main DESC', [id], (err, images) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ ...product, images });
    });
  });
});

// 🟢 PUT обновить товар
app.put('/api/products/:id', (req, res) => {
  const { id } = req.params;
  const { name, description, category_id, price, old_price, material, dimensions, stock } = req.body;
  
  db.run(
    `UPDATE products SET 
     name = ?, description = ?, category_id = ?, price = ?, old_price = ?,
     material = ?, dimensions = ?, stock = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [name, description || null, category_id, price, old_price || null, material || null, dimensions || null, stock || 0, id],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ updated: this.changes, message: 'Товар обновлен' });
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
