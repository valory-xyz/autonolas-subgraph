# Marketplace Subgraph

> **Deprecated Polygon deployment:** Migration to the [Marketplace squid](../../squids/marketplace) is planned; Polygon squid support is prepared. Check **[WD] Subgraph&Squids Development and Deployment Tracking** to confirm whether deployment and consumer cutover are already complete before deploying.

> **Deprecated Base deployment:** Base Marketplace is migrating to the [Marketplace squid](../../squids/marketplace). Its subgraph manifest remains during migration until replacement data and consumer cutover are validated.

A Graph Protocol subgraph for indexing the Olas Mech Marketplace on **Gnosis**, **Base**, **Polygon**, **Optimism**, **Ethereum**, **Arbitrum**, and **Celo** networks.

## When to Read This

**README.md (this file)**: User-facing guide for querying, deployment, and quick start
**CLAUDE.md**: Developer-facing context for debugging, adding handlers, and writing tests

## Overview

This subgraph indexes:
- Mech creation and registration
- Request/delivery lifecycle (on-chain and off-chain/signed)
- Service activity metrics
- Fee tracking with USD conversion
- ATA (Autonomous Transaction Agent) counting
- IPFS metadata parsing for prompts/responses

## Networks

| Network | Marketplace Address | Start Block |
|---------|---------------------|-------------|
| Gnosis | `0x735FAAb1c4Ec41128c367AFb5c3baC73509f70bB` | 38661963 |
| Base | `0xf24eE42edA0fc9b33B7D41B06Ee8ccD2Ef7C5020` | 26642705 |
| Polygon | `0x343F2B005cF6D70bA610CD9F1F1927049414B582` | 81028558 |
| Optimism | `0x46C0D07F55d4F9B5Eed2Fc9680B5953e5fd7b461` | 145788454 |
| Ethereum | `0x3d6494CE09a9f40c0B5a92BdBD7c7A9b0e3912b1` | 24427441 |
| Arbitrum | `0xf76953444C35F1FcE2F6CA1b167173357d3F5C17` | 430646886 |
| Celo | `0x17d96ba4532fe91809326092fE4D5606A7B7a0d8` | 58841368 |

## Quick Start

### Prerequisites

- Node.js >= 24 (see root `.nvmrc`, currently 24.4.1)
- Yarn
- Graph CLI (`npm install -g @graphprotocol/graph-cli`)

### Installation

```bash
yarn install
```

### Build

```bash
# Generate types from schema and ABIs
yarn codegen

# Build the subgraph
yarn build

# Build for specific network
graph build subgraph.gnosis.yaml
graph build subgraph.base.yaml
graph build subgraph.polygon.yaml
graph build subgraph.optimism.yaml
graph build subgraph.mainnet.yaml
graph build subgraph.arbitrum.yaml
graph build subgraph.celo.yaml
```

### Test

```bash
# Run all tests
yarn test

# Run specific test file
graph test tests/marketplace/mech-marketplace.test.ts
```

### Local Development

```bash
# Create subgraph on local node
yarn create-local

# Deploy to local node
yarn deploy-local
```

## Schema

### Core Entities

| Entity | Description | Mutability |
|--------|-------------|------------|
| `Service` | Olas service with mech(s), requests, and deliveries | Mutable (aggregated state) |
| `Request` | A request to a mech for AI inference | Mutable (aggregated state) |
| `Deliver` | Delivery of a request response | Mutable (aggregated state) |
| `Mech` | Marketplace mech instance with karma and fee tracking | Mutable (aggregated state) |
| `MarketplaceMech` | Legacy marketplace mech (tracks transactions per service) | Mutable (aggregated state) |
| `Global` | Aggregate counters (marketplace + legacy requests, deliveries, fees) | Mutable (aggregated state) |
| `Sender` | Address that has made requests | Mutable (aggregated state) |
| `ParsedRequest` | IPFS-parsed request content (prompt, tool) | Immutable (event log) |
| `ParsedDelivery` | IPFS-parsed delivery content (response, model, tool, toolHash) | Immutable (event log) |
| `MarketplaceRequest` | On-chain marketplace request event | Immutable (event log) |
| `MarketplaceDelivery` | On-chain marketplace delivery event | Immutable (event log) |
| `AtaTransaction` | Deduplicated ATA transaction record | Immutable (event log) |

