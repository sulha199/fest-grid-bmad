import * as ts from "typescript"

/**
 * Shared TypeScript-AST helpers of the Story 12.10 part B source-scan ratchets (review round 2: the earlier scans were regular expressions over
 * lines and missed what they claimed to see). Test support only: nothing in the product imports this file.
 */

export type SinkKind = "href-attribute" | "href-spread" | "href-property" | "window-open" | "location-call" | "router-call" | "redirect-call" | "location-write"

export interface Sink {
  file: string
  line: number
  kind: SinkKind
  /** The destination expression as written, comments and line breaks collapsed. */
  value: string
  node: ts.Node
}

export function parseSource(file: string, source: string): ts.SourceFile {
  const kind = /\.tsx$/.test(file) ? ts.ScriptKind.TSX : /\.jsx$/.test(file) ? ts.ScriptKind.JSX : /\.jsx?$/.test(file) ? ts.ScriptKind.JS : ts.ScriptKind.TS
  return ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, kind)
}

/** Blanks every comment (keeps line breaks), found by the parser: a `//` inside a string or a JSX text is not a comment. */
export function stripComments(file: string, source: string): string {
  const sf = parseSource(file, source)
  const ranges = new Map<number, number>()
  const add = (found: ts.CommentRange[] | undefined) => found?.forEach((r) => ranges.set(r.pos, r.end))
  const visit = (node: ts.Node) => {
    if (node.kind !== ts.SyntaxKind.JsxText) {
      add(ts.getLeadingCommentRanges(source, node.pos))
      add(ts.getTrailingCommentRanges(source, node.end))
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  add(ts.getLeadingCommentRanges(source, sf.endOfFileToken.pos))
  let out = source
  for (const [pos, end] of [...ranges.entries()].sort((a, b) => b[0] - a[0])) {
    out = out.slice(0, pos) + out.slice(pos, end).replace(/[^\n]/g, " ") + out.slice(end)
  }
  return out
}

function collapse(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").trim()
}

const LINK_TAGS = new Set(["a", "Link", "NextLink", "area"])
const REDIRECT_CALLEES = new Set(["redirect", "permanentRedirect", "NextResponse.redirect", "Response.redirect"])

function calleeText(call: ts.CallExpression): string {
  return call.expression.getText().replace(/\s+/g, "")
}

function isLocationTarget(text: string): boolean {
  return /^(window\.|globalThis\.|self\.|top\.|document\.)?location(\.href)?$/.test(text)
}

/** Every place where a destination can be written: `href` attributes, spreads on a link, `href` properties, `window.open`, `location.*`, router calls, redirects. */
export function findSinks(file: string, source: string): Sink[] {
  const sf = parseSource(file, source)
  const sinks: Sink[] = []
  const push = (node: ts.Node, kind: SinkKind, value: string) => {
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
    sinks.push({ file, line: line + 1, kind, value: collapse(value), node })
  }
  const visit = (node: ts.Node) => {
    if (ts.isJsxAttribute(node) && node.name.getText(sf) === "href") {
      const init = node.initializer
      if (init === undefined) push(node, "href-attribute", "true")
      else if (ts.isJsxExpression(init)) push(init, "href-attribute", init.expression ? init.expression.getText(sf) : "")
      else push(init, "href-attribute", init.getText(sf))
    } else if (ts.isJsxSpreadAttribute(node)) {
      const opening = node.parent.parent
      const tag = ts.isJsxOpeningElement(opening) || ts.isJsxSelfClosingElement(opening) ? opening.tagName.getText(sf) : ""
      if (LINK_TAGS.has(tag)) push(node, "href-spread", `...${node.expression.getText(sf)}`)
    } else if (ts.isPropertyAssignment(node) && /^(['"`]?)href\1$/.test(node.name.getText(sf))) {
      push(node.initializer, "href-property", node.initializer.getText(sf))
    } else if (ts.isShorthandPropertyAssignment(node) && node.name.getText(sf) === "href") {
      push(node, "href-property", "href")
    } else if (ts.isCallExpression(node)) {
      const callee = calleeText(node)
      const arg = node.arguments[0]?.getText(sf) ?? ""
      if (/^(window\.|globalThis\.)open$/.test(callee)) push(node, "window-open", arg)
      else if (/(^|\.)location\.(assign|replace)$/.test(callee)) push(node, "location-call", arg)
      else if (/(^|\.)router\.(push|replace)$/.test(callee)) push(node, "router-call", arg)
      else if (REDIRECT_CALLEES.has(callee)) push(node, "redirect-call", arg)
    } else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      if (isLocationTarget(node.left.getText(sf).replace(/\s+/g, ""))) push(node, "location-write", node.right.getText(sf))
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return sinks
}

function headText(node: ts.Node): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text
  if (ts.isTemplateExpression(node)) return node.head.text
  return null
}

/**
 * A first-party destination: a `/go/` address, or a path with ONE leading slash followed by a literal character (never `//host`, `/\host`, a
 * scheme, or a slash followed by an interpolation, which could be `//evil.example`). A conditional is allowed when both branches are.
 */
export function isFirstPartyValue(node: ts.Node): boolean {
  let n = node
  while (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n)) n = n.expression
  if (ts.isConditionalExpression(n)) return isFirstPartyValue(n.whenTrue) && isFirstPartyValue(n.whenFalse)
  const head = headText(n)
  if (head === null) return false
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return /^\/(?![/\\])/.test(head)
  if (!ts.isTemplateExpression(n)) return false
  if (/^\/(go\/|[A-Za-z0-9_?#-])/.test(head)) return true
  // `/${locale}/...`: the route's own validated locale segment is the one interpolation allowed right after the first slash.
  return head === "/" && n.templateSpans[0]?.expression.getText() === "locale" && /^(|[A-Za-z0-9_?#/-].*)$/.test(n.templateSpans[0].literal.text)
}

export function sinkIsFirstParty(sink: Sink): boolean {
  if (sink.kind === "href-spread") return false
  const node = sink.node
  if (ts.isJsxExpression(node)) return node.expression ? isFirstPartyValue(node.expression) : false
  if (ts.isCallExpression(node)) return node.arguments[0] ? isFirstPartyValue(node.arguments[0]) : false
  if (ts.isBinaryExpression(node)) return isFirstPartyValue(node.right)
  if (ts.isShorthandPropertyAssignment(node)) return false
  return isFirstPartyValue(node)
}
