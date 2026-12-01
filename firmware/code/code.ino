#include <Arduino.h>
#include <string.h>

// Pro Mini ATmega328P, 5 V / 16 MHz. Kerakli bus isolation uchun README’ni ko‘ring.
namespace Pins {
constexpr uint8_t ADDR_DATA = 9;     // 74HC595 SER
constexpr uint8_t ADDR_OE_N = 10;    // 74HC595 /OE
constexpr uint8_t ADDR_LATCH = 11;   // 74HC595 RCLK
constexpr uint8_t ADDR_CLOCK = 12;   // 74HC595 SRCLK
constexpr uint8_t ADDR_CLEAR_N = 13; // 74HC595 /SRCLR
constexpr uint8_t DATA_SR = 5;       // 74HC299 SR
constexpr uint8_t DATA_SL = 6;       // 74HC299 SL (right shift’da ishlatilmaydi)
constexpr uint8_t DATA_S0 = 7;
constexpr uint8_t DATA_S1 = 8;
constexpr uint8_t DATA_OE_N = 4;   // 74HC299 /G1 va /G2 birlashtirilgan
constexpr uint8_t DATA_CLOCK = A0; // 74HC299 CLK
constexpr uint8_t DATA_QH = A1;    // 74HC299 QH' serial output
constexpr uint8_t RAM_WE_N = 2;    // taxmin qilingan
constexpr uint8_t RAM_OE_N = 3;    // taxmin qilingan
constexpr uint8_t BUSREQ_N =
    A2; // Z80 /BUSREQ; LOW yoki released (hech qachon HIGH drive qilinmaydi)
constexpr uint8_t BUSACK_N = A3; // Z80 /BUSACK input
constexpr uint8_t MREQ_N = A4;   // Umumiy Z80 /MREQ -> memory decoder
constexpr uint8_t RESET_N =
    A5; // Z80 /RESET: LOW yoki released, hech qachon HIGH drive qilinmaydi
} // namespace Pins

constexpr uint32_t SERIAL_BAUD = 115200;
// Shift register/decoder/ulanishlar uchun board-level vaqt zaxirasi; SRAM speed
// rating’i emas.
constexpr uint16_t BUS_SETTLE_US = 10, WRITE_PULSE_US = 10, SHIFT_HALF_US = 2;
constexpr uint32_t BUS_ACK_TIMEOUT_MS = 1000, PACKET_TIMEOUT_MS = 250;
// Reset hold uzluksiz ishlaydigan Z80 clock >= 1 kHz (>= 3 cycle) deb hisoblaydi.
constexpr uint16_t RESET_HOLD_MS = 10;
enum class BusState : uint8_t { Released, Requesting, Held, Fault };
BusState busState = BusState::Released;
bool sawAckHigh = false;
// BEGIN verification tugaguncha RAM’ni dirty deb belgilaydi.
// MCU reset’da bu history yo‘qoladi; upload davomida external interlocking
// talab qilinadi.
bool dirty = false, verified = false, uploadActive = false;
uint32_t cursor = 0, rangeEnd = 0;
uint16_t origin = 0;

void pulse(uint8_t pin) {
  digitalWrite(pin, HIGH);
  delayMicroseconds(SHIFT_HALF_US);
  digitalWrite(pin, LOW);
  delayMicroseconds(SHIFT_HALF_US);
}

