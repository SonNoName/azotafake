import katex from "katex";

const MATH_TOKEN_REGEX =
  /(?<!\\)\$\$([\s\S]+?)\$\$|(?<!\\)\$(?!\$)((?:\\.|[^$\\\n])+?)\$/g;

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
