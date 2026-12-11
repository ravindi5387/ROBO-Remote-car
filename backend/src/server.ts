import express from 'express';
import cors from 'cors';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { SerialPortStream as SerialPort } from '@serialport/stream';
import { ReadlineParser } from '@serialport/parser-readline';
import { autoDetect } from '@serialport/bindings-cpp';
import { SerialPort as PortEnumerator } from 'serialport';

const app = express();
app.use(cors({ origin: true }));
app.use(express.json());
const http = createServer(app);
const io = new Server(http, { cors: { origin: true }, transports: ['websocket'] });
const binding = autoDetect();
type LinkState = 'closed' | 'connecting' | 'open' | 'closing';
let serial: SerialPort | null = null;
let serialPath: string | null = null;
let activeBaud: number | null = null;
let linkState: LinkState = 'closed';
let owner: string | null = null;
let speed = 170;
let command = 'S';
let autonomous = false;
let distanceCm: number | null = null;
let protocolVerified = false;
let validFrames = 0;
let lastReceivedAt: number | null = null;
let lastValidFrameAt: number | null = null;
let rxBytes = 0;
let rxLines = 0;
let txBytes = 0;
let lastRawLine = '';
let lastRxHex = '';
let lastTxLine = '';
let lastTxHex = '';
let lastFrameStatus = 'No serial data received yet';
let connectionError = '';
let expectedClose = false;
let shutdownRequested = false;
let lastCommand = Date.now();
let shutdownComplete = false;

const snapshot = () => ({
  connected: linkState === 'open', linkState, port: serialPath, baudRate: activeBaud,
  distanceCm, speed, command: command === 'S' ? 'STOP' : command,
  autonomous, owner, protocolVerified, lastReceivedAt, lastValidFrameAt,
  rxBytes, rxLines, txBytes, lastRawLine, lastRxHex, lastTxLine, lastTxHex, lastFrameStatus, connectionError,
});
const log = (message: string) => io.emit('serial:log', message);
function explainOpenError(path: string, error: Error): string {
  if (/unknown error code 121\b/i.test(error.message)) {
    return `Windows timed out while opening ${path} (system error 121). The gateway released its port reservation. Confirm BM_151 is powered and paired, ${path} is its outgoing Bluetooth SPP port, and no other app is using it. Then toggle Bluetooth off and on, reconnect BM_151 in Windows, and retry.`;
  }
  return `Could not open ${path}: ${error.message}. Close other apps using the COM port and retry.`;
}
function send(line: string): boolean {
  if (!serial?.isOpen) return false;
  const packet = `${line}\n`;
  const bytes = Buffer.from(packet, 'utf8');
  const hex = bytes.toString('hex').match(/../g)?.join(' ') || '';
  serial.write(bytes, error => {
    if (error) {
      log(`TX ERROR ${error.message}`); connectionError = `Serial write failed: ${error.message}`;
      protocolVerified = false; command = 'S'; owner = null; io.emit('telemetry', snapshot()); return;
    }
    txBytes += bytes.length; lastTxLine = line; lastTxHex = hex;
    log(`TX RAW [${hex}] ${JSON.stringify(line)}`); io.emit('telemetry', snapshot());
  });
  return true;
}
function stop(): void {
  command = 'S';
  if (protocolVerified) send('S');
  io.emit('telemetry', snapshot());
}
function finalizeShutdown(): void {
  if (shutdownComplete) return;
  shutdownComplete = true;
  io.close(() => console.log('RoboCar gateway stopped'));
}
function closeSerial(): void {
  if (linkState === 'closing') return;
  if (!serial) { linkState = 'closed'; finalizeShutdownIfNeeded(); return; }
  expectedClose = true;
  linkState = 'closing';
  if (serial.isOpen) {
    const current = serial;
    owner = null;
    const closePort = () => current.close(error => {
      if (error) { connectionError = `Close error: ${error.message}`; log(connectionError); }
    });
    if (protocolVerified) {
      send('S');
      current.drain(error => { if (error) log(`STOP DRAIN ERROR ${error.message}`); closePort(); });
    } else closePort();
  } else if (serial.opening) {
    // Wait for the open callback before closing the Windows COM handle.
  } else {
    serial = null; serialPath = null; activeBaud = null; linkState = 'closed';
    finalizeShutdownIfNeeded();
  }
  io.emit('telemetry', snapshot());
}
function finalizeShutdownIfNeeded(): void {
  if (shutdownRequested && (!serial || linkState === 'closed')) finalizeShutdown();
}
function shutdown(signal: string): void {
  if (shutdownRequested) return;
  shutdownRequested = true;
  log(`GATEWAY ${signal}; closing Bluetooth serial link`);
  if (serial) closeSerial(); else finalizeShutdown();
}

