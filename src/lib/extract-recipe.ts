import Anthropic from "@anthropic-ai/sdk";
import type { RecipeData } from "./create-recipe-pdf";

const SYSTEM_PROMPT = `You extract recipes from photos and return structured JSON.
Always translate to Dutch. Never include source/attribution.
Return ONLY valid JSON with this exact structure:
{
  "title": "Recipe name in Dutch",
  "portions": 4,
  "prepTime": 15,
  "cookTime": 30,
  "cuisine": "Optional cuisine type",
  "ingredients": ["ingredient 1", "--- Section Header ---", "ingredient 2"],
  "steps": ["Full step 1 text.", "Full step 2 text."],
  "notes": "Optional notes",
  "categories": ["Hoofdgerecht", "Vega"]
}

Rules:
- Title in Dutch, no source attribution
- portions as number
- prepTime and cookTime in minutes (0 if not specified)
- Ingredient sub-group headers use --- Header --- format
- Steps as complete sentences, no numbering prefix
- categories: pick from Hoofdgerecht, Pizza, Bijgerecht, Soep, Salade, Saus & Dip, Snack, Brood, Dessert, Ontbijt, Drank, Conserveren (dish type) AND Vegan, Vega, Beestig Lekker (dietary - Vegan=no animal products, Vega=vegetarian, Beestig Lekker=contains meat/fish). Always include one dish type and one dietary type.`;

export async function extractRecipeFromImage(
  imageBuffer: Buffer,
  mediaType: string,
): Promise<RecipeData & { categories: string[] }> {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  const base64 = imageBuffer.toString("base64");

  const response = await client.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 2000,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image",
            source: {
              type: "base64",
              media_type: mediaType as
                | "image/jpeg"
                | "image/png"
                | "image/gif"
                | "image/webp",
              data: base64,
            },
          },
          {
            type: "text",
            text: "Extract this recipe and return JSON. Translate to Dutch if needed.",
          },
        ],
      },
    ],
    system: SYSTEM_PROMPT,
  });

  const text =
    response.content[0].type === "text" ? response.content[0].text : "";

  console.log("Claude recipe extraction response:", text.substring(0, 500));

  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error(`Could not extract recipe JSON from response: ${text.substring(0, 200)}`);
  }

  const data = JSON.parse(jsonMatch[0]);

  return {
    title: data.title,
    portions: data.portions || 4,
    prepTime: data.prepTime || 0,
    cookTime: data.cookTime || 0,
    ingredients: data.ingredients || [],
    steps: data.steps || [],
    cuisine: data.cuisine || "",
    notes: data.notes || "",
    categories: data.categories || ["Bijgerecht"],
  };
}
