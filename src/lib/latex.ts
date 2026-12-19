import katex from "katex";

const MATH_TOKEN_REGEX =
  /(?<!\\)\$\$([\s\S]+?)(?<!\\)\$\$|(?<!\\)\$(?!\$)((?:\\.|[^$\\\n])+?)(?<!\\)\$|(?<!\\)\\\[([\s\S]+?)(?<!\\)\\\]|(?<!\\)\\\(([^\n]+?)(?<!\\)\\\)/g;

const MATH_SPLIT_REGEX =
  /((?<!\\)\$\$[\s\S]+?(?<!\\)\$\$|(?<!\\)\$(?!\$)(?:\\.|[^$\\\n])+?(?<!\\)\$|(?<!\\)\\\[[\s\S]+?(?<!\\)\\\]|(?<!\\)\\\([^\n]+?(?<!\\)\\\))/g;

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

function renderKatexSafe(tex: string, displayMode: boolean): string | null {
  try {
    return katex.renderToString(tex, {
      displayMode,
      throwOnError: false,
      strict: "ignore",
    });
  } catch {
    return null;
  }
}

function isMathSegment(part: string): boolean {
  return (
    part.startsWith("$") || part.startsWith("\\(") || part.startsWith("\\[")
  );
}

/**
 * Renders `$$...$$` / `\[...\]` (display mode) and `$...$` / `\(...\)` (inline mode)
 * LaTeX expressions inside an HTML string using KaTeX.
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
    (
      match,
      dollarDisplay: string | undefined,
      dollarInline: string | undefined,
      bracketDisplay: string | undefined,
      parenInline: string | undefined
    ) => {
      const isDisplay =
        dollarDisplay !== undefined || bracketDisplay !== undefined;
      const tex = (
        dollarDisplay ??
        bracketDisplay ??
        dollarInline ??
        parenInline ??
        ""
      ).trim();
      if (!tex) return match;

      return renderKatexSafe(tex, isDisplay) ?? match;
    }
  );
}

/**
 * Escapes plain text outside math delimiters (`$...$`, `$$...$$`, `\(...\)`, `\[...\]`)
 * while rendering math tokens with KaTeX. Safe for untrusted plain-text inputs.
 */
