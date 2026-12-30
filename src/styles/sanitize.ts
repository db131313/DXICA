import postcss from "postcss";

export function sanitizeCustomCss(css: string, root = "[data-page-root]"): string {
  if (!css.trim()) return "";
  const ast = postcss.parse(css);
  ast.walkAtRules((rule) => {
    if (rule.name.toLowerCase() === "import") rule.remove();
  });
  ast.walkDecls((decl) => {
    const value = decl.value.toLowerCase();
    if (value.includes("url(") && /url\(\s*['"]?https?:/i.test(decl.value)) {
      decl.remove();
    }
    if (decl.prop === "position" && value === "fixed") decl.remove();
  });
  ast.walkRules((rule) => {
    if (rule.selector.includes("report") || rule.selector.includes("[data-report]")) {
      rule.remove();
      return;
    }
    rule.selector = rule.selector
      .split(",")
      .map((part) => `${root} ${part.trim()}`)
      .join(", ");
  });
  const output = ast.toString();
  if (/expression\s*\(|javascript:|<\/style/i.test(output)) {
    throw new Error("Custom CSS contains a blocked pattern.");
  }
  return output;
}
