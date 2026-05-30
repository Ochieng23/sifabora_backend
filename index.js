require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const authRoutes = require('./routes/auth');
const requestRoutes = require('./routes/requests');
const aiRoutes = require('./routes/ai');
const uploadRoutes = require('./routes/uploads');
const heroRoutes = require('./routes/hero');
const { seedAdmin } = require('./services/seed');

const app = express();

app.use(helmet());
app.use(cors({
  origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  credentials: true,
}));
app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());

app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false }));
app.use('/api/auth', authRoutes);
app.use('/api/requests', requestRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/hero', heroRoutes);

app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
});

const MONGO_OPTS = {
  dbName: process.env.DB_NAME || 'sifaboradb',
  tls: true,
  tlsAllowInvalidCertificates: false,
  retryWrites: false,
};

mongoose.connect(process.env.COSMOS_URI, MONGO_OPTS)
  .then(async () => {
    console.log('Connected to Azure Cosmos DB (MongoDB API)');
    await seedAdmin();
    const port = process.env.PORT || 5000;
    app.listen(port, () => console.log(`Server running on port ${port}`));
  })
  .catch(err => {
    console.error('DB connection error:', err.message);
    process.exit(1);
  });
