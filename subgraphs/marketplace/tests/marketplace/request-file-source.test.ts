import { assert, clearStore, dataSourceMock, test } from "matchstick-as/assembly/index"
import { BigInt } from "@graphprotocol/graph-ts"
import { handleRequest } from "../../src/marketplace/mech-fixed-price-native"
import { createMechWithMapping, createRequestEvent } from "./mech-fixed-price-native-utils"
import { TEST_DATA_NATIVE, TEST_MECH, TEST_REQUEST_ID_1 } from "./test-constants"

// Matchstick 0.6 retains spawned data sources across tests even after clearStore(), so the
// source-count assertion lives in its own module.
test("a marketplace request queues exactly one ParsedRequestFile, on its raw CID", () => {
  clearStore()
  dataSourceMock.setNetwork("gnosis")
  createMechWithMapping(TEST_MECH, BigInt.fromI32(1))
  const digestHex = TEST_DATA_NATIVE.toHexString().slice(2)

  handleRequest(createRequestEvent(TEST_MECH, TEST_REQUEST_ID_1, TEST_DATA_NATIVE))

  assert.dataSourceCount("ParsedRequestFile", 1)
  assert.dataSourceExists("ParsedRequestFile", "f01551220" + digestHex)
  assert.fieldEquals(
    "RequestToMarketplace",
    TEST_REQUEST_ID_1.toHexString(),
    "ipfsHashBytes",
    TEST_DATA_NATIVE.toHexString()
  )
  clearStore()
})