app.get('/health', (_req, res) => res.json({ ok: true, ...snapshot() }));
io.on('connection', socket => {
  socket.emit('telemetry', snapshot());
  const claim = (): boolean => {
    if (owner && owner !== socket.id) { socket.emit('error:message', 'Another controller owns the vehicle'); return false; }
    owner = socket.id; lastCommand = Date.now(); io.emit('telemetry', snapshot()); return true;
  };

  socket.on('ports:list', async () => {
    try { socket.emit('ports', await PortEnumerator.list()); }
    catch (error) { socket.emit('error:message', String(error)); }
  });

  socket.on('serial:connect', (data: { port?: string; baudRate?: number }) => {
    const requestedPort = data?.port?.toUpperCase();
    const baudRate = Number(data?.baudRate);
    if (!requestedPort || !/^COM\d+$/.test(requestedPort)) { socket.emit('error:message', 'Select a valid Windows COM port'); return; }
    if (!Number.isInteger(baudRate) || baudRate < 300 || baudRate > 921600) { socket.emit('error:message', 'Baud rate must be an integer between 300 and 921600'); return; }
    if (serial) {
      if (serialPath === requestedPort && activeBaud === baudRate && (linkState === 'open' || linkState === 'connecting')) {
        // Idempotent repeat: reuse the gateway's existing handle. Never open a second COM5 handle.
        socket.emit('serial:connect:result', { ok: true, reused: true, ...snapshot() });
        socket.emit('telemetry', snapshot());
      } else {
        socket.emit('error:message', `Gateway already has ${serialPath} ${linkState} at ${activeBaud} baud. Disconnect it before changing port or baud.`);
      }
      return;
    }
    if (shutdownRequested) { socket.emit('error:message', 'Gateway is shutting down; restart it before connecting'); return; }

    connectionError = '';
    expectedClose = false;
    protocolVerified = false;
    lastReceivedAt = null;
    lastValidFrameAt = null;
    rxBytes = 0; rxLines = 0; txBytes = 0; lastRawLine = ''; lastRxHex = ''; lastTxLine = ''; lastTxHex = '';
    lastFrameStatus = 'No serial data received yet';
    serialPath = requestedPort;
    activeBaud = baudRate;
    linkState = 'connecting';
    try {
      const port = new SerialPort({ path: requestedPort, baudRate, autoOpen: false, binding });
      serial = port; // Reserve the singleton before the asynchronous Windows open call.
      port.open(error => {
        if (error) {
          connectionError = error.message;
          log(`OPEN ERROR ${requestedPort}: ${error.message}`);
          socket.emit('error:message', explainOpenError(requestedPort, error));
          serial = null; serialPath = null; activeBaud = null; linkState = 'closed';
          io.emit('telemetry', snapshot()); finalizeShutdownIfNeeded(); return;
        }
        if (shutdownRequested || expectedClose) { linkState = 'open'; closeSerial(); return; }
        linkState = 'open';
        port.on('data', (chunk: Buffer) => {
          rxBytes += chunk.length;
          lastRxHex = [...chunk].map(byte => byte.toString(16).padStart(2, '0')).join(' ');
          log(`RX RAW [${lastRxHex}] ${JSON.stringify(chunk.toString('utf8'))}`);
          io.emit('telemetry', snapshot());
        });
        const parser = port.pipe(new ReadlineParser({ delimiter: '\n' }));
        parser.on('data', (raw: string) => {
          const line = raw.trim();
          rxLines++;
          lastRawLine = line;
          lastReceivedAt = Date.now();
          log(`RX LINE ${JSON.stringify(line)}`);
          try {
            const frame = JSON.parse(line) as { distanceCm?: unknown; speed?: unknown; command?: unknown; autonomous?: unknown };
            const validRange = frame.distanceCm === null || (typeof frame.distanceCm === 'number' && Number.isFinite(frame.distanceCm) && frame.distanceCm >= 0 && frame.distanceCm < 500);
            const validCommand = ['S', 'F', 'B', 'L', 'R'].includes(String(frame.command));
            if (Object.hasOwn(frame, 'distanceCm') && validRange && typeof frame.speed === 'number' && Number.isInteger(frame.speed) && frame.speed >= 0 && frame.speed <= 255 && validCommand && typeof frame.autonomous === 'boolean') {
              validFrames++;
              protocolVerified = true;
              lastValidFrameAt = Date.now();
              distanceCm = typeof frame.distanceCm === 'number' ? frame.distanceCm : null;
              speed = frame.speed; command = String(frame.command); autonomous = frame.autonomous;
              connectionError = '';
              lastFrameStatus = 'Valid RoboCar telemetry frame';
            } else {
              lastFrameStatus = 'JSON received, but fields do not match the RoboCar firmware format';
            }
          } catch { lastFrameStatus = 'Bytes received, but line is not valid JSON'; }
          io.emit('telemetry', snapshot());
        });
        port.on('error', error => { connectionError = error.message; log(`SERIAL ERROR ${error.message}`); if (protocolVerified) stop(); owner = null; io.emit('telemetry', snapshot()); });
        port.on('close', () => {
          serial = null; serialPath = null; activeBaud = null; linkState = 'closed'; owner = null; protocolVerified = false;
          connectionError = expectedClose ? '' : 'Serial port closed unexpectedly; Arduino watchdog must stop the motors';
          expectedClose = false; log(connectionError || 'SERIAL CLOSED'); io.emit('telemetry', snapshot()); finalizeShutdownIfNeeded();
        });
        log(`OPEN ${requestedPort} @ ${baudRate}`);
        socket.emit('serial:connect:result', { ok: true, reused: false, ...snapshot() });
        io.emit('telemetry', snapshot());
      });
    } catch (error) {
      connectionError = String(error); serial = null; serialPath = null; activeBaud = null; linkState = 'closed';
      socket.emit('error:message', connectionError); io.emit('telemetry', snapshot()); finalizeShutdownIfNeeded();
    }
    io.emit('telemetry', snapshot());
  });

  socket.on('serial:test', (ack?: (result: { ok: boolean; message: string }) => void) => {
    if (linkState !== 'open' || !serial?.isOpen) { ack?.({ ok: false, message: 'No serial port is open. Connect COM5 first.' }); return; }
    const baseline = validFrames;
    const deadline = Date.now() + 2500;
    const poll = setInterval(() => {
      if (validFrames > baseline) { ack?.({ ok: true, message: `Verified RoboCar telemetry on ${serialPath} at ${activeBaud} baud.` }); clearInterval(poll); }
      else if (Date.now() >= deadline || linkState !== 'open') { ack?.({ ok: false, message: 'Port opened, but no fresh valid RoboCar telemetry arrived. Check firmware protocol, baud rate, and HC-05 UART wiring.' }); clearInterval(poll); }
    }, 50);
  });

  socket.on('serial:disconnect', () => {
    if (linkState === 'closing') return;
    if (serial && linkState !== 'closed') closeSerial();
    else { linkState = 'closed'; io.emit('telemetry', snapshot()); }
  });
  socket.on('drive', (data: { command?: string }) => {
    const next = data?.command;
    if (!['F', 'B', 'L', 'R', 'S'].includes(next || '')) { socket.emit('error:message', 'Invalid drive command'); return; }
    if (next === 'S') { if (owner === socket.id || !owner) stop(); return; }
    if (linkState !== 'open' || !serial?.isOpen) { socket.emit('error:message', 'Connect COM5 first'); return; }
    if (!protocolVerified) { socket.emit('error:message', 'Movement locked until the expected Arduino firmware telemetry is verified'); return; }
    if (owner && owner !== socket.id) { socket.emit('error:message', 'Another controller owns the vehicle'); return; }
    owner = socket.id; lastCommand = Date.now(); command = next!; send(next!); io.emit('telemetry', snapshot());
  });
  socket.on('speed:set', (data: { speed?: number }) => {
    const value = data?.speed;
    if (!Number.isInteger(value) || value! < 0 || value! > 255 || linkState !== 'open' || !protocolVerified || !claim()) return;
    speed = value!; send(`P${speed}`); io.emit('telemetry', snapshot());
  });
  socket.on('servo:set', (data: { angle?: number }) => {
    const angle = data?.angle;
    if (linkState !== 'open' || !protocolVerified || !Number.isInteger(angle) || angle! < 0 || angle! > 180 || !claim()) return;
    send(`C${angle}`);
  });
  socket.on('mode:set', (data: { mode?: string }) => {
    if (linkState !== 'open' || !protocolVerified || !claim()) return;
    if (data?.mode === 'autonomous') { autonomous = true; send('A'); }
    else { autonomous = false; stop(); send('M'); }
    io.emit('telemetry', snapshot());
  });
  socket.on('aux', (data: { action?: string; enabled?: boolean }) => {
    if (linkState !== 'open' || !protocolVerified || !claim()) return;
    const map: Record<string, string> = { light: data.enabled ? 'W' : 'w', horn: data.enabled ? 'V' : 'v' };
    if (data.action && map[data.action]) send(map[data.action]);
  });
  socket.on('disconnect', () => {
    if (owner === socket.id) { stop(); owner = null; io.emit('telemetry', snapshot()); }
  });
});

