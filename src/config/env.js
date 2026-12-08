// Loads .env from the project root no matter which folder the command is run from.
// Also handles .env files saved as UTF-16 or with a BOM (common on Windows),
// which plain dotenv silently ignores.
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.resolve(__dirname, "..", "..", ".env");

const readEnvFile = (filePath) => {
  const buf = fs.readFileSync(filePath);
  // UTF-16 LE (FF FE) / UTF-16 BE (FE FF)
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.slice(2).toString("utf16le");
  if (buf[0] === 0xfe && buf[1] === 0xff) {
    const swapped = Buffer.from(buf.slice(2));
    swapped.swap16();
    return swapped.toString("utf16le");
  }
  // UTF-8 with or without BOM
  return buf.toString("utf8").replace(/^﻿/, "");
};

if (fs.existsSync(envPath)) {
  const parsed = dotenv.parse(readEnvFile(envPath));
  let loaded = 0;
  for (const [key, value] of Object.entries(parsed)) {
    // real environment variables (e.g. on Render) always win
    if (process.env[key] === undefined) {
      process.env[key] = value;
      loaded++;
    }
  }
  console.log(`✅ Loaded ${loaded} variables from ${envPath}`);
} else if (process.env.NODE_ENV !== "production") {
  console.log(`⚠️  No .env file found at ${envPath} (using system environment only)`);
}
