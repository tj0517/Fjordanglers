/** Raw HTML in an article's text: apart from ./editor.ts, so that the server's rules do not load a Markdown parser. */
import type { Root, RootContent } from 'mdast'
import remarkDirective from 'remark-directive'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'

const htmlParser = unified().use(remarkParse).use(remarkGfm).use(remarkDirective)

/**
 * The raw HTML the public renderer drops (`skipHtml`): the tags an author pasted from a web page
 * or an e-mail. Found by parsing the body the way the renderer does, so `<` inside a code span or
 * a fenced block, and an autolink like `<https://…>`, are not reported — they are not removed.
 * Returns each tag once, at most 5, as written.
 */
export function findDroppedHtml(markdown: string): string[] {
  const found: string[] = []
  const walk = (node: Root | RootContent): void => {
    if (node.type === 'html') found.push(node.value.trim())
    if ('children' in node) node.children.forEach(walk)
  }
  walk(htmlParser.parse(markdown))
  const tags = found.flatMap(v => v.match(/<\/?[a-zA-Z][^>]*>/g) ?? [])
  return [...new Set(tags)].slice(0, 5)
}