### Key Relationships

```
Service
├── marketplaceMechs: [MarketplaceMech]
├── requests: [Request]  (via mech linkage)
└── deliveries: [Deliver]

Request
├── sender: Sender
├── service: Service
├── marketplaceRequest: RequestToMarketplace
├── parsedRequest: ParsedRequest
└── deliveries: [Deliver]

Deliver
├── request: Request
├── service: Service
├── mechDelivery: DeliverForMech
├── marketplaceDelivery: DeliverForMarketplace
└── parsedDelivery: ParsedDelivery  (derived; shares the Deliver's id)

ParsedDelivery
├── deliver: Deliver
└── request: Request
```

## Querying

### Endpoint

```
https://subgraph.autonolas.tech/subgraphs/name/marketplace-{network}-{version}
```

### Example Queries

**Get service with requests:**
```graphql
{
  service(id: "175") {
    id
    latestMultisig
    totalRequests      # Requests BY this service's multisig
    totalDeliveries    # Deliveries BY this service's mech
  }
}
```

**Get requests TO a service's mech:**
```graphql
{
  requests(where: {service_: {id: "175"}}, first: 100) {
    id
    sender { id }
    isDelivered
    feeUSD
  }
}
```

**Get recent deliveries:**
```graphql
{
  delivers(first: 10, orderBy: blockTimestamp, orderDirection: desc) {
    id
    request { id }
    service { id }
    blockTimestamp
  }
}
```

**Get IPFS-parsed request and delivery data:**
```graphql
{
  requests(first: 10) {
    id
    parsedRequest {
      prompt
      tool
    }
    deliveries {
      id
      parsedDelivery {   # IPFS-parsed response/model/tool/toolHash
        response
        model
        tool
        toolHash
      }
    }
  }
}
```

Or query parsed delivery content directly:
```graphql
{
  parsedDeliveries(first: 10) {
    response
    model
    tool
    toolHash
    request { id }
  }
}
```

### IPFS Metadata Is Asynchronous

Request/delivery IPFS metadata, including legacy Gnosis AgentMech events, is fetched by background file data sources (`handleParsedRequest`/`handleParsedDelivery`), off the block-indexing critical path. Consequences for consumers:

