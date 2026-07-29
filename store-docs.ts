import { VoyageAIClient } from "voyageai";
import { createClient } from "@supabase/supabase-js";
import * as dotenv from "dotenv";
dotenv.config();

const voyage = new VoyageAIClient({ apiKey: process.env.VOYAGE_API_KEY });
const supabase = createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_ANON_KEY!
);

// ─── Sample documents ─────────────────────────────────────────────────────────
// Pretend these are internal company docs. In a real app you'd load
// these from PDFs, markdown files, a database, etc.

const documents = [
    {
        content: "Our refund policy allows customers to return any product within 30 days of purchase for a full refund, no questions asked.",
        metadata: { source: "refund-policy.md", category: "policy" },
    },
    {
        content: "To reset your password, go to the login page and click 'Forgot Password'. You will receive an email with a reset link within 5 minutes.",
        metadata: { source: "faq.md", category: "support" },
    },
    {
        content: "Our premium plan costs $49 per month and includes unlimited API calls, priority support, and access to all beta features.",
        metadata: { source: "pricing.md", category: "pricing" },
    },
    {
        content: "The free plan includes up to 1,000 API calls per month. Once you hit the limit, requests will return a 429 error until the next billing cycle.",
        metadata: { source: "pricing.md", category: "pricing" },
    },
    {
        content: "To contact our support team, email support@example.com or open a ticket from your dashboard. Response time is under 2 hours on business days.",
        metadata: { source: "support.md", category: "support" },
    },
    {
        content: "Our API uses OAuth 2.0 for authentication. You must include a Bearer token in the Authorization header of every request.",
        metadata: { source: "api-docs.md", category: "technical" },
    },
    {
        content: "We offer a 14-day free trial on all paid plans. No credit card required to start. You can upgrade or cancel at any time.",
        metadata: { source: "pricing.md", category: "pricing" },
    },
    {
        content: "Data is stored in AWS us-east-1 by default. Enterprise customers can request data residency in the EU or Asia-Pacific regions.",
        metadata: { source: "security.md", category: "technical" },
    },
];

// ─── Embed and store ──────────────────────────────────────────────────────────

async function storeDocuments() {
    console.log(`Embedding ${documents.length} documents...\n`);

    // Generate all embeddings in one batch call (more efficient than one by one)
    const response = await voyage.embed({
        model: "voyage-3",
        input: documents.map((d) => d.content),
        inputType: "document",
    });

    const embeddings = response.data!.map((d) => d.embedding!);

    // Build the rows to insert
    const rows = documents.map((doc, i) => ({
        content: doc.content,
        embedding: embeddings[i],
        metadata: doc.metadata,
    }));

    // Insert into Supabase
    const { data, error } = await supabase
        .from("documents")
        .insert(rows)
        .select("id, metadata");

    if (error) {
        console.error("Supabase insert error:", error.message);
        return;
    }

    console.log(`✓ Stored ${data.length} documents:\n`);
    data.forEach((row) => {
        console.log(`  id=${row.id}  source=${row.metadata.source}`);
    });

    console.log("\nDocuments are now in Supabase with embeddings. Ready to search.");
}

storeDocuments();