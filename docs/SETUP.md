# Windows 11 setup

1. Install Node.js 20 LTS. Pair the HC-05 in Windows Settings → Bluetooth & devices. Enter the module PIN if prompted.
2. Read `HARDWARE.md` and physically verify the existing motor-driver pin mapping before enabling motor output. The sketch currently has `HARDWARE_CONFIGURED 1`; if the mapping is still unverified, set it to `0` before uploading. Upload over USB with the HC-05 disconnected from Uno D0/D1, then reconnect it.
3. From this project directory in VS Code PowerShell run:

```powershell
npm.cmd install
npm.cmd install --prefix frontend
npm.cmd install --prefix backend
npm.cmd run dev
```

4. Stop any older RoboCar dev terminal with Ctrl+C, then start one project instance only. Close Arduino Serial Monitor and any other app that might hold COM5. Open `http://localhost:5173`, go to **Bluetooth**, keep **COM5 (BM_151 outgoing)** selected, and use **9600 baud**. The repository sketch confirms `Serial.begin(9600)`. Click **Connect**, then **Test Connection**. The test waits for a fresh matching JSON telemetry frame; it sends no motor command. Open **Diagnostics** to view raw RX/TX bytes, line counts and the latest received frame. If RX bytes stay at zero, COM5 is open but no Bluetooth UART data is arriving. If bytes arrive but firmware is not verified, compare the raw line with the expected JSON schema on the diagnostics page.

Connection status progresses through **Opening COM port**, **Serial port open · waiting for firmware data**, and **Firmware verified**. A repeat Connect request for the same open COM5/baud reuses that gateway link; a different port or baud requires Disconnect first. RX lines and TX commands appear in the Communication log. To test release, click **Disconnect** and confirm the status becomes **Port closed**. The sketch source currently has `HARDWARE_CONFIGURED 1`. Do not operate or re-upload motor-enabled firmware until the L298N pin mapping and motor directions are physically verified. If they are not verified, set the software flag to `0` before uploading.
5. For a phone/tablet, allow Node.js through Windows Defender Firewall on Private networks. Or from an elevated PowerShell, add scoped private-network rules:

```powershell
New-NetFirewallRule -DisplayName "RoboCar Web UI" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 5173 -Profile Private
New-NetFirewallRule -DisplayName "RoboCar Gateway" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 3001 -Profile Private
```

Find the laptop IPv4 address with `ipconfig`; open `http://<laptop-ip>:5173` on the same Wi-Fi. Avoid public network exposure. Remove the rules later with `Remove-NetFirewallRule -DisplayName "RoboCar Web UI"` and the corresponding Gateway rule.

The application uses classic Bluetooth through Windows SerialPort. It does not use browser Web Bluetooth. SerialPort's Windows native binding is installed with npm. Disconnect the HC-05 on Uno D0/D1 during sketch upload, as they share the USB UART.
