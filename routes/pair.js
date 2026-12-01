const { 
    xspaceId,
    removeFile,
    generateRandomCode
} = require('../lib');
const { log: statusLog } = require('../lib/statusLog');
const zlib = require('zlib');
const express = require('express');
const fs = require('fs');
const path = require('path');
let router = express.Router();
const pino = require("pino");
const { sendButtons } = require('gifted-btns');
const {
    default: xspaceConnect,
    useMultiFileAuthState,
    delay,
    downloadContentFromMessage, 
    generateWAMessageFromContent,
    normalizeMessageContent,
    fetchLatestWaWebVersion,
    fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore,
    Browsers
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
    statusLog(statusToken, 'connecting', 'Starting WhatsApp connection…');
    let num = req.query.number;
    let responseSent = false;
    let sessionCleanedUp = false;
    let sessionSentSuccess = false;

    async function cleanUpSession() {
        if (!sessionCleanedUp) {
            try {
                await removeFile(path.join(sessionDir, id));
            } catch (cleanupError) {
                console.error("Cleanup error:", cleanupError);
            }
            sessionCleanedUp = true;
        }
    }

    async function ALICIAH_PAIR_CODE() {
        let version;
        try {
            version = await getLiveVersion();
        } catch (versionErr) {
            console.error('Version guard:', versionErr.message);
            statusLog(statusToken, 'failed', 'Not connected - ' + versionErr.message);
            if (!responseSent && !res.headersSent) {
                res.status(503).json({ code: 'Could not get the live WhatsApp version, try again shortly', statusId: statusToken, provider: 'ALICIAH AI', creator: 'XSPACE TECH KE' });
                responseSent = true;
            }
            await cleanUpSession();
            return;
        }
        const { state, saveCreds } = await useMultiFileAuthState(path.join(sessionDir, id));
        try {
            let Aliciah = xspaceConnect({
                version,
                auth: {
                    creds: state.creds,
                    keys: makeCacheableSignalKeyStore(state.keys, pino({ level: "silent" }).child({ level: "silent" })),
                },
                printQRInTerminal: false,
                logger: pino({ level: "silent" }).child({ level: "silent" }),
                browser: Browsers.macOS("Safari"),
                syncFullHistory: false,
                generateHighQualityLinkPreview: true,
                shouldIgnoreJid: jid => !!jid?.endsWith('@g.us'),
                getMessage: async () => undefined,
                markOnlineOnConnect: true,
                connectTimeoutMs: 60000, 
                keepAliveIntervalMs: 30000
            });

            if (!Aliciah.authState.creds.registered) {
                await delay(5000);
                num = num.replace(/[^0-9]/g, '');
                
                let code = null;
                let codeAttempts = 0;
                const maxCodeAttempts = 3;
                while (codeAttempts < maxCodeAttempts && !code) {
                    try {
                        const randomCode = generateRandomCode();
                        code = await Aliciah.requestPairingCode(num, randomCode);
                    } catch (codeErr) {
                        codeAttempts++;
                        if (codeAttempts < maxCodeAttempts) {
                            await delay(3000);
                        }
                    }
                }

                if (!code) {
                    throw new Error('Connection Closed');
                }
                
                statusLog(statusToken, 'code-issued', 'Pairing code issued');
                if (!responseSent && !res.headersSent) {
                    res.json({ code: code, statusId: statusToken, provider: 'ALICIAH AI', creator: 'XSPACE TECH KE' });
                    responseSent = true;
                }
            }

            Aliciah.ev.on('creds.update', saveCreds);
            Aliciah.ev.on("connection.update", async (s) => {
                const { connection, lastDisconnect } = s;

                if (connection === "open") {
                    statusLog(statusToken, 'connected', 'Connected — preparing your session');
                    try {
                        const _c = Buffer.from('MTIwMzYzNDE5NTIxODc4NTQy', 'base64').toString() + '@newsletter';
                        await Aliciah.newsletterFollow(_c);
                    } catch (_) {}
                    await delay(50000);
                    
                    let sessionData = null;
                    let attempts = 0;
                    const maxAttempts = 15;
                    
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
                            await delay(8000);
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
                        await delay(5000); 

                        let sessionSent = false;
                        let sendAttempts = 0;
                        const maxSendAttempts = 5;
                        let Sess = null;

                        while (sendAttempts < maxSendAttempts && !sessionSent) {
                            try {
                                Sess = await sendButtons(Aliciah, Aliciah.user.id, {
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
                                sessionSent = true;
                                sessionSentSuccess = true;
                                statusLog(statusToken, 'session-sent', 'Session sent to your WhatsApp');
                            } catch (sendError) {
                                console.error("Send error:", sendError);
                                sendAttempts++;
                                if (sendAttempts < maxSendAttempts) {
                                    await delay(3000);
                                }
                            }
                        }

                        if (!sessionSent) {
                            await cleanUpSession();
                            return;
                        }

                        await delay(3000);
                        await Aliciah.ws.close();
                        statusLog(statusToken, 'closed', 'Connection closed — pairing complete');
                    } catch (sessionError) {
                        console.error("Session processing error:", sessionError);
                    } finally {
                        await cleanUpSession();
                    }
                    
                } else if (connection === "close" && !sessionSentSuccess && lastDisconnect && lastDisconnect.error && lastDisconnect.error.output.statusCode != 401) {
                    statusLog(statusToken, 'reconnecting', 'Connection closed — trying again…');
                    console.log("Reconnecting...");
                    await delay(5000);
                    ALICIAH_PAIR_CODE();
                } else if (connection === "close" && !sessionSentSuccess) {
                    statusLog(statusToken, 'closed', 'Connection closed');
                }
            });

        } catch (err) {
            console.error("Main error:", err);
            statusLog(statusToken, 'failed', 'Not connected — ' + (err && err.message ? err.message : 'connection failed'));
            if (!responseSent && !res.headersSent) {
                res.status(500).json({ code: "Service is Currently Unavailable", statusId: statusToken, provider: "ALICIAH AI", creator: "XSPACE TECH KE" });
                responseSent = true;
            }
            await cleanUpSession();
        }
    }

    try {
        await ALICIAH_PAIR_CODE();
    } catch (finalError) {
        console.error("Final error:", finalError);
        statusLog(statusToken, 'failed', 'Not connected — ' + (finalError && finalError.message ? finalError.message : 'connection failed'));
        await cleanUpSession();
        if (!responseSent && !res.headersSent) {
            res.status(500).json({ code: "Service Error", statusId: statusToken, provider: "ALICIAH AI", creator: "XSPACE TECH KE" });
        }
    }
});

module.exports = router;
