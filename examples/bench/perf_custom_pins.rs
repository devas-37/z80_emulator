//! Headless compiled-pin integration and warmed transfer allocation checks.
use clap::Parser;
use std::{
    alloc::{GlobalAlloc, Layout, System},
    hint::black_box,
    sync::atomic::{AtomicBool, AtomicU64, Ordering::Relaxed},
    time::Instant,
};
use vga_emulator::{
    clock::Clock,
    cpu::{MachineBus, Z80},
};
use vga_emulator::{
    cpu::{BusEvent, BusKind, BusPins},
    custom_device::{CustomBus, Pin, Runtime, fixtures},
};

struct CountingAllocator;
static COUNTING: AtomicBool = AtomicBool::new(false);
static ALLOCS: AtomicU64 = AtomicU64::new(0);
static BYTES: AtomicU64 = AtomicU64::new(0);
fn record(size: usize) {
    if COUNTING.load(Relaxed) {
        ALLOCS.fetch_add(1, Relaxed);
        BYTES.fetch_add(size as u64, Relaxed);
    }
}
// SAFETY: all operations forward the original pointer/layout to System. Counters
// use no allocation. Reallocations count as one request for the new size.
unsafe impl GlobalAlloc for CountingAllocator {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        record(layout.size());
        unsafe { System.alloc(layout) }
    }
    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        record(layout.size());
        unsafe { System.alloc_zeroed(layout) }
    }
    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, size: usize) -> *mut u8 {
        record(size);
        unsafe { System.realloc(ptr, layout, size) }
    }
    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        unsafe { System.dealloc(ptr, layout) }
    }
}
#[global_allocator]
static ALLOCATOR: CountingAllocator = CountingAllocator;

#[derive(Parser)]
struct Args {
    /// CPU interval, an exact multiple of the 50-T ROM loop.
    #[arg(long, default_value_t = 100_000)]
    tstates: u64,
    #[arg(long, default_value_t = 7)]
    samples: usize,
    #[arg(long, default_value_t = 2)]
    warmup: usize,
    /// Resolver input batches (not CPU T-states).
    #[arg(long, default_value_t = 1_000)]
    updates: u64,
}

trait Workload {
    fn run(&mut self);
    fn checksum(&self) -> u64;
    fn evaluations(&self) -> u64 {
        0
    }
}

fn hash(bytes: impl IntoIterator<Item = u8>) -> u64 {
    bytes.into_iter().fold(0xcbf29ce484222325, |h, b| {
        (h ^ u64::from(b)).wrapping_mul(0x100000001b3)
    })
}

struct CpuWork {
    cpu: Z80,
    bus: MachineBus,
    clock: Clock,
    playback: bool,
    tstates: u64,
}
impl CpuWork {
    fn new(tstates: u64, playback: bool) -> Self {
        let mut bus = MachineBus::default();
        // LD A,(HL); INC A; LD (HL),A; OUT (10h),A; IN A,(10h); JP 0
        // 7 + 4 + 7 + 11 + 11 + 10 = 50 T. No device-mapped ports.
        bus.ram
            .init(&[0x7e, 0x3c, 0x77, 0xd3, 0x10, 0xdb, 0x10, 0xc3, 0, 0])
            .unwrap();
        let mut cpu = Z80::default();
        cpu.regs.r8[4] = 0x40; // HL = 4000h, outside ROM/video.
        Self {
            cpu,
            bus,
            clock: Clock::default(),
            playback,
            tstates,
        }
    }
}
impl Workload for CpuWork {
    fn run(&mut self) {
        let start = self.cpu.tstates;
        if self.playback {
            // Bound committed-access storage, like the UI's periodic drain.
            for half in 1..=self.tstates * 2 {
                self.clock.half(&mut self.cpu, &mut self.bus, false);
                if half % 2_000 == 0 {
                    black_box(self.clock.take_completed_accesses());
                }
            }
            black_box(self.clock.take_completed_accesses());
            assert!(self.clock.at_boundary());
        } else {
            while self.cpu.tstates - start < self.tstates {
                self.cpu.step(&mut self.bus);
            }
        }
        assert_eq!(self.cpu.tstates - start, self.tstates);
    }
    fn checksum(&self) -> u64 {
        // Include every register, RAM byte, output port and final committed trace.
        let registers = format!("{:?}", self.cpu.regs);
        let ports = format!("{:?}", self.bus.ports);
        let trace = format!("{:?}", self.cpu.trace);
        hash(
            self.bus
                .ram
                .bytes()
                .iter()
                .copied()
                .chain(registers.bytes())
                .chain(ports.bytes())
                .chain(trace.bytes())
                .chain(self.cpu.tstates.to_le_bytes()),
        )
    }
}

