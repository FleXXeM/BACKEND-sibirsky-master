const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();

const app = express();
const port = 5001;

app.use(cors({ origin: 'http://localhost:5173', credentials: true }));
app.use(express.json());

// Подключение БД (создаст crm.db)
const db = new sqlite3.Database('crm.db', (err) => {
  if (err) console.error('❌ Ошибка БД:', err.message);
  else console.log('✅ SQLite подключена: crm.db');
  
  // Создание таблицы клиентов
  db.run(`
    CREATE TABLE IF NOT EXISTS clients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      first_name TEXT NOT NULL,
      middle_name TEXT,
      last_name TEXT NOT NULL,
      email TEXT UNIQUE,
      phone TEXT,
      city TEXT,
      street TEXT,
      house TEXT,
      building TEXT,
      apartment TEXT,
      postcode TEXT,
      entrance TEXT,
      floor TEXT,
      status TEXT DEFAULT 'new',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `, (err) => {
    if (err) console.error('❌ Ошибка создания таблицы:', err.message);
    else console.log('✅ Таблица clients готова');
  });
});

// 🟢 GET все клиенты с адресом
app.get('/api/clients', (req, res) => {
  db.all(`
    SELECT 
      id,
      first_name || ' ' || COALESCE(middle_name, '') || ' ' || last_name AS full_name,
      email, 
      phone,
      postcode || ' ' || COALESCE(city, '') || ', ' || COALESCE(street, '') || ', д. ' || COALESCE(house, '') ||
      CASE WHEN building != '' THEN ' к' || building ELSE '' END ||
      CASE WHEN apartment != '' THEN ', кв ' || apartment ELSE '' END ||
      CASE WHEN entrance != '' THEN ', пд' || entrance ELSE '' END ||
      CASE WHEN floor != '' THEN ', эт ' || floor ELSE '' END AS address,
      status, created_at 
    FROM clients 
    ORDER BY created_at DESC
  `, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// 🟢 POST новый клиент (все поля!)
app.post('/api/clients', (req, res) => {
  const {
    first_name, middle_name, last_name, email, phone,
    city, street, house, building, apartment, postcode, entrance, floor
  } = req.body;
  
  db.run(
    `INSERT INTO clients 
     (first_name, middle_name, last_name, email, phone, city, street, house, building, apartment, postcode, entrance, floor)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [first_name, middle_name, last_name, email, phone, city, street, house, building, apartment, postcode, entrance, floor],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID, message: 'Клиент добавлен' });
    }
  );
});

// 🟢 DELETE клиент
app.delete('/api/clients/:id', (req, res) => {
  const { id } = req.params;
  db.run('DELETE FROM clients WHERE id = ?', [id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ deleted: this.changes });
  });
});

// 🟢 PUT обновить клиента
app.put('/api/clients/:id', (req, res) => {
  const { id } = req.params;
  const {
    first_name, middle_name, last_name, email, phone,
    city, street, house, building, apartment, postcode, entrance, floor
  } = req.body;
  
  db.run(
    `UPDATE clients SET 
     first_name = ?, middle_name = ?, last_name = ?, email = ?, phone = ?, 
     city = ?, street = ?, house = ?, building = ?, apartment = ?, postcode = ?, entrance = ?, floor = ?
     WHERE id = ?`,
    [first_name, middle_name, last_name, email, phone, city, street, house, building, apartment, postcode, entrance, floor, id],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ updated: this.changes });
    }
  );
});

app.listen(port, () => {
  console.log(`🚀 Backend: http://localhost:${port}/api/clients`);
});

// Закрытие БД при выключении
process.on('SIGINT', () => {
  db.close((err) => {
    if (err) console.error(err.message);
    console.log('✅ БД закрыта');
    process.exit(0);
  });
});
