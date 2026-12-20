// Slouch Buddy (two MPU6050) — IC417 posture vest
//
// Target: Arduino Uno R3 (ATmega328P, arduino:avr:uno).
// Wiring by Uno pin labels:
//   Both MPU6050 (GY-521 boards): check regulator before 5V supply; common GND.
//   SDA -> A4, SCL -> A5 via bidirectional 3.3V/5V level shifter.
//   Upper AD0 -> GND (0x68), waist AD0 -> 3.3V (0x69). Never use 5V on AD0.
//   D3  SIG of active-high 1027 PWM vibration module with silicone pad
//   D2  Push button to GND
//   D13 Onboard LED: solid during calibration, three sync flashes on success, continuous blink on fault
//
// Behaviour:
//   1. Power-on or button: hold each pose for 4 s (1 s settling + 3 s averaging).
//      Sit straight until 1 buzz, then slouch until 2 buzzes.
//   2. Slouch level 0 % (straight) .. 100 % (your slouch) from the angle between the boards,
//      so leaning forward with a straight back does not count.
//   3. >= 40 % for 5 s -> one breath, then 30 s from completion. At <= 20 % reset posture immediately, finish the current breath.

#include "imu.h"

const int MOTOR_PIN = 3;
const int BUTTON_PIN = 2;
const int LED_PIN = LED_BUILTIN;  // Uno R3: D13

const int ENTER_PCT = 40;
const int EXIT_PCT = 20;
const unsigned long HOLD_MS = 5000;
const unsigned long REPEAT_MS = 30000;
const unsigned long CALIBRATE_MS = 3000;
const unsigned long SAMPLE_MS = 50;
const float MIN_CAL_DIFF = 8;              // degrees; our guess, adjust after testing on a body
const byte FAULT_SAMPLES = 10;             // missed readings in a row before we stop (0.5 s)

enum State { UPRIGHT, SLOUCH_PENDING, SLOUCHING };

float baseline = 0, slouchBend = 0, smoothed = 0;
State state = UPRIGHT;
bool calibrated = false;
bool buttonArmed = true;                   // one calibration per press
unsigned long slouchStartMs = 0, lastBuzzMs = 0, lastSampleMs = 0;
byte badSamples = 0;

// Film the first rising edge after calibration. Keep D3 and the 20 Hz loop running.
// A sync value of 1, 2 or 3 identifies each 200 ms LED pulse, 0 is dark.
bool syncing = false;
unsigned long syncStartMs = 0;
byte syncPulse(unsigned long now) {
  if (!syncing) return 0;
  unsigned long t = now - syncStartMs;
  if (t >= 1700) syncing = false;
  byte pulse = (t >= 500 && t < 1700 && (t - 500) % 400 < 200)
                 ? 1 + (t - 500) / 400 : 0;
  digitalWrite(LED_PIN, pulse ? HIGH : LOW);
  return pulse;
}

// One non-blocking PWM swell. Adjust the peak after trying the actual motor and pad.
const unsigned long RISE_MS = 1000, FALL_MS = 1400;
const unsigned long RAMP_MS = 300;
const int CAL_BUZZ_MS = 500;
const byte RAMP_PWM = 160, PEAK_PWM = 245;

bool breathing = false;
unsigned long breathStart = 0;
byte duty = 0;

void stopBreath() {
  breathing = false;
  duty = 0;
  analogWrite(MOTOR_PIN, 0);
}

void updateBreath(unsigned long now) {
  if (!breathing) return;
  unsigned long elapsed = now - breathStart;
  if (elapsed >= RISE_MS + FALL_MS) {
    stopBreath();
    lastBuzzMs = now;
    return;
  }
  // Continuous two-stage rise. No full-power step at the beginning.
  byte level;
  if (elapsed < RAMP_MS) {
    level = RAMP_PWM * elapsed / RAMP_MS;
  } else if (elapsed < RISE_MS) {
    level = RAMP_PWM + (PEAK_PWM - RAMP_PWM) * (elapsed - RAMP_MS) / (RISE_MS - RAMP_MS);
  } else {
    level = PEAK_PWM * (RISE_MS + FALL_MS - elapsed) / FALL_MS;
  }
  if (level != duty) {
    duty = level;
    analogWrite(MOTOR_PIN, duty);
  }
}

void buzz(int times, int onMs) {
  for (int i = 0; i < times; i++) {
    digitalWrite(MOTOR_PIN, HIGH);
    delay(onMs);
    digitalWrite(MOTOR_PIN, LOW);
    if (i < times - 1) delay(150);
  }
}

