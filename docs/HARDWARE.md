# Hardware wiring and first upload

The supplied RoboCar configuration is documented below. The sketch pin constants match the reported pin list, but software cannot verify the physical wiring. The current sketch source has `HARDWARE_CONFIGURED 1`. If the motor driver mapping or direction is not physically confirmed, set the flag to `0` before uploading; only enable it after verification. This is a software safety flag and does not require wiring changes for serial diagnostics.

## Reported pin mapping (physical mapping still requires confirmation)

| Signal | Arduino Uno pin |
|---|---:|
| L298N ENA / IN1 / IN2 | 5 / 7 / 8 |
| L298N ENB / IN3 / IN4 | 6 / 9 / 10 |
| HC-SR04 TRIG / ECHO | 11 / 12 |
| Servo signal | 4 |
| BM_151 TXD / RXD | Arduino RX0 D0 / TX1 D1 |
| Optional light / horn | not assigned |

Remove the L298N ENA/ENB jumpers to use PWM pins. Keep motor supply and Arduino logic wiring appropriate for the L298N board. Share ground between Arduino, motor driver and sensor supply. Do not power motors from the Uno 5V pin. Verify the servo supply and battery voltage/current limits. HC-05 TX goes to Arduino RX (D0), HC-05 RX to Arduino TX (D1) through a level divider suitable for the HC-05 input. Uno D0/D1 are also USB serial, so disconnect the HC-05 while uploading over USB.

The pin list matches the source constants, but the physical wiring is not established by that match. Verify L298N ENA/ENB and all four direction connections at the car before using motor-enabled firmware. Do not change wiring for Bluetooth testing. The BM_151 UART and Arduino serial monitor share D0/D1; close Arduino Serial Monitor while using COM5.

The sketch source uses `Serial.begin(9600)`. It accepts newline-terminated ASCII commands and reports JSON lines every 250 ms. Its current telemetry frame contains `distanceCm`, `speed`, `command`, and `autonomous`; no motor command is sent by the connection test. Sensor data `null` means no valid echo. There is no battery voltage measurement without a correctly sized voltage divider and ADC pin.

Raise wheels while commissioning. Check motor direction at low PWM, the stop command, obstacle stop and serial-loss watchdog before floor tests. The initial automatic mode only blocks forward movement when an obstacle is within 20 cm; it does not navigate around obstacles.
