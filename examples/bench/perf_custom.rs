//! Sequential baseline measurements. No GPUI window or custom CPU pin integration.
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
    logic::{
        Circuit, GateKind, Library, Node, Primitive, Signal, Simulator, Source, Target, Wire,
        compile,
    },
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

struct LogicWork {
    sim: Simulator,
    inputs: Vec<Signal>,
    gates: usize,
    mode: LogicMode,
    updates: u64,
}
#[derive(Clone, Copy)]
enum LogicMode {
    Sparse,
    Dense,
    Unchanged,
    Unconnected,
}
impl LogicWork {
    fn new(gates: usize, mode: LogicMode, updates: u64) -> Self {
        // Independent AND branches: sparse changes branch 0, dense changes all.
        let mut circuit = Circuit {
            name: "baseline AND fanout".into(),
            inputs: ["branch0", "other_branches", "enable", "unconnected"]
                .map(String::from)
                .to_vec(),
            outputs: Vec::new(),
            nodes: Vec::new(),
            wires: Vec::new(),
            io_blocks: Vec::new(),
        };
        for i in 0..gates {
            let node = i as u64;
            circuit.nodes.push(Node {
                id: node,
                label: String::new(),
                kind: GateKind::Primitive(Primitive::And),
                position: [0.; 2],
                delay: 1,
            });
            for (pin, from) in [
                (0, Source::Input(usize::from(i != 0))),
                (1, Source::Input(2)),
            ] {
                circuit.wires.push(Wire {
                    from,
                    to: Target::Gate { node, pin },
                    width: 1,
                });
            }
        }
        let sim = Simulator::new(compile(&circuit, &Library::new()).unwrap());
        let mut work = Self {
            sim,
            inputs: vec![Signal::High; 4],
            gates,
            mode,
            updates,
        };
        work.sim.set_inputs(&work.inputs).unwrap();
        assert!(work.sim.settle(100).quiescent);
        work
    }
}
impl Workload for LogicWork {
    fn run(&mut self) {
        let before = self.sim.evaluations;
        for _ in 0..self.updates {
            let pin = if matches!(self.mode, LogicMode::Unconnected) {
                3
            } else {
                0
            };
            let value = if self.inputs[pin] == Signal::High {
                Signal::Low
            } else {
                Signal::High
            };
            match self.mode {
                LogicMode::Sparse => self.inputs[0] = value,
                LogicMode::Dense => self.inputs[..2].fill(value),
                LogicMode::Unchanged => {}
                LogicMode::Unconnected => self.inputs[3] = value,
            }
            self.sim.set_inputs(&self.inputs).unwrap();
            assert!(self.sim.settle(100).quiescent, "resolver did not settle");
        }
        assert_eq!(
            self.sim.evaluations - before,
            self.updates
                * match self.mode {
                    LogicMode::Sparse => 1,
                    LogicMode::Dense => self.gates as u64,
                    LogicMode::Unchanged | LogicMode::Unconnected => 0,
                }
        );
    }
    fn checksum(&self) -> u64 {
        hash(
            (0..self.gates)
                .map(|i| {
                    self.sim
                        .source(Source::Gate {
                            node: i as u64,
                            pin: 0,
                        })
                        .unwrap() as u8
                })
                .chain(self.sim.time.to_le_bytes())
                .chain(self.sim.evaluations.to_le_bytes()),
        )
    }
    fn evaluations(&self) -> u64 {
        self.sim.evaluations
    }
}

struct SnapshotWork {
    source: Vec<u8>,
    destination: Vec<u8>,
    updates: u64,
}
impl SnapshotWork {
    fn new(updates: u64) -> Self {
        Self {
            source: (0..65536).map(|i| (i * 13) as u8).collect(),
            destination: vec![0; 65536],
            updates,
        }
    }
}
impl Workload for SnapshotWork {
    fn run(&mut self) {
        for _ in 0..self.updates {
            self.destination.copy_from_slice(black_box(&self.source));
            black_box(&self.destination);
        }
    }
    fn checksum(&self) -> u64 {
        hash(self.destination.iter().copied())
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
    for _ in 0..args.samples {
        let mut work = prepare();
        let before = work.evaluations();
        let start = Instant::now();
        work.run();
        times.push(start.elapsed().as_secs_f64());
        evaluations = work.evaluations() - before;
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
    COUNTING.store(true, Relaxed);
    work.run();
    COUNTING.store(false, Relaxed);
    assert_eq!(work.checksum(), expected.unwrap());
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

fn main() {
    let args = Args::parse();
    assert!(
        args.samples >= 5 && args.samples % 2 == 1,
        "use an odd sample count >= 5"
    );
    assert!(args.warmup > 0 && args.updates > 0);
    assert!(args.tstates > 0 && args.tstates.is_multiple_of(50) && args.tstates <= u64::MAX / 2);
    eprintln!(
        "profile={} arch={} os={} samples={} warmup={} (per fresh instance)",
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
    let playback = measure("cpu_half_playback", args.tstates, "T", &args, || {
        CpuWork::new(args.tstates, true)
    });
    assert_eq!(direct, playback, "CPU and playback state diverged");
    for (name, mode) in [
        ("resolver_1_unchanged", LogicMode::Unchanged),
        ("resolver_1_unconnected", LogicMode::Unconnected),
    ] {
        measure(name, args.updates, "batch", &args, || {
            LogicWork::new(1, mode, args.updates)
        });
    }
    for gates in [1, 1_000, 10_000] {
        for dense in [false, true] {
            let name = format!(
                "resolver_{gates}_{}",
                if dense { "dense" } else { "sparse" }
            );
            measure(&name, args.updates, "batch", &args, || {
                LogicWork::new(
                    gates,
                    if dense {
                        LogicMode::Dense
                    } else {
                        LogicMode::Sparse
                    },
                    args.updates,
                )
            });
        }
    }
    measure("snapshot_64k_copy", args.updates, "copy", &args, || {
        SnapshotWork::new(args.updates)
    });
}
