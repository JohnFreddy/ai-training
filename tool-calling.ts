import Anthropic from "@anthropic-ai/sdk";
import * as dotenv from "dotenv";
dotenv.config();

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// ─── Tool definitions ─────────────────────────────────────────────────────────
// This is what you send to Claude so it knows what tools exist.
// Claude reads the description and decides when to use each tool.

const tools: Anthropic.Tool[] = [
  {
    name: "get_weather",
    description:
      "Get the current weather for a city. Returns temperature in Celsius and a short condition description.",
    input_schema: {
      type: "object" as const,
      properties: {
        city: {
          type: "string",
          description: "The city name, e.g. 'Bogotá' or 'Tokyo'",
        },
      },
      required: ["city"],
    },
  },
  {
    name: "calculate",
    description:
      "Evaluate a mathematical expression and return the result. Use this for any arithmetic.",
    input_schema: {
      type: "object" as const,
      properties: {
        expression: {
          type: "string",
          description: "A math expression, e.g. '(42 * 1.19) + 5'",
        },
      },
      required: ["expression"],
    },
  },
];

// ─── Tool implementations ─────────────────────────────────────────────────────
// Your code — Claude never sees this. It only sees the result you return.

function get_weather(city: string): string {
  // Fake data — in production this would call a real weather API
  const data: Record<string, string> = {
    "Bogotá": "14°C, partly cloudy",
    "Tokyo": "28°C, sunny",
    "London": "11°C, rainy",
    "New York": "22°C, clear",
  };
  return data[city] ?? `${Math.floor(Math.random() * 30)}°C, unknown conditions`;
}

function calculate(expression: string): string {
  try {
    // eval is fine here — this is a local dev tool, not a web app
    const result = eval(expression);
    return String(result);
  } catch {
    return "Error: invalid expression";
  }
}

// ─── Tool dispatcher ──────────────────────────────────────────────────────────
// Routes Claude's tool call to the right function.

function runTool(name: string, input: Record<string, string>): string {
  if (name === "get_weather") return get_weather(input.city);
  if (name === "calculate") return calculate(input.expression);
  return `Unknown tool: ${name}`;
}

// ─── The agent loop ───────────────────────────────────────────────────────────
// This is the core of how agents work:
//   1. Send messages to Claude
//   2. If Claude returns a tool_use block, run the tool
//   3. Send the result back as a tool_result message
//   4. Repeat until Claude returns end_turn (just text, no more tool calls)

async function runAgent(userMessage: string): Promise<void> {
  console.log(`\nUser: ${userMessage}`);

  // Start with just the user message
  const messages: Anthropic.MessageParam[] = [
    { role: "user", content: userMessage },
  ];

  // Loop until Claude stops calling tools
  while (true) {
    const response = await client.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 1024,
      tools,
      messages,
    });

    console.log(`\n[stop_reason: ${response.stop_reason}]`);

    // If Claude is done — just print the final text response
    if (response.stop_reason === "end_turn") {
      for (const block of response.content) {
        if (block.type === "text") {
          console.log(`\nClaude: ${block.text}`);
        }
      }
      break;
    }

    // If Claude wants to call tools — run them and send results back
    if (response.stop_reason === "tool_use") {
      // Add Claude's response (including the tool_use blocks) to message history
      messages.push({ role: "assistant", content: response.content });

      // Collect results for all tool calls in this response
      // Claude can request multiple tools at once
      const toolResults: Anthropic.ToolResultBlockParam[] = [];

      for (const block of response.content) {
        if (block.type === "tool_use") {
          console.log(`\n→ Tool call: ${block.name}(${JSON.stringify(block.input)})`);
          const result = runTool(block.name, block.input as Record<string, string>);
          console.log(`← Tool result: ${result}`);

          toolResults.push({
            type: "tool_result",
            tool_use_id: block.id,
            content: result,
          });
        }
      }

      // Send all tool results back in one message
      messages.push({ role: "user", content: toolResults });
      // Loop continues — Claude will now reason with the tool results
    }
  }
}

// ─── Test ─────────────────────────────────────────────────────────────────────

async function main() {
  // Simple: one tool call
  await runAgent("What's the weather like in Bogotá?");

  // Multi-step: Claude needs to call calculate to answer this
  await runAgent("If I have 3 items at $24.99 each with 19% tax, what's the total?");

  // Multi-tool: Claude should use both tools to answer
  await runAgent("What's the weather in Tokyo, and what is 15% of 340?");
}

main();