// Bu OE signallari faqat bizning shift register’larga tegishli. Umumiy control’lar
// output latch’lar o‘zgarishidan OLDIN input qilinadi (grant yo‘qolganda ham).
void disableBusOutputs() {
  digitalWrite(Pins::DATA_OE_N, HIGH);
  digitalWrite(Pins::ADDR_OE_N, HIGH);
  pinMode(Pins::RAM_WE_N, INPUT);
  pinMode(Pins::RAM_OE_N, INPUT);
  pinMode(Pins::MREQ_N, INPUT);
  digitalWrite(Pins::RAM_WE_N, HIGH);
  digitalWrite(Pins::RAM_OE_N, HIGH);
  digitalWrite(Pins::MREQ_N, HIGH); // kuchsiz pull-up’lar, active HIGH driver emas
}
void requestBus() {
  digitalWrite(Pins::BUSREQ_N, LOW);
  pinMode(Pins::BUSREQ_N, OUTPUT);
}
void faultBus() {
  disableBusOutputs();
  requestBus();
  // Reset bus ownership beradi deb, yo‘qolgan grant’ni tiklab bo‘lmaydi.
  // Reset’ni latch qiling, BARCHA bus output’larni float qiling; physical recovery kerak.
  digitalWrite(Pins::RESET_N, LOW);
  pinMode(Pins::RESET_N, OUTPUT);
  busState = BusState::Fault;
  uploadActive = false;
  verified = false;
}
bool grant() {
  if (busState == BusState::Held && digitalRead(Pins::BUSREQ_N) == LOW &&
      digitalRead(Pins::BUSACK_N) == LOW)
    return true;
  if (busState == BusState::Held)
    faultBus();
  return false;
}
bool waitBusAck(uint8_t level) {
  const uint32_t started = millis();
  while (digitalRead(Pins::BUSACK_N) != level) {
    if (static_cast<uint32_t>(millis() - started) >= BUS_ACK_TIMEOUT_MS)
      return false;
    delayMicroseconds(1);
  }
  return true;
}
bool acquireBus() {
  if (busState == BusState::Fault)
    return false;
  if (busState == BusState::Held)
    return grant();
  disableBusOutputs();
  if (busState == BusState::Released) {
    if (!waitBusAck(HIGH))
      return false;
    sawAckHigh = true;
  }
  if (!sawAckHigh)
    return false; // LOW’da qolib ketgan BUSACK grant transition hisoblanmaydi.
  requestBus();
  busState = BusState::Requesting;
  if (!waitBusAck(LOW))
    return false; // Request saqlansin; driver va reset/start yoqilmasin.
  busState = BusState::Held;
  return grant();
}
bool enableControls() {
  if (!grant())
    return false;
  digitalWrite(Pins::RAM_WE_N, HIGH);
  digitalWrite(Pins::RAM_OE_N, HIGH);
  digitalWrite(Pins::MREQ_N, HIGH);
  if (!grant())
    return false;
  pinMode(Pins::RAM_WE_N, OUTPUT);
  if (!grant())
    return false;
  pinMode(Pins::RAM_OE_N, OUTPUT);
  if (!grant())
    return false;
  pinMode(Pins::MREQ_N, OUTPUT);
  return grant();
}
bool busIdle() {
  if (!grant())
    return false;
  digitalWrite(Pins::RAM_WE_N, HIGH);
  if (!grant())
    return false;
  digitalWrite(Pins::RAM_OE_N, HIGH);
  digitalWrite(Pins::DATA_OE_N, HIGH);
  if (!grant())
    return false;
  digitalWrite(Pins::MREQ_N, HIGH);
  delayMicroseconds(BUS_SETTLE_US);
  return grant();
}
void holdSafe() {
  disableBusOutputs();
  uploadActive = false;
  if (busState == BusState::Held)
    grant();
  // Uzilish yoki verification xatosida BUSREQ ataylab released
  // QILINMAYDI.
}
bool canExecute() {
  return busState != BusState::Fault && (!dirty || verified);
}
bool releaseBus() {
  if (!canExecute())
    return false;
  if (busState == BusState::Held && !grant())
    return false;
  disableBusOutputs();
  pinMode(Pins::BUSREQ_N, INPUT);
  digitalWrite(Pins::BUSREQ_N, HIGH);
  if (!waitBusAck(HIGH)) {
    faultBus();
    return false;
  }
  busState = BusState::Released;
  return true;
}
bool resetAndReleaseBus() {
  if (!canExecute() || (dirty && origin != 0) || !acquireBus())
    return false;
  disableBusOutputs();
  digitalWrite(Pins::RESET_N, LOW);
  pinMode(Pins::RESET_N, OUTPUT);
  delay(RESET_HOLD_MS);
  // Reset paytida BUSACK deassert bo‘lishi mumkin. Bu yerda u ownership belgisi EMAS.
  pinMode(Pins::BUSREQ_N, INPUT);
  digitalWrite(Pins::BUSREQ_N, HIGH);
  if (!waitBusAck(HIGH)) {
    faultBus();
    return false;
  } // reset asserted holatda qolsin
  delay(RESET_HOLD_MS);
  pinMode(Pins::RESET_N, INPUT);
  digitalWrite(Pins::RESET_N, HIGH);
  busState = BusState::Released;
  return true;
}
void setAddress(uint16_t address) {
  digitalWrite(Pins::ADDR_OE_N, HIGH); // RAM’da qisman shift qilingan address bo‘lmasin.
  digitalWrite(Pins::ADDR_LATCH, LOW);
  shiftOut(Pins::ADDR_DATA, Pins::ADDR_CLOCK, MSBFIRST, address >> 8);
  shiftOut(Pins::ADDR_DATA, Pins::ADDR_CLOCK, MSBFIRST, address & 0xff);
  pulse(Pins::ADDR_LATCH);
  delayMicroseconds(BUS_SETTLE_US);
}
void dataMode(uint8_t s1, uint8_t s0) {
  digitalWrite(Pins::DATA_S1, s1);
  digitalWrite(Pins::DATA_S0, s0);
  delayMicroseconds(SHIFT_HALF_US);
}
bool writeByte(uint16_t address, uint8_t value) {
  if (!enableControls() || !busIdle())
    return false;
  setAddress(address);
  dataMode(LOW, HIGH); // DSR -> Q0 -> ... -> Q7; parallel output’lar o‘chirilgan.
  for (uint8_t mask = 0x80; mask; mask >>= 1) {
    digitalWrite(Pins::DATA_SR, (value & mask) ? HIGH : LOW);
    pulse(Pins::DATA_CLOCK);
  }
  dataMode(LOW, LOW);
  if (!grant())
    return false;
  digitalWrite(Pins::ADDR_OE_N, LOW);
  if (!grant())
    return false;
  digitalWrite(Pins::DATA_OE_N, LOW);
  delayMicroseconds(BUS_SETTLE_US);
  if (!grant())
    return false;
  digitalWrite(Pins::MREQ_N, LOW);
  delayMicroseconds(BUS_SETTLE_US);
  if (!grant())
    return false;
  digitalWrite(Pins::RAM_WE_N, LOW);
  delayMicroseconds(WRITE_PULSE_US);
  if (!grant())
    return false;
  digitalWrite(Pins::RAM_WE_N, HIGH);
  delayMicroseconds(BUS_SETTLE_US);
  return busIdle();
}
bool readByte(uint16_t address, uint8_t &value) {
  if (!enableControls() || !busIdle())
    return false;
  setAddress(address);
  dataMode(HIGH, HIGH); // 299 parallel capture; OE HIGH holatda qoladi.
  if (!grant())
    return false;
  digitalWrite(Pins::ADDR_OE_N, LOW);
  if (!grant())
    return false;
  digitalWrite(Pins::MREQ_N, LOW);
  delayMicroseconds(BUS_SETTLE_US);
  if (!grant())
    return false;
  digitalWrite(Pins::RAM_OE_N, LOW);
  delayMicroseconds(BUS_SETTLE_US);
  if (!grant())
    return false;
  pulse(Pins::DATA_CLOCK);
  if (!grant())
    return false;
  digitalWrite(Pins::RAM_OE_N, HIGH);
  delayMicroseconds(BUS_SETTLE_US);
  if (!grant())
    return false;
  digitalWrite(Pins::MREQ_N, HIGH);
  delayMicroseconds(BUS_SETTLE_US);
  dataMode(LOW, HIGH);
  digitalWrite(Pins::DATA_SR, LOW);
  value = 0;
  for (uint8_t i = 0; i < 8; ++i) {
    if (!grant())
      return false;
    value = (value << 1) | (digitalRead(Pins::DATA_QH) ? 1 : 0);
    pulse(Pins::DATA_CLOCK);
  }
  dataMode(LOW, LOW);
  return busIdle();
}
// HEX qiymatini berilgan raqamlar soni bilan chiqarish.
void printHex(uint16_t value, uint8_t digits) {
  while (digits) {
    const uint8_t nibble = (value >> (--digits * 4)) & 0x0f;
    Serial.write(
        static_cast<uint8_t>(nibble < 10 ? '0' + nibble : 'A' + nibble - 10));
  }
}

