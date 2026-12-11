/*
  ==========================================
       ROBOCAR ADVANCED CONTROLLER
       Arduino UNO + BM-151 Bluetooth
       L298N Motor Driver
  ==========================================

  Commands:
  F = Forward
  B = Backward
  L = Left
  R = Right
  S = Stop
  P170 = Motor Speed
  A = Autonomous Mode
  M = Manual Mode
  C90 = Servo Angle
  W = Headlight ON
  w = Headlight OFF
  V = Horn ON
  v = Horn OFF

  Baud Rate: 9600
*/

// ==========================================
// LIBRARIES
// ==========================================

#include <Servo.h>

// ==========================================
// HARDWARE CONFIGURATION
// ==========================================

// Enable only after confirming all pin connections.
#define HARDWARE_CONFIGURED 1

// L298N Motor Driver
const uint8_t ENA = 5;
const uint8_t IN1 = 7;
const uint8_t IN2 = 8;

const uint8_t ENB = 6;
const uint8_t IN3 = 9;
const uint8_t IN4 = 10;

// Ultrasonic Sensor
const uint8_t TRIG_PIN = 11;
const uint8_t ECHO_PIN = 12;

// Servo Motor
const uint8_t SERVO_PIN = 4;

// Optional components
const int LIGHT_PIN = -1;
const int HORN_PIN = -1;

// ==========================================
// SETTINGS
// ==========================================

const int PWM_MAX = 255;
const int DEFAULT_SPEED = 170;

const int STOP_DISTANCE_CM = 20;

const unsigned long FAILSAFE_MS = 650;
const unsigned long SENSOR_PERIOD_MS = 250;

// ==========================================
// GLOBAL VARIABLES
// ==========================================

Servo sensorServo;

int speedPwm = DEFAULT_SPEED;
int distanceCm = -1;

bool autoMode = false;

char motion = 'S';

String input = "";

unsigned long lastCommandMs = 0;
unsigned long lastSensorMs = 0;

// ==========================================
// STOP MOTORS
// ==========================================

void stopMotors() {

#if HARDWARE_CONFIGURED

  analogWrite(ENA, 0);
  analogWrite(ENB, 0);

  digitalWrite(IN1, LOW);
  digitalWrite(IN2, LOW);

  digitalWrite(IN3, LOW);
  digitalWrite(IN4, LOW);

#endif

  motion = 'S';
}

// ==========================================
// MOTOR SPEED
// ==========================================

void setMotorSpeed(int value) {

  speedPwm = constrain(value, 0, PWM_MAX);
}

// ==========================================
// MOTOR CONTROL
// ==========================================

void drive(char command) {

#if HARDWARE_CONFIGURED

  if (command == 'S') {
    stopMotors();
    return;
  }

  // Autonomous safety
  if (autoMode && command == 'F') {

    if (distanceCm < 0 ||
        distanceCm < STOP_DISTANCE_CM) {

      stopMotors();
      return;
    }
  }

  motion = command;

  // FORWARD
  if (command == 'F') {

    digitalWrite(IN1, HIGH);
    digitalWrite(IN2, LOW);

    digitalWrite(IN3, HIGH);
    digitalWrite(IN4, LOW);
  }

  // BACKWARD
  else if (command == 'B') {

    digitalWrite(IN1, LOW);
    digitalWrite(IN2, HIGH);

    digitalWrite(IN3, LOW);
    digitalWrite(IN4, HIGH);
  }

  // LEFT
  else if (command == 'L') {

    digitalWrite(IN1, LOW);
    digitalWrite(IN2, HIGH);

    digitalWrite(IN3, HIGH);
    digitalWrite(IN4, LOW);
  }

  // RIGHT
  else if (command == 'R') {

    digitalWrite(IN1, HIGH);
    digitalWrite(IN2, LOW);

    digitalWrite(IN3, LOW);
    digitalWrite(IN4, HIGH);
  }

  else {

    stopMotors();
    return;
  }

  analogWrite(ENA, speedPwm);
  analogWrite(ENB, speedPwm);

#else

  stopMotors();

#endif
}

// ==========================================
// ULTRASONIC SENSOR
// ==========================================

