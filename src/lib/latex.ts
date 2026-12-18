import katex from "katex";

const MATH_TOKEN_REGEX =
  /(?<!\\)\$\$([\s\S]+?)\$\$|(?<!\\)\$(?!\$)((?:\\.|[^$\\\n])+?)\$/g;

const MATH_SPLIT_REGEX =
  /((?<!\\)\$\$[\s\S]+?\$\$|(?<!\\)\$(?!\$)(?:\\.|[^$\\\n])+?\$)/g;

const VIETNAMESE_DIACRITIC_REGEX =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

const ALLOWED_MATH_WORDS = new Set([
  "sqrt",
  "cbrt",
  "sin",
  "cos",
  "tan",
  "cot",
  "sec",
  "csc",
  "arcsin",
  "arccos",
  "arctan",
  "asin",
  "acos",
  "atan",
  "sinh",
  "cosh",
  "tanh",
  "log",
  "ln",
  "lg",
  "exp",
  "lim",
  "max",
  "min",
  "abs",
  "mod",
  "inf",
  "infty",
  "pi",
  "alpha",
  "beta",
  "gamma",
  "theta",
  "phi",
  "lambda",
  "delta",
]);

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Renders `$$...$$` (display mode) and `$...$` (inline mode) LaTeX expressions
 * inside an HTML string using KaTeX.
 *
 * Strings that already contain KaTeX-rendered markup (`class="katex"`) are
 * returned unchanged to avoid double-rendering.
 */
export function renderLatexHtml(rawHtml: string): string {
  if (!rawHtml) return "";
  if (rawHtml.includes('class="katex"') || rawHtml.includes("class='katex'")) {
    return rawHtml;
  }

  return rawHtml.replace(
    MATH_TOKEN_REGEX,
    (match, displayTex: string | undefined, inlineTex: string | undefined) => {
      const isDisplay = displayTex !== undefined;
      const tex = (isDisplay ? displayTex : inlineTex ?? "").trim();
      if (!tex) return match;

      try {
        return katex.renderToString(tex, {
          displayMode: isDisplay,
          throwOnError: false,
        });
      } catch {
        return match;
      }
    }
  );
}

/**
 * Converts a plain-text SHORT_ANSWER expression (e.g. `5/4`, `-5/4`, `sqrt(2)/2`,
 * `(x+1)/(x-1)`, `2^3`, `pi`, `\frac{5}{4}`) into a KaTeX-ready LaTeX string.
 * Returns `null` if the input contains HTML/XSS markers, Vietnamese prose, or
 * non-math words so callers can fall back to escaped plain text.
 */
