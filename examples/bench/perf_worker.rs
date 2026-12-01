//! Worker completion and observation latency under dense clock fanout.
use clap::Parser;
use std::{
    collections::BTreeSet,
    sync::Arc,
    thread,
    time::{Duration, Instant},
};
use vga_emulator::{
    custom_device::{Pin, PinBinding, Runtime},
    devices::DeviceConfig,
    logic::{Circuit, GateKind, Library, Node, Primitive, Signal, Source, Target, Wire, compile},
    worker::{Command, Options, Reply, Snapshot, Worker},
};

#[derive(Parser)]
struct Args {
    #[arg(long, default_value_t = 10000)]
    gates: usize,
    #[arg(long, default_value_t = 40)]
    samples: usize,
    #[arg(long, default_value_t = 2)]
    warmup: usize,
    /// Simulated UI polling cadence; this does not measure native rendering.
    #[arg(long, default_value_t = 16)]
    poll_ms: u64,
}
fn wait(worker: &mut Worker, id: u64, cadence: Duration) -> (Reply, Instant) {
    let deadline = Instant::now() + Duration::from_secs(10);
    loop {
        let update = worker.poll();
        assert!(update.error.is_none(), "{:?}", update.error);
        for reply in update.replies {
            if reply.id == id {
                assert!(reply.result.is_ok(), "{:?}", reply.result);
                return (reply, Instant::now());
            }
        }
        assert!(Instant::now() < deadline, "worker timeout");
        thread::sleep(cadence);
    }
}
fn command(worker: &mut Worker, command: Command) -> Arc<Snapshot> {
    let id = worker.send(command).unwrap();
    wait(worker, id, Duration::from_millis(1)).0.snapshot
}
fn heavy(gates: usize) -> Runtime {
    let circuit = Circuit {
        name: "clock fanout".into(),
        inputs: vec!["CLK".into()],
        outputs: vec![],
        io_blocks: vec![],
        nodes: (0..gates)
            .map(|id| Node {
                id: id as u64,
                label: String::new(),
                kind: GateKind::Primitive(Primitive::Buffer),
                position: [0.; 2],
                delay: 1,
            })
            .collect(),
        wires: (0..gates)
            .map(|id| Wire {
                from: Source::Input(0),
                to: Target::Gate {
                    node: id as u64,
                    pin: 0,
                },
                width: 1,
            })
            .collect(),
    };
    Runtime::new(
        compile(&circuit, &Library::new()).unwrap(),
        &[PinBinding {
            pin: Pin::Clock,
            input: 0,
        }],
        &[Signal::Low],
        &[],
    )
    .unwrap()
}
fn reset() -> Command {
    Command::Reset {
        bytes: vec![0xc3, 0, 0],
        origin: 0,
        sp: 0xdff0,
        devices: DeviceConfig::default(),
    }
}
fn load(worker: &mut Worker, gates: usize) -> (Instant, u64) {
    let previous = command(
        worker,
        Command::Run {
            rate: 1_000_000,
            breakpoints: BTreeSet::new(),
        },
    );
    let started = Instant::now();
    let baseline = previous.custom.unwrap().1;
    let deadline = started + Duration::from_secs(10);
    loop {
        let update = worker.poll();
        assert!(update.error.is_none());
        if update.snapshot.custom.unwrap().1 >= baseline + gates as u64 * 20 {
            return (started, previous.cpu.tstates);
        }
        assert!(Instant::now() < deadline, "load did not advance");
        thread::sleep(Duration::from_millis(1));
    }
}
fn stats(name: &str, values: &mut [f64]) {
    values.sort_by(f64::total_cmp);
    let p95 = (values.len() * 95).div_ceil(100) - 1;
    eprintln!(
        "{name}: median_ms={:.3} p95_ms={:.3} min_ms={:.3} max_ms={:.3}",
        values[values.len() / 2],
        values[p95],
        values[0],
        values[values.len() - 1]
    );
}
fn main() {
    let args = Args::parse();
    assert!((1..=20000).contains(&args.gates));
    assert!(args.samples >= 20 && args.warmup > 0 && args.poll_ms > 0);
    eprintln!(
        "arch={} os={} gates={} samples={} warmup={} slice_ms=3 poll_ms={} configured_T_per_s=1000000",
        std::env::consts::ARCH,
        std::env::consts::OS,
        args.gates,
        args.samples,
        args.warmup,
        args.poll_ms
    );
    let mut worker = Worker::spawn(DeviceConfig::default(), 0xdff0, Options::default());
    command(&mut worker, reset());
    command(&mut worker, Command::Attach(Some(heavy(args.gates))));
    let mut pause_ack = vec![];
    let mut pause_seen = vec![];
    let mut reset_ack = vec![];
    let mut reset_seen = vec![];
    println!("operation,sample,ack_ms,observed_ms,simulated_tstates,load_ms,actual_T_per_second");
    for sample in 0..args.warmup + args.samples {
        for pause in [true, false] {
            let (load_start, tstates) = load(&mut worker, args.gates);
            let before = worker.poll().snapshot.cpu.tstates;
            let load_ms = load_start.elapsed().as_secs_f64() * 1000.;
            let started = Instant::now();
            let id = worker
                .send(if pause { Command::Pause } else { reset() })
                .unwrap();
            let (reply, observed) = wait(&mut worker, id, Duration::from_millis(args.poll_ms));
            let ack_ms = reply.completed_at.duration_since(started).as_secs_f64() * 1000.;
            let observed_ms = observed.duration_since(started).as_secs_f64() * 1000.;
            assert!(!reply.snapshot.running);
            if !pause {
                assert_eq!(reply.snapshot.clock.halves, 0);
            }
            if sample >= args.warmup {
                if pause {
                    pause_ack.push(ack_ms);
                    pause_seen.push(observed_ms);
                } else {
                    reset_ack.push(ack_ms);
                    reset_seen.push(observed_ms);
                }
                let simulated = before - tstates;
                println!(
                    "{},{},{ack_ms:.6},{observed_ms:.6},{simulated},{load_ms:.6},{:.0}",
                    if pause { "pause" } else { "reset" },
                    sample - args.warmup,
                    simulated as f64 * 1000. / load_ms
                );
            }
        }
    }
    stats("pause_ack", &mut pause_ack);
    stats("pause_observed", &mut pause_seen);
    stats("reset_ack", &mut reset_ack);
    stats("reset_observed", &mut reset_seen);
    worker.shutdown();
}