// CPU held holatda qatorlarni stream qilish; to‘liq RAM snapshot MCU SRAM’iga sig‘maydi.
void dumpRam(uint16_t start, uint32_t count) {
  const bool wasReleased = busState == BusState::Released;
  if (!acquireBus()) {
    Serial.print(F("ERR: BUSACK/fault; CPU hold retained\r\n"));
    return;
  }
  Serial.print(F("ADDR  00 01 02 03 04 05 06 07 08 09 0A 0B 0C 0D 0E 0F\r\n"));
  for (uint32_t offset = 0; offset < count;) {
    printHex(static_cast<uint16_t>(start + offset), 4);
    Serial.write(' ');
    for (uint8_t column = 0; column < 16 && offset < count;
         ++column, ++offset) {
      uint8_t value;
      if (!readByte(static_cast<uint16_t>(start + offset), value)) {
        holdSafe();
        Serial.print(F("\r\nERR: bus grant lost; reset latched\r\n"));
        return;
      }
      Serial.write(' ');
      printHex(value, 2);
    }
    Serial.print(F("\r\n"));
  }
  disableBusOutputs();
  if (wasReleased && canExecute()) {
    Serial.print(releaseBus() ? F("OK: bus released\r\n")
                              : F("ERR: release failed\r\n"));
  } else
    Serial.print(F("OK: CPU remains held\r\n"));
}

