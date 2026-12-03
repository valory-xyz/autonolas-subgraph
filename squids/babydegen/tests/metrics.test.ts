import { Processor } from "@subsquid/batch-processor";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ProcessPrometheus, processorFactory, processPrometheus } from "../src/metrics";

type Block = { header: { number: number; hash: string } };
const block = (n: number): Block => ({ header: { number: n, hash: `0x${n.toString(16).padStart(8, "0")}` } });

/** In-memory final database: remembers the processed height across runs, like the squid's DB. */
function memoryDb() {
  let head = { height: -1, hash: "0x" };
  return {
    supportsHotBlocks: false as const,
    connect: async () => head,
    transact: async (info: { nextHead: { height: number; hash: string } }, cb: (store: unknown) => Promise<void>) => {
      await cb({});
      head = info.nextHead;
    },
  };
}

/** A source that ends at `to` (the main.ts loop's "cut"), with a chain head of 100. */
function source(to: number) {
  const head = async () => block(100).header;
  const stream = async function* (req: { from: number }) {
    for (let n = req.from; n <= to; n++) yield { blocks: [block(n)], finalizedHead: block(n).header };
  };
  return { getHead: head, getFinalizedHead: head, getStream: stream, getFinalizedStream: stream };
}

const lastBlock = async (port: number) => {
  const text = await (await fetch(`http://127.0.0.1:${port}/metrics`)).text();
  return Number(/^sqd_processor_last_block (\S+)$/m.exec(text)?.[1]);
};

let server: ProcessPrometheus | undefined;
afterEach(async () => {
  if (server) await (await server.serve()).close();
  server = undefined;
});

describe("process-wide Prometheus server", () => {
  it("survives a second Processor run in the same process and reports that run", async () => {
    server = new ProcessPrometheus();
    server.setPort(0);
    const db = memoryDb();
    await new Processor(source(5), db, async () => {}, { prometheus: server }).run();
    const { port } = await server.serve();
    expect(await lastBlock(port)).toBe(5);

    // Before the fix the SDK served a fresh server per run: EADDRINUSE here.
    await new Processor(source(9), db, async () => {}, { prometheus: server }).run();
    expect((await server.serve()).port).toBe(port);
    expect(await lastBlock(port)).toBe(9);
  });

  it("exists only when a Prometheus port is configured", () => {
    expect(processPrometheus({})).toBeUndefined();
    expect(processPrometheus({ PROMETHEUS_PORT: "" })).toBeUndefined();
    expect(processPrometheus({ PROMETHEUS_PORT: "3000" })).toBeInstanceOf(ProcessPrometheus);
    expect(processPrometheus({ PROCESSOR_PROMETHEUS_PORT: "3000" })).toBeInstanceOf(ProcessPrometheus);
  });

  it("is passed to every Processor run main.ts builds", () => {
    const prometheusOf = (p: unknown) => (p as { opts?: { prometheus?: unknown } }).opts?.prometheus;
    const newProcessor = processorFactory({ PROMETHEUS_PORT: "3000" });
    const first = prometheusOf(newProcessor(source(5), memoryDb(), async () => {}));
    expect(first).toBeInstanceOf(ProcessPrometheus);
    expect(prometheusOf(newProcessor(source(9), memoryDb(), async () => {}))).toBe(first);
    expect(prometheusOf(processorFactory({})(source(5), memoryDb(), async () => {}))).toBeUndefined();

    // main.ts must build its runs through the factory, not `new Processor(...)` (which would drop the shared server).
    const main = readFileSync(join(__dirname, "../src/main.ts"), "utf8");
    expect(main).toMatch(/=\s*processorFactory\(\)/);
    expect(main).toMatch(/newProcessor\(/);
    expect(main).not.toMatch(/new Processor\b/);
  });
});
