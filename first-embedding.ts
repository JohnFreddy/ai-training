import { VoyageAIClient } from "voyageai";
import * as dotenv from "dotenv";
dotenv.config();

const client = new VoyageAIClient({
    apiKey: process.env.VOYAGE_API_KEY,
});

// Cosine similarity: measures how "close" two vectors are
// Returns a value between -1 and 1. Closer to 1 = more similar meaning.
function cosineSimilarity(a: number[], b: number[]): number {
    const dot = a.reduce((sum, val, i) => sum + val * b[i], 0);
    const magA = Math.sqrt(a.reduce((sum, val) => sum + val * val, 0));
    const magB = Math.sqrt(b.reduce((sum, val) => sum + val * val, 0));
    return dot / (magA * magB);
}

async function main() {
    const sentences = [
        "The dog ran across the park.",       // sentence A
        "A puppy sprinted through the field.", // semantically similar to A
        "She ordered a coffee at the café.",   // unrelated
    ];

    console.log("Generating embeddings with voyage-3...\n");

    const response = await client.embed({
        model: "voyage-3",
        input: sentences,
        inputType: "document",
    });

    const embeddings = response.data!.map((d) => d.embedding!);

    // Show what a vector looks like (first 8 numbers of 1024)
    console.log(`Each embedding has ${embeddings[0].length} dimensions.`);
    console.log(`First 8 values of sentence A: [${embeddings[0].slice(0, 8).map(n => n.toFixed(4)).join(", ")}]\n`);

    // Compare similarities
    const simAB = cosineSimilarity(embeddings[0], embeddings[1]);
    const simAC = cosineSimilarity(embeddings[0], embeddings[2]);
    const simBC = cosineSimilarity(embeddings[1], embeddings[2]);

    console.log("Similarity scores (1.0 = identical meaning, 0.0 = unrelated):");
    console.log(`  "${sentences[0]}"`);
    console.log(`  vs "${sentences[1]}"`);
    console.log(`  → ${simAB.toFixed(4)} (should be HIGH — same idea, different words)\n`);

    console.log(`  "${sentences[0]}"`);
    console.log(`  vs "${sentences[2]}"`);
    console.log(`  → ${simAC.toFixed(4)} (should be LOW — unrelated topics)\n`);

    console.log(`  "${sentences[1]}"`);
    console.log(`  vs "${sentences[2]}"`);
    console.log(`  → ${simBC.toFixed(4)} (should be LOW — unrelated topics)\n`);

    console.log("This is why semantic search works: similar meaning = similar numbers.");
}

main();