/**
 * Prints a batch's token usage, one line per child session, for the closing commit message.
 *
 *   tsx src/usage-summary.ts --mailbox ../mailbox
 */

import { readUsageRecords, summarizeUsage } from "./usage.js";

async function main() {
  const i = process.argv.indexOf("--mailbox");
  const mailbox = i === -1 ? undefined : process.argv[i + 1];
  if (!mailbox) throw new Error("Usage: usage-summary.ts --mailbox <dir>");
  const { lines, totalCostUsd } = summarizeUsage(await readUsageRecords(mailbox));
  console.log([...lines, `- total cost_usd=${totalCostUsd.toFixed(2)}`].join("\n"));
}

main();
