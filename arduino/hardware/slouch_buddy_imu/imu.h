// Two MPU6050 boards on one I2C bus. Keep this file identical in slouch_buddy_imu and imu_check.
// Mount each board FLAT against the body with the chip side facing OUT (away from the body).
// Rotation within that plane does not matter, because only the tilt of the board's face is used.
#pragma once
#include <Wire.h>

const byte UPPER_ADDR = 0x68;        // upper back: AD0 left open (or to GND)
const byte LOWER_ADDR = 0x69;        // waistband:  AD0 to 3.3V
const float ACC_LSB = 8192.0;        // +-4 g
const float GYRO_LSB = 65.5;         // +-500 deg/s
const float FILTER_S = 0.6;          // complementary filter time constant (as in the simulation)

struct Imu {
  byte addr;
  float g[3];                        // estimated "up" direction in the board's own axes
  bool started;
  unsigned long lastUs;
};
Imu upperImu = { UPPER_ADDR, {0, 0, 0}, false, 0 };
Imu lowerImu = { LOWER_ADDR, {0, 0, 0}, false, 0 };

bool writeReg(byte addr, byte reg, byte value) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  Wire.write(value);
  return Wire.endTransmission() == 0;
}

bool imuBegin(Imu& s) {
  s.started = false;
  return writeReg(s.addr, 0x6B, 0x01)      // wake up, gyro clock
      && writeReg(s.addr, 0x1A, 0x04)      // ~20 Hz low-pass
      && writeReg(s.addr, 0x1B, 0x08)      // +-500 deg/s
      && writeReg(s.addr, 0x1C, 0x08);     // +-4 g
}

bool imuBeginAll() {
  Wire.begin();
  // A loose wire must not freeze the vest. Needs Arduino AVR Boards 1.8.3 or newer. No #if guard:
  // the library does not define WIRE_HAS_TIMEOUT, so a guard would silently drop this line.
  Wire.setWireTimeout(5000, true);
  bool up = imuBegin(upperImu), low = imuBegin(lowerImu);
  if (!up) Serial.println(F("Upper-back MPU6050 (0x68) not found: check its wires"));
  if (!low) Serial.println(F("Waist MPU6050 (0x69) not found: check its wires and AD0 to 3.3V"));
  return up && low;
}

// Reads one board and updates its tilt estimate. Returns false if the board did not answer.
bool imuUpdate(Imu& s) {
  Wire.beginTransmission(s.addr);
  Wire.write((byte)0x3B);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom(s.addr, (byte)14) != 14) return false;
  int v[7];
  for (byte i = 0; i < 7; i++) {
    byte hi = Wire.read();
    byte lo = Wire.read();
    v[i] = (int16_t)(((uint16_t)hi << 8) | lo);
  }
  float a[3] = { v[0] / ACC_LSB, v[1] / ACC_LSB, v[2] / ACC_LSB };
  float len = sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
  if (len < 0.1) return false;             // all zeros: the board lost power or reset

  unsigned long now = micros();
  float dt = (now - s.lastUs) * 1e-6;
  s.lastUs = now;
  float gain = 1;
  if (s.started && dt < 0.2) {             // after a long gap (buzz), restart from the accelerometer
    float w[3], old[3];
    for (byte i = 0; i < 3; i++) { w[i] = v[i + 4] / GYRO_LSB * DEG_TO_RAD * dt; old[i] = s.g[i]; }
    s.g[0] += old[1] * w[2] - old[2] * w[1];
    s.g[1] += old[2] * w[0] - old[0] * w[2];
    s.g[2] += old[0] * w[1] - old[1] * w[0];
    gain = dt / (FILTER_S + dt);
  }
  for (byte i = 0; i < 3; i++) s.g[i] += gain * (a[i] / len - s.g[i]);
  s.started = true;
  return true;
}

// Forward lean of the board in degrees: 0 = vertical, positive = leaning forward.
float imuPitch(const Imu& s) {
  return atan2(s.g[2], sqrt(s.g[0] * s.g[0] + s.g[1] * s.g[1])) * RAD_TO_DEG;
}

// Updates both boards. bend = how much more the upper back leans than the pelvis.
bool readBend(float& bend) {
  bool up = imuUpdate(upperImu), low = imuUpdate(lowerImu);
  if (!up || !low) return false;
  bend = imuPitch(upperImu) - imuPitch(lowerImu);
  return true;
}
