// KV-48 restore öncesi: şifreli yedeği çözer. Özel anahtar yalnız restore yapan kişinin makinesinde, dosya olarak.
//   node apps/worker/scripts/decrypt-backup.ts --in <dosya>.dump.enc --out <dosya>.dump --key <özel-anahtar.pem>
// Etiket doğrulanmazsa (dosya değişmiş/kesik) çıktı silinir ve hata verilir. Sonra: db:restore --file <dosya>.dump
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { readSync } from "node:fs";
import { decryptFile } from "../src/jobs/backup/envelope.ts";

const { values } = parseArgs({ options: { in: { type: "string" }, out: { type: "string" }, key: { type: "string" }, "passphrase-stdin": { type: "boolean", default: false } } });
if (!values.in || !values.out || !values.key) {
  console.error("kullanım: --in <şifreli> --out <döküm> --key <özel-anahtar.pem> [--passphrase-stdin]");
  process.exit(2);
}
// Encrypted PEM: passphrase only through a local pipe, never argv/env or a file.
function readFileSyncBounded(buffer: Buffer): number {
  let length = 0;
  while (length < buffer.length) {
    const count = readSync(0, buffer, length, buffer.length - length, null);
    if (count === 0) return length;
    length += count;
  }
  throw new Error("PEM parolası çok uzun");
}
let input: Buffer | undefined;
try {
  if (values["passphrase-stdin"]) {
    if (process.stdin.isTTY) throw new Error("parola yalnız güvenli yerel pipe üzerinden okunur; terminale düz yazmayın");
    input = Buffer.alloc(4097);
    const length = readFileSyncBounded(input);
    let end = length;
    if (end > 0 && input[end - 1] === 10) end--;
    if (end > 0 && input[end - 1] === 13) end--;
    if (end === 0 || input.subarray(0, end).includes(10) || input.subarray(0, end).includes(13)) throw new Error("tek satır PEM parolası gerekli");
    await decryptFile(values.in, values.out, await readFile(values.key, "utf8"), input.subarray(0, end));
  } else {
    await decryptFile(values.in, values.out, await readFile(values.key, "utf8"));
  }
  console.log(`çözüldü: ${values.out}`);
} catch (err) {
  console.error(`çözülemedi: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
} finally {
  input?.fill(0);
}
