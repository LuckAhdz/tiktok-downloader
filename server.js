require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const rateLimit = require('express-rate-limit');

const app = express();
const PORT = process.env.PORT || 3000;

// Configurar Rate Limiting: 30 requests por minuto por IP
const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: { error: 'Demasiadas solicitudes, por favor intenta más tarde.' }
});

// Middlewares
app.use(cors());
app.use(express.json());
app.use(express.static('public'));
app.use('/api/', limiter);

const fetchWithRetry = async (videoUrl) => {
  const endpoints = [
    `https://tikwm.com/api/?url=${encodeURIComponent(videoUrl)}&hd=1`,
    `https://api.tikwm.com/api/?url=${encodeURIComponent(videoUrl)}&hd=1`,
    `https://www.tikwm.com/api/?url=${encodeURIComponent(videoUrl)}&hd=1`
  ];

  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  };

  for (const endpoint of endpoints) {
    try {
      const response = await axios.get(endpoint, { headers, timeout: 15000 });
      if (response.data && response.data.code === 0 && response.data.data) {
        return { success: true, data: response.data.data };
      } else if (response.data && response.data.msg) {
        return { success: false, error: response.data.msg || 'Error al obtener la información del video' };
      }
    } catch (error) {
      console.warn(`Intento fallido a ${endpoint}: ${error.message}`);
    }
  }

  return { success: false, error: "No se pudo conectar con el servicio. Intenta de nuevo en unos segundos." };
};

// POST /api/fetch - Procesar URLs
app.post('/api/fetch', async (req, res) => {
  const { urls } = req.body;
  
  if (!urls || !Array.isArray(urls)) {
    return res.status(400).json({ error: 'Formato inválido. Se espera un array de URLs.' });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  for (let i = 0; i < urls.length; i++) {
    const url = urls[i];
    const result = await fetchWithRetry(url);
    
    let formattedResult;
    if (result.success) {
      formattedResult = {
        url: url,
        success: true,
        title: result.data.title || 'Video de TikTok',
        cover: result.data.cover,
        play: result.data.play,
        id: result.data.id || Date.now().toString()
      };
    } else {
      formattedResult = {
        url: url,
        success: false,
        error: result.error
      };
    }

    res.write(`data: ${JSON.stringify(formattedResult)}\n\n`);
    
    if (i < urls.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 1200));
    }
  }

  res.write('data: [DONE]\n\n');
  res.end();
});

// GET /api/health - Verificar conexión con la API
app.get('/api/health', async (req, res) => {
  try {
    await axios.get('https://tikwm.com/api/', {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      },
      timeout: 15000
    });
    res.json({ status: 'ok', message: 'Conexión a la API de TikWM exitosa' });
  } catch (error) {
    res.status(503).json({ status: 'error', message: 'No se pudo conectar con la API de TikWM', details: error.message });
  }
});

// GET /api/download - Proxy para el video
app.get('/api/download', async (req, res) => {
  const { url, filename } = req.query;

  if (!url) {
    return res.status(400).json({ error: 'URL del video requerida.' });
  }

  try {
    const response = await axios({
      method: 'GET',
      url: url,
      responseType: 'stream',
      timeout: 15000, // 15 segundos para empezar a descargar
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      }
    });

    const finalFilename = filename || 'tiktok-video.mp4';
    
    res.setHeader('Content-Disposition', `attachment; filename="${finalFilename}"`);
    res.setHeader('Content-Type', 'video/mp4');

    response.data.pipe(res);
  } catch (error) {
    console.error('Error al descargar el video:', error.message);
    res.status(500).json({ error: 'Error al descargar el video', details: error.message });
  }
});

app.get('/', (req, res) => {
  res.sendFile(__dirname + '/public/index.html');
});

app.listen(PORT, () => {
  console.log(`Servidor iniciado en http://localhost:${PORT}`);
});

/*
# Instalación
npm install
npm run dev

# Producción
npm start
# Abre http://localhost:3000
*/