bool parseHex(char *&cursor, uint32_t &value) {
  while (*cursor == ' ' || *cursor == '\t')
    ++cursor;
  if (*cursor == '$')
    ++cursor;
  else if (cursor[0] == '0' && (cursor[1] == 'x' || cursor[1] == 'X'))
    cursor += 2;
  value = 0;
  uint8_t digits = 0;
  while (*cursor && *cursor != ' ' && *cursor != '\t') {
    const char c = *cursor++;
    uint8_t digit;
    if (c >= '0' && c <= '9')
      digit = c - '0';
    else if (c >= 'a' && c <= 'f')
      digit = c - 'a' + 10;
    else if (c >= 'A' && c <= 'F')
      digit = c - 'A' + 10;
    else
      return false;
    if (++digits > 5)
      return false;
    value = (value << 4) | digit;
  }
  return digits != 0;
}

void readCommand(char *line) {
  if (strncmp(line, "read", 4) != 0 ||
      (line[4] && line[4] != ' ' && line[4] != '\t')) {
    Serial.print(F("ERR: use read [hex_start hex_count]\r\n"));
    return;
  }
  char *cursor = line + 4;
  while (*cursor == ' ' || *cursor == '\t')
    ++cursor;
  uint32_t start = 0, count = 0x8000;
  if (*cursor) {
    if (!parseHex(cursor, start) || !parseHex(cursor, count)) {
      Serial.print(F("ERR: use read [hex_start hex_count]\r\n"));
      return;
    }
    while (*cursor == ' ' || *cursor == '\t')
      ++cursor;
  }
  if (*cursor || start > 0xffff || !count || count > 0x10000UL - start) {
    Serial.print(F("ERR: range must fit $0000..$FFFF, count > 0\r\n"));
    return;
  }
  dumpRam(static_cast<uint16_t>(start), count);
}