export function formatShortAnswerToLatex(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (
    trimmed.includes('class="katex"') ||
    trimmed.includes("class='katex'") ||
    trimmed.includes("$")
  ) {
    return null;
  }

  // Reject HTML tags, entities, quotes, and multi-line prose for XSS safety
  if (
    /<[^>]*>/.test(trimmed) ||
    /<\/?[a-zA-Z!]/.test(trimmed) ||
    /[&"'\n\r]/.test(trimmed) ||
    VIETNAMESE_DIACRITIC_REGEX.test(trimmed)
  ) {
    return null;
  }

  // Reject unrecognized multi-letter ASCII words (likely prose, e.g. "hello", "script")
  const bareWords = trimmed.match(/(?<!\\)\b[a-zA-Z]{3,}\b/g);
  if (bareWords) {
    for (const word of bareWords) {
      if (!ALLOWED_MATH_WORDS.has(word.toLowerCase())) {
        return null;
      }
    }
  }

  let tex = trimmed
    .replace(/[\u2212\u2013]/g, "-")
    .replace(/π/g, "\\pi ")
    .replace(/∞/g, "\\infty ")
    .replace(/±/g, "\\pm ")
    .replace(/×/g, "\\times ")
    .replace(/÷/g, "\\div ")
    .replace(/≤/g, "\\le ")
    .replace(/≥/g, "\\ge ")
    .replace(/≠/g, "\\ne ")
    .replace(/≈/g, "\\approx ")
    .replace(/∈/g, "\\in ")
    .replace(/∉/g, "\\notin ")
    .replace(/⊂/g, "\\subset ")
    .replace(/⊆/g, "\\subseteq ")
    .replace(/∪/g, "\\cup ")
    .replace(/∩/g, "\\cap ")
    .replace(/∅/g, "\\emptyset ")
    .replace(/∀/g, "\\forall ")
    .replace(/∃/g, "\\exists ")
    .replace(/⇒/g, "\\Rightarrow ")
    .replace(/⇐/g, "\\Leftarrow ")
    .replace(/⇔/g, "\\Leftrightarrow ")
    .replace(/→/g, "\\to ")
    .replace(/∠/g, "\\angle ")
    .replace(/△/g, "\\triangle ")
    .replace(/⊥/g, "\\perp ")
    .replace(/∥/g, "\\parallel ")
    .replace(/α/g, "\\alpha ")
    .replace(/β/g, "\\beta ")
    .replace(/γ/g, "\\gamma ")
    .replace(/θ/g, "\\theta ")
    .replace(/φ/g, "\\phi ")
    .replace(/λ/g, "\\lambda ")
    .replace(/Δ/g, "\\Delta ")
    .replace(/ℕ/g, "\\mathbb{N} ")
    .replace(/ℤ/g, "\\mathbb{Z} ")
    .replace(/ℚ/g, "\\mathbb{Q} ")
    .replace(/ℝ/g, "\\mathbb{R} ")
    .replace(/ℂ/g, "\\mathbb{C} ")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/°/g, "^\\circ");

  // Trim extra space introduced after commands before operators/punctuation/end
  tex = tex.replace(/(\\[a-zA-Z]+)\s+(?=[/\^_+\-*=<>()[\]{}.,]|$)/g, "$1");

  // Convert roots before fractions (run up to 3 passes for nested roots)
  for (let i = 0; i < 3; i++) {
    const next = tex
      .replace(/(?<!\\)\bcbrt\s*\(([^()]+)\)/gi, "\\sqrt[3]{$1}")
      .replace(/∛\s*\(([^()]+)\)/g, "\\sqrt[3]{$1}")
      .replace(/∛(\d+(?:\.\d+)?|[a-zA-Z])/g, "\\sqrt[3]{$1}")
      .replace(/ⁿ√\s*\(([^()]+)\)/g, "\\sqrt[n]{$1}")
      .replace(/(?<!\\)\bsqrt\s*\(([^()]+)\)/gi, "\\sqrt{$1}")
      .replace(/√\s*\(([^()]+)\)/g, "\\sqrt{$1}")
      .replace(/√(\d+(?:\.\d+)?|[a-zA-Z])/g, "\\sqrt{$1}");
    if (next === tex) break;
    tex = next;
  }

  // Convert parenthesized exponents: ^(x+1) -> ^{x+1}
  tex = tex.replace(/\^\(([^()]+)\)/g, "^{$1}");

  // Convert bare math words and ASCII relational/sign shorthand
  tex = tex
    .replace(/(?<!\\)\binfty\b/gi, "\\infty")
    .replace(/(?<!\\)\binf\b/gi, "\\infty")
    .replace(/(?<!\\)\bpi\b/gi, "\\pi")
    .replace(/<=/g, "\\le ")
    .replace(/>=/g, "\\ge ")
    .replace(/!=/g, "\\ne ")
    .replace(/\+-/g, "\\pm ")
    .replace(/</g, "\\lt ")
    .replace(/>/g, "\\gt ");

  // Convert fractions (parenthesized expressions and atomic terms)
  const atomPattern =
    "(?:\\\\sqrt(?:\\[[^\\]]+\\])?\\{[^}]+\\}|(?:[0-9.]+)?\\\\[a-zA-Z]+|[a-zA-Z0-9.]+)(?:_\\{?[\\w]+\\}?|\\^\\{?[\\w+-]+\\}?)?";
  const atomSlashAtom = new RegExp(`(${atomPattern})\\s*\\/\\s*(${atomPattern})`, "g");

  for (let i = 0; i < 3; i++) {
    const prev = tex;
    tex = tex
      .replace(/\(([^()]+)\)\s*\/\s*\(([^()]+)\)/g, "\\frac{$1}{$2}")
      .replace(
        new RegExp(`\\(([^()]+)\\)\\s*\\/\\s*(${atomPattern})`, "g"),
        "\\frac{$1}{$2}"
      )
      .replace(
        new RegExp(`(${atomPattern})\\s*\\/\\s*\\(([^()]+)\\)`, "g"),
        "\\frac{$1}{$2}"
      )
      .replace(atomSlashAtom, "\\frac{$1}{$2}");
    if (tex === prev) break;
  }

  return tex.trim();
}

/**
 * Safely renders a SHORT_ANSWER value using KaTeX when it is a math expression
 * or contains `$...$` tokens, falling back to escaped HTML for prose or unsafe strings.
 */
export function renderShortAnswerLatexHtml(raw: string): string {
  if (!raw) return "";
  if (raw.includes('class="katex"') || raw.includes("class='katex'")) {
    return raw;
  }

  if (raw.includes("$")) {
    const parts = raw.split(MATH_SPLIT_REGEX);
    if (parts.length > 1) {
      return parts
        .map((part) => {
          if (!part) return "";
          if (part.startsWith("$")) {
            return renderLatexHtml(part);
          }
          return escapeHtml(part).replace(/\n/g, "<br />");
        })
        .join("");
    }
  }

  const tex = formatShortAnswerToLatex(raw);
  if (tex !== null) {
    try {
      return katex.renderToString(tex, {
        displayMode: false,
        throwOnError: false,
      });
    } catch {
      // fall back to escaped plain text
    }
  }

  return escapeHtml(raw).replace(/\n/g, "<br />");
}
