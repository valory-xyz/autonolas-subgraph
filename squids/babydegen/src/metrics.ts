// One Prometheus endpoint for the whole process. main.ts runs a new Processor
// per cut (sources.ts); left alone, each run starts its own server on
// PROMETHEUS_PORT and the second one dies with EADDRINUSE. This server is
// shared by every run: it listens once and its gauges read the current run.

import { type BlockBase, Processor, PrometheusServer } from "@subsquid/batch-processor";

type RunnerMetrics = Parameters<PrometheusServer["addRunnerMetrics"]>[0];

export class ProcessPrometheus extends PrometheusServer {
  private current?: RunnerMetrics;
  private listening?: ReturnType<PrometheusServer["serve"]>;

  override addRunnerMetrics(metrics: RunnerMetrics): void {
    const first = this.current == null;
    this.current = metrics;
    if (!first) return;
    // Registered once (prom-client rejects duplicate names); every read goes to the latest run.
    const latest = new Proxy({} as RunnerMetrics, {
      get: (_, key) => {
        const value = (this.current as any)[key];
        return typeof value === "function" ? value.bind(this.current) : value;
      },
    });
    super.addRunnerMetrics(latest);
  }

  override serve(): ReturnType<PrometheusServer["serve"]> {
    this.listening ??= super.serve();
    return this.listening;
  }
}

/** The shared server when a Prometheus port is configured, else undefined (the SDK then serves nothing). */
export function processPrometheus(env: NodeJS.ProcessEnv = process.env): ProcessPrometheus | undefined {
  return env.PROCESSOR_PROMETHEUS_PORT || env.PROMETHEUS_PORT ? new ProcessPrometheus() : undefined;
}

type ProcessorArgs<B extends BlockBase, S> = ConstructorParameters<typeof Processor<B, S>>;

/** Builds each run's Processor; every Processor from one factory shares the same server (none when no port is set). */
export function processorFactory(env: NodeJS.ProcessEnv = process.env) {
  const prometheus = processPrometheus(env);
  return <B extends BlockBase, S>(src: ProcessorArgs<B, S>[0], db: ProcessorArgs<B, S>[1], handler: ProcessorArgs<B, S>[2]) =>
    new Processor(src, db, handler, { prometheus });
}