fn measure<W: Workload>(
    name: &str,
    units: u64,
    unit: &str,
    args: &Args,
    make: impl Fn() -> W,
) -> u64 {
    let prepare = || {
        let mut work = make();
        for _ in 0..args.warmup {
            work.run();
        }
        work
    };
    let mut times = Vec::with_capacity(args.samples);
    let mut expected = None;
    let mut evaluations = 0;
    let mut expected_evaluations = None;
    for _ in 0..args.samples {
        let mut work = prepare();
        let before = work.evaluations();
        let start = Instant::now();
        work.run();
        times.push(start.elapsed().as_secs_f64());
        evaluations = work.evaluations() - before;
        if let Some(expected) = expected_evaluations {
            assert_eq!(evaluations, expected, "non-deterministic gate count");
        }
        expected_evaluations = Some(evaluations);
        let checksum = black_box(work.checksum());
        if let Some(expected) = expected {
            assert_eq!(checksum, expected, "non-deterministic {name}");
        }
        expected = Some(checksum);
    }
    // Separate allocation pass: atomic increments don't distort timing samples.
    let mut work = prepare();
    ALLOCS.store(0, Relaxed);
    BYTES.store(0, Relaxed);
    let before = work.evaluations();
    COUNTING.store(true, Relaxed);
    work.run();
    COUNTING.store(false, Relaxed);
    assert_eq!(work.evaluations() - before, expected_evaluations.unwrap());
    assert_eq!(work.checksum(), expected.unwrap());
    if name.starts_with("pins_") {
        assert_eq!(ALLOCS.load(Relaxed), 0, "allocation in warmed pin transfer");
    }
    times.sort_by(f64::total_cmp);
    let median = times[times.len() / 2];
    println!(
        "{name},{units},{unit},{:.6},{:.6},{:.6},{:.0},{},{},{evaluations},{:016x}",
        median * 1000.,
        times[0] * 1000.,
        times[times.len() - 1] * 1000.,
        units as f64 / median,
        ALLOCS.load(Relaxed),
        BYTES.load(Relaxed),
        expected.unwrap()
    );
    expected.unwrap()
}

struct CustomWork {
    cpu: Z80,
    clock: Clock,
    bus: CustomBus<MachineBus>,
    tstates: u64,
}
impl CustomWork {
    fn new(tstates: u64, a: Option<Pin>, b: Option<Pin>, led: bool, returns: bool) -> Self {
        let base = CpuWork::new(tstates, true);
        Self {
            cpu: base.cpu,
            clock: base.clock,
            tstates,
            bus: CustomBus {
                base: base.bus,
                runtime: fixtures::and(a, b, led, false, returns.then_some(0x10)).unwrap(),
            },
        }
    }
}
impl Workload for CustomWork {
    fn run(&mut self) {
        let before = self.cpu.tstates;
        for half in 1..=self.tstates * 2 {
            self.clock.half(&mut self.cpu, &mut self.bus, false);
            if half % 2_000 == 0 {
                black_box(self.clock.take_completed_accesses());
            }
        }
        black_box(self.clock.take_completed_accesses());
        assert!(self.clock.at_boundary());
        assert_eq!(self.cpu.tstates - before, self.tstates);
    }
    fn checksum(&self) -> u64 {
        let registers = format!("{:?}", self.cpu.regs);
        let ports = format!("{:?}", self.bus.base.ports);
        let trace = format!("{:?}", self.cpu.trace);
        hash(
            self.bus
                .base
                .ram
                .bytes()
                .iter()
                .copied()
                .chain(registers.bytes())
                .chain(ports.bytes())
                .chain(trace.bytes())
                .chain(self.cpu.tstates.to_le_bytes()),
        )
    }
    fn evaluations(&self) -> u64 {
        self.bus.runtime.evaluations()
    }
}