export function renderPlainTextWithLatex(text: string): string {
  if (!text) return "";
  if (text.includes('class="katex"') || text.includes("class='katex'")) {
    return text;
  }

  const parts = text.split(MATH_SPLIT_REGEX);
  return parts
    .map((part) => {
      if (!part) return "";
      if (isMathSegment(part)) {
        const rendered = renderLatexHtml(part);
        // If KaTeX failed to transform the delimiter and returned raw input, escape it safely
        if (rendered === part) {
          return escapeHtml(part).replace(/\n/g, "<br />");
        }
        return rendered;
      }
      return escapeHtml(part).replace(/\n/g, "<br />");
    })
    .join("");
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
    trimmed.includes("$") ||
    trimmed.includes("\\(") ||
    trimmed.includes("\\[")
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
    .replace(/⁻¹/g, "^{-1}")
    .replace(/π/g, "\\pi ")
    .replace(/∞/g, "\\infty ")
    .replace(/±/g, "\\pm ")
    .replace(/×/g, "\\times ")
    .replace(/÷/g, "\\div ")
    .replace(/≤/g, "\\le ")
    .replace(/≥/g, "\\ge ")
    .replace(/≠/g, "\\ne ")
    .replace(/≈/g, "\\approx ")
    .replace(/≅/g, "\\cong ")
    .replace(/∈/g, "\\in ")
    .replace(/∉/g, "\\notin ")
    .replace(/⊂/g, "\\subset ")
    .replace(/⊆/g, "\\subseteq ")
    .replace(/∪/g, "\\cup ")
    .replace(/∩/g, "\\cap ")
    .replace(/∅/g, "\\emptyset ")
    .replace(/∀/g, "\\forall ")
    .replace(/∃/g, "\\exists ")
    .replace(/¬/g, "\\neg ")
    .replace(/∧/g, "\\wedge ")
    .replace(/∨/g, "\\vee ")
    .replace(/⇒/g, "\\Rightarrow ")
    .replace(/⇐/g, "\\Leftarrow ")
    .replace(/⇔/g, "\\Leftrightarrow ")
    .replace(/→/g, "\\to ")
    .replace(/←/g, "\\leftarrow ")
    .replace(/↑/g, "\\uparrow ")
    .replace(/↓/g, "\\downarrow ")
    .replace(/∠/g, "\\angle ")
    .replace(/△/g, "\\triangle ")
    .replace(/⊥/g, "\\perp ")
    .replace(/∥/g, "\\parallel ")
    .replace(/∫/g, "\\int ")
    .replace(/∑/g, "\\sum ")
    .replace(/∏/g, "\\prod ")
    .replace(/∂/g, "\\partial ")
    .replace(/‖/g, "\\|")
    .replace(/⌊/g, "\\lfloor ")
    .replace(/⌋/g, "\\rfloor ")
    .replace(/⌈/g, "\\lceil ")
    .replace(/⌉/g, "\\rceil ")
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
    .replace(/¹/g, "^1")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/°/g, "^\\circ");

  // Trim extra space introduced after commands before operators/punctuation/end
  tex = tex.replace(/(\\[a-zA-Z]+)\s+(?=[/\^_+\-*=<>()[\]{}.,]|$)/g, "$1");

  // Convert roots before fractions (run up to 3 passes for nested roots)
  for (let i = 0; i < 3; i++) {
    const next = tex
      .replace(/(?<![\\a-zA-Z])cbrt\s*\(([^()]+)\)/gi, "\\sqrt[3]{$1}")
      .replace(/∛\s*\(([^()]+)\)/g, "\\sqrt[3]{$1}")
      .replace(/∛(\d+(?:\.\d+)?|[a-zA-Z])/g, "\\sqrt[3]{$1}")
      .replace(/ⁿ√\s*\(([^()]+)\)/g, "\\sqrt[n]{$1}")
      .replace(/ⁿ√(\d+(?:\.\d+)?|[a-zA-Z])/g, "\\sqrt[n]{$1}")
      .replace(/(?<![\\a-zA-Z])sqrt\s*\(([^()]+)\)/gi, "\\sqrt{$1}")
      .replace(/√\s*\(([^()]+)\)/g, "\\sqrt{$1}")
      .replace(/√(\d+(?:\.\d+)?|[a-zA-Z])/g, "\\sqrt{$1}");
    if (next === tex) break;
    tex = next;
  }

  // Convert parenthesized exponents: ^(x+1) -> ^{x+1}
  tex = tex.replace(/\^\(([^()]+)\)/g, "^{$1}");

  // Convert bare math words and ASCII relational/sign shorthand
  tex = tex
    .replace(/(?<![\\a-zA-Z])infty(?![a-zA-Z])/gi, "\\infty")
    .replace(/(?<![\\a-zA-Z])inf(?![a-zA-Z])/gi, "\\infty")
    .replace(/(?<![\\a-zA-Z])pi(?![a-zA-Z])/gi, "\\pi")
    .replace(
      /(?<![\\a-zA-Z])(arcsin|arccos|arctan|sinh|cosh|tanh|sin|cos|tan|cot|sec|csc|log|ln|lg|exp|lim|max|min)(?![a-zA-Z])/g,
      "\\$1"
    )
    .replace(/<=/g, "\\le ")
    .replace(/>=/g, "\\ge ")
    .replace(/!=/g, "\\ne ")
    .replace(/\+-/g, "\\pm ")
    .replace(/</g, "\\lt ")
    .replace(/>/g, "\\gt ");

  // Convert fractions (parenthesized expressions and atomic terms)
  const atomPattern =
    "(?:(?:[0-9.]+)?\\\\sqrt(?:\\[[^\\]]+\\])?\\{[^}]+\\}|(?:[0-9.]+)?\\\\[a-zA-Z]+|[a-zA-Z0-9.]+)(?:_\\{?[\\w]+\\}?|\\^\\{?[\\w+-]+\\}?)?";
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

  return tex.replace(/\s{2,}/g, " ").trim();
}

/**
 * Safely renders a SHORT_ANSWER value using KaTeX when it is a math expression
 * or contains math delimiters (`$...$`, `\(...\)`, `\[...\]`), falling back
 * to escaped HTML for prose or unsafe strings.
 */
export function renderShortAnswerLatexHtml(raw: string): string {
  if (!raw) return "";
  if (raw.includes('class="katex"') || raw.includes("class='katex'")) {
    return raw;
  }

  if (raw.includes("$") || raw.includes("\\(") || raw.includes("\\[")) {
    const parts = raw.split(MATH_SPLIT_REGEX);
    if (parts.length > 1) {
      return renderPlainTextWithLatex(raw);
    }
  }

  const tex = formatShortAnswerToLatex(raw);
  if (tex !== null) {
    const rendered = renderKatexSafe(tex, false);
    if (rendered !== null) return rendered;
  }

  return escapeHtml(raw).replace(/\n/g, "<br />");
}
