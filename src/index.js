const express = require('express');
const cors = require('cors');

const app = express();
const port = 5001;

app.use(cors({
  origin: 'http://localhost:5173',
  credentials: true
}));
app.use(express.json());

// временный «пользователь» для входа
const USER = {
  login: 'admin',
  password: '123456',
  token: 'test-token-123' // фейковый токен для примера
};

const clients = [
  { id: 1, name: 'Иван Иванов', phone: '+7 900 000-00-01', note: 'Любит светлую мебель' },
  { id: 2, name: 'Мария Петрова', phone: '+7 900 000-00-02', note: 'Просила счёт по email' }
];

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

// вход в систему
app.post('/api/auth/login', (req, res) => {
  const { login, password } = req.body;

  if (login === USER.login && password === USER.password) {
    return res.json({
      token: USER.token,
      user: { login: USER.login }
    });
  }

  return res.status(401).json({ error: 'Неверный логин или пароль' });
});

// middleware для проверки токена
function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization; // например: "Bearer test-token-123"

  if (!authHeader) {
    return res.status(401).json({ error: 'Нет токена' });
  }

  const [type, token] = authHeader.split(' ');

  if (type !== 'Bearer' || token !== USER.token) {
    return res.status(401).json({ error: 'Неверный токен' });
  }

  next();
}

// защищённый маршрут
app.get('/api/clients', authMiddleware, (req, res) => {
  res.json(clients);
});

app.listen(port, () => {
  console.log(`Backend running on http://localhost:${port}`);
});