struct PinWork {
    runtime: Runtime,
    updates: u64,
    time: u64,
    value: bool,
}

enum DeviceBus {
    Plain(MachineBus),
    Custom(CustomBus<MachineBus>),
}
struct DevicesWork {
    cpu: Z80,
    clock: Clock,
    bus: DeviceBus,
    tstates: u64,
}
impl DevicesWork {
    fn new(tstates: u64, attached: bool) -> Self {
        let mut base = MachineBus::default();
        // LD (HL),A; OUT (21h),A; IN A,(64h); IN A,(60h); JP 0 = 50T.
        base.ram
            .init(&[0x77, 0xd3, 0x21, 0xdb, 0x64, 0xdb, 0x60, 0xc3, 0, 0])
            .unwrap();
        let mut cpu = Z80::default();
        cpu.regs.r8[4] = 0x80;
        let bus = if attached {
            DeviceBus::Custom(CustomBus {
                base,
                runtime: fixtures::and(Some(Pin::Address(0)), None, true, false, None).unwrap(),
            })
        } else {
            DeviceBus::Plain(base)
        };
        Self {
            cpu,
            clock: Clock::default(),
            bus,
            tstates,
        }
    }
    fn clock_chunk<B: vga_emulator::cpu::Bus>(
        cpu: &mut Z80,
        clock: &mut Clock,
        bus: &mut B,
        tstates: u64,
    ) {
        for _ in 0..tstates * 2 {
            clock.half(cpu, bus, false);
        }
        black_box(clock.take_completed_accesses());
    }
    fn base(&self) -> &MachineBus {
        match &self.bus {
            DeviceBus::Plain(bus) => bus,
            DeviceBus::Custom(bus) => &bus.base,
        }
    }
}
impl Workload for DevicesWork {
    fn run(&mut self) {
        let before = self.cpu.tstates;
        let mut remaining = self.tstates;
        while remaining > 0 {
            let tstates = remaining.min(1000);
            let keys = &[b'R'; 20][..(tstates / 50) as usize];
            match &mut self.bus {
                DeviceBus::Plain(bus) => {
                    assert_eq!(bus.devices.queued_keys(), 0);
                    bus.devices.enqueue_scancodes(keys).unwrap();
                    Self::clock_chunk(&mut self.cpu, &mut self.clock, bus, tstates);
                }
                DeviceBus::Custom(bus) => {
                    assert_eq!(bus.base.devices.queued_keys(), 0);
                    bus.base.devices.enqueue_scancodes(keys).unwrap();
                    Self::clock_chunk(&mut self.cpu, &mut self.clock, bus, tstates);
                }
            }
            remaining -= tstates;
        }
        assert!(self.clock.at_boundary());
        assert_eq!(self.cpu.tstates - before, self.tstates);
        assert_eq!(self.base().devices.queued_keys(), 0);
    }
    fn checksum(&self) -> u64 {
        let state = format!(
            "{:?}{:?}{:?}{:?}",
            self.cpu.regs,
            self.base().ports,
            self.base().devices,
            self.cpu.trace
        );
        hash(
            self.base()
                .ram
                .bytes()
                .iter()
                .copied()
                .chain(state.bytes())
                .chain(self.cpu.tstates.to_le_bytes()),
        )
    }
    fn evaluations(&self) -> u64 {
        match &self.bus {
            DeviceBus::Plain(_) => 0,
            DeviceBus::Custom(bus) => bus.runtime.evaluations(),
        }
    }
}
impl PinWork {
    fn new(updates: u64, a: Option<Pin>, b: Option<Pin>) -> Self {
        Self {
            runtime: fixtures::and(a, b, false, true, None).unwrap(),
            updates,
            time: 0,
            value: false,
        }
    }
}
impl Workload for PinWork {
    fn run(&mut self) {
        for _ in 0..self.updates {
            self.value = !self.value;
            for _ in 0..2 {
                self.time += 1;
                let data = if self.value { 3 } else { 0 };
                let event = BusEvent {
                    kind: BusKind::Output,
                    address: u16::from(self.value),
                    data,
                };
                self.runtime
                    .drive(
                        self.time,
                        BusPins {
                            event,
                            data: Some(data),
                            high: self.time % 2 == 0,
                            ..Default::default()
                        },
                    )
                    .unwrap();
            }
        }
        assert_eq!(self.runtime.stats().clock_deliveries, 0);
    }
    fn checksum(&self) -> u64 {
        hash(
            self.runtime
                .time()
                .to_le_bytes()
                .into_iter()
                .chain(self.runtime.evaluations().to_le_bytes())
                .chain([self.runtime.output(0).unwrap() as u8]),
        )
    }
    fn evaluations(&self) -> u64 {
        self.runtime.evaluations()
    }
}

