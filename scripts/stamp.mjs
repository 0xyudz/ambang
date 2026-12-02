/**
 * Stamps one receipt on Solana as a memo transaction.
 *
 * This is the only script that spends real SOL, so it refuses to be convenient:
 * it will not invent a keypair, it will not run with an empty wallet, and it
 * will not send a memo it cannot parse back. Run it by hand after funding the
 * dedicated throwaway wallet:
 *
 *     npm run stamp -- tests/fixtures/receipt-sample.json
 *
 * The signer is the project's own wallet. Nothing is signed on a user's behalf.
 *
 * Exit codes: 0 stamped, 1 refused or failed.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import bs58 from "bs58";
import { Connection, Keypair, LAMPORTS_PER_SOL } from "@solana/web3.js";

import { loadConfig } from "../config/load-config.ts";
import { buildMemoText, writeMemo } from "../adapters/solana/memo.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ENV_PATH = path.join(ROOT, ".env");
const HASH_PATTERN = /^sha256:[0-9a-f]{64}$/;

try {
  await main();
} catch (error) {
  console.error(`stamp: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}

async function main() {
  if (existsSync(ENV_PATH)) process.loadEnvFile(ENV_PATH);

  const config = loadConfig();
  const receipt = readReceipt(process.argv[2]);
  const rpcUrl = requireEnv("SOLANA_RPC_URL");
  const secret = requireEnv("MEMO_SIGNER_SECRET_KEY");

  const signer = Keypair.fromSecretKey(bs58.decode(secret));
  const connection = new Connection(rpcUrl, config.solana.commitment);
  const lamports = await connection.getBalance(signer.publicKey, config.solana.commitment);
  const balanceSol = lamports / LAMPORTS_PER_SOL;
  const memoText = buildMemoText(receipt, config.solana.memoPrefix);

  console.log(`wallet        ${signer.publicKey.toBase58()}`);
  console.log(`balance       ${balanceSol.toFixed(6)} SOL`);
  console.log(`memo          ${memoText}`);

  if (balanceSol < config.solana.minBalanceSol) {
    throw new Error(
      `balance ${balanceSol.toFixed(6)} SOL is below the configured minimum ` +
        `${config.solana.minBalanceSol} SOL. Fund ${signer.publicKey.toBase58()} before stamping.`,
    );
  }

  const stamp = await writeMemo({
    connection,
    signer,
    memoText,
    commitment: config.solana.commitment,
  });

  console.log(`signature     ${stamp.signature}`);
  console.log(
    `slot          ${stamp.slot ?? "(confirmation timed out; the transaction may still land)"}`,
  );
  console.log(`explorer      https://explorer.solana.com/tx/${stamp.signature}`);
}

function requireEnv(name) {
  const value = process.env[name];
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${name} is not set. Add it to ${ENV_PATH} (see .env.example).`);
  }
  return value.trim();
}

function readReceipt(argument) {
  if (typeof argument !== "string" || argument.trim() === "") {
    throw new Error("usage: npm run stamp -- <receipt.json>");
  }

  const filePath = path.resolve(argument);
  if (!existsSync(filePath)) throw new Error(`receipt not found: ${filePath}`);

  let parsed;
  try {
    parsed = JSON.parse(readFileSync(filePath, "utf8"));
  } catch (error) {
    throw new Error(
      `${filePath} is not valid JSON (${error instanceof Error ? error.message : String(error)}).`,
    );
  }

  const problems = describeReceiptProblems(parsed);
  if (problems.length > 0) throw new Error(`malformed receipt: ${problems.join("; ")}.`);

  return parsed;
}

/** Shape checks as data, so a missing field is reported by name. */
function describeReceiptProblems(parsed) {
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return ["the receipt is not a JSON object"];
  }

  const checks = [
    ["resultId must be a string", typeof parsed.resultId === "string"],
    ["resultHash must be sha256:<64 lowercase hex>", HASH_PATTERN.test(parsed.resultHash)],
  ];

  return checks.filter(([, holds]) => !holds).map(([name]) => name);
}
