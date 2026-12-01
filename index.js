const express = require('express');
const path = require('path');
const app = express();
app.set('json spaces', 2);
__path = process.cwd()
const bodyParser = require("body-parser");
const PORT = process.env.PORT || 5000;
const { 
  qrRoute,
  pairRoute
} = require('./routes');
const { statusRoute, qrImageRoute } = require('./routes/status');
require('events').EventEmitter.defaultMaxListeners = 2000;

app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));


app.use('/qr', qrRoute);
app.use('/code', pairRoute);
app.use('/status', statusRoute);
app.use('/qr-image', qrImageRoute);

app.get('/pair', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'pair.html'));
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/pairing', (req, res) => {
  res.redirect('https://github.com/xspace-tech/pairing');
});

app.get('/projects', (req, res) => {
  res.redirect('https://xcasper.space');
});


app.get('/health', (req, res) => {
    res.json({
        status: 200,
        success: true,
        service: 'Pairing',
        provider: 'ALICIAH AI',
        creator: 'XSPACE TECH KE',
        timestamp: new Date().toISOString()
    });
});

const legalPages = ['terms', 'disclaimer', 'acknowledgement', 'license', 'privacy'];
legalPages.forEach((page) => {
  app.get('/' + page, (req, res) => {
    res.sendFile(path.join(__dirname, 'public', page + '.html'));
  });
});

app.use((req, res) => {
  res.status(404).sendFile(path.join(__dirname, 'public', '404.html'));
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`
Deployment Successful!

 Pairing Server Running on http://localhost:` + PORT)
})

module.exports = app