fn main() {
    let args = Args::parse();
    assert!(args.samples >= 5 && args.samples % 2 == 1);
    assert!(args.warmup > 0 && args.updates > 0);
    assert!(args.tstates > 0 && args.tstates.is_multiple_of(50) && args.tstates <= u64::MAX / 2);
    eprintln!(
        "profile={} arch={} os={} samples={} warmup={}",
        if cfg!(debug_assertions) {
            "debug"
        } else {
            "release"
        },
        std::env::consts::ARCH,
        std::env::consts::OS,
        args.samples,
        args.warmup
    );
    println!(
        "case,units,unit,median_ms,min_ms,max_ms,units_per_second,alloc_requests,requested_bytes,gate_evaluations,checksum"
    );
    let direct = measure("cpu_instruction", args.tstates, "T", &args, || {
        CpuWork::new(args.tstates, false)
    });
    let baseline = measure("cpu_no_custom", args.tstates, "T", &args, || {
        CpuWork::new(args.tstates, true)
    });
    assert_eq!(direct, baseline);
    for (name, a, b, led) in [
        ("cpu_disconnected", None, None, false),
        ("cpu_and_d0_no_output", Some(Pin::Data(0)), None, false),
        ("cpu_and_d1_no_output", Some(Pin::Data(1)), None, false),
        ("cpu_and_a0_no_output", Some(Pin::Address(0)), None, false),
        (
            "cpu_and_d0_d1",
            Some(Pin::Data(0)),
            Some(Pin::Data(1)),
            false,
        ),
        ("cpu_and_d0_led", Some(Pin::Data(0)), None, true),
    ] {
        let checksum = measure(name, args.tstates, "T", &args, || {
            CustomWork::new(args.tstates, a, b, led, false)
        });
        assert_eq!(checksum, baseline, "observer changed CPU state");
    }
    measure("cpu_and_a0_return", args.tstates, "T", &args, || {
        CustomWork::new(args.tstates, Some(Pin::Address(0)), None, false, true)
    });
    let devices = measure("devices_vga_lcd_ps2", args.tstates, "T", &args, || {
        DevicesWork::new(args.tstates, false)
    });
    let attached = measure(
        "devices_vga_lcd_ps2_and_a0",
        args.tstates,
        "T",
        &args,
        || DevicesWork::new(args.tstates, true),
    );
    assert_eq!(
        devices, attached,
        "custom observer changed VGA/LCD/PS2 state"
    );
    for (name, a, b) in [
        ("pins_disconnected", None, None),
        ("pins_and_d0", Some(Pin::Data(0)), None),
        ("pins_and_a0", Some(Pin::Address(0)), None),
        ("pins_and_d0_d1", Some(Pin::Data(0)), Some(Pin::Data(1))),
    ] {
        measure(name, args.updates * 2, "transfer", &args, || {
            PinWork::new(args.updates, a, b)
        });
    }
}
