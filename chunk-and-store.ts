import { VoyageAIClient } from "voyageai";
import { createClient } from "@supabase/supabase-js";
import * as fs from "fs";
import * as path from "path";
import * as dotenv from "dotenv";
import { fileURLToPath } from "url";
dotenv.config();

const voyage = new VoyageAIClient({ apiKey: process.env.VOYAGE_API_KEY });
const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_ANON_KEY!
);

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ─── Chunking strategy: split by paragraph ────────────────────────────────────
// Real-world chunking is a deep topic. Paragraph splitting is the simplest
// strategy and works well for structured documents like handbooks and FAQs.
// More advanced strategies: fixed token windows with overlap, semantic chunking.

function chunkByParagraph(text: string, minLength = 80): string[] {
  return text
    .split(/\n\n+/)          // split on blank lines
    .map((chunk) => chunk.replace(/\n/g, " ").trim()) // flatten newlines within chunk
    .filter((chunk) => chunk.length >= minLength);     // drop very short chunks (headers etc.)
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  // Read the handbook file and split it into chunks
  const filePath = path.join(__dirname, "handbook.md");
  const sourceFile = "handbook.md";

  const text = fs.readFileSync(filePath, "utf-8");
  const chunks = chunkByParagraph(text);

  console.log(`Read ${text.length} characters from ${sourceFile}`);
  console.log(`Split into ${chunks.length} chunks\n`);

  chunks.forEach((chunk, i) => {
    console.log(`Chunk ${i + 1} (${chunk.length} chars): "${chunk.slice(0, 60)}..."`);
  });

  console.log(`\nEmbedding all ${chunks.length} chunks in ONE batch call...`);

  // KEY INSIGHT: embed all chunks in a single request
  // This uses 1 API call regardless of how many chunks you have.
  // The rate limit is per request, not per chunk.
  const response = await voyage.embed({
    model: "voyage-3",
    input: chunks,
    inputType: "document",
  });

  const embeddings = response.data!.map((d) => d.embedding!);
  console.log(`✓ Got ${embeddings.length} embeddings\n`);

  // Build rows for Supabase
  const rows = chunks.map((chunk, i) => ({
    content: chunk,
    embedding: embeddings[i],
    metadata: {
      source: sourceFile,
      category: "handbook",
      chunkIndex: i,
      totalChunks: chunks.length,
    },
  }));

  const { data, error } = await supabase
    .from("documents")
    .insert(rows)
    .select("id");

  if (error) {
    console.error("Insert error:", error.message);
    return;
  }

  console.log(`✓ Stored ${data.length} chunks in Supabase`);
  console.log(`IDs: ${data.map((r) => r.id).join(", ")}`);
  console.log("\nReady to query the handbook with rag.ts");
}

main();
