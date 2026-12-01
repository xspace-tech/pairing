const express = require('express');
const statusLog = require('../lib/statusLog');

const PROVIDER = 'ALICIAH AI';
const CREATOR = 'XSPACE TECH KE';

const statusRoute = express.Router();
statusRoute.get('/:token', (req, res) => {
    const record = statusLog.get(req.params.token);
    if (!record) {
        return res.status(404).json({ code: 'Unknown status id', provider: PROVIDER, creator: CREATOR });
    }
    const last = record.events[record.events.length - 1];
    res.json({
        statusId: req.params.token,
        state: last ? last.state : 'waiting',
        events: record.events,
        provider: PROVIDER,
        creator: CREATOR
    });
});

const qrImageRoute = express.Router();
qrImageRoute.get('/:token', (req, res) => {
    const record = statusLog.get(req.params.token);
    if (!record) {
        return res.status(404).json({ code: 'Unknown status id', provider: PROVIDER, creator: CREATOR });
    }
    if (record.qrImage) {
        return res.json({ image: record.qrImage, provider: PROVIDER, creator: CREATOR });
    }
    const terminal = record.events.some((e) => e.state === 'failed' || e.state === 'closed');
    if (terminal) {
        return res.status(410).json({ code: 'QR code no longer available', provider: PROVIDER, creator: CREATOR });
    }
    return res.status(202).json({ code: 'QR code not ready yet', provider: PROVIDER, creator: CREATOR });
});

module.exports = { statusRoute, qrImageRoute };
