import { NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { extractRecipeFromImage } from "@/lib/extract-recipe";
import { createRecipePdf } from "@/lib/create-recipe-pdf";
import { createRecipePr } from "@/lib/create-recipe-pr";
import { Octokit } from "@octokit/rest";

const MAX_SIZE = 4.5 * 1024 * 1024;

// Rate limiting: max 3 uploads per hour per IP
const uploadCounts = new Map<string, { count: number; reset: number }>();
const RATE_LIMIT = 3;
const RATE_WINDOW = 60 * 60 * 1000;

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = uploadCounts.get(ip);
  if (!entry || now > entry.reset) {
    uploadCounts.set(ip, { count: 1, reset: now + RATE_WINDOW });
    return true;
  }
  if (entry.count >= RATE_LIMIT) return false;
  entry.count++;
  return true;
}

async function getCurrentCategories(): Promise<Record<string, string[]>> {
  const octokit = new Octokit({ auth: process.env.GITHUB_TOKEN });
  const { data } = await octokit.repos.getContent({
    owner: "miguel3000",
    repo: "mmf-website",
    path: "public/recipe-categories.json",
    ref: "main",
  });
  if ("content" in data) {
    return JSON.parse(Buffer.from(data.content, "base64").toString("utf-8"));
  }
  throw new Error("Could not read categories");
}

export async function POST(request: Request) {
  try {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "unknown";

    if (!checkRateLimit(ip)) {
      return NextResponse.json(
        { error: "Te veel uploads. Probeer het later opnieuw." },
        { status: 429 },
      );
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const token = formData.get("token") as string | null;

    if (!file || !token) {
      return NextResponse.json(
        { error: "Missing file or verification" },
        { status: 400 },
      );
    }

    if (file.size > MAX_SIZE) {
      return NextResponse.json(
        { error: "File too large (max 4.5MB)" },
        { status: 400 },
      );
    }

    if (!file.type.startsWith("image/")) {
      return NextResponse.json(
        { error: "Only images allowed" },
        { status: 400 },
      );
    }

    // Verify Turnstile
    const turnstileRes = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          secret: process.env.TURNSTILE_SECRET!,
          response: token,
        }),
      },
    );
    const turnstileData = await turnstileRes.json();
    if (!turnstileData.success) {
      return NextResponse.json(
        { error: "Bot verification failed" },
        { status: 403 },
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    // Check if auto-processing is configured
    const canAutoProcess =
      process.env.ANTHROPIC_API_KEY && process.env.GITHUB_TOKEN;

    if (canAutoProcess) {
      // Extract recipe from image using Claude Vision
      const recipe = await extractRecipeFromImage(buffer, file.type);

      // Get current categories and check for duplicates
      const categories = await getCurrentCategories();
      const existingNames = Object.keys(categories);
      const normalise = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
      const normTitle = normalise(recipe.title);
      const duplicate = existingNames.find((n) => normalise(n) === normTitle);
      if (duplicate) {
        return NextResponse.json(
          { error: `Dit recept bestaat al: "${duplicate}"` },
          { status: 409 },
        );
      }

      // Generate PDF
      const pdfBytes = await createRecipePdf(recipe);

      categories[recipe.title] = recipe.categories;

      // Create GitHub PR
      const slug = recipe.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-+$/, "");
      const branch = `recipe/${slug}-${Date.now()}`;
      const prUrl = await createRecipePr({
        title: recipe.title,
        pdfBytes,
        categories,
        branchName: branch,
      });

      // Also email notification
      try {
        const transporter = nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT) || 465,
          secure: (Number(process.env.SMTP_PORT) || 465) === 465,
          auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS,
          },
        });

        await transporter.sendMail({
          from: `"Recepten Upload" <${process.env.SMTP_USER}>`,
          to: "nieuwrecept@miguelm.nl",
          subject: `Nieuw recept: ${recipe.title}`,
          html: `
            <h2>Nieuw recept via upload</h2>
            <p><strong>${recipe.title}</strong></p>
            <p>Porties: ${recipe.portions} | Voorbereiding: ${recipe.prepTime} min | Bereiding: ${recipe.cookTime} min</p>
            <p>Categorie: ${recipe.categories.join(", ")}</p>
            <p><a href="${prUrl}">Bekijk en merge de PR op GitHub</a></p>
          `,
          attachments: [
            {
              filename: file.name,
              content: buffer,
              contentType: file.type,
            },
          ],
        });
      } catch {
        // Email failure shouldn't block the PR
      }

      return NextResponse.json({ success: true, pr: prUrl });
    }

    // Fallback: just email the image (no API keys configured)
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 465,
      secure: (Number(process.env.SMTP_PORT) || 465) === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });

    await transporter.sendMail({
      from: `"Recepten Upload" <${process.env.SMTP_USER}>`,
      to: "nieuwrecept@miguelm.nl",
      subject: `Nieuw recept: ${file.name}`,
      text: "Er is een nieuw recept geüpload via de website.",
      html: `
        <h2>Nieuw recept geüpload</h2>
        <p>Bestand: ${file.name} (${(file.size / 1024).toFixed(0)} KB)</p>
        <p>Zie bijlage.</p>
      `,
      attachments: [
        {
          filename: file.name,
          content: buffer,
          contentType: file.type,
        },
      ],
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Recipe upload error:", err);
    return NextResponse.json({ error: "Failed to process" }, { status: 500 });
  }
}
