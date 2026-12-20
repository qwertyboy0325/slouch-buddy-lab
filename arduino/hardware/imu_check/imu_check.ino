// IMU check — do two MPU6050 boards tell slouching from leaning on a real back?
// Arduino Uno R3 (arduino:avr:uno). Serial Monitor at 115200.
// D2 button to GND. Wire uses A4/SDA and A5/SCL through the level shifter.
// Upper AD0 -> GND (0x68), waist AD0 -> 3.3V (0x69).
// Get into the named pose, press the button (or let a teammate press), hold 12 s.
// 4 poses x 3 rounds, then PASS/FAIL. The motor is not needed.
// Re-wear test: take the vest off, put it on again, go again WITHOUT resetting the board.

#include "imu.h"

const int BUTTON_PIN = 2;
const int SLOUCH_PCT = 40;                 // same trigger level as slouch_buddy_imu
const float MIN_SPAN = 8;                  // degrees, same as MIN_CAL_DIFF
const int POSES = 4, ROUNDS = 3;
const char* const POSE[POSES] = { "STRAIGHT", "SLOUCH", "LEAN (straight back)", "REACH" };

float bendOf[POSES][ROUNDS], upperOf[POSES][ROUNDS], waistOf[POSES][ROUNDS], sdOf[POSES][ROUNDS];
float prevStraight = -999;

void waitButton() {
  while (digitalRead(BUTTON_PIN) == LOW) delay(10);
  delay(30);
  while (digitalRead(BUTTON_PIN) == HIGH) delay(10);
}

// 1.5 s to settle, then 10 s of averaging.
bool record(int p, int r) {
  float m = 0, s = 0, up = 0, low = 0, bend;
  int n = 0, lost = 0;
  unsigned long start = millis();
  while (millis() - start < 11500) {
    bool ok = readBend(bend);
    if (millis() - start >= 1500) {
      if (!ok) lost++;
      else {
        n++;
        float d = bend - m;
        m += d / n;
        s += d * (bend - m);
        up += (imuPitch(upperImu) - up) / n;
        low += (imuPitch(lowerImu) - low) / n;
      }
    }
    delay(20);
  }
  if (n < 2 || lost > n / 10) return false;
  bendOf[p][r] = m; upperOf[p][r] = up; waistOf[p][r] = low; sdOf[p][r] = sqrt(s / (n - 1));
  return true;
}

void verdict(const __FlashStringHelper* name, float value, bool ok) {
  Serial.print(ok ? F("PASS  ") : F("FAIL  "));
  Serial.print(name);
  Serial.println(value, 1);
}

void setup() {
  pinMode(BUTTON_PIN, INPUT_PULLUP);
  Serial.begin(115200);
}

void loop() {
  while (!imuBeginAll()) delay(2000);
  Serial.println(F("pose,round,bend,upper,waist,sd"));
  for (int r = 0; r < ROUNDS; r++) {
    for (int p = 0; p < POSES; p++) {
      do {
        Serial.print(F("-> ")); Serial.print(POSE[p]); Serial.println(F(": press the button, hold 12 s"));
        waitButton();
        if (record(p, r)) break;
        Serial.println(F("Lost the sensor. Check the wires; repeating this pose"));
        imuBeginAll();
      } while (true);
      Serial.print(POSE[p]); Serial.print(','); Serial.print(r + 1); Serial.print(',');
      Serial.print(bendOf[p][r], 1); Serial.print(','); Serial.print(upperOf[p][r], 1); Serial.print(',');
      Serial.print(waistOf[p][r], 1); Serial.print(','); Serial.println(sdOf[p][r], 1);
    }
  }

  // Round 1 plays the role of the vest's own calibration, so slouching is judged on rounds 2 and 3.
  float base = bendOf[0][0], span = bendOf[1][0] - base;
  float straight = 0, noise = 0, leanTotal = 0, leanBend = 0;
  int slouchHits = 0, leanFalse = 0, reachOver = 0;
  for (int r = 0; r < ROUNDS; r++) {
    straight += bendOf[0][r] / ROUNDS;
    if (sdOf[0][r] > noise) noise = sdOf[0][r];
    leanTotal += (upperOf[2][r] - upperOf[0][r]) / ROUNDS;
    leanBend += (bendOf[2][r] - bendOf[0][r]) / ROUNDS;
    if (span > 0) {
      if (r > 0 && (bendOf[1][r] - base) * 100 / span >= SLOUCH_PCT) slouchHits++;
      if ((bendOf[2][r] - base) * 100 / span >= SLOUCH_PCT) leanFalse++;
      if ((bendOf[3][r] - base) * 100 / span >= SLOUCH_PCT) reachOver++;
    }
  }
  bool usable = span >= MIN_SPAN;

  Serial.println(F("===== RESULT ====="));
  verdict(F("slouch minus straight, degrees (>= 8 and >= 5 x noise): "), span, usable && span >= 5 * noise);
  verdict(F("slouch detected in rounds 2-3 (need 2): "), slouchHits, usable && slouchHits == ROUNDS - 1);
  verdict(F("lean wrongly counted as slouch (need 0): "), leanFalse, usable && leanFalse == 0);
  if (prevStraight > -999) {
    float shift = span > 0 ? fabs(straight - prevStraight) * 100 / span : 999;
    verdict(F("re-wear shift, % of span (<= 20): "), shift, usable && shift <= 20);
  }
  Serial.print(F("info  long reach over trigger, out of 3: ")); Serial.println(reachOver);
  if (leanTotal > 5) {
    Serial.print(F("info  share of the lean that came from the spine, %: "));
    Serial.println(leanBend * 100 / leanTotal, 0);
  }
  if (span <= -MIN_SPAN) Serial.println(F("Angle went the wrong way: boards swapped, or chip side facing the body?"));
  Serial.println(F("Copy everything above into a file. Re-wear the vest and go again."));
  prevStraight = straight;
}