// Simple v2 mavjud ZU/CRC frame formatini version=2 bilan ishlatadi. Kichik
// block’lar SRAM sarfini cheklaydi. Raw B/W/E/R ataylab bajarilmaydi.
uint8_t packet[36], received = 0, target = 0;
uint8_t session[8] = {};
bool connected = false, discardUntilIdle = false;
uint16_t nextSequence = 0;
uint32_t lastRxMillis = 0;
char readLine[48];
uint8_t readLength = 0;
bool readingText = false, readOverflow = false;
uint16_t word(const uint8_t *p) {
  return p[0] | static_cast<uint16_t>(p[1]) << 8;
}
uint32_t dword(const uint8_t *p) {
  return static_cast<uint32_t>(word(p)) | static_cast<uint32_t>(word(p + 2))
                                              << 16;
}
uint16_t crc(const uint8_t *data, uint8_t size) {
  uint16_t value = 0xffff;
  while (size--) {
    value ^= static_cast<uint16_t>(*data++) << 8;
    for (uint8_t i = 0; i < 8; ++i)
      value = (value & 0x8000) ? (value << 1) ^ 0x1021 : value << 1;
  }
  return value;
}
void reply(uint8_t status, const uint8_t *data = nullptr, uint8_t size = 0) {
  uint8_t response[35] = {'Z',
                          'U',
                          2,
                          static_cast<uint8_t>(packet[3] | 0x80),
                          packet[4],
                          packet[5],
                          static_cast<uint8_t>(9 + size),
                          0,
                          status};
  memcpy(response + 9, packet + 8,
         8); // Rad etilganda ham request session’ini echo qilish.
  if (size)
    memcpy(response + 17, data, size);
  const uint16_t checksum = crc(response + 2, 15 + size);
  response[17 + size] = checksum;
  response[18 + size] = checksum >> 8;
  for (uint8_t i = 0; i < 19 + size; ++i)
    Serial.write(response[i]);
}
void execute() {
  const uint8_t command = packet[3], length = packet[6] - 8;
  const uint16_t sequence = word(packet + 4);
  const uint8_t *data = packet + 16;
  if (command == 'H' && length == 0 && sequence == 0) {
    if (uploadActive)
      holdSafe(); // Reconnect’dan keyin uzilgan upload boshidan boshlanishi kerak.
    memcpy(session, packet + 8, 8);
    connected = true;
    nextSequence = 1;
    uint8_t hello[8] = {'S', 'I', 'M', 'P',
                        'L', 'E', '2', static_cast<uint8_t>(busState)};
    reply(0, hello, 8);
    return;
  }
  if (!connected || memcmp(session, packet + 8, 8) ||
      sequence != nextSequence || nextSequence == 0xffff) {
    holdSafe();
    reply(1);
    return;
  }
  ++nextSequence;
  if (command == 'B' && length == 6) {
    const uint16_t address = word(data);
    const uint32_t count = dword(data + 2);
    if (!count || count > 0x10000UL - address) {
      reply(1);
      return;
    }
    if (!acquireBus()) {
      reply(4);
      return;
    }
    disableBusOutputs();
    origin = address;
    cursor = address;
    rangeEnd = cursor + count;
    dirty = true;
    verified = false;
    uploadActive = true;
    reply(0);
    return;
  }
  if (command == 'D' && length == 3) {
    const uint16_t address = word(data);
    const uint8_t count = data[2];
    if (!count || count > 16 || count > 0x10000UL - address) {
      reply(1);
      return;
    }
    if (!acquireBus()) {
      reply(4);
      return;
    }
    uint8_t values[16];
    for (uint8_t i = 0; i < count; ++i) {
      if (!readByte(address + i, values[i])) {
        holdSafe();
        reply(4);
        return;
      }
    }
    disableBusOutputs();
    reply(0, values, count);
    return;
  }
  if (command == 'W' && length >= 3 && length <= 18) {
    if (!uploadActive || !dirty || word(data) != cursor ||
        length - 2 > rangeEnd - cursor) {
      reply(5);
      return;
    }
    uint8_t actual[16];
    for (uint8_t i = 0; i < length - 2; ++i) {
      if (!writeByte(cursor, data[i + 2]) || !readByte(cursor, actual[i])) {
        holdSafe();
        reply(4);
        return;
      }
      if (actual[i] != data[i + 2]) {
        const uint8_t mismatch[4] = {static_cast<uint8_t>(cursor),
                                     static_cast<uint8_t>(cursor >> 8),
                                     data[i + 2], actual[i]};
        holdSafe();
        reply(3, mismatch, 4);
        return;
      }
      ++cursor;
    }
    disableBusOutputs();
    reply(0, actual, length - 2);
    return;
  }
  if (length != 0) {
    holdSafe();
    reply(1);
    return;
  }
  if (command == 'F') {
    if (!uploadActive || cursor != rangeEnd || !grant()) {
      holdSafe();
      reply(5);
      return;
    }
    disableBusOutputs();
    uploadActive = false;
    verified = true;
    reply(0);
    return;
  }
  if (command == 'R') {
    reply(resetAndReleaseBus() ? 0 : (canExecute() ? 4 : 5));
    return;
  }
  if (command == 'E') {
    reply(releaseBus() ? 0 : (canExecute() ? 4 : 5));
    return;
  }
  holdSafe();
  reply(1);
}
void receiveByte(uint8_t value) {
  lastRxMillis = millis();
  if (discardUntilIdle)
    return; // Buzilgan payload ichida resync qilinmasin (R/E/ZU bo‘lishi mumkin).
  if (!received && value == '?') {
    readingText = false;
    Serial.print(F("SIMPLE2\n"));
    return;
  }
  if (readingText) {
    if (value == '\r' || value == '\n') {
      readingText = false;
      readLine[readLength] = 0;
      if (readOverflow)
        Serial.print(F("ERR: read command too long\r\n"));
      else
        readCommand(readLine);
    } else if (readLength < sizeof(readLine) - 1)
      readLine[readLength++] = value;
    else
      readOverflow = true;
    return;
  }
  if (!received) {
    if (value == 'r') {
      readingText = true;
      readLength = 1;
      readLine[0] = 'r';
      readOverflow = false;
      return;
    }
    if (value != 'Z')
      return;
  }
  packet[received++] = value;
  if (received == 2 && value != 'U') {
    received = 0;
    discardUntilIdle = true;
    holdSafe();
    return;
  }
  if (received == 8) {
    if (packet[2] != 2 || packet[7] || packet[6] < 8 || packet[6] > 26) {
      received = 0;
      discardUntilIdle = true;
      holdSafe();
      return;
    }
    target = 10 + packet[6];
  }
  if (received >= 8 && received == target) {
    received = 0;
    if (crc(packet + 2, target - 4) != word(packet + target - 2)) {
      discardUntilIdle = true;
      holdSafe();
      // Har doim negative reply: buzilgan request byte’lari hech qachon bajarilmasin.
      // Host status’dan oldin echo qilingan command/sequence/token’ni tekshiradi.
      reply(2);
      return;
    }
    execute();
  }
}
void outputPin(uint8_t pin, uint8_t initial) {
  digitalWrite(pin, initial);
  pinMode(pin, OUTPUT);
}
void setup() {
  // Reset/bootloader davomida external OE pull-up’lar MAJBURIY.
  outputPin(Pins::DATA_OE_N, HIGH);
  outputPin(Pins::ADDR_OE_N, HIGH);
  disableBusOutputs();
  pinMode(Pins::RESET_N, INPUT_PULLUP);
  pinMode(Pins::BUSACK_N, INPUT_PULLUP);
  // Boot’da bus olinmasin. Faqat BEGIN/read/explicit START bus’ni oladi.
  pinMode(Pins::BUSREQ_N, INPUT_PULLUP);
  busState = BusState::Released;
  outputPin(Pins::ADDR_CLEAR_N, HIGH);
  outputPin(Pins::ADDR_DATA, LOW);
  outputPin(Pins::ADDR_CLOCK, LOW);
  outputPin(Pins::ADDR_LATCH, LOW);
  outputPin(Pins::DATA_SR, LOW);
  outputPin(Pins::DATA_SL, LOW);
  outputPin(Pins::DATA_CLOCK, LOW);
  outputPin(Pins::DATA_S0, LOW);
  outputPin(Pins::DATA_S1, LOW);
  pinMode(Pins::DATA_QH, INPUT);
  setAddress(0);
  Serial.begin(SERIAL_BAUD);
}
void loop() {
  if (static_cast<uint32_t>(millis() - lastRxMillis) >= PACKET_TIMEOUT_MS) {
    if (received || discardUntilIdle) {
      received = 0;
      discardUntilIdle = false;
      holdSafe();
    }
    // Parser timeout’da reset, release yoki execution bajarilmasin.
  }
  if (busState == BusState::Held)
    grant();
  while (Serial.available() > 0)
    receiveByte(static_cast<uint8_t>(Serial.read()));
}
