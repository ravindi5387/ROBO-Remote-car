# RoboCar Control Dashboard

A luxury dark-themed web dashboard for a Bluetooth-controlled Arduino Uno robot car. The local Node.js gateway owns the Windows Bluetooth serial port; the React dashboard talks to that gateway over Socket.IO/WebSocket.

> **Netlify demo:** [Open the read-only dashboard](https://robo-remote-car.netlify.app/). The hosted preview has no hardware connection and cannot drive a car. Run the application locally to use Bluetooth COM5.

## Dashboard screenshots

| Cockpit | Bluetooth setup |
|---|---|
| ![RoboCar cockpit dashboard](docs/screenshots/dashboard-cockpit.png) | ![Bluetooth serial setup page](docs/screenshots/dashboard-bluetooth.png) |

![RoboCar communication diagnostics](docs/screenshots/dashboard-diagnostics.png)

## What it includes

- Luxury dark dashboard with a red RoboCar hero image.
- Directional driving from mouse, touchscreen, and keyboard, with stop-on-release and emergency stop.
- Windows Bluetooth COM port selection, baud-rate setting, and connection controls.
- Live ultrasonic telemetry, speed/PWM, servo angle, lights, horn, and manual/autonomous mode controls.
- Serial RX/TX diagnostics and communication logs.
- Firmware telemetry verification before movement commands are accepted.
- A public read-only GitHub Pages preview; live car control remains on the trusted local network.

## System architecture

```text
React + Vite browser
       | Socket.IO over WebSocket
       v
Node.js + Express gateway (laptop, port 3001)
       | SerialPort owns one outgoing Bluetooth COM port
       v
BM_151 Bluetooth SPP -> Arduino Uno -> L298N and sensors
```

The Vercel build detects the Vercel environment and disables the gateway connection and controls. Do not publish or port-forward the unauthenticated serial gateway to the public internet.

## Requirements

- Windows 11 and Node.js 20 LTS or newer.
- Paired BM_151 Bluetooth Classic SPP module, Arduino Uno, and the existing car hardware.
- Arduino IDE only if you need to upload the sketch.

## Run locally

In PowerShell, from the project root:

```powershell
npm.cmd install
npm.cmd install --prefix frontend
npm.cmd install --prefix backend
npm.cmd run dev
```

Open <http://localhost:5173>. The root development command starts the frontend and gateway. Stop an older gateway first so only one process can own COM5.

### Connect BM_151 on Windows

1. Pair BM_151 in Windows Bluetooth settings and confirm **COM5 is the outgoing port**. COM6 is incoming and is not used by this app.
2. Close Arduino Serial Monitor and any other software that could use COM5.
3. In the dashboard’s **Bluetooth** page select COM5 and **9600 baud**. The included sketch uses `Serial.begin(9600)`; the setting must match the firmware actually installed on the Arduino.
4. Click **Connect** and wait for **Firmware Verified**. **Test Connection** waits for a new valid telemetry frame and does not send a motor command.
5. Use **Diagnostics** to inspect received JSON, raw RX/TX bytes, and connection errors.

The serial protocol in the included sketch is newline-terminated ASCII: `F`, `B`, `L`, `R`, `S`, `P<number>`, `A`, `M`, `C<angle>`, `W/w`, and `V/v`. Arduino telemetry is one JSON object per line containing `distanceCm`, `speed`, `command`, and `autonomous`.

### Use from a phone on the same Wi-Fi

The laptop remains the Bluetooth gateway. Allow Node.js on Windows **Private networks**, find the laptop’s LAN IP with `ipconfig`, then open `http://<laptop-ip>:5173` on a phone connected to the same trusted Wi-Fi. The gateway is on port 3001. Keep the gateway off public networks and do not configure router port forwarding.

## Hardware and safety

The sketch is at [`arduino/robocar_controller/robocar_controller.ino`](arduino/robocar_controller/robocar_controller.ino). Its source currently sets `HARDWARE_CONFIGURED 1` and contains the reported pin constants: ENA 5, IN1 7, IN2 8, ENB 6, IN3 9, IN4 10, ultrasonic TRIG 11 / ECHO 12, and servo 4. Source code does not verify the physical motor-driver wiring. Confirm the actual pin mapping, motor power, and wheel direction before operating; raise the wheels for first tests. Do not change the existing wiring based on the dashboard alone.

The backend stops on control lease expiry or link loss, and the sketch has its own serial watchdog. Those software safeguards cannot guarantee stopping if the motor driver or power wiring is faulty. Battery voltage is not displayed because this build has no verified voltage-divider input.

See [`docs/HARDWARE.md`](docs/HARDWARE.md), [`docs/SETUP.md`](docs/SETUP.md), and [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for more detail.

## Netlify deployment

Import this GitHub repository into Netlify and keep the base directory at the repository root. The included `netlify.toml` installs the frontend dependencies, builds the Vite dashboard, and publishes `frontend/dist`. Name the site `robo-remote-car` if Netlify allows it to use the About-page link above. The Netlify build automatically disables serial and motor controls; keep the Node.js serial gateway on the laptop.

The optional `vercel.json` remains available if you also deploy the dashboard on Vercel.