- `ParsedRequest`/`ParsedDelivery` can lag arbitrarily behind the chain head and never appear at all if the IPFS hash is unreachable. `parsedRequest: null` does not mean no prompt existed.
- The IPFS-parsed `response`/`model`/`tool`/`toolHash` live on `ParsedDelivery`, read via `deliver.parsedDelivery`. Delivery IPFS metadata is parsed in a file-data-source causality region that writes only `ParsedDelivery`, not the chain-owned `Deliver`. `tool` (`metadata.tool`) and `toolHash` (`metadata.tool_hash`, an IPFS CID) are `[unhandled type]` when the payload omits the keys.
- `Global.totalPredictRequests` / `Sender.totalPredictRequests` are deprecated and no longer increment for either legacy or marketplace requests: background handlers cannot write `Global`/`Sender`. A graft preserves the old values as historical snapshots; new entities initialize them to zero. Compute prediction counts by paginating `parsedRequests(where: {questionTitle_not: ""})`, joining to `Request.sender` for per-sender counts. Counts reflect available metadata, not all on-chain requests.
- `questionTitle` is extracted by matching the `With the given question "..."` prompt template (`src/marketplace/request-metadata.ts`). If the trader prompt template changes, `QUESTION_CLOSING_DELIMITERS` must be extended or new requests get `questionTitle: ""`.
- Request/delivery metadata payloads that are not exactly 32 bytes (a raw IPFS digest) are skipped with a warning; the chain event and its counters are still indexed.
- Each request queues **one** `ParsedRequestFile` source, on its raw CID `f01551220<digest>`, for both marketplace and legacy requests. Its context carries `fetch` = `raw`, and `handleParsedRequest` classifies the bytes it gets back (`src/marketplace/request-file-kind.ts`):
  - JSON (a raw upload): parsed into `ParsedRequest`.
  - A dag-pb folder with a link named exactly `metadata.json`: one follow-up source on `f01701220<digest>/metadata.json`.
  - A dag-pb file node (UnixFS File or Raw): one follow-up source on `f01701220<digest>`.
  - A dag-pb folder without `metadata.json`, a HAMT shard, a symlink or any other UnixFS type: nothing recorded, a warning logged.
  - Anything else (raw non-JSON, or bytes that don't decode strictly as dag-pb/UnixFS): recorded with `content` = the bytes and `prompt`/`tool` = `[unhandled type]`.

  Follow-ups carry no `fetch` key and are parsed as metadata, as are sources without it copied by a graft from v6.4.1 or earlier. `ParsedRequest.hash` and the request's `ipfsHash` keep the `f01701220<digest>` form; the raw CID is only the fetch path. Requests indexed by v6.4.1 or earlier keep their old sources until a full resync.
- **Known limit:** a request whose file can't be found on IPFS leaves at most one pending source, which graph-node retries forever. Nothing in the subgraph expires it, and the cleanup job does not remove it either, so the pending count still grows by one row per such request.
- Legacy requests queue their source only the first time a request id is seen (legacy ids are `keccak(sender, data)`, so a sender re-posting the same data repeats the id; since v6.4.1 the repeat does not queue again, which would insert the immutable `ParsedRequest` twice). After a cleanup deletes a request's sources, that request stays without a `ParsedRequest`. Legacy deliveries schedule only `CID/<full decimal requestId>` (the `/metadata.json` subpath never resolved on Gnosis, so v6.4.0 dropped it).
- Infra's file data source cleanup job (outside this repo) deletes done sources well below head. On Gnosis it also fetches pending `f01701220` sources by their raw CID and deletes those whose bytes don't match their path. It leaves raw CIDs (`f01551220`) alone, does not treat a raw source and its follow-up as twins, and skips files it can't fetch. It needs no change for one-source-per-request.

### Gnosis deploy: graft from v6.4.1

`subgraph.gnosis.yaml` grafts from v6.4.1,
`QmYXRZHr5pnuDtSjSU8ojATB9u86gwogrjVUa7azqtdscJ` (`marketplace-gnosis-v6_4_1`).
Its `graft.block` is the placeholder `999999999`, above any real head, which
Graph Node rejects: the manifest cannot be deployed until infra sets the block
in a deploy commit.

1. Deploy only after v6.4.1 has caught up with the chain and the
   `marketplace-gnosis` proxy points to it.
2. Before picking the block, pause v6.4.1 or raise its retained history
   (infra's call). With `prune: 300` and the default reorg threshold of 250, a
   block stays usable for only about 4–9 minutes on a running base. v6.4.1 is
   serving the proxy, so a pause leaves consumers on stale data: resume it once
   the copy has started (Graph Node does not prune a base while it is copied).
3. Pick the block as v6.4.1's **own indexed head − 250**, not the chain head,
   and set it in `subgraph.gnosis.yaml` in a deploy commit. Graph Node rejects a
   block within `ETHEREUM_REORG_THRESHOLD` of the base head, but **not** one
   below the base's earliest retained block: such a block deploys, and entity
   versions already pruned from the base are silently missing from the copy.
   Right before deploying, confirm the block is at or above v6.4.1's
   `earliestBlock` in the indexing status.
4. The graft copies `done_at` as is, but entities only up to `graft.block`, so
   file sources v6.4.1 finished after that block arrive done with no entity.
   Once the copy completes, pause the new deployment, clear `done_at` with the
   query below on its own `sgdNN` schema, then resume it. Only clear rows whose
   entity is missing: the new deployment can finish copied sources before it is
   paused, and running one of those again inserts its immutable entity twice.
   Never clear `done_at` on v6.4.1: it is the live base.

   ```sql
   -- :request_idx / :delivery_idx are the manifest_idx of
   -- ParsedRequestFile / ParsedDeliveryFile in the new deployment
   update sgdNN."data_sources$" ds set done_at = null
   where ds.done_at > :graft_block
     and lower(ds.block_range) <= :graft_block
     and (
       (ds.manifest_idx = :request_idx and not exists (
         select 1 from sgdNN.parsed_request e
         where e.id = ds.context->'requestId'->>'data'))
       or
       (ds.manifest_idx = :delivery_idx and not exists (
         select 1 from sgdNN.parsed_delivery e
         where e.id = decode(substr(ds.context->'deliverId'->>'data', 3), 'hex')))
     );
   ```
5. Run `yarn graph codegen subgraph.gnosis.yaml`, `yarn build`,
   `yarn test:manifests`, and the Matchstick tests. Confirm the base schema is
   compatible and there is enough database space for the copy, then deploy to
   a new version.
6. Point infra's cleanup job at the new deployment too: the graft copies every
   source still pending on v6.4.1, including the old two-source rows.
7. Wait until the new version reaches chain head, compare it with v6.4.1 at a
   common block, and check that new requests get their prompt and tool for both
   a raw JSON upload and a folder upload with `metadata.json`, each with
   `ParsedRequest.hash` = `f01701220<digest>`; only then switch the
   `marketplace-gnosis` proxy.

Grafting copies pending sources as they are: it does not retry metadata
missed earlier or re-queue old requests on the raw CID. No Graph Node or shared
database configuration changes are required for this mapping change. Remove
`graft` and the `grafting` feature for a future intentional full replay.

### Query Semantics

| Field | Meaning |
|-------|---------|
| `Service.totalRequests` | Requests made **BY** the service's multisig |
| `Service.totalDeliveries` | Deliveries made **BY** the service's mech |
| `requests(where: {service_: {id}})` | Requests **TO** the service's mech |
| `Global.totalLegacyRequests` / `totalLegacyDeliveries` | Legacy AgentMech (Gnosis) activity only |
| `Sender.totalLegacyRequests` | Misnomer: all-time requests by this sender across legacy, marketplace, and off-chain signed paths |
| `Sender.totalLegacyTransactions` | Misnomer: all-time request-bearing transactions by this sender (all paths) |
| `Sender.totalMarketplaceRequests` | Misnomer: +1 per marketplace batch event AND +1 per legacy AgentMech request |
| `Global.totalMarketplaceRequests` / `totalMarketplaceDeliveries` / `totalMarketplaceDeliveriesWithSignatures` | Count **events** (one per batch), not individual requests |
| `Global.totalOffChainRequests` | Settled off-chain requests, summed from signed batch sizes; includes charged failed runs |
| `Global.totalRequests` / `totalDeliveries` | Count individual requests/deliveries across all paths |

> **Note:** `totalRequests` only counts requests where the requester is a registered service multisig. To count all requests received by a service's mech, query requests directly with the service filter.

> **Note:** because batch events count as 1 in `totalMarketplace*` while the aggregate counters add the batch size, `Global.totalMarketplaceRequests + Global.totalLegacyRequests` is expected to be smaller than `Global.totalRequests` — this is by design, not a data bug.

## Architecture

### Data Sources

1. **MechMarketplace** (V1/V2) - Main marketplace contract
2. **MechFactory** - Factory contracts that emit type-specific `CreateMech*` events with `maxDeliveryRate`
   - `MechFactoryFixedPriceNative`
   - `MechFactoryFixedPriceToken`
   - `MechFactoryFixedPriceTokenUSDC`
   - `MechFactoryNvmSubscriptionNative`
   - `MechFactoryNvmSubscriptionTokenUSDC`
3. **ServiceRegistryL2** - Service lifecycle events
4. **Karma** - Mech karma tracking
5. **ComplementaryServiceMetadata** - Service metadata updates
6. **Mech Templates** (dynamic) - Per-mech events
   - `MechFixedPriceNative`
   - `MechFixedPriceToken`
   - `MechNvmSubscriptionNative`
   - `MechNvmSubscriptionTokenUSDC`

### Fee Tracking

Fees are converted to USD using:

| Network | Token | Method |
|---------|-------|--------|
| Gnosis | xDAI | 1:1 peg |
| Base | ETH | Chainlink ETH/USD price feed |
| Polygon | POL | Chainlink POL/USD price feed |
| Optimism | ETH | Chainlink ETH/USD price feed |
| Ethereum | ETH | Chainlink ETH/USD price feed |
| Arbitrum | ETH | Chainlink ETH/USD price feed |
| Celo | CELO | Chainlink CELO/USD price feed |
| Any | USDC | 1:1 peg |
| Gnosis/Base/Arbitrum | OLAS | Balancer V2 pool prices |
| Ethereum | OLAS | Uniswap V2 pool price |
| Any | NVM Credits | Contract token ratios |

**Scope:** Fee tracking applies only to on-chain marketplace requests (emitted via `MarketplaceRequest` events). Off-chain signed deliveries and legacy AgentMech requests do not have fee data.

**Semantics and caveats:**

- `Mech.maxDeliveryRate` and `maxDeliveryRateUSD` are the latest advertised maximum and its USD conversion, updated by factory creation and `MaxDeliveryRateUpdated`. An observed delivery can fill a missing maximum but cannot overwrite one already recorded. `Request.feeRaw` and `feeUSD` are advertised-rate snapshots at request time, not the actual amount paid. `Request.finalFeeUSD` is the actual charge converted to USD for on-chain marketplace `Request`s whose priority mech had a fee unit recorded at request time. Signed-only deliveries create no `Request` entity; their raw actual charge is on `DeliverForMarketplace.deliveryRate`, and they are not included in `Sender.totalFeesPaidUSD` or `Global.totalFeesPaidUSD`.
- Fee aggregate audit for cap-and-actual reporting: the Graph handlers and both active marketplace squids add only `finalFeeUSD` to `totalFeesPaidUSD`; there are no other fee sum/average aggregates in these handler paths. Do not aggregate `feeUSD` or `feeRaw` as spend.
- No cap-and-actual contract is deployed on any supported chain yet. Before each chain's upgrade, advertised maximum and actual charge are expected to match. At deployment, record its block and transaction; also record the first variable-price settlement block and transaction. After that settlement, `Request.feeUSD` (advertised snapshot) can differ from `Request.finalFeeUSD` (actual USD charge), while `Mech.maxDeliveryRate` (advertised cap) can differ from `DeliverForMarketplace.deliveryRate` (actual raw charge). Signed-only charges remain outside Request-based USD totals and are already recorded in the data lake; indexed USD charge reporting for signed-only deliveries is a separate follow-up.
- Adding `MaxDeliveryRateUpdated` subscriptions requires a full replay to index historical events. A restart from an existing checkpoint will not backfill events missed by the old manifest. Deploy using blue-green reindexing and switch only after catch-up and reconciliation.
- Conversions read the price source at the block being indexed (Chainlink `latestRoundData`, Balancer/Uniswap pool reserves) — there is no TWAP or historical smoothing, so `totalFeesPaidUSD` may differ slightly between deployments due to price feed timing (see `scripts/README.md`).
- All conversion failures are non-fatal and return **$0** with only a log warning: reverted Chainlink calls, empty/zero DEX pools, unknown fee units, OLAS (TOKEN) fees on Celo (no pricing pool exists), and NVM Credits on networks other than Gnosis/Base. USD totals are therefore lower bounds; raw amounts are preserved in `Request.feeRaw` and `DeliverForMarketplace.deliveryRate`.
- NVM subscription Credits convert via hardcoded 0.99 ratios in `src/marketplace/constants.ts` that mirror immutable contract values — they are not read on-chain. A new NVM plan with a different ratio requires updating `constants.ts`.

## Testing

### Setup Examples

**Mock network context:**
```typescript
import { dataSourceMock } from "matchstick-as/assembly/index";

dataSourceMock.setNetwork("gnosis");  // or "base", "matic", "optimism", "mainnet", "arbitrum-one", "celo"
```

**Mock contract calls:**
```typescript
import { createMockedFunction } from "matchstick-as/assembly/index";
import { Address, ethereum, BigInt } from "@graphprotocol/graph-ts";

// Mock Chainlink price feed
createMockedFunction(
  Address.fromString("0x71041dddad3595F9CEd3DcCFBe3D1F4b0a16Bb70"),
  "latestRoundData",
  "latestRoundData():(uint80,int256,uint256,uint256,uint80)"
)
  .returns([
    ethereum.Value.fromI32(0),
    ethereum.Value.fromSignedBigInt(BigInt.fromString("200000000000")), // $2000 ETH
    ethereum.Value.fromI32(0),
    ethereum.Value.fromI32(0),
    ethereum.Value.fromI32(0)
  ]);
```

For more test patterns, see [CLAUDE.md](./CLAUDE.md#testing-notes).

## Deployment

Production deployments use GitHub Actions:

1. Go to Actions tab
2. Select "Run workflow"
3. Choose environment, subgraph, version, manifest

Naming convention: `marketplace-{network}-v{version}` (e.g., `marketplace-gnosis-v1_0_0`)

## Documentation

- [CLAUDE.md](./CLAUDE.md) - Detailed technical context for developers and AI assistants

## Corrected signed-delivery counters (#140)

Polygon, Optimism, Ethereum, Arbitrum and Celo use one V2 marketplace source from deployment; redundant V1 sources have been removed. Gnosis and Base retain their non-overlapping historical V1/V2 ranges. See the [V1-event investigation](docs/v1-event-check-2026-10-26/README.md) for the evidence.

`Global.totalOffChainRequests` counts requests in settled signed batches, whereas `totalMarketplaceDeliveriesWithSignatures` counts batch events. The global off-chain count should equal both the sum of `Sender.totalOffChainRequests` and the sum of signed-event `numDeliveries` at the same indexed block. Deliveries represent settlement, not necessarily successful tool execution.

Deploy a fresh version and replay history: changing a manifest does not repair already inflated counters, and the new global field needs all historical batches. Coordinate one replay per active chain after final new-factory configuration is included. Keep existing consumer endpoints until reconciliation completes.

Run `yarn test:manifests` to check event coverage and historical boundaries, alongside the Matchstick handler tests.

## License

MIT

## Replacement factory coverage

Ethereum, Gnosis, Optimism, Arbitrum and Celo retain historical factory sources
and include the replacement factories from the
[946eade deployment globals](https://github.com/valory-xyz/autonolas-marketplace/tree/946eade0ce561e005636b9b68573b594c339b7e1/scripts/deployment).
New native factories emit `CreateMechFixedPriceNative`; new USDC factories emit
`CreateMechFixedPriceToken`. Factory payment types, fee units and mech templates
share the mapping in `src/marketplace/constants.ts`, so USDC uses token handlers
and six-decimal pricing. The source start blocks are conservative bounds copied
from the existing factories, not verified deployment blocks.

Base, Polygon and Robinhood use the Marketplace squid in production. Their
replacement factories are covered there.
Mode is excluded and its existing deployment remains unchanged.

For self-hosted Graph deployments, graft from a compatible checkpoint before
the first replacement-factory activity. If the checkpoint is already past that
activity, select an earlier compatible checkpoint or replay the affected history.
The Marketplace 1.2.0 ABIs and generated bindings are included in this release.
