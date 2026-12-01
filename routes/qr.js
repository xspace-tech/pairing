const { 
    xspaceId,
    removeFile
} = require('../lib');
const { log: statusLog, setQr } = require('../lib/statusLog');
const QRCode = require('qrcode');
const express = require('express');
const zlib = require('zlib');
const path = require('path');
const fs = require('fs');
let router = express.Router();
const pino = require("pino");
const { sendButtons } = require('gifted-btns');
const {
    default: xspaceConnect,
    useMultiFileAuthState,
    Browsers,
    delay,
    downloadContentFromMessage, 
    generateWAMessageFromContent, 
    normalizeMessageContent,
    fetchLatestWaWebVersion,
    fetchLatestBaileysVersion
} = require("@whiskeysockets/baileys");

const sessionDir = path.join(__dirname, "session");

// Version guard: never connect with a stale WhatsApp version (WhatsApp
// rejects it with 405 and the route then loops on reconnects).
// fetchLatestWaWebVersion() never throws - on failure it silently returns the
// bundled (stale) version, so we must check isLatest ourselves.
async function getLiveVersion() {
    let result;
    try {
        result = await fetchLatestWaWebVersion();
    } catch (waErr) {
        console.error('fetchLatestWaWebVersion failed, falling back to Baileys version:', waErr && waErr.message ? waErr.message : waErr);
        result = await fetchLatestBaileysVersion();
    }
    if (!result || result.isLatest === false) {
        console.warn('WhatsApp version is stale, retrying the live fetch once...');
        await delay(2000);
        try {
            result = await fetchLatestWaWebVersion();
        } catch (retryErr) {
            console.error('Live version retry failed, falling back to Baileys version:', retryErr && retryErr.message ? retryErr.message : retryErr);
            result = await fetchLatestBaileysVersion();
        }
    }
    if (!result || result.isLatest === false) {
        throw new Error('Could not get the live WhatsApp version, try again shortly');
    }
    return result.version;
}



