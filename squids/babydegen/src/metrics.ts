// One Prometheus server shared by every Processor run, so a restart after a cut doesn't hit EADDRINUSE.

import { PrometheusServer } from "@subsquid/batch-processor";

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

export function processPrometheus(env: NodeJS.ProcessEnv = process.env): ProcessPrometheus | undefined {
  return env.PROCESSOR_PROMETHEUS_PORT || env.PROMETHEUS_PORT ? new ProcessPrometheus() : undefined;
}