long measureDistance() {

  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(3);

  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);

  digitalWrite(TRIG_PIN, LOW);

  long duration = pulseIn(
    ECHO_PIN,
    HIGH,
    25000
  );

  if (duration == 0) {
    return -1;
  }

  return duration / 58;
}

// ==========================================
// SERVO CONTROL
// ==========================================

void controlServo(int angle) {

#if HARDWARE_CONFIGURED

  angle = constrain(angle, 0, 180);

  sensorServo.write(angle);

#endif
}

// ==========================================
// COMMAND HANDLER
// ==========================================

void handleCommand(String command) {

  command.trim();

  if (command.length() == 0) {
    return;
  }

  lastCommandMs = millis();

  char c = command.charAt(0);

  // SPEED CONTROL
  if (c == 'P' && command.length() > 1) {

    int value = command.substring(1).toInt();

    if (value >= 0 && value <= PWM_MAX) {
      setMotorSpeed(value);
    }

    return;
  }

  // SERVO CONTROL
  if (c == 'C' && command.length() > 1) {

    int angle = command.substring(1).toInt();

    controlServo(angle);

    return;
  }

  // AUTONOMOUS MODE
  if (c == 'A') {

    autoMode = true;

    stopMotors();

    return;
  }

  // MANUAL MODE
  if (c == 'M') {

    autoMode = false;

    stopMotors();

    return;
  }

  // HEADLIGHT
  if (c == 'W' || c == 'w') {

#if HARDWARE_CONFIGURED

    if (LIGHT_PIN >= 0) {
      digitalWrite(
        LIGHT_PIN,
        c == 'W' ? HIGH : LOW
      );
    }

#endif

    return;
  }

  // HORN
  if (c == 'V' || c == 'v') {

#if HARDWARE_CONFIGURED

    if (HORN_PIN >= 0) {
      digitalWrite(
        HORN_PIN,
        c == 'V' ? HIGH : LOW
      );
    }

#endif

    return;
  }

  // MOVEMENT COMMANDS
  if (
    c == 'F' ||
    c == 'B' ||
    c == 'L' ||
    c == 'R' ||
    c == 'S'
  ) {

    drive(c);
  }
}

// ==========================================
// SEND TELEMETRY
// ==========================================

void sendTelemetry() {

  Serial.print("{\"distanceCm\":");

  if (distanceCm < 0) {
    Serial.print("null");
  } else {
    Serial.print(distanceCm);
  }

  Serial.print(",\"speed\":");
  Serial.print(speedPwm);

  Serial.print(",\"command\":\"");
  Serial.print(motion);

  Serial.print("\",\"autonomous\":");

  Serial.print(
    autoMode ? "true" : "false"
  );

  Serial.println("}");
}

// ==========================================
// SETUP
// ==========================================

void setup() {

  Serial.begin(9600);

  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);

#if HARDWARE_CONFIGURED

  pinMode(ENA, OUTPUT);
  pinMode(ENB, OUTPUT);

  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);

  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);

  if (LIGHT_PIN >= 0) {
    pinMode(LIGHT_PIN, OUTPUT);
  }

  if (HORN_PIN >= 0) {
    pinMode(HORN_PIN, OUTPUT);
  }

  sensorServo.attach(SERVO_PIN);

  sensorServo.write(90);

#endif

  stopMotors();

  lastCommandMs = millis();

  Serial.println("{\"status\":\"ready\"}");
}

// ==========================================
// MAIN LOOP
// ==========================================

void loop() {

  // RECEIVE BLUETOOTH COMMANDS

  while (Serial.available() > 0) {

    char ch = Serial.read();

    if (ch == '\n' || ch == '\r') {

      handleCommand(input);

      input = "";
    }

    else if (input.length() < 32) {

      input += ch;
    }

    else {

      input = "";
    }
  }

  // SAFETY FAILSAFE

  if (
    millis() - lastCommandMs > FAILSAFE_MS
  ) {

    stopMotors();
  }

  // SENSOR MONITORING

  if (
    millis() - lastSensorMs >= SENSOR_PERIOD_MS
  ) {

    lastSensorMs = millis();

    long measured = measureDistance();

    if (measured > 0 && measured < 500) {

      distanceCm = (int)measured;
    }

    else {

      distanceCm = -1;
    }

    sendTelemetry();
  }
}