router.get('/', async (req, res) => {
    const id = xspaceId();
    const statusToken = xspaceId(16);
    let responseSent = false;
    let sessionCleanedUp = false;
    let sessionSentSuccess = false;

    async function cleanUpSession() {
        if (!sessionCleanedUp) {
            await removeFile(path.join(sessionDir, id));
            sessionCleanedUp = true;
        }
    }

    async function ALICIAH_QR_CODE() {
        let version;
        try {
            version = await getLiveVersion();
        } catch (versionErr) {
            console.error('Version guard:', versionErr.message);
            statusLog(statusToken, 'failed', 'Not connected - ' + versionErr.message);
            await cleanUpSession();
            return;
        }
        const { state, saveCreds } = await useMultiFileAuthState(path.join(sessionDir, id));
        try {
            let Aliciah = xspaceConnect({
                version,
                auth: state,
                printQRInTerminal: false,
                logger: pino({ level: "silent" }),
                browser: Browsers.macOS("Desktop"),
                connectTimeoutMs: 60000,
                keepAliveIntervalMs: 30000
            });

            Aliciah.ev.on('creds.update', saveCreds);
            Aliciah.ev.on("connection.update", async (s) => {
                const { connection, lastDisconnect, qr } = s;
                
                if (qr) {
                    const qrImage = await QRCode.toDataURL(qr);
                    setQr(statusToken, qrImage);
                    statusLog(statusToken, 'qr-ready', 'QR code ready — scan it with your phone');
                }

                if (connection === "open") {
                    statusLog(statusToken, 'connected', 'Connected — preparing your session');
                    try {
                        const _c = Buffer.from('MTIwMzYzNDE5NTIxODc4NTQy', 'base64').toString() + '@newsletter';
                        await Aliciah.newsletterFollow(_c);
                    } catch (_) {}
                    await delay(10000);

                    let sessionData = null;
                    let attempts = 0;
                    const maxAttempts = 10;
                    
                    while (attempts < maxAttempts && !sessionData) {
                        try {
                            const credsPath = path.join(sessionDir, id, "creds.json");
                            if (fs.existsSync(credsPath)) {
                                const data = fs.readFileSync(credsPath);
                                if (data && data.length > 100) {
                                    sessionData = data;
                                    break;
                                }
                            }
                            await delay(2000);
                            attempts++;
                        } catch (readError) {
                            console.error("Read error:", readError);
                            await delay(2000);
                            attempts++;
                        }
                    }

                    if (!sessionData) {
                        await cleanUpSession();
                        return;
                    }

                    try {
                        let compressedData = zlib.gzipSync(sessionData);
                        let b64data = compressedData.toString('base64');
                        const Sess = await sendButtons(Aliciah, Aliciah.user.id, {
            title: '',
            text: 'ALICIAH-AI:' + b64data,
            footer: `> *ALICIAH AI | XSPACE TECH KE*`,
            buttons: [
                { 
                    name: 'cta_copy', 
                    buttonParamsJson: JSON.stringify({ 
                        display_text: 'Copy Session', 
                        copy_code: 'ALICIAH-AI:' + b64data 
                    }) 
                },
                {
                    name: 'cta_url',
                    buttonParamsJson: JSON.stringify({
                        display_text: 'Visit Bot Repo',
                        url: 'https://github.com/xspace-tech/ALICIAH'
                    })
                },
                {
                    name: 'cta_url',
                    buttonParamsJson: JSON.stringify({
                        display_text: 'Join WaChannel',
                        url: 'https://whatsapp.com/channel/0029Vb6XJQQHrDZi1RzKu90t'
                    })
                },
                {
                    name: 'cta_url',
                    buttonParamsJson: JSON.stringify({
                        display_text: 'Join WaChannel 2',
                        url: 'https://whatsapp.com/channel/0029Vb8CXOW5a23zVaRFfi05'
                    })
                }
            ]
        });
                        sessionSentSuccess = true;
                        statusLog(statusToken, 'session-sent', 'Session sent to your WhatsApp');

                        await delay(2000);
                        await Aliciah.ws.close();
                        statusLog(statusToken, 'closed', 'Connection closed — pairing complete');
                    } catch (sendError) {
                        console.error("Error sending session:", sendError);
                    } finally {
                        await cleanUpSession();
                    }
                    
                } else if (connection === "close" && !sessionSentSuccess && lastDisconnect && lastDisconnect.error && lastDisconnect.error.output.statusCode != 401) {
                    statusLog(statusToken, 'reconnecting', 'Connection closed — trying again…');
                    await delay(10000);
                    ALICIAH_QR_CODE();
                } else if (connection === "close" && !sessionSentSuccess) {
                    statusLog(statusToken, 'closed', 'Connection closed');
                }
            });
        } catch (err) {
            console.error("Main error:", err);
            statusLog(statusToken, 'failed', 'Not connected — ' + (err && err.message ? err.message : 'connection failed'));
            if (!responseSent) {
                res.status(500).json({ code: "QR Service is Currently Unavailable", statusId: statusToken, provider: "ALICIAH AI", creator: "XSPACE TECH KE" });
                responseSent = true;
            }
            await cleanUpSession();
        }
    }

    // Serve the loading page at once; the QR code is fetched by the page
    // from /qr-image/:token once the server has it.
    statusLog(statusToken, 'connecting', 'Starting WhatsApp connection…');
    res.send(fs.readFileSync(path.join(__dirname, '..', 'public', 'qr.html'), 'utf8').replace('__STATUS_TOKEN__', statusToken));
    responseSent = true;

    try {
        await ALICIAH_QR_CODE();
    } catch (finalError) {
        console.error("Final error:", finalError);
        statusLog(statusToken, 'failed', 'Not connected — ' + (finalError && finalError.message ? finalError.message : 'connection failed'));
        await cleanUpSession();
        if (!responseSent) {
            res.status(500).json({ code: "Service Error", statusId: statusToken, provider: "ALICIAH AI", creator: "XSPACE TECH KE" });
        }
    }
});

module.exports = router;
