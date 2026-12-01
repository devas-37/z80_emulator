#pragma once
#include <cstdint>
#include <vector>
#define F(text) text
constexpr uint8_t LOW=0, HIGH=1, INPUT=0, OUTPUT=1, INPUT_PULLUP=2;
constexpr uint8_t A0=14, A1=15, A2=16, A3=17, A4=18, A5=19, MSBFIRST=1;
struct MockSerial {
  std::vector<uint8_t> sent;
  bool begun = false;
  uint32_t baud = 0;
  void begin(uint32_t value) { begun = true; baud = value; }
  void write(uint8_t b) { sent.push_back(b); }
  void print(const char *text) { while (*text) write(*text++); }
  int available() { return 0; }
  int read() { return -1; }
};
extern MockSerial Serial;
void digitalWrite(uint8_t, uint8_t);
int digitalRead(uint8_t);
void pinMode(uint8_t, uint8_t);
void delayMicroseconds(unsigned);
void delay(unsigned long);
uint32_t millis();
void shiftOut(uint8_t, uint8_t, uint8_t, uint8_t);