// Let the filter settle for 1 s, then average. Returns false if too many readings were lost.
bool averageBend(float& mean) {
  float sum = 0, bend;
  int good = 0, total = 0;
  unsigned long start = millis();
  while (millis() - start < 1000 + CALIBRATE_MS) {
    bool ok = readBend(bend);
    if (millis() - start >= 1000) {
      total++;
      if (ok) { sum += bend; good++; }
    }
    delay(20);
  }
  if (good == 0 || good < total * 0.9) return false;
  mean = sum / good;
  return true;
}

void calibrate() {
  stopBreath();
  calibrated = false;
  digitalWrite(LED_PIN, HIGH);
  bool ok = imuBeginAll();
  if (ok) {
    Serial.println(F("Calibrate: sit up straight..."));
    ok = averageBend(baseline);
  }
  if (ok) {
    buzz(1, CAL_BUZZ_MS);
    Serial.println(F("Calibrate: now slouch..."));
    ok = averageBend(slouchBend);
  }
  if (!ok) {
    Serial.println(F("Calibration FAILED: sensor not answering. Fix it, then press the button"));
  } else {
    Serial.print(F("Straight=")); Serial.print(baseline, 1);
    Serial.print(F(" Slouch=")); Serial.println(slouchBend, 1);
    if (slouchBend - baseline >= MIN_CAL_DIFF) {
      calibrated = true;
      buzz(2, CAL_BUZZ_MS);
    } else if (slouchBend - baseline <= -MIN_CAL_DIFF) {
      Serial.println(F("Calibration FAILED: angle went the wrong way. Boards swapped, or chip side facing the body?"));
    } else {
      Serial.println(F("Calibration FAILED: straight and slouch too similar. Press the button to try again"));
    }
  }
  smoothed = baseline;
  state = UPRIGHT;
  badSamples = 0;
  digitalWrite(LED_PIN, LOW);
  syncing = calibrated;
  syncStartMs = millis();
}

int slouchPercent(float bend) {
  float pct = (bend - baseline) * 100.0 / (slouchBend - baseline);
  return constrain((int)round(pct), 0, 100);
}

void startBreath(unsigned long now) {
  breathing = true;
  breathStart = now;
  updateBreath(now);
}

void updatePosture(unsigned long now, int pct) {
  switch (state) {
    case UPRIGHT:
      if (pct >= ENTER_PCT) {
        state = SLOUCH_PENDING;
        slouchStartMs = now;
      }
      break;

    case SLOUCH_PENDING:
      if (pct < ENTER_PCT) {
        state = UPRIGHT;
      } else if (now - slouchStartMs >= HOLD_MS) {
        state = SLOUCHING;
        startBreath(now);
      }
      break;

    case SLOUCHING:
      if (pct <= EXIT_PCT) {
        state = UPRIGHT;  // PWM runs to completion unless a fault or recalibration stops it.
      } else if (!breathing && now - lastBuzzMs >= REPEAT_MS) {
        startBreath(now);
      }
      break;
  }
}

void setup() {
  pinMode(MOTOR_PIN, OUTPUT);
  pinMode(LED_PIN, OUTPUT);
  pinMode(BUTTON_PIN, INPUT_PULLUP);
  Serial.begin(115200);
  calibrate();
}

void loop() {
  if (digitalRead(BUTTON_PIN) == HIGH) {
    buttonArmed = true;
  } else if (buttonArmed) {
    delay(30);  // debounce
    if (digitalRead(BUTTON_PIN) == LOW) {
      buttonArmed = false;
      calibrate();
    }
  }

  unsigned long now = millis();
  if (!calibrated) {
    digitalWrite(LED_PIN, (now / 250) % 2 ? HIGH : LOW);
    return;
  }
  updateBreath(now);
  if (now - lastSampleMs < SAMPLE_MS) return;
  lastSampleMs = now;

  float bend;
  if (!readBend(bend)) {
    if (++badSamples >= FAULT_SAMPLES) {
      stopBreath();
      calibrated = false;
      Serial.println(F("Sensor FAULT: check the MPU6050 wires, then press the button"));
    }
    return;  // a lost sensor must never look like a slouch
  }
  badSamples = 0;
  byte pulse = syncPulse(now);
  smoothed = 0.8 * smoothed + 0.2 * bend;
  int pct = slouchPercent(smoothed);

  updatePosture(now, pct);

  Serial.print(F("upper=")); Serial.print(imuPitch(upperImu), 1);
  Serial.print(F(" waist=")); Serial.print(imuPitch(lowerImu), 1);
  Serial.print(F(" ms=")); Serial.print(now);
  Serial.print(F(" sync=")); Serial.print((int)pulse);
  Serial.print(F(" pct=")); Serial.print(pct);
  Serial.print(F(" pwm=")); Serial.print((int)duty);
  Serial.print(F(" state=")); Serial.println(state);
}