setInterval(() => {
  if (linkState === 'open' && protocolVerified && lastValidFrameAt && Date.now() - lastValidFrameAt > 1500) {
    if (serial?.isOpen) send('S'); // Attempt a stop; the Arduino watchdog covers a broken Bluetooth link.
    command = 'S'; owner = null; protocolVerified = false;
    connectionError = 'Arduino telemetry timed out; movement locked';
    log('TELEMETRY TIMEOUT; STOP ATTEMPTED'); io.emit('telemetry', snapshot());
  }
  if (linkState === 'open' && owner && Date.now() - lastCommand > 500) {
    stop(); owner = null; log('CONTROL LEASE EXPIRED; STOP'); io.emit('telemetry', snapshot());
  }
}, 100).unref();

http.listen(Number(process.env.PORT || 3001), '0.0.0.0', () => console.log('RoboCar gateway on :3001'));
http.on('error', error => {
  const code = (error as NodeJS.ErrnoException).code;
  console.error(`RoboCar gateway failed to listen: ${error.message}`);
  if (code === 'EADDRINUSE') console.error('Another backend is already using port 3001. Stop that gateway before starting this one; only one backend can own the COM5 session.');
  process.exitCode = 1;
  if (serial) shutdown('LISTEN ERROR'); else finalizeShutdown();
});
process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));
