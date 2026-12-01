// Native GPIO/RAM modeli va haqiqiy Rust CLI uchun optional stdin/stdout bridge.
#include <Arduino.h>
#include <cassert>
#include <iostream>
#include <string>
#include <cstdlib>
MockSerial Serial;
#include "../code.ino"

uint8_t levels[32] = {}, modes[32] = {}, ram[65536] = {};
uint16_t shiftedAddress = 0, latchedAddress = 0;
uint8_t dataRegister = 0;
uint32_t ticks = 0;
bool acknowledge = true, stuckLow = false, loseOnWrite = false, loseOnRead = false, stuckOnRelease = false;
int corruptReads = 0;
unsigned writes = 0, reads = 0, resets = 0, requests = 0;
bool requested() { return modes[Pins::BUSREQ_N] == OUTPUT && levels[Pins::BUSREQ_N] == LOW; }
bool ackLow() {
  if (stuckLow || (stuckOnRelease && !requested())) return true;
  if (modes[Pins::RESET_N] == OUTPUT && levels[Pins::RESET_N] == LOW) return false;
  return requested() && acknowledge;
}
bool shared(uint8_t pin) { return pin == Pins::RAM_WE_N || pin == Pins::RAM_OE_N || pin == Pins::MREQ_N; }
void checkReleasedOutputs() {
  assert(levels[Pins::ADDR_OE_N] == HIGH && levels[Pins::DATA_OE_N] == HIGH);
  assert(modes[Pins::RAM_WE_N] != OUTPUT && modes[Pins::RAM_OE_N] != OUTPUT && modes[Pins::MREQ_N] != OUTPUT);
}
int digitalRead(uint8_t pin) {
  if (pin == Pins::BUSACK_N) return ackLow() ? LOW : HIGH;
  if (pin == Pins::DATA_QH) return (dataRegister >> 7) & 1;
  return levels[pin];
}
void digitalWrite(uint8_t pin, uint8_t value) {
  if (shared(pin) && modes[pin] == OUTPUT) assert(ackLow());
  if ((pin == Pins::ADDR_OE_N || pin == Pins::DATA_OE_N) && value == LOW) assert(ackLow());
  if (pin == Pins::ADDR_LATCH && value == HIGH && levels[pin] == LOW) {
    assert(levels[Pins::ADDR_OE_N] == HIGH);
    assert(modes[Pins::MREQ_N] != OUTPUT || levels[Pins::MREQ_N] == HIGH);
    latchedAddress = shiftedAddress;
  }
  if (pin == Pins::RAM_WE_N && modes[pin] == OUTPUT && value == LOW) {
    assert(levels[Pins::MREQ_N] == LOW && levels[Pins::RAM_OE_N] == HIGH);
    assert(levels[Pins::ADDR_OE_N] == LOW && levels[Pins::DATA_OE_N] == LOW);
    ram[latchedAddress] = dataRegister; ++writes;
  }
  if (pin == Pins::RAM_OE_N && modes[pin] == OUTPUT && value == LOW) {
    assert(levels[Pins::MREQ_N] == LOW && levels[Pins::RAM_WE_N] == HIGH);
    assert(levels[Pins::DATA_OE_N] == HIGH);
  }
  if (pin == Pins::MREQ_N && modes[pin] == OUTPUT && value == HIGH)
    assert(levels[Pins::RAM_WE_N] == HIGH && levels[Pins::RAM_OE_N] == HIGH);
  if (pin == Pins::DATA_CLOCK && value == HIGH && levels[pin] == LOW) {
    if (levels[Pins::DATA_S1] == HIGH && levels[Pins::DATA_S0] == HIGH) {
      assert(ackLow() && levels[Pins::MREQ_N] == LOW && levels[Pins::RAM_OE_N] == LOW);
      ++reads; dataRegister = ram[latchedAddress];
      if (corruptReads) { dataRegister ^= 1; if (corruptReads > 0) --corruptReads; }
    } else if (levels[Pins::DATA_S1] == LOW && levels[Pins::DATA_S0] == HIGH)
      dataRegister = static_cast<uint8_t>((dataRegister << 1) | levels[Pins::DATA_SR]);
  }
  levels[pin] = value;
}
void pinMode(uint8_t pin, uint8_t mode) {
  if (shared(pin) && mode == OUTPUT) assert(ackLow() && levels[pin] == HIGH);
  if (pin == Pins::BUSREQ_N && mode == OUTPUT) { assert(levels[pin] == LOW); ++requests; }
  if (pin == Pins::BUSREQ_N && mode != OUTPUT && requested()) checkReleasedOutputs();
  if (pin == Pins::RESET_N && mode == OUTPUT) { checkReleasedOutputs(); assert(levels[pin] == LOW); ++resets; }
  if (pin == Pins::RESET_N && mode != OUTPUT && modes[pin] == OUTPUT) { checkReleasedOutputs(); assert(!requested()); }
  modes[pin] = mode;
  if (mode == INPUT_PULLUP) levels[pin] = HIGH;
}
void delayMicroseconds(unsigned) {
  if (loseOnRead && modes[Pins::RAM_OE_N] == OUTPUT && levels[Pins::RAM_OE_N] == LOW) {
    acknowledge = false; loseOnRead = false;
  }
  if (loseOnWrite && modes[Pins::RAM_WE_N] == OUTPUT && levels[Pins::RAM_WE_N] == LOW) {
    acknowledge = false; loseOnWrite = false;
  }
}
void delay(unsigned long ms) { ticks += ms; }
uint32_t millis() { return ticks++; }
void shiftOut(uint8_t, uint8_t, uint8_t order, uint8_t value) {
  assert(order == MSBFIRST && levels[Pins::ADDR_OE_N] == HIGH);
  assert(modes[Pins::MREQ_N] != OUTPUT || levels[Pins::MREQ_N] == HIGH);
  shiftedAddress = static_cast<uint16_t>((shiftedAddress << 8) | value);
}

#if defined(STARTUP_TEST)
void freshStartupBoard() {
  memset(levels, 0, sizeof levels); memset(modes, 0, sizeof modes);
  memset(ram, 0xa5, sizeof ram);
  shiftedAddress = latchedAddress = 0; dataRegister = 0; ticks = 0;
  acknowledge = true; stuckLow = loseOnWrite = loseOnRead = stuckOnRelease = false;
  corruptReads = 0; writes = reads = resets = requests = 0;
  busState = BusState::Released; sawAckHigh = false;
  dirty = verified = uploadActive = connected = discardUntilIdle = readingText = false;
  received = 0; Serial = MockSerial();
}
int main() {
  for (int scenario = 0; scenario < 3; ++scenario) {
    freshStartupBoard();
    if (scenario == 1) acknowledge = false;
    if (scenario == 2) stuckLow = true;
    setup(); loop();
    assert(Serial.begun && Serial.baud == SERIAL_BAUD);
    assert(writes == 0 && reads == 0 && requests == 0 && resets == 0);
    for (uint32_t address = 0; address < 65536UL; ++address) assert(ram[address] == 0xa5);
    assert(!requested() && busState == BusState::Released && !dirty);
    checkReleasedOutputs();
  }
  puts("Startup preserves RAM and starts UART without acquiring bus");
}
#elif !defined(FIRMWARE_BRIDGE)
uint16_t seq = 0;
uint8_t token[8] = {1,2,3,4,5,6,7,8};
std::vector<uint8_t> send(uint8_t cmd, const std::vector<uint8_t> &data = {}, bool badCrc = false) {
  const uint16_t number = cmd == 'H' ? 0 : seq;
  if (cmd == 'H') seq = 1; else ++seq;
  std::vector<uint8_t> frame = {'Z','U',2,cmd,static_cast<uint8_t>(number),static_cast<uint8_t>(number >> 8),static_cast<uint8_t>(8 + data.size()),0};
  frame.insert(frame.end(), token, token+8); frame.insert(frame.end(), data.begin(), data.end());
  uint16_t checksum = crc(frame.data()+2, frame.size()-2);
  frame.push_back(checksum); frame.push_back((checksum >> 8) ^ badCrc);
  Serial.sent.clear(); for (uint8_t b : frame) receiveByte(b);
  const auto &r = Serial.sent;
  assert(r.size() >= 19 && r[3] == (cmd | 0x80));
  assert(word(r.data()+4) == number && word(r.data()+6) == r.size()-10);
  assert(!memcmp(r.data()+9, token, 8));
  assert(crc(r.data()+2, r.size()-4) == word(r.data()+r.size()-2));
  return std::vector<uint8_t>(r.begin()+8, r.end()-2);
}
void hello() { auto r = send('H'); assert(r[0] == 0 && !memcmp(r.data()+9,"SIMPLE2",7)); }
void begin(uint16_t address = 0, uint32_t count = 2) {
  auto r = send('B', {static_cast<uint8_t>(address),static_cast<uint8_t>(address >> 8),static_cast<uint8_t>(count),static_cast<uint8_t>(count >> 8),static_cast<uint8_t>(count >> 16),static_cast<uint8_t>(count >> 24)});
  assert(r[0] == 0 && requested() && busState == BusState::Held);
}
int main() {
  setup(); checkReleasedOutputs(); assert(!requested() && busState == BusState::Released && writes == 0 && resets == 0);
  Serial.sent.clear(); receiveByte('?'); assert(std::string(Serial.sent.begin(),Serial.sent.end()) == "SIMPLE2\n");
  // Legacy command byte’lari bus’ga yozish, reset yoki release qila olmaydi.
  receiveByte('B'); receiveByte('W'); receiveByte('R'); receiveByte('E');
  assert(writes == 0 && resets == 0 && !requested());
  // Read-only dump ham boshlanishida released bo‘lgan bus holatini tiklaydi.
  for (char c : std::string("read 0000 2\n")) receiveByte(c);
  assert(!requested() && writes == 0 && resets == 0); checkReleasedOutputs();
  hello(); begin();
  assert(send('W',{0,0,0xa5,0x76})[0] == 0);
  assert(ram[0] == 0xa5 && ram[1] == 0x76 && writes == 2);
  assert(send('R')[0] == 5 && resets == 0 && requested()); // hali FINISH yo‘q
  assert(send('F')[0] == 0 && verified && requested()); // Oraliq FINISH CLI E yoki R yuborguncha hold’ni saqlaydi
  assert(send('R')[0] == 0 && resets == 1 && !requested()); checkReleasedOutputs();
  hello(); begin(0x4000,1); corruptReads = 1;
  assert(send('W',{0,0x40,0xaa})[0] == 3 && !verified && requested());
  assert(send('E')[0] == 5 && send('R')[0] == 5 && resets == 1);
  begin(0x4000,1); assert(send('W',{0,0x40,0xaa})[0] == 0); assert(send('F')[0] == 0);
  assert(send('R')[0] == 4 && requested()); // Nol bo‘lmagan origin’da reset/start mumkin emas
  assert(send('E')[0] == 0 && resets == 1 && !requested());
  hello(); begin(0xffff,1); assert(send('W',{0xff,0xff,0x5a})[0] == 0); assert(send('F')[0] == 0);
  assert(send('E')[0] == 0);
  assert(send('B',{0xff,0xff,2,0,0,0})[0] == 1); // wrap bo‘lmasin
  begin();
  // CRC xatosi va truncation payload ichidagi command harflarini bajarmaydi.
  const unsigned before = writes;
  assert(send('W',{0,0,'R','E'},true)[0] == 2);
  assert(writes == before && requested() && resets == 1);
  ticks += PACKET_TIMEOUT_MS; loop(); hello(); begin();
  receiveByte('Z'); receiveByte('U'); receiveByte(2); ticks += PACKET_TIMEOUT_MS; loop();
  assert(received == 0 && !uploadActive && requested() && resets == 1);
  hello(); assert(send('R')[0] == 5); begin();
  assert(send('W',{0,0,1,2})[0] == 0); assert(send('F')[0] == 0);
  // RAM dump verification’dan keyin ham mavjud CPU hold’ni saqlashi kerak.
  Serial.sent.clear(); for (char c : std::string("read 0000 2\n")) receiveByte(c);
  assert(requested()); assert(std::string(Serial.sent.begin(),Serial.sent.end()).find("0000  01 02") != std::string::npos);
  // Haqiqiy write paytida kutilmagan grant loss: grant yo‘qolgach active control
  // o‘zgarmaydi; reset latch qilinadi, automatic execution yoki reacquisition yo‘q.
  begin(); loseOnWrite = true;
  assert(send('W',{0,0,0xaa,0xbb})[0] == 4);
  assert(busState == BusState::Fault && requested() && modes[Pins::RESET_N] == OUTPUT);
  checkReleasedOutputs(); assert(send('R')[0] == 5 && send('E')[0] == 5);
  // Timeout/release xatolari uchun mustaqil simulated board’larni qayta init qilish.
  auto fresh = []() {
    memset(levels,0,sizeof levels); memset(modes,0,sizeof modes);
    busState = BusState::Released; sawAckHigh = false;
    verified = uploadActive = connected = discardUntilIdle = readingText = false; dirty = false;
    received = 0; acknowledge = true; stuckLow = stuckOnRelease = loseOnWrite = loseOnRead = false;
    setup();
  };
  fresh(); acknowledge = false; hello();
  const unsigned beforeTimeoutWrites = writes, beforeTimeoutResets = resets;
  const uint32_t started = ticks;
  assert(send('B',{0,0,1,0,0,0})[0] == 4);
  assert(ticks - started >= BUS_ACK_TIMEOUT_MS && requested());
  assert(writes == beforeTimeoutWrites && resets == beforeTimeoutResets); checkReleasedOutputs();
  fresh(); stuckLow = true; sawAckHigh = false; hello();
  assert(send('B',{0,0,1,0,0,0})[0] == 4); checkReleasedOutputs();
  fresh(); hello(); begin(0,1); assert(send('W',{0,0,0x76})[0] == 0); assert(send('F')[0] == 0);
  stuckOnRelease = true;
  assert(send('E')[0] != 0 && busState == BusState::Fault && requested()); checkReleasedOutputs();
  fresh(); hello(); begin(0,1); assert(send('W',{0,0,0x76})[0] == 0); assert(send('F')[0] == 0);
  stuckLow = true;
  assert(send('R')[0] != 0 && busState == BusState::Fault);
  assert(modes[Pins::RESET_N] == OUTPUT && levels[Pins::RESET_N] == LOW); checkReleasedOutputs();
  // Tugallanmagan yoki takror yuborilgan transaction joriy session’ni invalid qiladi.
  fresh(); hello(); begin(0,2); const uint16_t next = seq; --seq;
  assert(send('W',{0,0,1,2})[0] == 1); seq = next;
  assert(!uploadActive && requested());
  hello(); begin(0,2); token[0] ^= 1;
  assert(send('W',{0,0,1,2})[0] == 1 && !uploadActive); token[0] ^= 1;
  // Execution-command byte’lari bor WRITE’ning har bir truncation nuqtasini tekshirish.
  for (uint8_t cut = 1; cut < 22; ++cut) {
    fresh(); hello(); begin(0,2);
    uint8_t partial[22] = {'Z','U',2,'W',static_cast<uint8_t>(seq),static_cast<uint8_t>(seq >> 8),12,0};
    memcpy(partial+8,token,8); partial[16]=0; partial[17]=0; partial[18]='R'; partial[19]='E';
    const uint16_t checksum = crc(partial+2,18); partial[20]=checksum; partial[21]=checksum >> 8;
    const unsigned oldWrites = writes, oldResets = resets;
    for (uint8_t i=0;i<cut;++i) receiveByte(partial[i]);
    ticks += PACKET_TIMEOUT_MS; loop();
    assert(writes == oldWrites && resets == oldResets && requested() && !verified);
    assert(!uploadActive); checkReleasedOutputs();
  }
  puts("Simple v2 GPIO, RAM verification, sequencing, fault/timeout and CPU hold tests passed");
}
#else
int main(int argc, char **argv) {
  if (argc > 1) corruptReads = std::atoi(argv[1]);
  if (argc > 2) { if (!strcmp(argv[2],"read")) loseOnRead = true; else loseOnWrite = true; }
  setup();
  char b;
  while (std::cin.get(b)) {
    receiveByte(static_cast<uint8_t>(b));
    if (!Serial.sent.empty()) {
      std::cout.write(reinterpret_cast<const char *>(Serial.sent.data()), Serial.sent.size());
      std::cout.flush(); Serial.sent.clear();
    }
  }
  ticks += PACKET_TIMEOUT_MS; loop();
  std::cerr << "state=" << static_cast<unsigned>(busState) << " dirty=" << dirty << " verified=" << verified
            << " requested=" << requested() << " writes=" << writes << " resets=" << resets << "\\n";
}
#endif
